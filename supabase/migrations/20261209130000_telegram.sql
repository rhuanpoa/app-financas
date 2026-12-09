-- Lançar pelo Telegram: a pessoa manda "gastei 30 na sorveteria" para o bot, o n8n (que
-- recebe as mensagens do bot) repassa para a Edge Function "telegram", a IA entende o texto
-- e a função grava o lançamento e devolve a resposta que o n8n manda no chat.
--
-- Vincular o chat: no app a pessoa gera um código de 6 dígitos (vale 10 min) e manda
-- "vincular 123456" para o bot. Só quem tem o chat consegue ligar o chat à conta.
-- A função roda com a chave de serviço; o app só lê o próprio vínculo.

-- ---------------------------------------------------------------- origem do lançamento
alter table public.lancamentos drop constraint lancamentos_origem_check;
alter table public.lancamentos add constraint lancamentos_origem_check
  check (origem in ('manual', 'atalho', 'telegram'));

-- ---------------------------------------------------------------- vínculo chat ↔ usuário
create table public.telegram_vinculos (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  chat_id text unique check (chat_id is null or chat_id ~ '^-?[0-9]{1,20}$'),
  nome_chat text check (nome_chat is null or length(nome_chat) <= 80), -- nome no Telegram, só para mostrar
  conta_padrao_id uuid, -- conta usada quando a mensagem não diz qual
  codigo_hash text, -- sha256 do código de 6 dígitos (null depois de usado)
  codigo_expira_em timestamptz,
  vinculado_em timestamptz,
  ultimo_uso_em timestamptz,
  foreign key (conta_padrao_id, user_id) references public.contas (id, user_id) on delete set null (conta_padrao_id)
);
create index telegram_vinculos_conta_idx on public.telegram_vinculos (conta_padrao_id, user_id);

alter table public.telegram_vinculos enable row level security;
create policy telegram_vinculos_select on public.telegram_vinculos for select to authenticated
  using ((select auth.uid()) = user_id);
create policy telegram_vinculos_delete on public.telegram_vinculos for delete to authenticated
  using ((select auth.uid()) = user_id);
-- Sem insert/update direto: o chat só muda pela função (código), a conta padrão pela RPC.
revoke all on public.telegram_vinculos from anon;
revoke insert, update on public.telegram_vinculos from authenticated;
revoke select on public.telegram_vinculos from authenticated;
grant select (user_id, created_at, chat_id, nome_chat, conta_padrao_id, codigo_expira_em, vinculado_em, ultimo_uso_em)
  on public.telegram_vinculos to authenticated;

-- ---------------------------------------------------------------- mensagens recebidas
-- Evita lançar duas vezes a mesma mensagem e guarda o que cada uma criou (comando
-- "desfazer"). Só a função (chave de serviço) usa.
create table public.telegram_mensagens (
  id text primary key, -- chat_id:message_id
  chat_id text not null, -- limita tentativas de código de chats não vinculados
  user_id uuid references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  lancamento_id uuid, -- primeiro lançamento criado (parcelas: o da 1ª)
  desfeita boolean not null default false
);
create index telegram_mensagens_user_idx on public.telegram_mensagens (user_id, created_at desc);
create index telegram_mensagens_chat_idx on public.telegram_mensagens (chat_id, created_at desc);
alter table public.telegram_mensagens enable row level security;
revoke all on public.telegram_mensagens from anon, authenticated;

