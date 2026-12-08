-- Cadastro de investimento (regra 7): grava o ativo e, se uma conta foi
-- escolhida, gera a saída dessa conta (transferência ligada ao investimento),
-- para o saldo das contas ficar correto. Excluir o investimento apaga a saída
-- junto (on delete cascade), devolvendo o saldo.
-- security invoker: roda com as permissões do usuário logado (RLS vale).
create function public.criar_investimento(
  p_nome text,
  p_tipo public.tipo_investimento,
  p_valor_centavos bigint,
  p_data date,
  p_conta_origem_id uuid default null,
  p_instituicao text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  hoje date := public.hoje_br();
  v_nome text := btrim(coalesce(p_nome, ''));
  v_inst text := nullif(btrim(coalesce(p_instituicao, '')), '');
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Sessão expirada. Entre novamente.';
  end if;
  if v_nome = '' then
    raise exception 'Informe o nome do ativo.' using errcode = 'check_violation';
  end if;
  if p_valor_centavos is null or p_valor_centavos <= 0 then
    raise exception 'Informe um valor maior que zero.' using errcode = 'check_violation';
  end if;
  if p_data is null then
    raise exception 'Informe a data.' using errcode = 'check_violation';
  end if;

  insert into public.investimentos (
    nome, tipo, instituicao, valor_aplicado_centavos, valor_atual_centavos, data_aplicacao, conta_origem_id
  ) values (
    v_nome, p_tipo, v_inst, p_valor_centavos, p_valor_centavos, p_data, p_conta_origem_id
  ) returning id into v_id;

  if p_conta_origem_id is not null then
    insert into public.lancamentos (
      tipo, descricao, valor_centavos, data_vencimento, data_pagamento, status, conta_id, investimento_id
    ) values (
      'transferencia', left('Aplicação: ' || v_nome, 100), p_valor_centavos, p_data,
      case when p_data <= hoje then p_data end,
      case when p_data <= hoje then 'pago' else 'previsto' end::public.status_lancamento,
      p_conta_origem_id, v_id
    );
  end if;

  return v_id;
end;
$$;

revoke all on function public.criar_investimento(text, public.tipo_investimento, bigint, date, uuid, text) from public, anon;
grant execute on function public.criar_investimento(text, public.tipo_investimento, bigint, date, uuid, text) to authenticated;
