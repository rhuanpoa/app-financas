// Valores monetários são sempre inteiros em centavos. Nunca usar float para dinheiro.

/** 123456 → "R$ 1.234,56"; -500 → "-R$ 5,00" */
export function formatBRL(centavos: number): string {
  if (!Number.isInteger(centavos)) {
    throw new Error(`formatBRL espera centavos inteiros, recebeu ${centavos}`);
  }
  const negativo = centavos < 0;
  const abs = Math.abs(centavos);
  const reais = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const cents = (abs % 100).toString().padStart(2, '0');
  return `${negativo ? '-' : ''}R$ ${reais},${cents}`;
}

/**
 * Converte o texto digitado em centavos. Aceita "1.234,56", "1234,5", "R$ 10", "10".
 * Retorna null se não for um valor válido.
 */
export function parseBRL(texto: string): number | null {
  let limpo = texto.replace(/R\$|\s/g, '').replace(/\./g, '').replace('−', '-');
  const negativo = limpo.startsWith('-');
  if (negativo) limpo = limpo.slice(1);
  if (!/^\d+(,\d{1,2})?$/.test(limpo)) return null;
  const [inteiro, decimal = ''] = limpo.split(',');
  const centavos = Number(inteiro) * 100 + Number(decimal.padEnd(2, '0'));
  return negativo ? -centavos : centavos;
}

/** Centavos → texto para um campo de valor: 123456 → "1.234,56"; -500 → "-5,00". */
export function centavosParaCampo(centavos: number): string {
  return formatBRL(centavos).replace('R$ ', '');
}

/** "2026-12-04" (formato do Postgres `date`) → "04/12/2026" */
export function formatData(iso: string): string {
  const [ano, mes, dia] = iso.slice(0, 10).split('-');
  return `${dia}/${mes}/${ano}`;
}

/** "04/12/2026" → "2026-12-04", ou null se a data for inválida. */
export function parseData(texto: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto.trim());
  if (!m) return null;
  const [, dia, mes, ano] = m;
  const d = new Date(Date.UTC(Number(ano), Number(mes) - 1, Number(dia)));
  if (d.getUTCDate() !== Number(dia) || d.getUTCMonth() !== Number(mes) - 1) return null;
  return `${ano}-${mes}-${dia}`;
}
