-- Row Level Security: cada usuário só lê e escreve as próprias linhas.
-- Políticas só para `authenticated`; o papel `anon` não enxerga nada.
-- `(select auth.uid())` é avaliado uma vez por consulta (recomendação de performance do Supabase).

do $$
declare
  t text;
begin
  foreach t in array array['contas', 'categorias', 'recorrencias', 'parcelamentos', 'investimentos', 'lancamentos']
  loop
    execute format('alter table public.%I enable row level security', t);

    execute format(
      'create policy %I on public.%I for select to authenticated using ((select auth.uid()) = user_id)',
      t || '_select', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)',
      t || '_insert', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)',
      t || '_update', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using ((select auth.uid()) = user_id)',
      t || '_delete', t);

    execute format('revoke all on public.%I from anon', t);
  end loop;
end;
$$;
