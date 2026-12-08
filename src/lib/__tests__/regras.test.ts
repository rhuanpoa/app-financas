/// <reference types="node" />
// Testes das regras calculadas no app. Rodar com `npm test` (node --test, sem dependências).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  dividirParcelas,
  limitesDoMes,
  parcelaDaVez,
  resumirMes,
  saldoPrevisto,
  sentido,
  serieDoSaldo,
} from '../regras.ts';

const BB = 'bb';
const NU = 'nu';

describe('dividirParcelas (regra 4)', () => {
  it('divide igual quando é exato', () => {
    assert.deepEqual(dividirParcelas(30000, 3), [10000, 10000, 10000]);
  });
  it('a diferença de centavos vai na última parcela', () => {
    assert.deepEqual(dividirParcelas(10000, 3), [3333, 3333, 3334]);
    assert.deepEqual(dividirParcelas(100, 7), [14, 14, 14, 14, 14, 14, 16]);
  });
  it('a soma das parcelas é sempre o total', () => {
    for (const [total, n] of [[1, 1], [99999, 12], [123457, 10], [5, 5]]) {
      const p = dividirParcelas(total, n);
      assert.equal(p.length, n);
      assert.equal(p.reduce((s, x) => s + x, 0), total);
      assert.ok(p.every((x) => Number.isInteger(x) && x >= 0));
    }
  });
});

describe('sentido', () => {
  it('receita entra e despesa sai', () => {
    assert.equal(sentido({ tipo: 'receita', conta_id: BB, conta_destino_id: null }, null), 'entrada');
    assert.equal(sentido({ tipo: 'despesa', conta_id: BB, conta_destino_id: null }, BB), 'saida');
  });
  it('transferência sai da origem e entra no destino', () => {
    const t = { tipo: 'transferencia' as const, conta_id: BB, conta_destino_id: NU };
    assert.equal(sentido(t, BB), 'saida');
    assert.equal(sentido(t, NU), 'entrada');
  });
});

describe('resumirMes (entrou × saiu, regra 6)', () => {
  const movs = [
    { tipo: 'receita' as const, valor_centavos: 500000, conta_id: BB, conta_destino_id: null },
    { tipo: 'despesa' as const, valor_centavos: 12000, conta_id: BB, conta_destino_id: null },
    { tipo: 'despesa' as const, valor_centavos: 3000, conta_id: NU, conta_destino_id: null },
    { tipo: 'transferencia' as const, valor_centavos: 100000, conta_id: BB, conta_destino_id: NU },
    // saída para investimento (regra 7): transferência sem conta de destino
    { tipo: 'transferencia' as const, valor_centavos: 50000, conta_id: BB, conta_destino_id: null },
  ];

  it('todas as contas: transferência entre contas próprias fica fora; investimento conta como saída', () => {
    assert.deepEqual(resumirMes(movs, null), { entrou: 500000, saiu: 12000 + 3000 + 50000 });
  });
  it('uma conta: transferências movem o saldo dela', () => {
    assert.deepEqual(resumirMes(movs, BB), { entrou: 500000, saiu: 12000 + 100000 + 50000 });
    assert.deepEqual(resumirMes(movs, NU), { entrou: 100000, saiu: 3000 });
  });
  it('mês sem movimento', () => {
    assert.deepEqual(resumirMes([], null), { entrou: 0, saiu: 0 });
  });
});

describe('serieDoSaldo (linha do saldo no Início)', () => {
  const hoje = '2026-12-05';
  it('volta do saldo atual, dia a dia, e começa no fim do mês anterior', () => {
    const serie = serieDoSaldo(
      80000,
      [BB, NU],
      [
        { tipo: 'receita', valor_centavos: 100000, conta_id: BB, conta_destino_id: null, data_pagamento: '2026-12-02' },
        { tipo: 'despesa', valor_centavos: 20000, conta_id: BB, conta_destino_id: null, data_pagamento: '2026-12-04' },
      ],
      hoje,
    );
    // índice 0 = 30/11, 1..5 = 01/12..05/12
    assert.deepEqual(serie, [0, 0, 100000, 100000, 80000, 80000]);
  });
  it('ignora previstos, datas futuras e transferência entre contas próprias', () => {
    const serie = serieDoSaldo(
      1000,
      [BB, NU],
      [
        { tipo: 'despesa', valor_centavos: 500, conta_id: BB, conta_destino_id: null, data_pagamento: null },
        { tipo: 'despesa', valor_centavos: 500, conta_id: BB, conta_destino_id: null, data_pagamento: '2026-12-20' },
        { tipo: 'transferencia', valor_centavos: 700, conta_id: BB, conta_destino_id: NU, data_pagamento: '2026-12-03' },
      ],
      hoje,
    );
    assert.deepEqual(serie, [1000, 1000, 1000, 1000, 1000, 1000]);
  });
  it('conta arquivada fica fora; transferência para ela é saída do total', () => {
    const serie = serieDoSaldo(
      300,
      [BB],
      [{ tipo: 'transferencia', valor_centavos: 700, conta_id: BB, conta_destino_id: NU, data_pagamento: '2026-12-01' }],
      '2026-12-01',
    );
    assert.deepEqual(serie, [1000, 300]);
  });
});

