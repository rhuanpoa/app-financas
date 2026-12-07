-- Integração com o app Atalhos do iPhone (automação "Transação" do Apple Pay).
--
-- Fluxo: o atalho faz POST em /rest/v1/rpc/registrar_compra_atalho com
--   { "token": "...", "valor": "6,59", "estabelecimento": "ARMAZEM", "cartao": "Itaú" }
-- O token identifica o usuário (o atalho não tem como fazer login). O banco guarda só o hash.

-- ---------------------------------------------------------------- colunas novas
-- Nome do cartão como aparece na Carteira do iPhone, para escolher a conta da compra.
alter table public.contas add column cartao_wallet text
  check (cartao_wallet is null or length(btrim(cartao_wallet)) between 1 and 60);

-- De onde veio o lançamento.
alter table public.lancamentos add column origem text not null default 'manual'
  check (origem in ('manual', 'atalho'));

-- ---------------------------------------------------------------- tokens
create table public.tokens_atalho (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  token_hash text not null unique,
  conta_padrao_id uuid, -- conta usada quando o cartão não bate com nenhuma conta
  ultimo_uso_em timestamptz,
  foreign key (conta_padrao_id, user_id) references public.contas (id, user_id) on delete set null (conta_padrao_id)
);
create index tokens_atalho_conta_idx on public.tokens_atalho (conta_padrao_id, user_id);

alter table public.tokens_atalho enable row level security;
create policy tokens_atalho_select on public.tokens_atalho for select to authenticated
  using ((select auth.uid()) = user_id);
create policy tokens_atalho_insert on public.tokens_atalho for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy tokens_atalho_update on public.tokens_atalho for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy tokens_atalho_delete on public.tokens_atalho for delete to authenticated
  using ((select auth.uid()) = user_id);
revoke all on public.tokens_atalho from anon;
-- o cliente não precisa ler o hash
revoke select on public.tokens_atalho from authenticated;
grant select (id, user_id, created_at, conta_padrao_id, ultimo_uso_em) on public.tokens_atalho to authenticated;

-- ---------------------------------------------------------------- gerar token
-- Gera um token novo (substitui o anterior) e devolve o texto UMA vez.
create function public.gerar_token_atalho(conta_padrao uuid default null)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  token text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  if auth.uid() is null then
    raise exception 'Faça login para gerar o token' using errcode = '28000';
  end if;

  delete from public.tokens_atalho where user_id = auth.uid();
  insert into public.tokens_atalho (user_id, token_hash, conta_padrao_id)
  values (auth.uid(), encode(extensions.digest(token, 'sha256'), 'hex'), conta_padrao);

  return token;
end;
$$;

revoke execute on function public.gerar_token_atalho(uuid) from public, anon;
grant execute on function public.gerar_token_atalho(uuid) to authenticated;

-- ---------------------------------------------------------------- helpers
-- "6,59" | "R$ 6,59" | "6.59" | "1.234,56" | "1,234.56" | "10" → centavos. null se inválido.
create function public.texto_para_centavos(valor text)
returns bigint
language plpgsql
immutable
set search_path = ''
as $$
declare
  s text := regexp_replace(coalesce(valor, ''), '[^0-9,.]', '', 'g');
  m text[];
  inteiro text;
  centavos text;
begin
  if s = '' then
    return null;
  end if;

  -- separador decimal = o último "," ou "." seguido de 1 ou 2 dígitos no fim
  m := regexp_match(s, '^(.*)[.,]([0-9]{1,2})$');
  if m is not null then
    inteiro := regexp_replace(m[1], '[^0-9]', '', 'g');
    centavos := rpad(m[2], 2, '0');
  else
    inteiro := regexp_replace(s, '[^0-9]', '', 'g');
    centavos := '00';
  end if;

  if inteiro = '' then
    inteiro := '0';
  end if;
  if length(inteiro) > 12 then
    return null;
  end if;
  return inteiro::bigint * 100 + centavos::bigint;
end;
$$;

-- 123456 → "R$ 1.234,56"
create function public.centavos_para_brl(v bigint)
returns text
language sql
immutable
set search_path = ''
as $$
  select 'R$ ' || regexp_replace((v / 100)::text, '(\d)(?=(\d{3})+$)', '\1.', 'g')
         || ',' || lpad((v % 100)::text, 2, '0');
$$;

