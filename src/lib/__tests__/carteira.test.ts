/// <reference types="node" />
// Testes dos cálculos da carteira de ações/FIIs/cripto. Rodar com `npm test`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  alocacao,
  ativos,
  evolucao,
  novoPrecoMedio,
  parseQuantidade,
  posicoes,
  totais,
  type Cotacao,
  type Operacao,
} from '../carteira.ts';

const op = (
  ticker: string,
  lado: 'compra' | 'venda',
  quantidade: number,
  preco: number,
  data: string,
  taxas = 0,
  tipo = 'acao',
): Operacao => ({
  ticker,
  tipo_ativo: tipo,
  nome: null,
  lado,
  quantidade,
  preco_unitario_centavos: preco,
  taxas_centavos: taxas,
  data,
});

const cot = (ticker: string, preco: number, historico: [string, number][] = []): Cotacao => ({
  ticker,
  nome: ticker,
  preco,
  variacao_dia: 0,
  historico,
});

describe('posicoes (preço médio)', () => {
  it('média ponderada com as taxas no custo', () => {
    const [p] = posicoes([op('PETR4', 'compra', 100, 3000, '2026-01-10', 500), op('PETR4', 'compra', 100, 4000, '2026-02-10')]);
    assert.equal(p.quantidade, 200);
    assert.equal(p.precoMedio, (100 * 3000 + 500 + 100 * 4000) / 200); // 3502,50
  });
  it('venda reduz a quantidade e não muda o preço médio', () => {
    const [p] = posicoes([op('VALE3', 'compra', 10, 6000, '2026-01-10'), op('VALE3', 'venda', 4, 9000, '2026-03-01')]);
    assert.equal(p.quantidade, 6);
    assert.equal(p.precoMedio, 6000);
  });
  it('vendeu tudo: sai da carteira; comprar de novo recomeça o preço médio', () => {
    assert.equal(posicoes([op('X', 'compra', 5, 100, '2026-01-01'), op('X', 'venda', 5, 200, '2026-01-02')]).length, 0);
    const [p] = posicoes([
      op('X', 'compra', 5, 100, '2026-01-01'),
      op('X', 'venda', 5, 200, '2026-01-02'),
      op('X', 'compra', 2, 300, '2026-01-03'),
    ]);
    assert.equal(p.precoMedio, 300);
  });
  it('ordem pela data, não pela ordem de cadastro', () => {
    const [p] = posicoes([op('X', 'venda', 5, 200, '2026-02-01'), op('X', 'compra', 10, 100, '2026-01-01')]);
    assert.equal(p.quantidade, 5);
    assert.equal(p.precoMedio, 100);
  });
  it('cripto com fração', () => {
    const [p] = posicoes([op('BTC', 'compra', 0.005, 50000000, '2026-01-01', 0, 'cripto')]);
    assert.equal(p.quantidade, 0.005);
    assert.equal(p.tipo, 'cripto');
  });
});

describe('ativos e totais (rendimento)', () => {
  const ops = [op('PETR4', 'compra', 100, 3000, '2026-01-10'), op('MXRF11', 'compra', 50, 1000, '2026-01-10', 0, 'fii')];
  const cotacoes = new Map([['PETR4', cot('PETR4', 36.5)]]);
  const linhas = ativos(ops, cotacoes);

  it('valor pela cotação e lucro sobre o investido', () => {
    const petr = linhas.find((a) => a.ticker === 'PETR4')!;
    assert.equal(petr.investido, 300000);
    assert.equal(petr.precoAtual, 3650);
    assert.equal(petr.valor, 365000);
    assert.equal(petr.lucro, 65000);
    assert.ok(Math.abs(petr.lucroPct - 65000 / 300000) < 1e-12);
  });
  it('sem cotação: vale o preço médio e fica marcado', () => {
    const mxrf = linhas.find((a) => a.ticker === 'MXRF11')!;
    assert.equal(mxrf.semCotacao, true);
    assert.equal(mxrf.valor, 50000);
    assert.equal(mxrf.lucro, 0);
  });
  it('pesos somam 100% e totais batem', () => {
    assert.ok(Math.abs(linhas.reduce((s, a) => s + a.peso, 0) - 1) < 1e-12);
    assert.deepEqual(totais(linhas), { investido: 350000, valor: 415000, lucro: 65000, lucroPct: 65000 / 350000 });
  });
  it('alocação inclui a renda fixa', () => {
    const a = alocacao(linhas, 85000);
    assert.equal(a.acao, 365000 / 500000);
    assert.equal(a.fii, 50000 / 500000);
    assert.equal(a.renda_fixa, 85000 / 500000);
    assert.equal(a.cripto, 0);
    assert.deepEqual(alocacao([], 0), { acao: 0, fii: 0, cripto: 0, renda_fixa: 0 });
  });
});

describe('evolucao (gráfico)', () => {
  it('usa a quantidade de cada dia e o fechamento do dia', () => {
    const ops = [op('PETR4', 'compra', 10, 3000, '2026-03-02'), op('PETR4', 'compra', 10, 3200, '2026-03-04')];
    const cotacoes = new Map([
      ['PETR4', cot('PETR4', 33, [['2026-03-02', 30], ['2026-03-03', 31], ['2026-03-04', 32], ['2026-03-05', 33]])],
    ]);
    const s = evolucao(ops, cotacoes, '2026-03-01');
    assert.deepEqual(
      s.map((p) => p.valor),
      [10 * 3000, 10 * 3100, 20 * 3200, 20 * 3300],
    );
    assert.equal(s[3].investido, 20 * 3100);
  });
  it('dia sem fechamento de um ativo (fim de semana) usa o último', () => {
    const ops = [op('PETR4', 'compra', 1, 3000, '2026-03-01'), op('BTC', 'compra', 1, 100, '2026-03-01', 0, 'cripto')];
    const cotacoes = new Map([
      ['PETR4', cot('PETR4', 31, [['2026-03-06', 30], ['2026-03-09', 31]])],
      ['BTC', cot('BTC', 3, [['2026-03-06', 1], ['2026-03-07', 2], ['2026-03-09', 3]])],
    ]);
    const s = evolucao(ops, cotacoes, '2026-03-06');
    assert.deepEqual(s.map((p) => p.data), ['2026-03-06', '2026-03-07', '2026-03-09']);
    assert.deepEqual(s.map((p) => p.valor), [3000 + 100, 3000 + 200, 3100 + 300]);
  });
  it('histórico curto demais: vazio', () => {
    assert.deepEqual(evolucao([], new Map(), '2026-01-01'), []);
  });
});

describe('entrada de dados', () => {
  it('novo preço médio', () => {
    assert.equal(novoPrecoMedio({ quantidade: 100, precoMedio: 3000 }, 100, 4000, 1000), (300000 + 400000 + 1000) / 200);
    assert.equal(novoPrecoMedio(undefined, 10, 500, 0), 500);
  });
  it('parseQuantidade', () => {
    assert.equal(parseQuantidade('100'), 100);
    assert.equal(parseQuantidade('1.000'), 1000);
    assert.equal(parseQuantidade('0,5'), 0.5);
    assert.equal(parseQuantidade('0.005'), 0.005);
    assert.equal(parseQuantidade('1.234,5'), 1234.5);
    assert.equal(parseQuantidade('1.5'), 1.5);
    assert.equal(parseQuantidade('0'), null);
    assert.equal(parseQuantidade('abc'), null);
    assert.equal(parseQuantidade(''), null);
  });
});