describe('parcelaDaVez (Agenda)', () => {
  const inicio = '2026-12-01';
  const fim = '2026-12-31';
  const p = (n: number, venc: string, pagoEm: string | null = null) => ({
    n,
    status: (pagoEm ? 'pago' : 'previsto') as 'pago' | 'previsto',
    data_vencimento: venc,
    data_pagamento: pagoEm,
  });

  it('mostra a parcela que vence no mês', () => {
    const r = parcelaDaVez([p(1, '2026-11-10', '2026-11-10'), p(2, '2026-12-10'), p(3, '2027-01-10')], inicio, fim);
    assert.equal(r?.parcela.n, 2);
    assert.equal(r?.adiantada, false);
  });
  it('parcela atrasada tem prioridade', () => {
    const r = parcelaDaVez([p(1, '2026-11-10'), p(2, '2026-12-10')], inicio, fim);
    assert.equal(r?.parcela.n, 1);
  });
  it('se a do mês já foi paga, mostra ela (para poder desfazer)', () => {
    const r = parcelaDaVez([p(1, '2026-12-10', '2026-12-08'), p(2, '2027-01-10')], inicio, fim);
    assert.equal(r?.parcela.n, 1);
    assert.equal(r?.adiantada, false);
  });
  it('pagamento adiantado feito neste mês continua aparecendo', () => {
    const r = parcelaDaVez(
      [p(1, '2026-11-10', '2026-11-10'), p(2, '2026-12-10', '2026-12-01'), p(3, '2027-01-10', '2026-12-05'), p(4, '2027-02-10')],
      inicio,
      fim,
    );
    assert.equal(r?.parcela.n, 2);
  });
  it('nada no mês: oferece a próxima para pagar adiantado', () => {
    const r = parcelaDaVez([p(1, '2026-11-10', '2026-11-10'), p(2, '2027-01-10')], inicio, fim);
    assert.equal(r?.parcela.n, 2);
    assert.equal(r?.adiantada, true);
  });
  it('compra quitada antes deste mês some', () => {
    assert.equal(parcelaDaVez([p(1, '2026-10-10', '2026-10-10'), p(2, '2026-11-10', '2026-11-10')], inicio, fim), null);
  });
});

describe('limitesDoMes', () => {
  it('primeiro e último dia, inclusive fevereiro bissexto', () => {
    assert.deepEqual(limitesDoMes(new Date(2026, 11, 8)), { inicio: '2026-12-01', fim: '2026-12-31' });
    assert.deepEqual(limitesDoMes(new Date(2028, 1, 15)), { inicio: '2028-02-01', fim: '2028-02-29' });
    assert.deepEqual(limitesDoMes(new Date(2027, 1, 1)), { inicio: '2027-02-01', fim: '2027-02-28' });
  });
});

describe('saldoPrevisto (Início: saldo atual + a receber − a pagar)', () => {
  it('soma o que falta entrar e tira o que falta pagar', () => {
    const r = saldoPrevisto(100000, [BB, NU], [
      { tipo: 'receita', valor_centavos: 500000, conta_id: BB, conta_destino_id: null },
      { tipo: 'despesa', valor_centavos: 120000, conta_id: BB, conta_destino_id: null },
      { tipo: 'despesa', valor_centavos: 30000, conta_id: NU, conta_destino_id: null },
    ]);
    assert.deepEqual(r, { aReceber: 500000, aPagar: 150000, saldo: 450000 });
  });
  it('transferência entre contas próprias não muda; aplicação em investimento é saída', () => {
    const r = saldoPrevisto(1000, [BB, NU], [
      { tipo: 'transferencia', valor_centavos: 700, conta_id: BB, conta_destino_id: NU },
      { tipo: 'transferencia', valor_centavos: 200, conta_id: BB, conta_destino_id: null },
    ]);
    assert.deepEqual(r, { aReceber: 0, aPagar: 200, saldo: 800 });
  });
  it('sem nada pendente, o previsto é o saldo atual', () => {
    assert.deepEqual(saldoPrevisto(-5000, [BB], []), { aReceber: 0, aPagar: 0, saldo: -5000 });
  });
});
