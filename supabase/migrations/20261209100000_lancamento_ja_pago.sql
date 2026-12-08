-- "Já foi pago?" no Novo lançamento. Antes, a data decidia sozinha: até hoje → pago.
-- Uma conta que vence hoje (ou que já venceu e ainda não foi paga) entrava como paga e
-- saía do saldo atual. Agora o app manda p_pago:
--   null (padrão) → como antes: data até hoje = pago, futura = previsto;
--   false         → tudo nasce previsto (não mexe no saldo até marcar como pago);
--   true          → igual a null (data futura continua prevista).
-- A assinatura muda (parâmetro novo), então a função antiga é removida.

drop function public.criar_lancamento(
  public.tipo_lancamento, text, bigint, date, uuid, uuid, uuid, int, text, int
);

-- Grava um novo lançamento a partir da tela "Novo lançamento".
--   p_repetir: 'nao' | 'mensal' (todo mês, sem fim) | 'periodo' (p_meses meses)
--   p_num_parcelas > 1: compra parcelada (só despesa)
-- Retorna { id: primeiro lançamento, quantidade: lançamentos criados }.
create function public.criar_lancamento(
  p_tipo public.tipo_lancamento,
  p_descricao text,
  p_valor_centavos bigint,
  p_data date,
  p_conta_id uuid,
  p_categoria_id uuid default null,
  p_conta_destino_id uuid default null,
  p_num_parcelas int default 1,
  p_repetir text default 'nao',
  p_meses int default null,
  p_pago boolean default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  hoje date := public.hoje_br();
  -- Até quando conta como pago: hoje (padrão) ou nada, se a pessoa disse que ainda não pagou.
  pagar_ate date := case when p_pago is false then null else public.hoje_br() end;
  v_desc text := btrim(coalesce(p_descricao, ''));
  v_dia int := extract(day from p_data)::int;
  v_id uuid;
  v_parc uuid;
  v_rec uuid;
  v_data date;
  base bigint;
  i int;
begin
  if auth.uid() is null then
    raise exception 'Sessão expirada. Entre novamente.';
  end if;
  if p_valor_centavos is null or p_valor_centavos <= 0 then
    raise exception 'Informe um valor maior que zero.' using errcode = 'check_violation';
  end if;
  if v_desc = '' then
    raise exception 'Informe a descrição.' using errcode = 'check_violation';
  end if;
  if p_data is null then
    raise exception 'Informe a data.' using errcode = 'check_violation';
  end if;
  if coalesce(p_repetir, 'nao') not in ('nao', 'mensal', 'periodo') then
    raise exception 'Opção de repetição inválida.' using errcode = 'check_violation';
  end if;
  p_num_parcelas := coalesce(p_num_parcelas, 1);
  p_repetir := coalesce(p_repetir, 'nao');

  -- Transferência entre contas: só move saldo (regra 6).
  if p_tipo = 'transferencia' then
    if p_num_parcelas > 1 or p_repetir <> 'nao' then
      raise exception 'Transferência não pode ser parcelada nem repetida.' using errcode = 'check_violation';
    end if;
    if p_conta_destino_id is null or p_conta_destino_id = p_conta_id then
      raise exception 'Escolha uma conta de destino diferente da conta de origem.' using errcode = 'check_violation';
    end if;
    insert into public.lancamentos (
      tipo, descricao, valor_centavos, data_vencimento, data_pagamento, status, conta_id, conta_destino_id
    ) values (
      'transferencia', v_desc, p_valor_centavos, p_data,
      case when p_data <= pagar_ate then p_data end,
      case when p_data <= pagar_ate then 'pago' else 'previsto' end::public.status_lancamento,
      p_conta_id, p_conta_destino_id
    ) returning id into v_id;
    return jsonb_build_object('id', v_id, 'quantidade', 1);
  end if;

  -- Compra parcelada (regra 4): N lançamentos mensais; a sobra de centavos vai na última.
  if p_num_parcelas > 1 then
    if p_repetir <> 'nao' then
      raise exception 'Compra parcelada não pode ser repetida.' using errcode = 'check_violation';
    end if;
    if p_tipo <> 'despesa' then
      raise exception 'Só despesas podem ser parceladas.' using errcode = 'check_violation';
    end if;
    if p_num_parcelas > 360 then
      raise exception 'No máximo 360 parcelas.' using errcode = 'check_violation';
    end if;
    if p_valor_centavos < p_num_parcelas then
      raise exception 'Valor pequeno demais para esse número de parcelas.' using errcode = 'check_violation';
    end if;

    insert into public.parcelamentos (
      descricao, valor_total_centavos, num_parcelas, conta_id, categoria_id, data_primeira_parcela
    ) values (
      v_desc, p_valor_centavos, p_num_parcelas, p_conta_id, p_categoria_id, p_data
    ) returning id into v_parc;

    base := p_valor_centavos / p_num_parcelas;
    for i in 1..p_num_parcelas loop
      v_data := public.data_no_mes(p_data, i - 1, v_dia);
      insert into public.lancamentos (
        tipo, descricao, valor_centavos, data_vencimento, data_pagamento, status,
        conta_id, categoria_id, parcelamento_id, parcela_numero
      ) values (
        'despesa', v_desc,
        case when i = p_num_parcelas then p_valor_centavos - base * (p_num_parcelas - 1) else base end,
        v_data,
        case when v_data <= pagar_ate then v_data end,
        case when v_data <= pagar_ate then 'pago' else 'previsto' end::public.status_lancamento,
        p_conta_id, p_categoria_id, v_parc, i
      ) returning id into v_id;
      if i = 1 then
        -- guarda o id da primeira parcela para devolver
        v_rec := v_id;
      end if;
    end loop;
    return jsonb_build_object('id', v_rec, 'quantidade', p_num_parcelas);
  end if;

  -- Recorrência (regra 5).
  if p_repetir <> 'nao' then
    if p_repetir = 'periodo' and (p_meses is null or p_meses < 2 or p_meses > 120) then
      raise exception 'Escolha entre 2 e 120 meses.' using errcode = 'check_violation';
    end if;
    insert into public.recorrencias (
      tipo, descricao, valor_centavos, conta_id, categoria_id, dia_do_mes, data_inicio, data_fim, modo
    ) values (
      p_tipo::text::public.tipo_categoria, v_desc, p_valor_centavos, p_conta_id, p_categoria_id, v_dia, p_data,
      case when p_repetir = 'periodo' then public.data_no_mes(p_data, p_meses - 1, v_dia) end,
      case when p_repetir = 'periodo' then 'periodo' else 'fixo' end::public.modo_recorrencia
    ) returning id into v_rec;

    i := public.gerar_ocorrencias(v_rec, pagar_ate);
    select l.id into v_id
    from public.lancamentos l
    where l.recorrencia_id = v_rec
    order by l.data_vencimento
    limit 1;
    return jsonb_build_object('id', v_id, 'quantidade', i, 'recorrencia_id', v_rec);
  end if;

  -- Lançamento simples.
  insert into public.lancamentos (
    tipo, descricao, valor_centavos, data_vencimento, data_pagamento, status, conta_id, categoria_id
  ) values (
    p_tipo, v_desc, p_valor_centavos, p_data,
    case when p_data <= pagar_ate then p_data end,
    case when p_data <= pagar_ate then 'pago' else 'previsto' end::public.status_lancamento,
    p_conta_id, p_categoria_id
  ) returning id into v_id;
  return jsonb_build_object('id', v_id, 'quantidade', 1);
end;
$$;

revoke all on function public.criar_lancamento(
  public.tipo_lancamento, text, bigint, date, uuid, uuid, uuid, int, text, int, boolean
) from public, anon;
grant execute on function public.criar_lancamento(
  public.tipo_lancamento, text, bigint, date, uuid, uuid, uuid, int, text, int, boolean
) to authenticated;
