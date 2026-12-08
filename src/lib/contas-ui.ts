// Apresentação de contas: iniciais, nome do tipo e cores (ver design/03-contas-extrato.html).
import type { Enums } from '@/types/database';

export const tiposConta: { valor: Enums<'tipo_conta'>; rotulo: string }[] = [
  { valor: 'corrente', rotulo: 'Conta corrente' },
  { valor: 'digital', rotulo: 'Conta digital' },
  { valor: 'cartao_credito', rotulo: 'Cartão de crédito' },
  { valor: 'carteira', rotulo: 'Carteira' },
];

export function rotuloTipoConta(tipo: Enums<'tipo_conta'>): string {
  return tiposConta.find((t) => t.valor === tipo)?.rotulo ?? tipo;
}

/** Cores que o usuário pode escolher para uma conta. */
export const coresConta = ['#4C8DFF', '#F5D547', '#5CC8F0', '#3DD68C', '#FF8A5B', '#B58CFF'];

const PALAVRAS_IGNORADAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);

/** "Caixa" → "CA", "Banco do Brasil" → "BB", "Mercado Pago" → "MP"; carteira → "R$". */
export function iniciaisConta(nome: string, tipo?: Enums<'tipo_conta'>): string {
  if (tipo === 'carteira') return 'R$';
  const palavras = nome
    .trim()
    .split(/\s+/)
    .filter((p) => p && !PALAVRAS_IGNORADAS.has(p.toLowerCase()));
  if (palavras.length === 0) return '?';
  if (palavras.length === 1) return palavras[0].slice(0, 2).toUpperCase();
  return (palavras[0][0] + palavras[1][0]).toUpperCase();
}

/** Escurece uma cor #RRGGBB (fator 0–1) para o fundo do cartão de saldo. */
export function escurecer(hex: string, fator = 0.5): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const canal = (deslocamento: number) =>
    Math.round(((n >> deslocamento) & 0xff) * fator)
      .toString(16)
      .padStart(2, '0');
  return `#${canal(16)}${canal(8)}${canal(0)}`;
}

/** Fundo translúcido da cor (ícones e chips). */
export function comTransparencia(hex: string, alfa = 0.18): string {
  const a = Math.round(alfa * 255)
    .toString(16)
    .padStart(2, '0');
  return `${hex}${a}`;
}
