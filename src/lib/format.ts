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
 * Ponto só vale como separador de milhar em grupos de 3 ("1.234"); sem vírgula, um ponto
 * seguido de 1 ou 2 dígitos é decimal (teclado do iPhone em inglês): "10.5" → R$ 10,50.
 * Retorna null se não for um valor válido.
 */
export function parseBRL(texto: string): number | null {
  let limpo = texto.replace(/R\$|\s/g, '').replace('−', '-');
  const negativo = limpo.startsWith('-');
  if (negativo) limpo = limpo.slice(1);
  if (/^\d+\.\d{1,2}$/.test(limpo)) limpo = limpo.replace('.', ',');
  if (!/^(\d+|\d{1,3}(\.\d{3})+)(,\d{1,2})?$/.test(limpo)) return null;
  const [inteiro, decimal = ''] = limpo.replace(/\./g, '').split(',');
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

// ---------------------------------------------------------------- datas (aaaa-mm-dd)

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Data de hoje (fuso do aparelho) no formato do Postgres: "2026-12-08". */
export function hojeISO(somarDias = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + somarDias);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/**
 * Mesma regra do banco (public.data_no_mes): `meses` meses depois de `iso`, no mesmo dia;
 * dias 29–31 caem no último dia em meses mais curtos (31/01 + 1 mês → 28/02).
 */
export function somarMeses(iso: string, meses: number): string {
  const [a, m, d] = iso.split('-').map(Number);
  const total = a * 12 + (m - 1) + meses;
  const ano = Math.floor(total / 12);
  const mes = (total % 12) + 1;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return `${ano}-${pad2(mes)}-${pad2(Math.min(d, ultimo))}`;
}

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** "2026-12-08" → "dez/2026" */
export function mesAno(iso: string): string {
  const [a, m] = iso.split('-').map(Number);
  return `${MESES_CURTOS[m - 1]}/${a}`;
}

/** Máscara de data enquanto digita: "08122026" → "08/12/2026". */
export function mascaraData(texto: string): string {
  const d = texto.replace(/\D/g, '').slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

/** Dia anterior: "2026-03-01" → "2026-02-28". */
export function diaAnterior(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d - 1));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}
