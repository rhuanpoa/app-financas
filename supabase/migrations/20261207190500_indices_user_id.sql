-- Índices em user_id (filtro do RLS e FK para auth.users) que faltavam.
create index recorrencias_user_idx on public.recorrencias (user_id);
create index parcelamentos_user_idx on public.parcelamentos (user_id);
create index investimentos_user_idx on public.investimentos (user_id);
