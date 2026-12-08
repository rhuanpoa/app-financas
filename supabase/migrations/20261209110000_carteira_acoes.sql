-- Carteira de ações, FIIs e cripto (como no app-investimento): cada compra e venda com
-- quantidade, preço unitário e taxas; preço médio e rendimento são calculados no app a
-- partir das operações e da cotação. Renda fixa e afins continuam na tabela investimentos.
--
-- Regra 7: comprar com uma conta escolhida gera a saída dela (transferência para
-- investimentos); vender gera a entrada (receita ligada à operação). Excluir a operação
-- apaga o lançamento junto. Esses lançamentos não entram na previsão nem nas categorias.

-- ---------------------------------------------------------------- cotações (cache)
-- Escrita só pela Edge Function "cotacoes" (chave de serviço). Usuários logados só leem.
create table public.cotacoes (
  ticker text primary key,
  tipo text not null check (tipo in ('acao', 'fii', 'cripto')),
  nome text,
  preco numeric(20, 6) not null check (preco >= 0),
  variacao_dia numeric(12, 4) not null default 0,
  historico jsonb not null default '[]'::jsonb, -- [["aaaa-mm-dd", fechamento], ...] até 1 ano
  atualizado_em timestamptz not null default now()
);
alter table public.cotacoes enable row level security;
create policy cotacoes_select on public.cotacoes for select to authenticated using (true);
revoke all on public.cotacoes from anon;
revoke insert, update, delete on public.cotacoes from authenticated;

-- ---------------------------------------------------------------- operações
create type public.lado_operacao as enum ('compra', 'venda');

create table public.operacoes_investimento (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  ticker text not null check (ticker ~ '^[A-Z0-9]{1,12}$'),
  tipo_ativo text not null check (tipo_ativo in ('acao', 'fii', 'cripto')),
  nome text check (nome is null or length(nome) <= 120),
  lado public.lado_operacao not null,
  quantidade numeric(24, 8) not null check (quantidade > 0),
  preco_unitario_centavos bigint not null check (preco_unitario_centavos > 0),
  taxas_centavos bigint not null default 0 check (taxas_centavos >= 0),
  data date not null,
  conta_id uuid,
  unique (id, user_id),
  foreign key (conta_id, user_id) references public.contas (id, user_id) on delete restrict
);
create index operacoes_investimento_user_idx on public.operacoes_investimento (user_id, ticker, data);
create index operacoes_investimento_conta_idx on public.operacoes_investimento (conta_id, user_id);

alter table public.operacoes_investimento enable row level security;
create policy operacoes_investimento_select on public.operacoes_investimento
  for select to authenticated using ((select auth.uid()) = user_id);
create policy operacoes_investimento_insert on public.operacoes_investimento
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy operacoes_investimento_update on public.operacoes_investimento
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy operacoes_investimento_delete on public.operacoes_investimento
  for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.operacoes_investimento from anon;

-- ---------------------------------------------------------------- lançamento ligado à operação
alter table public.lancamentos add column operacao_id uuid;
alter table public.lancamentos
  add constraint lancamentos_operacao_id_user_id_fkey
  foreign key (operacao_id, user_id) references public.operacoes_investimento (id, user_id) on delete cascade;
create index lancamentos_operacao_idx on public.lancamentos (operacao_id, user_id) where operacao_id is not null;

-- Transferência sem conta de destino: vai para um investimento OU para uma operação.
alter table public.lancamentos drop constraint lancamentos_transferencia;
alter table public.lancamentos add constraint lancamentos_transferencia check (
  tipo <> 'transferencia' or (
    categoria_id is null and (
      (conta_destino_id is not null and conta_destino_id <> conta_id
        and investimento_id is null and operacao_id is null)
      or (conta_destino_id is null and num_nonnulls(investimento_id, operacao_id) = 1)
    )
  )
);
-- Despesa nunca vem de operação (compra é transferência); receita só da venda.
alter table public.lancamentos add constraint lancamentos_operacao_tipo check (
  operacao_id is null or tipo in ('transferencia', 'receita')
);

-- Previsão do mês e gastos por categoria: compra/venda de ativos não é gasto nem renda.
create or replace view public.resumo_mes with (security_invoker = true) as
select
  user_id,
  date_trunc('month', coalesce(data_pagamento, data_vencimento)::timestamptz)::date as mes,
  coalesce(sum(valor_centavos) filter (where tipo = 'receita'), 0)::bigint as entrada_prevista_centavos,
  coalesce(sum(valor_centavos) filter (where tipo = 'receita' and status = 'pago'), 0)::bigint as entrada_paga_centavos,
  coalesce(sum(valor_centavos) filter (where tipo = 'despesa'), 0)::bigint as gasto_previsto_centavos,
  coalesce(sum(valor_centavos) filter (where tipo = 'despesa' and status = 'pago'), 0)::bigint as gasto_pago_centavos,
  (coalesce(sum(valor_centavos) filter (where tipo = 'receita'), 0)
    - coalesce(sum(valor_centavos) filter (where tipo = 'despesa'), 0))::bigint as saldo_previsto_centavos
