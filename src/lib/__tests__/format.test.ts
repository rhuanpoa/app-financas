/// <reference types="node" />
// Testes de formatação de dinheiro e datas (pt-BR). Rodar com `npm test`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { centavosParaCampo, diaAnterior, formatBRL, formatData, mascaraData, mesAno, parseBRL, parseData, somarMeses } from '../format.ts';

describe('formatBRL', () => {
  it('formata centavos como R$ 1.234,56', () => {
    assert.equal(formatBRL(123456), 'R$ 1.234,56');
    assert.equal(formatBRL(0), 'R$ 0,00');
    assert.equal(formatBRL(5), 'R$ 0,05');
    assert.equal(formatBRL(-500), '-R$ 5,00');
    assert.equal(formatBRL(123456789), 'R$ 1.234.567,89');
  });
  it('recusa valor que não é inteiro (nunca float para dinheiro)', () => {
    assert.throws(() => formatBRL(10.5));
  });
});

describe('parseBRL', () => {
  it('aceita os formatos que a pessoa digita', () => {
    assert.equal(parseBRL('1.234,56'), 123456);
    assert.equal(parseBRL('1234,5'), 123450);
    assert.equal(parseBRL('R$ 10'), 1000);
    assert.equal(parseBRL('0,01'), 1);
    assert.equal(parseBRL('-5,00'), -500);
  });
  it('rejeita texto inválido', () => {
    assert.equal(parseBRL(''), null);
    assert.equal(parseBRL('abc'), null);
    assert.equal(parseBRL('1,234'), null);
    assert.equal(parseBRL('1.23.4'), null);
    assert.equal(parseBRL('12.3456'), null);
    assert.equal(parseBRL('1,2,3'), null);
  });
  it('ponto: milhar em grupos de 3, senão decimal (teclado em inglês)', () => {
    assert.equal(parseBRL('10.5'), 1050);
    assert.equal(parseBRL('10.50'), 1050);
    assert.equal(parseBRL('1.234'), 123400);
    assert.equal(parseBRL('1.234.567,89'), 123456789);
  });
  it('ida e volta com centavosParaCampo', () => {
    for (const c of [0, 1, 99, 100, 123456, 100000000]) assert.equal(parseBRL(centavosParaCampo(c)), c);
  });
});

describe('datas', () => {
  it('formatData e parseData (dd/mm/aaaa)', () => {
    assert.equal(formatData('2026-12-04'), '04/12/2026');
    assert.equal(parseData('04/12/2026'), '2026-12-04');
    assert.equal(parseData('31/02/2026'), null);
    assert.equal(parseData('29/02/2028'), '2028-02-29');
    assert.equal(parseData('4/12/2026'), null);
  });
  it('somarMeses mantém o dia e encosta no fim do mês (igual ao banco)', () => {
    assert.equal(somarMeses('2026-01-31', 1), '2026-02-28');
    assert.equal(somarMeses('2026-01-31', 2), '2026-03-31');
    assert.equal(somarMeses('2027-12-15', 1), '2028-01-15');
    assert.equal(somarMeses('2028-01-30', 1), '2028-02-29');
    assert.equal(somarMeses('2026-12-08', 0), '2026-12-08');
  });
  it('diaAnterior vira mês e ano', () => {
    assert.equal(diaAnterior('2026-12-08'), '2026-12-07');
    assert.equal(diaAnterior('2026-03-01'), '2026-02-28');
    assert.equal(diaAnterior('2028-03-01'), '2028-02-29');
    assert.equal(diaAnterior('2027-01-01'), '2026-12-31');
  });
  it('mesAno e mascaraData', () => {
    assert.equal(mesAno('2026-12-08'), 'dez/2026');
    assert.equal(mascaraData('08122026'), '08/12/2026');
    assert.equal(mascaraData('0812'), '08/12');
    assert.equal(mascaraData('08/12/2026999'), '08/12/2026');
  });
});
