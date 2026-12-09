-- Eventos na Agenda (barbeiro, médico...) com lembrete por notificação no app.
--
-- Lembretes: "1 dia antes" às 09:00 da véspera; "no dia" 1 hora antes do horário (ou às
-- 08:00 se o evento não tem horário). Horário de Brasília. Quem envia é a Edge Function
-- "lembretes", chamada pelo agendador (pg_cron) a cada 15 minutos.
-- As notificações vão para os aparelhos em push_inscricoes (iPhone com o app instalado na
-- tela de início); sem aparelho ativo, vão pelo Telegram se ele estiver vinculado.

-- ---------------------------------------------------------------- eventos
create table public.eventos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  titulo text not null check (length(btrim(titulo)) between 1 and 80),
  data date not null,
  hora time, -- null = sem horário
  observacao text check (observacao is null or length(observacao) <= 300),
  avisar_dia_antes boolean not null default true,
  avisar_no_dia boolean not null default true,
  -- Quando cada lembrete foi tratado (enviado ou pulado). Só a função mexe nisso.
  aviso_dia_antes_em timestamptz,
  aviso_no_dia_em timestamptz
);
create index eventos_user_data_idx on public.eventos (user_id, data);
create index eventos_pendentes_idx on public.eventos (data)
  where aviso_dia_antes_em is null or aviso_no_dia_em is null;

alter table public.eventos enable row level security;
create policy eventos_select on public.eventos for select to authenticated
  using ((select auth.uid()) = user_id);
create policy eventos_insert on public.eventos for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy eventos_update on public.eventos for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy eventos_delete on public.eventos for delete to authenticated
  using ((select auth.uid()) = user_id);
revoke all on public.eventos from anon;

-- Pelo app, os campos de controle dos lembretes não são editáveis: mudar data, hora ou os
-- avisos zera o controle (o lembrete volta a valer para a nova data).
create function public.eventos_controle_avisos()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') = 'service_role' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.aviso_dia_antes_em := null;
    new.aviso_no_dia_em := null;
  elsif (new.data, new.hora, new.avisar_dia_antes, new.avisar_no_dia)
        is distinct from (old.data, old.hora, old.avisar_dia_antes, old.avisar_no_dia) then
    new.aviso_dia_antes_em := null;
    new.aviso_no_dia_em := null;
    new.created_at := now(); -- conta como "marcado agora" para a regra de lembrete atrasado
  else
    new.aviso_dia_antes_em := old.aviso_dia_antes_em;
    new.aviso_no_dia_em := old.aviso_no_dia_em;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;
create trigger eventos_controle_avisos
  before insert or update on public.eventos
  for each row execute function public.eventos_controle_avisos();

-- ---------------------------------------------------------------- aparelhos (Web Push)
create table public.push_inscricoes (
  endpoint text primary key check (endpoint ~ '^https://' and length(endpoint) <= 1000),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  p256dh text not null check (length(p256dh) <= 200),
  auth text not null check (length(auth) <= 100),
  aparelho text check (aparelho is null or length(aparelho) <= 120)
);
create index push_inscricoes_user_idx on public.push_inscricoes (user_id);

alter table public.push_inscricoes enable row level security;
create policy push_inscricoes_select on public.push_inscricoes for select to authenticated
  using ((select auth.uid()) = user_id);
create policy push_inscricoes_delete on public.push_inscricoes for delete to authenticated
  using ((select auth.uid()) = user_id);
revoke all on public.push_inscricoes from anon;
revoke insert, update on public.push_inscricoes from authenticated;

-- Salva o aparelho atual (se ele estava em outra conta, passa para esta).
create function public.salvar_inscricao_push(p_endpoint text, p_p256dh text, p_auth text, p_aparelho text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Faça login.' using errcode = '28000';
  end if;
  insert into public.push_inscricoes (endpoint, user_id, p256dh, auth, aparelho)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth, left(p_aparelho, 120))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        aparelho = excluded.aparelho, created_at = now();
end;
$$;
revoke execute on function public.salvar_inscricao_push(text, text, text, text) from public, anon;
grant execute on function public.salvar_inscricao_push(text, text, text, text) to authenticated;

-- ---------------------------------------------------------------- agendador
-- Chama a função "lembretes" a cada 15 minutos. A chave é a publicável (a mesma que vai no
-- app, pública); a função só envia lembretes que já venceram, então chamar a mais não faz mal.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'lembretes-eventos',
  '*/15 * * * *',
  $cron$
  select net.http_post(
    url := 'https://hoziwzzrmnaktkijhaan.supabase.co/functions/v1/lembretes',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', 'sb_publishable_fB9Xjz6rWwBxSd6HxksA9w_2OL7dbSS',
      'Authorization', 'Bearer sb_publishable_fB9Xjz6rWwBxSd6HxksA9w_2OL7dbSS'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $cron$
);
