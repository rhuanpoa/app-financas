/// <reference types="node" />
// Testes da regra dos lembretes de eventos da Agenda. Rodar com `npm test`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { decidirAviso, fimDoEvento, horarioAviso, mascaraHora, parseHora } from '../lembretes.ts';

const br = (s: string) => Date.parse(`${s}-03:00`); // "2026-12-19T09:00:00" em Brasília

describe('horário dos lembretes', () => {
  it('1 dia antes: 09:00 da véspera, inclusive na virada do mês', () => {
    assert.equal(horarioAviso({ data: '2026-12-20', hora: '15:00' }, 'dia_antes'), br('2026-12-19T09:00:00'));
    assert.equal(horarioAviso({ data: '2027-03-01', hora: null }, 'dia_antes'), br('2027-02-28T09:00:00'));
  });

  it('no dia: 1 hora antes do horário, ou 08:00 sem horário', () => {
    assert.equal(horarioAviso({ data: '2026-12-20', hora: '15:00:00' }, 'no_dia'), br('2026-12-20T14:00:00'));
    assert.equal(horarioAviso({ data: '2026-12-20', hora: null }, 'no_dia'), br('2026-12-20T08:00:00'));
  });

  it('fim do evento: o horário, ou 23:59 sem horário', () => {
    assert.equal(fimDoEvento({ data: '2026-12-20', hora: '15:00' }), br('2026-12-20T15:00:00'));
    assert.equal(fimDoEvento({ data: '2026-12-20', hora: null }), br('2026-12-20T23:59:00'));
  });
});

describe('decidirAviso', () => {
  const barbeiro = { data: '2026-12-20', hora: '15:00', created_at: '2026-12-09T12:00:00Z' };

  it('espera até a hora e envia depois', () => {
    assert.equal(decidirAviso(barbeiro, 'dia_antes', br('2026-12-19T08:59:00')), 'esperar');
    assert.equal(decidirAviso(barbeiro, 'dia_antes', br('2026-12-19T09:10:00')), 'enviar');
    assert.equal(decidirAviso(barbeiro, 'no_dia', br('2026-12-20T14:05:00')), 'enviar');
  });

  it('pula se o evento foi marcado depois da hora do lembrete', () => {
    const marcadoTarde = { ...barbeiro, created_at: '2026-12-19T18:00:00Z' }; // 15h em Brasília
    assert.equal(decidirAviso(marcadoTarde, 'dia_antes', br('2026-12-19T15:15:00')), 'pular');
    assert.equal(decidirAviso(marcadoTarde, 'no_dia', br('2026-12-20T14:00:00')), 'enviar');
  });

  it('pula se o evento já passou', () => {
    assert.equal(decidirAviso(barbeiro, 'no_dia', br('2026-12-20T15:00:00')), 'pular');
  });
});

describe('hora digitada', () => {
  it('máscara e leitura', () => {
    assert.equal(mascaraHora('1530'), '15:30');
    assert.equal(mascaraHora('9'), '9');
    assert.equal(parseHora('9:05'), '09:05');
    assert.equal(parseHora(''), null);
    assert.equal(parseHora('25:00'), undefined);
    assert.equal(parseHora('15:7'), undefined);
  });
});