-- ---------------------------------------------------------------- gerar código (app)
-- Gera um código novo de 6 dígitos (válido por 10 min) e devolve o texto uma vez.
-- Mantém o chat já vinculado: o código serve para vincular ou trocar de chat.
create function public.gerar_codigo_telegram(conta_padrao uuid default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  -- 6 dígitos de um gerador seguro.
  v_codigo text := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
begin
  if v_user is null then
    raise exception 'Faça login para gerar o código' using errcode = '28000';
  end if;
  if conta_padrao is not null and not exists (
    select 1 from public.contas c where c.id = conta_padrao and c.user_id = v_user
  ) then
    raise exception 'Conta inválida.' using errcode = 'check_violation';
  end if;

  insert into public.telegram_vinculos as v (user_id, conta_padrao_id, codigo_hash, codigo_expira_em)
  values (v_user, conta_padrao, encode(extensions.digest(v_codigo, 'sha256'), 'hex'), now() + interval '10 minutes')
  on conflict (user_id) do update
    set codigo_hash = excluded.codigo_hash,
        codigo_expira_em = excluded.codigo_expira_em,
        conta_padrao_id = coalesce(excluded.conta_padrao_id, v.conta_padrao_id);
  return v_codigo;
end;
$$;
revoke execute on function public.gerar_codigo_telegram(uuid) from public, anon;
grant execute on function public.gerar_codigo_telegram(uuid) to authenticated;

-- Troca a conta usada quando a mensagem não diz qual.
create function public.definir_conta_telegram(conta uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Faça login.' using errcode = '28000';
  end if;
  if conta is not null and not exists (
    select 1 from public.contas c where c.id = conta and c.user_id = auth.uid()
  ) then
    raise exception 'Conta inválida.' using errcode = 'check_violation';
  end if;
  update public.telegram_vinculos set conta_padrao_id = conta where user_id = auth.uid();
end;
$$;
revoke execute on function public.definir_conta_telegram(uuid) from public, anon;
grant execute on function public.definir_conta_telegram(uuid) to authenticated;

-- ---------------------------------------------------------------- vincular (função)
-- Chamada pela Edge Function quando chega "vincular 123456". Devolve o user_id ou null.
create function public.vincular_telegram(p_codigo text, p_chat_id text, p_nome text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  select user_id into v_user
  from public.telegram_vinculos
  where codigo_hash = encode(extensions.digest(coalesce(p_codigo, ''), 'sha256'), 'hex')
    and codigo_expira_em > now()
  limit 1;
  if v_user is null then
    return null;
  end if;

  -- O chat sai de outra conta, se estava ligado a ela.
  update public.telegram_vinculos set chat_id = null where chat_id = p_chat_id and user_id <> v_user;
  update public.telegram_vinculos
     set chat_id = p_chat_id, nome_chat = left(nullif(btrim(coalesce(p_nome, '')), ''), 80),
         codigo_hash = null, codigo_expira_em = null, vinculado_em = now()
   where user_id = v_user;
  return v_user;
end;
$$;
revoke execute on function public.vincular_telegram(text, text, text) from public, anon, authenticated;
grant execute on function public.vincular_telegram(text, text, text) to service_role;

-- ---------------------------------------------------------------- lançar (função)
-- A Edge Function não tem a sessão da pessoa. Esta função assume o usuário do vínculo
-- (só dentro desta transação) e chama a mesma criar_lancamento da tela "+": mesmas regras
-- de parcelas e "já foi pago". As chaves compostas (id, user_id) garantem que conta e
-- categoria são da pessoa.
create function public.lancar_pelo_telegram(
  p_user_id uuid,
  p_tipo public.tipo_lancamento,
  p_descricao text,
  p_valor_centavos bigint,
  p_data date,
  p_conta_id uuid,
  p_categoria_id uuid default null,
  p_num_parcelas int default 1,
  p_pago boolean default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r jsonb;
  v_id uuid;
  v_parc uuid;
begin
  if p_user_id is null then
    raise exception 'Usuário não informado.';
  end if;
  if p_tipo not in ('despesa', 'receita') then
    raise exception 'Pelo Telegram dá para lançar só despesa ou receita.' using errcode = 'check_violation';
  end if;

  perform set_config('request.jwt.claim.sub', p_user_id::text, true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user_id, 'role', 'authenticated')::text, true);

  r := public.criar_lancamento(
    p_tipo, p_descricao, p_valor_centavos, p_data, p_conta_id, p_categoria_id, null,
    greatest(coalesce(p_num_parcelas, 1), 1), 'nao', null, p_pago
  );

  v_id := (r ->> 'id')::uuid;
  select parcelamento_id into v_parc from public.lancamentos where id = v_id;
  update public.lancamentos
     set origem = 'telegram'
   where user_id = p_user_id
     and (id = v_id or (v_parc is not null and parcelamento_id = v_parc));
  update public.telegram_vinculos set ultimo_uso_em = now() where user_id = p_user_id;
  return r;
end;
$$;
revoke execute on function public.lancar_pelo_telegram(
  uuid, public.tipo_lancamento, text, bigint, date, uuid, uuid, int, boolean
) from public, anon, authenticated;
grant execute on function public.lancar_pelo_telegram(
  uuid, public.tipo_lancamento, text, bigint, date, uuid, uuid, int, boolean
) to service_role;