from public.lancamentos l
where tipo <> 'transferencia' and operacao_id is null
group by user_id, date_trunc('month', coalesce(data_pagamento, data_vencimento)::timestamptz);

create or replace view public.gastos_categoria_mes with (security_invoker = true) as
select
  user_id,
  categoria_id,
  date_trunc('month', coalesce(data_pagamento, data_vencimento)::timestamptz)::date as mes,
  coalesce(sum(valor_centavos) filter (where status = 'pago'), 0)::bigint as pago_centavos,
  sum(valor_centavos)::bigint as previsto_centavos,
  count(*)::integer as quantidade
from public.lancamentos l
where tipo <> 'transferencia' and categoria_id is not null and operacao_id is null
group by user_id, categoria_id, date_trunc('month', coalesce(data_pagamento, data_vencimento)::timestamptz);

-- ---------------------------------------------------------------- registrar operação
-- Grava a compra/venda e, se a conta foi escolhida, o lançamento na conta:
--   compra → saída de (quantidade × preço + taxas);  venda → entrada de (quantidade × preço − taxas).
-- Venda não pode passar da quantidade que a pessoa tem na data.
create function public.registrar_operacao(
  p_ticker text,
  p_tipo_ativo text,
  p_nome text,
  p_lado public.lado_operacao,
  p_quantidade numeric,
  p_preco_unitario_centavos bigint,
  p_taxas_centavos bigint,
  p_data date,
  p_conta_id uuid default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ticker text := upper(btrim(coalesce(p_ticker, '')));
  v_taxas bigint := coalesce(p_taxas_centavos, 0);
  v_bruto bigint;
  v_valor bigint;
  v_tem numeric;
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Sessão expirada. Entre novamente.';
  end if;
  if v_ticker = '' then
    raise exception 'Escolha o ativo.' using errcode = 'check_violation';
  end if;
  if p_quantidade is null or p_quantidade <= 0 then
    raise exception 'Informe uma quantidade maior que zero.' using errcode = 'check_violation';
  end if;
  if p_preco_unitario_centavos is null or p_preco_unitario_centavos <= 0 then
    raise exception 'Informe o preço unitário.' using errcode = 'check_violation';
  end if;
  if v_taxas < 0 then
    raise exception 'Taxas não podem ser negativas.' using errcode = 'check_violation';
  end if;
  if p_data is null or p_data > public.hoje_br() then
    raise exception 'A data da operação não pode ser no futuro.' using errcode = 'check_violation';
  end if;

  if p_lado = 'venda' then
    select coalesce(sum(case when lado = 'compra' then quantidade else -quantidade end), 0)
      into v_tem
      from public.operacoes_investimento
     where ticker = v_ticker and data <= p_data;
    if p_quantidade > v_tem then
      raise exception 'Você tem % de % nessa data; não dá para vender %.',
        trim(to_char(v_tem, 'FM999999999990.########')), v_ticker,
        trim(to_char(p_quantidade, 'FM999999999990.########'))
        using errcode = 'check_violation';
    end if;
  end if;

  insert into public.operacoes_investimento (
    ticker, tipo_ativo, nome, lado, quantidade, preco_unitario_centavos, taxas_centavos, data, conta_id
  ) values (
    v_ticker, p_tipo_ativo, nullif(btrim(coalesce(p_nome, '')), ''), p_lado, p_quantidade,
    p_preco_unitario_centavos, v_taxas, p_data, p_conta_id
  ) returning id into v_id;

  if p_conta_id is not null then
    v_bruto := round(p_quantidade * p_preco_unitario_centavos)::bigint;
    if p_lado = 'compra' then
      v_valor := v_bruto + v_taxas;
      insert into public.lancamentos (
        tipo, descricao, valor_centavos, data_vencimento, data_pagamento, status, conta_id, operacao_id
      ) values (
        'transferencia', 'Compra: ' || v_ticker, v_valor, p_data, p_data, 'pago', p_conta_id, v_id
      );
    else
      v_valor := v_bruto - v_taxas;
      if v_valor > 0 then
        insert into public.lancamentos (
          tipo, descricao, valor_centavos, data_vencimento, data_pagamento, status, conta_id, operacao_id
        ) values (
          'receita', 'Venda: ' || v_ticker, v_valor, p_data, p_data, 'pago', p_conta_id, v_id
        );
      end if;
    end if;
  end if;

  return v_id;
end;
$$;

revoke all on function public.registrar_operacao(
  text, text, text, public.lado_operacao, numeric, bigint, bigint, date, uuid
) from public, anon;
grant execute on function public.registrar_operacao(
  text, text, text, public.lado_operacao, numeric, bigint, bigint, date, uuid
) to authenticated;
