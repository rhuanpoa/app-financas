// Tokens visuais do app (ver CLAUDE.md → Visual e as telas em design/).

export const cores = {
  fundo: '#0A0C11',
  cartao: '#151922',
  campo: '#0E1117',
  borda: '#252B38',
  divisoria: '#1F2430',
  texto: '#F3F5F8',
  textoSecundario: '#9AA3B2',
  destaque: '#4C8DFF',
  destaqueClaro: '#7AABFF',
  destaqueFundo: '#16264A',
  entrada: '#3DD68C',
  entradaFundo: '#15342A',
  saida: '#FF8A5B',
  saidaFundo: '#3A2218',
  roxo: '#B58CFF',
  amarelo: '#F5D547',
  ciano: '#5CC8F0',
  inativo: '#2A303C',
} as const;

export const raio = {
  cartao: 16,
  item: 14,
  campo: 12,
  chip: 18,
} as const;

export const espaco = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

/** Alvo de toque mínimo (px). */
export const alvoToque = 44;

export const fontes = {
  regular: 'Inter_400Regular',
  medio: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;
