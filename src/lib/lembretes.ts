// Regras dos lembretes de eventos da Agenda. A Edge Function "lembretes" usa a mesma regra
// (copiada lá, porque ela é publicada sozinha); mudou aqui, mude lá também.
//
// - "1 dia antes": 09:00 da véspera;
// - "no dia": 1 hora antes do horário do evento, ou 08:00 se o evento não tem horário.
// Tudo no horário de Brasília (UTC−3, sem horário de verão).

export type EventoAviso = {
  data: string; // aaaa-mm-dd
  hora: string | null; // hh:mm ou hh:mm:ss
};

const FUSO = '-03:00';

/** Instante (ms) de um dia/hora em Brasília. */
function instante(data: string, hora: string) {
  return Date.parse(`${data}T${hora.slice(0, 5)}:00${FUSO}`);
}

/** Dia anterior: "2026-03-01" → "2026-02-28". */
function diaAntes(iso: string) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function horarioAviso(e: EventoAviso, tipo: 'dia_antes' | 'no_dia'): number {
  if (tipo === 'dia_antes') return instante(diaAntes(e.data), '09:00');
  if (e.hora) return instante(e.data, e.hora) - 60 * 60 * 1000;
  return instante(e.data, '08:00');
}

/** Até quando o lembrete ainda faz sentido: o horário do evento, ou o fim do dia. */
export function fimDoEvento(e: EventoAviso): number {
  return e.hora ? instante(e.data, e.hora) : instante(e.data, '23:59');
}

/**
 * O que fazer com um lembrete agora:
 * - 'esperar': ainda não chegou a hora;
 * - 'enviar': chegou a hora e o evento não passou;
 * - 'pular': o evento foi marcado depois da hora do lembrete (ex.: barbeiro de amanhã
 *   marcado às 15h, depois das 09:00 do "1 dia antes") ou o evento já passou.
 */
export function decidirAviso(
  e: EventoAviso & { created_at: string },
  tipo: 'dia_antes' | 'no_dia',
  agora: number,
): 'esperar' | 'enviar' | 'pular' {
  const quando = horarioAviso(e, tipo);
  if (agora < quando) return 'esperar';
  if (Date.parse(e.created_at) > quando || agora >= fimDoEvento(e)) return 'pular';
  return 'enviar';
}

/** "15:00:00" → "15:00"; null → null. */
export function horaCurta(hora: string | null) {
  return hora ? hora.slice(0, 5) : null;
}

/** Máscara de hora enquanto digita: "1530" → "15:30". */
export function mascaraHora(texto: string) {
  const d = texto.replace(/\D/g, '').slice(0, 4);
  return d.length <= 2 ? d : `${d.slice(0, 2)}:${d.slice(2)}`;
}

/** "15:30" → "15:30"; "" → null (sem horário); inválida → undefined. */
export function parseHora(texto: string): string | null | undefined {
  const t = texto.trim();
  if (!t) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return undefined;
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}
