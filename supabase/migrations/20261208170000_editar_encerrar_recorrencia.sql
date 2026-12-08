-- Regra 5: editar ou encerrar uma recorrência afeta só os lançamentos futuros ainda
-- previstos. Os já pagos (inclusive pagos adiantado) nunca mudam nem são apagados.
-- security invoker: roda com as permissões do usuário logado (RLS vale).

-- Muda descrição, valor, categoria e conta da recorrência e das ocorrências previstas
-- a partir de `p_a_partir` (a ocorrência que a pessoa abriu no app). As próximas
-- ocorrências geradas automaticamente já saem com os dados novos.
-- Retorna quantos lançamentos foram alterados.
create function public.editar_recorrencia(
  p_recorrencia_id uuid,
  p_a_partir date,
  p_descricao text,
  p_valor_centavos bigint,
  p_conta_id uuid,
  p_categoria_id uuid default null
)
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_desc text := btrim(coalesce(p_descricao, ''));
  n int;
begin
  if auth.uid() is null then
    raise exception 'Sessão expirada. Entre novamente.';
  end if;
  if v_desc = '' then
    raise exception 'Informe a descrição.' using errcode = 'check_violation';
  end if;
  if p_valor_centavos is null or p_valor_centavos <= 0 then
    raise exception 'Informe um valor maior que zero.' using errcode = 'check_violation';
  end if;
  if p_conta_id is null then
    raise exception 'Escolha a conta.' using errcode = 'check_violation';
  end if;
  if p_a_partir is null then
    raise exception 'Informe a partir de quando vale a mudança.' using errcode = 'check_violation';
  end if;

  update public.recorrencias
     set descricao = v_desc, valor_centavos = p_valor_centavos,
         conta_id = p_conta_id, categoria_id = p_categoria_id
   where id = p_recorrencia_id;
  if not found then
    raise exception 'Recorrência não encontrada.';
  end if;

  update public.lancamentos
     set descricao = v_desc, valor_centavos = p_valor_centavos,
         conta_id = p_conta_id, categoria_id = p_categoria_id
   where recorrencia_id = p_recorrencia_id
     and status = 'previsto'
     and data_vencimento >= p_a_partir;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Encerra a recorrência: `p_ultima` é a data da última ocorrência que continua valendo.
-- Apaga as ocorrências previstas depois dela e para de gerar novas.
-- Se não sobrar nenhum lançamento, a recorrência é apagada.
-- Retorna quantos lançamentos foram apagados.
create function public.encerrar_recorrencia(p_recorrencia_id uuid, p_ultima date)
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r public.recorrencias;
  n int;
begin
  if auth.uid() is null then
    raise exception 'Sessão expirada. Entre novamente.';
  end if;
  if p_ultima is null then
    raise exception 'Informe até quando a recorrência vale.' using errcode = 'check_violation';
  end if;
  select * into r from public.recorrencias where id = p_recorrencia_id;
  if not found then
    raise exception 'Recorrência não encontrada.';
  end if;

  delete from public.lancamentos
   where recorrencia_id = p_recorrencia_id
     and status = 'previsto'
     and data_vencimento > p_ultima;
  get diagnostics n = row_count;

  if not exists (select 1 from public.lancamentos where recorrencia_id = p_recorrencia_id) then
    delete from public.recorrencias where id = p_recorrencia_id;
  else
    -- data_fim não pode ser antes do início; com data_fim preenchida, estender_recorrencias
    -- não gera mais nada para ela.
    update public.recorrencias
       set data_fim = greatest(p_ultima, r.data_inicio)
     where id = p_recorrencia_id;
  end if;
  return n;
end;
$$;

revoke all on function public.editar_recorrencia(uuid, date, text, bigint, uuid, uuid) from public, anon;
revoke all on function public.encerrar_recorrencia(uuid, date) from public, anon;
grant execute on function public.editar_recorrencia(uuid, date, text, bigint, uuid, uuid) to authenticated;
grant execute on function public.encerrar_recorrencia(uuid, date) to authenticated;
