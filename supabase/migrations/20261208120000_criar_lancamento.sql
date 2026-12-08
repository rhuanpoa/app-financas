-- Novo lançamento (tela 02): simples, transferência, compra parcelada e recorrência.
-- Tudo numa função só para gravar de forma atômica (ou grava tudo, ou nada).
-- security invoker: roda com as permissões do usuário logado, então o RLS vale normalmente.
--
-- Status ao criar: data até hoje → pago (já aconteceu); data futura → previsto (regra 2).
-- Ocorrências geradas depois, automaticamente (recorrência "todo mês"), nascem sempre previstas.

-- Data da ocorrência `meses` meses depois de `inicio`, no dia `dia` do mês.
-- Dias 29–31 caem no último dia em meses mais curtos (31/01 + 1 mês → 28/02).
create function public.data_no_mes(inicio date, meses int, dia int)
returns date
language sql
immutable
set search_path = ''
as $$
  select (date_trunc('month', inicio) + make_interval(months => meses))::date
    + least(
        dia,
        extract(day from date_trunc('month', inicio) + make_interval(months => meses + 1) - interval '1 day')::int
      ) - 1
$$;

-- "Hoje" no fuso do Brasil (o servidor roda em UTC).
create function public.hoje_br()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'America/Sao_Paulo')::date
$$;

-- Gera os lançamentos de uma recorrência que ainda não existem, até o horizonte:
--   * "por período": até data_fim (exatamente N meses);
--   * "todo mês": até o fim do 12º mês contando o atual (regra 5).
-- Só gera depois da última ocorrência já existente: se o usuário apagou uma, ela não volta.
-- p_pagar_ate: ocorrências com data até esse dia nascem pagas (usado só na criação).
create function public.gerar_ocorrencias(p_recorrencia_id uuid, p_pagar_ate date default null)
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r public.recorrencias;
  horizonte date;
  ultima date;
  v_data date;
  k int := 0;
  n int := 0;
begin
  select * into r from public.recorrencias where id = p_recorrencia_id;
  if not found then
    return 0;
  end if;

  horizonte := coalesce(
    r.data_fim,
    (date_trunc('month', public.hoje_br()) + interval '12 months' - interval '1 day')::date
  );
  select max(l.data_vencimento) into ultima
  from public.lancamentos l
  where l.recorrencia_id = r.id;

  loop
    v_data := public.data_no_mes(r.data_inicio, k, r.dia_do_mes);
    exit when k > 0 and v_data > horizonte;
    exit when k > 600; -- trava de segurança (50 anos)
    if ultima is null or v_data > ultima then
      insert into public.lancamentos (
        tipo, descricao, valor_centavos, data_vencimento, data_pagamento, status,
        conta_id, categoria_id, recorrencia_id
      ) values (
        r.tipo::text::public.tipo_lancamento, r.descricao, r.valor_centavos, v_data,
        case when v_data <= p_pagar_ate then v_data end,
        case when v_data <= p_pagar_ate then 'pago' else 'previsto' end::public.status_lancamento,
        r.conta_id, r.categoria_id, r.id
      )
      on conflict (recorrencia_id, data_vencimento) where recorrencia_id is not null do nothing;
      n := n + 1;
    end if;
    k := k + 1;
  end loop;
  return n;
end;
$$;

-- Mantém as recorrências "todo mês" sempre 12 meses à frente. O app chama ao abrir.
create function public.estender_recorrencias()
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  rid uuid;
  total int := 0;
begin
  for rid in
    select id from public.recorrencias where modo = 'fixo' and data_fim is null
  loop
    total := total + public.gerar_ocorrencias(rid, null);
  end loop;
  return total;
end;
$$;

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
  p_meses int default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  hoje date := public.hoje_br();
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
      case when p_data <= hoje then p_data end,
      case when p_data <= hoje then 'pago' else 'previsto' end::public.status_lancamento,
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
        case when v_data <= hoje then v_data end,
        case when v_data <= hoje then 'pago' else 'previsto' end::public.status_lancamento,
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

    i := public.gerar_ocorrencias(v_rec, hoje);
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
    case when p_data <= hoje then p_data end,
    case when p_data <= hoje then 'pago' else 'previsto' end::public.status_lancamento,
    p_conta_id, p_categoria_id
  ) returning id into v_id;
  return jsonb_build_object('id', v_id, 'quantidade', 1);
end;
$$;

revoke all on function public.data_no_mes(date, int, int) from public, anon;
revoke all on function public.hoje_br() from public, anon;
revoke all on function public.gerar_ocorrencias(uuid, date) from public, anon;
revoke all on function public.estender_recorrencias() from public, anon;
revoke all on function public.criar_lancamento(
  public.tipo_lancamento, text, bigint, date, uuid, uuid, uuid, int, text, int
) from public, anon;

grant execute on function public.data_no_mes(date, int, int) to authenticated;
grant execute on function public.hoje_br() to authenticated;
grant execute on function public.gerar_ocorrencias(uuid, date) to authenticated;
grant execute on function public.estender_recorrencias() to authenticated;
grant execute on function public.criar_lancamento(
  public.tipo_lancamento, text, bigint, date, uuid, uuid, uuid, int, text, int
) to authenticated;