-- ---------------------------------------------------------------- registrar compra
-- Chamada pelo atalho do iPhone. Roda como dono das tabelas (security definer) porque o
-- atalho não tem sessão: quem autoriza é o token. Nunca lança erro, devolve
-- {"ok": false, "mensagem": "..."} para a notificação do iPhone mostrar.
create function public.registrar_compra_atalho(
  token text,
  valor text,
  estabelecimento text default null,
  cartao text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.tokens_atalho;
  v_centavos bigint;
  v_desc text := left(nullif(btrim(regexp_replace(coalesce(estabelecimento, ''), '\s+', ' ', 'g')), ''), 100);
  v_cartao text := nullif(btrim(coalesce(cartao, '')), '');
  v_conta uuid;
  v_conta_nome text;
  v_categoria uuid;
  v_categoria_nome text;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_id uuid;
begin
  select * into t
  from public.tokens_atalho
  where token_hash = encode(extensions.digest(coalesce(token, ''), 'sha256'), 'hex');

  if t.id is null then
    return jsonb_build_object('ok', false, 'mensagem', 'Token inválido. Gere um novo no app.');
  end if;

  v_centavos := public.texto_para_centavos(valor);
  if v_centavos is null or v_centavos <= 0 then
    return jsonb_build_object('ok', false, 'mensagem', format('Valor não reconhecido: %s', coalesce(valor, '(vazio)')));
  end if;

  v_desc := coalesce(v_desc, 'Compra Apple Pay');

  -- Mesma compra enviada de novo em até 2 minutos (atalho repetido): não duplica.
  select l.id into v_id
  from public.lancamentos l
  where l.user_id = t.user_id
    and l.origem = 'atalho'
    and l.valor_centavos = v_centavos
    and l.descricao = v_desc
    and l.created_at > now() - interval '2 minutes'
  limit 1;
  if v_id is not null then
    return jsonb_build_object('ok', true, 'duplicado', true, 'lancamento_id', v_id,
      'mensagem', format('%s em %s já estava registrado.', public.centavos_para_brl(v_centavos), v_desc));
  end if;

  -- Conta: a que tem o nome do cartão da Carteira; senão a padrão do token; senão a primeira ativa.
  if v_cartao is not null then
    select c.id, c.nome into v_conta, v_conta_nome
    from public.contas c
    where c.user_id = t.user_id and not c.arquivada and c.cartao_wallet is not null
      and (lower(v_cartao) = lower(c.cartao_wallet) or strpos(lower(v_cartao), lower(c.cartao_wallet)) > 0)
    order by length(c.cartao_wallet) desc
    limit 1;
  end if;
  if v_conta is null and t.conta_padrao_id is not null then
    select c.id, c.nome into v_conta, v_conta_nome
    from public.contas c
    where c.id = t.conta_padrao_id and not c.arquivada;
  end if;
  if v_conta is null then
    select c.id, c.nome into v_conta, v_conta_nome
    from public.contas c
    where c.user_id = t.user_id and not c.arquivada
    order by c.created_at
    limit 1;
  end if;
  if v_conta is null then
    return jsonb_build_object('ok', false, 'mensagem', 'Cadastre uma conta no app antes de usar o atalho.');
  end if;

  -- Categoria: a da última despesa no mesmo estabelecimento; senão "Outros".
  select l.categoria_id, cat.nome into v_categoria, v_categoria_nome
  from public.lancamentos l
  join public.categorias cat on cat.id = l.categoria_id
  where l.user_id = t.user_id and l.tipo = 'despesa' and lower(l.descricao) = lower(v_desc)
  order by l.created_at desc
  limit 1;
  if v_categoria is null then
    select c.id, c.nome into v_categoria, v_categoria_nome
    from public.categorias c
    where c.user_id = t.user_id and c.tipo = 'despesa' and lower(c.nome) = 'outros'
    limit 1;
  end if;

  insert into public.lancamentos
    (user_id, tipo, descricao, valor_centavos, data_vencimento, data_pagamento, status, conta_id, categoria_id, origem)
  values
    (t.user_id, 'despesa', v_desc, v_centavos, v_hoje, v_hoje, 'pago', v_conta, v_categoria, 'atalho')
  returning id into v_id;

  update public.tokens_atalho set ultimo_uso_em = now() where id = t.id;

  return jsonb_build_object(
    'ok', true,
    'lancamento_id', v_id,
    'mensagem', format('%s em %s registrado (%s · %s).',
      public.centavos_para_brl(v_centavos), v_desc, coalesce(v_categoria_nome, 'sem categoria'), v_conta_nome)
  );
end;
$$;

-- O atalho chama com a chave pública (papel anon); o token é a autorização.
revoke execute on function public.registrar_compra_atalho(text, text, text, text) from public;
grant execute on function public.registrar_compra_atalho(text, text, text, text) to anon, authenticated;

revoke execute on function public.texto_para_centavos(text) from public, anon;
revoke execute on function public.centavos_para_brl(bigint) from public, anon;
grant execute on function public.texto_para_centavos(text) to authenticated;
grant execute on function public.centavos_para_brl(bigint) to authenticated;
