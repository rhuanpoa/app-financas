-- Testes das regras de negócio que ficam no banco (CLAUDE.md → Regras de negócio).
--
-- Tudo roda numa transação desfeita no fim (rollback): nada fica gravado. Dois usuários de
-- teste são criados e somem junto; os dados reais não são lidos nem alterados.
--
-- Como rodar (precisa de acesso de administrador ao banco):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/regras.sql
-- ou colar no SQL Editor do Supabase. Sucesso: a última linha é "OK". Falha: erro com o nome
-- da regra que quebrou.
begin;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-00000000000a', 'teste-a@exemplo.invalid', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-00000000000b', 'teste-b@exemplo.invalid', 'authenticated', 'authenticated');

-- ===================================================================== usuário A
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
set local role authenticated;

do $$
declare
  h date := public.hoje_br();
  m date := date_trunc('month', public.hoje_br())::date;
  futuro date := public.hoje_br() + 40; -- sempre num mês seguinte
  bb uuid;
  nu uuid;
  cat_desp uuid;
  cat_rec uuid;
  id_prevista uuid;
  r record;
  n int;
  v bigint;
  inv uuid;
  saldo_antes bigint;
  rec uuid;
  datas date[];
  texto text;

begin
  -- -------------------------------------------------------------- cadastro
  select count(*) into n from public.categorias;
  assert n > 0, 'cadastro: novo usuário deveria ganhar as categorias padrão';
  select id into cat_desp from public.categorias where tipo = 'despesa' order by nome limit 1;
  select id into cat_rec from public.categorias where tipo = 'receita' order by nome limit 1;

  insert into public.contas (nome, tipo, saldo_inicial_centavos) values ('BB teste', 'corrente', 100000) returning id into bb;
  insert into public.contas (nome, tipo) values ('Nu teste', 'digital') returning id into nu;
  perform set_config('teste.conta_a', bb::text, true);

  -- -------------------------------------------------------------- regra 1: saldo
  perform public.criar_lancamento(p_tipo => 'receita', p_descricao => 'Salário', p_valor_centavos => 500000,
    p_data => h, p_conta_id => bb, p_categoria_id => cat_rec);
  perform public.criar_lancamento(p_tipo => 'despesa', p_descricao => 'Mercado', p_valor_centavos => 20000,
    p_data => h, p_conta_id => bb, p_categoria_id => cat_desp);
  select (public.criar_lancamento(p_tipo => 'despesa', p_descricao => 'Conta futura', p_valor_centavos => 30000,
    p_data => futuro, p_conta_id => bb, p_categoria_id => cat_desp))->>'id' into id_prevista;
  perform public.criar_lancamento(p_tipo => 'transferencia', p_descricao => 'Para o Nu', p_valor_centavos => 10000,
    p_data => h, p_conta_id => bb, p_conta_destino_id => nu);

  select saldo_centavos into v from public.saldos_contas where conta_id = bb;
  assert v = 100000 + 500000 - 20000 - 10000,
    format('regra 1: saldo BB = inicial + receitas pagas − despesas pagas − transferência; veio %s', v);
  select saldo_centavos into v from public.saldos_contas where conta_id = nu;
  assert v = 10000, format('regra 1: transferência deveria entrar no Nu; veio %s', v);

  -- -------------------------------------------------------------- regra 2: previsto × realizado
  select status into r from public.lancamentos where id = id_prevista;
  assert r.status = 'previsto', 'regra 2: lançamento futuro deveria nascer previsto';
  select status into r from public.lancamentos where descricao = 'Mercado';
  assert r.status = 'pago', 'regra 2: lançamento de hoje deveria nascer pago';

  -- contas a pagar/receber de hoje ainda não quitadas (previstas no mês atual)
  insert into public.lancamentos (tipo, descricao, valor_centavos, data_vencimento, status, conta_id, categoria_id)
  values ('receita', 'Freela a receber', 100000, h, 'previsto', bb, cat_rec),
         ('despesa', 'Boleto a pagar', 50000, h, 'previsto', bb, cat_desp);

  -- pagar adiantado: sai do previsto do mês futuro e entra no realizado deste mês
  update public.lancamentos set status = 'pago', data_pagamento = h where id = id_prevista;
  select saldo_centavos into v from public.saldos_contas where conta_id = bb;
  assert v = 570000 - 30000, format('regra 2: pago adiantado deveria sair do saldo; veio %s', v);
  select count(*) into n from public.resumo_mes where mes = date_trunc('month', futuro)::date;
  assert n = 0, 'regra 2: pago adiantado deveria sair da previsão do mês do vencimento';

  -- -------------------------------------------------------------- regra 3: previsão do mês
  select * into r from public.resumo_mes where mes = m;
  assert r.entrada_prevista_centavos = 600000, format('regra 3: entrada prevista = pagas + previstas; veio %s', r.entrada_prevista_centavos);
  assert r.entrada_paga_centavos = 500000, format('regra 3: já entrou; veio %s', r.entrada_paga_centavos);
  assert r.gasto_previsto_centavos = 20000 + 30000 + 50000, format('regra 3: gasto previsto; veio %s', r.gasto_previsto_centavos);
  assert r.gasto_pago_centavos = 20000 + 30000, format('regra 3: já saiu; veio %s', r.gasto_pago_centavos);
  assert r.saldo_previsto_centavos = 600000 - 100000, format('regra 3: saldo previsto; veio %s', r.saldo_previsto_centavos);

  -- -------------------------------------------------------------- regra 4: parcelamento
  perform public.criar_lancamento(p_tipo => 'despesa', p_descricao => 'Geladeira', p_valor_centavos => 10000,
    p_data => make_date(extract(year from h)::int + 1, 1, 31), p_conta_id => bb, p_categoria_id => cat_desp,
    p_num_parcelas => 3);
  select count(*) as qtd,
         string_agg(valor_centavos::text, ',' order by parcela_numero) as valores,
         string_agg(to_char(data_vencimento, 'MM-DD'), ',' order by parcela_numero) as datas,
         string_agg(parcela_numero::text, ',' order by parcela_numero) as numeros,
         bool_and(status = 'previsto') as previstas
    into r
    from public.lancamentos l join public.parcelamentos p on p.id = l.parcelamento_id
   where p.descricao = 'Geladeira';
  assert r.qtd = 3, format('regra 4: 3 parcelas; vieram %s', r.qtd);
  assert r.valores = '3333,3333,3334', format('regra 4: diferença de centavos na última; veio %s', r.valores);
  assert r.datas in ('01-31,02-28,03-31', '01-31,02-29,03-31'),
    format('regra 4: dia 31 cai no último dia dos meses curtos; veio %s', r.datas);
  assert r.numeros = '1,2,3', 'regra 4: parcela_numero de 1 a N';
  assert r.previstas, 'regra 4: parcelas futuras nascem previstas';
  select valor_total_centavos, num_parcelas into r from public.parcelamentos where descricao = 'Geladeira';
  assert r.valor_total_centavos = 10000 and r.num_parcelas = 3, 'regra 4: cabeçalho do parcelamento';

  begin
    perform public.criar_lancamento(p_tipo => 'receita', p_descricao => 'x', p_valor_centavos => 100,
      p_data => h, p_conta_id => bb, p_num_parcelas => 2);
    raise exception 'FALHOU: regra 4: receita não pode ser parcelada';
  exception when others then
    if sqlerrm like 'FALHOU:%' then raise; end if;
  end;

  -- -------------------------------------------------------------- regra 5: recorrência
  perform public.criar_lancamento(p_tipo => 'despesa', p_descricao => 'Curso 6x', p_valor_centavos => 15000,
    p_data => h, p_conta_id => bb, p_categoria_id => cat_desp, p_repetir => 'periodo', p_meses => 6);
  select count(*) as qtd, count(*) filter (where status = 'pago') as pagas, max(data_vencimento) as ultima
    into r from public.lancamentos where descricao = 'Curso 6x';
  assert r.qtd = 6, format('regra 5: "por período" gera exatamente N meses; vieram %s', r.qtd);
  assert r.pagas = 1, 'regra 5: só a ocorrência de hoje nasce paga';
  assert r.ultima = public.data_no_mes(h, 5, extract(day from h)::int), 'regra 5: última ocorrência no 6º mês';
  select data_fim into r from public.recorrencias where descricao = 'Curso 6x';
  assert r.data_fim is not null, 'regra 5: "por período" tem data de fim';

  perform public.criar_lancamento(p_tipo => 'despesa', p_descricao => 'Aluguel', p_valor_centavos => 150000,
    p_data => h, p_conta_id => bb, p_categoria_id => cat_desp, p_repetir => 'mensal');
  select count(*) into n from public.lancamentos where descricao = 'Aluguel';
  assert n = 12, format('regra 5: "todo mês" gera 12 meses à frente; vieram %s', n);
  select data_fim into r from public.recorrencias where descricao = 'Aluguel';
  assert r.data_fim is null, 'regra 5: "todo mês" não tem fim';
  n := public.estender_recorrencias();
  assert n = 0, format('regra 5: estender de novo não pode duplicar; criou %s', n);
  select count(*) into n from (
    select data_vencimento from public.lancamentos where descricao = 'Aluguel' group by 1 having count(*) > 1) d;
  assert n = 0, 'regra 5: no máximo uma ocorrência por mês';

  -- editar / encerrar: só os futuros ainda previstos mudam
  select id into rec from public.recorrencias where descricao = 'Aluguel';
  perform set_config('teste.recorrencia_a', rec::text, true);
  select array_agg(data_vencimento order by data_vencimento) into datas
    from public.lancamentos where recorrencia_id = rec;
  n := public.editar_recorrencia(rec, datas[3], 'Aluguel novo', 160000, bb, cat_desp);
  assert n = 10, format('regra 5: editar a partir da 3ª deveria mudar 10 previstas; mudou %s', n);
  select string_agg(valor_centavos::text, ',' order by data_vencimento) into texto
    from public.lancamentos where recorrencia_id = rec and data_vencimento <= datas[3];
  assert texto = '150000,150000,160000', format('regra 5: as anteriores (e a paga) não mudam; veio %s', texto);
  select valor_centavos into v from public.recorrencias where id = rec;
  assert v = 160000, 'regra 5: a recorrência guarda o valor novo para as próximas';

  n := public.encerrar_recorrencia(rec, datas[6]);
  assert n = 6, format('regra 5: encerrar depois da 6ª deveria apagar 6; apagou %s', n);
  select count(*) into n from public.lancamentos where recorrencia_id = rec;
  assert n = 6, 'regra 5: ficam as 6 primeiras';
  select data_fim into r from public.recorrencias where id = rec;
  assert r.data_fim = datas[6], 'regra 5: data de fim = última que ficou';
  n := public.estender_recorrencias();
  assert n = 0, 'regra 5: recorrência encerrada não gera mais nada';

  -- encerrar apagando a de hoje: a paga fica, então a recorrência continua existindo
  select id into rec from public.recorrencias where descricao = 'Curso 6x';
  n := public.encerrar_recorrencia(rec, h - 1);
  assert n = 5, format('regra 5: as 5 previstas do curso deveriam sair; saíram %s', n);
  select count(*) into n from public.lancamentos where recorrencia_id = rec and status = 'pago';
  assert n = 1, 'regra 5: encerrar nunca apaga o que já foi pago';

  -- encerrar desde a primeira, sem nada pago: a recorrência some
  perform public.criar_lancamento(p_tipo => 'despesa', p_descricao => 'Academia', p_valor_centavos => 9900,
    p_data => futuro, p_conta_id => bb, p_categoria_id => cat_desp, p_repetir => 'mensal');
  select id into rec from public.recorrencias where descricao = 'Academia';
  perform public.encerrar_recorrencia(rec, futuro - 1);
  select count(*) into n from public.recorrencias where id = rec;
  assert n = 0, 'regra 5: sem nenhum lançamento, a recorrência é apagada';

  begin
    perform public.criar_lancamento(p_tipo => 'despesa', p_descricao => 'x', p_valor_centavos => 100,
      p_data => h, p_conta_id => bb, p_repetir => 'periodo', p_meses => 1);
    raise exception 'FALHOU: regra 5: período de 1 mês deveria ser recusado (mínimo 2)';
  exception when others then
    if sqlerrm like 'FALHOU:%' then raise; end if;
  end;

  -- -------------------------------------------------------------- regra 6: transferência
  -- a transferência de R$ 100 não aparece na previsão (conferido na regra 3) nem nas categorias:
  select coalesce(sum(g.previsto_centavos), 0) into v
    from public.gastos_categoria_mes g join public.categorias c on c.id = g.categoria_id
   where g.mes = m and c.tipo = 'despesa';
  select gasto_previsto_centavos into n from public.resumo_mes where mes = m;
  assert v = n, format('regra 6: gastos por categoria (%s) deveriam bater com o gasto do mês (%s)', v, n);
  begin
    perform public.criar_lancamento(p_tipo => 'transferencia', p_descricao => 'x', p_valor_centavos => 100,
      p_data => h, p_conta_id => bb, p_conta_destino_id => bb);
    raise exception 'FALHOU: regra 6: transferência para a mesma conta deveria ser recusada';
  exception when others then
    if sqlerrm like 'FALHOU:%' then raise; end if;
  end;
  begin
    perform public.criar_lancamento(p_tipo => 'transferencia', p_descricao => 'x', p_valor_centavos => 100,
      p_data => h, p_conta_id => bb, p_conta_destino_id => nu, p_num_parcelas => 2);
    raise exception 'FALHOU: regra 6: transferência não pode ser parcelada';
  exception when others then
    if sqlerrm like 'FALHOU:%' then raise; end if;
  end;

  -- -------------------------------------------------------------- regra 7: investimento
  select saldo_centavos into saldo_antes from public.saldos_contas where conta_id = bb;
  select * into r from public.resumo_mes where mes = m;
  inv := public.criar_investimento('CDB teste', 'renda_fixa', 200000, h, bb, 'Banco');
  select saldo_centavos into v from public.saldos_contas where conta_id = bb;
  assert v = saldo_antes - 200000, format('regra 7: aplicação deveria sair da conta; saldo %s', v);
  select valor_atual_centavos into v from public.investimentos where id = inv;
  assert v = 200000, 'regra 7: valor atual começa igual ao aplicado';
  select gasto_previsto_centavos into v from public.resumo_mes where mes = m;
  assert v = r.gasto_previsto_centavos, 'regra 7: aplicação não é gasto (é transferência)';
  delete from public.investimentos where id = inv;
  select saldo_centavos into v from public.saldos_contas where conta_id = bb;
  assert v = saldo_antes, 'regra 7: excluir o investimento devolve o valor à conta';

  -- -------------------------------------------------------------- regra 8: orçamento da categoria
  update public.categorias set orcamento_mensal_centavos = 100000 where id = cat_desp;
  select * into r from public.gastos_categoria_mes g where g.mes = m and g.categoria_id = cat_desp;
  -- pagos no mês: Mercado 200 + Conta futura (paga adiantada) 300 + Curso 150 + Aluguel 1.500
  assert r.pago_centavos = 20000 + 30000 + 15000 + 150000, format('regra 8: gasto pago na categoria; veio %s', r.pago_centavos);
  assert r.previsto_centavos = r.pago_centavos + 50000, format('regra 8: previsto inclui o boleto pendente; veio %s', r.previsto_centavos);

  begin
    perform public.criar_lancamento(p_tipo => 'despesa', p_descricao => 'x', p_valor_centavos => 100,
      p_data => h, p_conta_id => bb, p_categoria_id => cat_rec);
    raise exception 'FALHOU: despesa com categoria de receita deveria ser recusada';
  exception when others then
    if sqlerrm like 'FALHOU:%' then raise; end if;
  end;

  -- -------------------------------------------------------------- validações
  begin
    perform public.criar_lancamento(p_tipo => 'despesa', p_descricao => 'x', p_valor_centavos => 0,
      p_data => h, p_conta_id => bb);
    raise exception 'FALHOU: valor zero deveria ser recusado';
  exception when others then
    if sqlerrm like 'FALHOU:%' then raise; end if;
  end;
