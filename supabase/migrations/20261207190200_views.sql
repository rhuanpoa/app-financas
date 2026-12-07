-- Views de leitura. security_invoker = true: rodam com as permissões de quem consulta,
-- então o RLS das tabelas continua valendo (cada usuário só vê os próprios números).

-- Regra 1: saldo = saldo inicial + receitas pagas − despesas pagas ± transferências pagas.
-- Saída para investimento (transferência sem conta destino) só tira da conta de origem.
create view public.saldos_contas
with (security_invoker = true) as
select
  c.id as conta_id,
  c.user_id,
  c.nome,
  c.tipo,
  c.cor,
  c.icone,
  c.arquivada,
  c.saldo_inicial_centavos,
  (c.saldo_inicial_centavos + coalesce(m.movimento, 0))::bigint as saldo_centavos
from public.contas c
left join lateral (
  select sum(delta) as movimento
  from (
    select case when l.tipo = 'receita' then l.valor_centavos else -l.valor_centavos end as delta
    from public.lancamentos l
    where l.conta_id = c.id and l.status = 'pago'
    union all
    select l.valor_centavos
    from public.lancamentos l
    where l.conta_destino_id = c.id and l.status = 'pago'
  ) d
) m on true;

-- Mês de referência de um lançamento: o mês em que foi pago; se ainda está previsto,
-- o mês do vencimento. Assim, pagar adiantado tira o valor do previsto do mês do vencimento
-- e conta como "já saiu" no mês em que foi pago (regra 2).
--
-- Regra 3 (previsão do mês): transferências ficam de fora (regra 6).
create view public.resumo_mes
with (security_invoker = true) as
select
  l.user_id,
  date_trunc('month', coalesce(l.data_pagamento, l.data_vencimento))::date as mes,
  coalesce(sum(l.valor_centavos) filter (where l.tipo = 'receita'), 0)::bigint as entrada_prevista_centavos,
  coalesce(sum(l.valor_centavos) filter (where l.tipo = 'receita' and l.status = 'pago'), 0)::bigint as entrada_paga_centavos,
  coalesce(sum(l.valor_centavos) filter (where l.tipo = 'despesa'), 0)::bigint as gasto_previsto_centavos,
  coalesce(sum(l.valor_centavos) filter (where l.tipo = 'despesa' and l.status = 'pago'), 0)::bigint as gasto_pago_centavos,
  (
    coalesce(sum(l.valor_centavos) filter (where l.tipo = 'receita'), 0)
    - coalesce(sum(l.valor_centavos) filter (where l.tipo = 'despesa'), 0)
  )::bigint as saldo_previsto_centavos
from public.lancamentos l
where l.tipo <> 'transferencia'
group by l.user_id, date_trunc('month', coalesce(l.data_pagamento, l.data_vencimento));

-- Regra 8: orçamento da categoria. % usado = pago_centavos ÷ orcamento_mensal_centavos.
create view public.gastos_categoria_mes
with (security_invoker = true) as
select
  l.user_id,
  l.categoria_id,
  date_trunc('month', coalesce(l.data_pagamento, l.data_vencimento))::date as mes,
  coalesce(sum(l.valor_centavos) filter (where l.status = 'pago'), 0)::bigint as pago_centavos,
  sum(l.valor_centavos)::bigint as previsto_centavos,
  count(*)::int as quantidade
from public.lancamentos l
where l.tipo <> 'transferencia' and l.categoria_id is not null
group by l.user_id, l.categoria_id, date_trunc('month', coalesce(l.data_pagamento, l.data_vencimento));

revoke all on public.saldos_contas, public.resumo_mes, public.gastos_categoria_mes from anon;