end;
$$;

-- ===================================================================== usuário B (RLS)
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
set local role authenticated;

do $$
declare
  n int;
  conta_a uuid := current_setting('teste.conta_a')::uuid;
begin
  select count(*) into n from public.contas;
  assert n = 0, 'RLS: B não pode ver as contas de A';
  select count(*) into n from public.lancamentos;
  assert n = 0, 'RLS: B não pode ver os lançamentos de A';
  select count(*) into n from public.categorias where user_id <> auth.uid();
  assert n = 0, 'RLS: B não pode ver as categorias de A';
  select count(*) into n from public.saldos_contas;
  assert n = 0, 'RLS: a view de saldos não pode vazar dados de A';
  select count(*) into n from public.resumo_mes;
  assert n = 0, 'RLS: a view de resumo do mês não pode vazar dados de A';
  select count(*) into n from public.recorrencias;
  assert n = 0, 'RLS: B não pode ver as recorrências de A';
  select count(*) into n from public.parcelamentos;
  assert n = 0, 'RLS: B não pode ver os parcelamentos de A';

  begin
    perform public.criar_lancamento(p_tipo => 'despesa', p_descricao => 'invasão', p_valor_centavos => 100,
      p_data => public.hoje_br(), p_conta_id => conta_a);
    raise exception 'FALHOU: RLS: B não pode lançar na conta de A';
  exception when others then
    if sqlerrm like 'FALHOU:%' then raise; end if;
  end;
  begin
    perform public.editar_recorrencia(current_setting('teste.recorrencia_a')::uuid, public.hoje_br(), 'invasão', 1, conta_a);
    raise exception 'FALHOU: RLS: B não pode editar a recorrência de A';
  exception when others then
    if sqlerrm like 'FALHOU:%' then raise; end if;
  end;
  update public.contas set nome = 'invadida' where id = conta_a;
  get diagnostics n = row_count;
  assert n = 0, 'RLS: B não pode alterar a conta de A';
end;
$$;

select 'OK' as resultado;
rollback;
