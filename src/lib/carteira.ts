// Cálculos da carteira (ações, FIIs, cripto), como no app-investimento: preço médio a partir
// das operações, valor pela cotação, lucro/prejuízo, alocação e evolução do patrimônio.
// Sem imports de runtime: roda direto no Node (npm test).
//
// Dinheiro em centavos. O preço médio pode ter fração de centavo (é uma média); arredonda
// só para mostrar.

export type TipoAtivo = 'acao' | 'fii' | 'cripto';
export type Classe = TipoAtivo | 'renda_fixa';

export type Operacao = {
  ticker: string;
  tipo_ativo: string;
  nome: string | null;
  lado: 'compra' | 'venda';
  quantidade: number;
  preco_unitario_centavos: number;
  taxas_centavos: number;
  data: string;
  created_at?: string;
};

export type Cotacao = {
  ticker: string;
  nome: string | null;
  preco: number; // reais
  variacao_dia: number; // %
  historico: [string, number][]; // [data, fechamento em reais]
};

export type Posicao = { ticker: string; tipo: TipoAtivo; nome: string | null; quantidade: number; precoMedio: number };

export type Ativo = Posicao & {
  investido: number;
  precoAtual: number; // centavos
  valor: number;
  lucro: number;
  lucroPct: number; // fração (0,1 = 10%)
  peso: number; // fração da carteira de renda variável
  variacaoDia: number; // %
  semCotacao: boolean;
};

const EPS = 1e-9;

/**
 * Posição atual de cada ativo. Preço médio ponderado: as taxas da compra entram no custo;
 * a venda reduz a quantidade e não muda o preço médio. Zerou → sai da carteira.
 */
export function posicoes(ops: Operacao[]): Posicao[] {
  const ordem = [...ops].sort(
    (a, b) => a.data.localeCompare(b.data) || (a.created_at ?? '').localeCompare(b.created_at ?? ''),
  );
  const mapa = new Map<string, Posicao>();
  for (const o of ordem) {
    const p = mapa.get(o.ticker) ?? {
      ticker: o.ticker,
      tipo: o.tipo_ativo as TipoAtivo,
      nome: o.nome,
      quantidade: 0,
      precoMedio: 0,
    };
    if (o.nome) p.nome = o.nome;
    if (o.lado === 'compra') {
      const custo = p.quantidade * p.precoMedio + o.quantidade * o.preco_unitario_centavos + o.taxas_centavos;
      p.quantidade += o.quantidade;
      p.precoMedio = p.quantidade > EPS ? custo / p.quantidade : 0;
    } else {
      p.quantidade = Math.max(0, p.quantidade - o.quantidade);
      if (p.quantidade <= EPS) {
        p.quantidade = 0;
        p.precoMedio = 0;
      }
    }
    mapa.set(o.ticker, p);
  }
  return [...mapa.values()].filter((p) => p.quantidade > EPS);
}

/** Linhas da carteira com valor atual. Sem cotação ainda: usa o preço médio (lucro zero). */
export function ativos(ops: Operacao[], cotacoes: Map<string, Cotacao>): Ativo[] {
  const linhas = posicoes(ops).map((p): Ativo => {
    const c = cotacoes.get(p.ticker);
    const precoAtual = c ? Math.round(c.preco * 100) : p.precoMedio;
    const investido = Math.round(p.quantidade * p.precoMedio);
    const valor = Math.round(p.quantidade * precoAtual);
    return {
      ...p,
      nome: p.nome ?? c?.nome ?? null,
      investido,
      precoAtual,
      valor,
      lucro: valor - investido,
      lucroPct: investido ? (valor - investido) / investido : 0,
      peso: 0,
      variacaoDia: c?.variacao_dia ?? 0,
      semCotacao: !c,
    };
  });
  const total = linhas.reduce((s, a) => s + a.valor, 0);
  for (const a of linhas) a.peso = total ? a.valor / total : 0;
  return linhas.sort((a, b) => b.valor - a.valor);
}

export function totais(linhas: { investido: number; valor: number }[]) {
  const investido = linhas.reduce((s, a) => s + a.investido, 0);
  const valor = linhas.reduce((s, a) => s + a.valor, 0);
  return { investido, valor, lucro: valor - investido, lucroPct: investido ? (valor - investido) / investido : 0 };
}

/** Fração de cada classe no patrimônio total (renda variável + renda fixa). */
export function alocacao(linhas: Ativo[], rendaFixa: number): Record<Classe, number> {
  const valores: Record<Classe, number> = { acao: 0, fii: 0, cripto: 0, renda_fixa: rendaFixa };
  for (const a of linhas) valores[a.tipo] += a.valor;
  const total = valores.acao + valores.fii + valores.cripto + valores.renda_fixa;
  const out: Record<Classe, number> = { acao: 0, fii: 0, cripto: 0, renda_fixa: 0 };
  if (!total) return out;
  for (const k of Object.keys(out) as Classe[]) out[k] = valores[k] / total;
  return out;
}

/**
 * Evolução do patrimônio de renda variável nos dias de `desde` até o último fechamento:
 * quantidade de cada ativo NAQUELE dia (pelas operações) × fechamento do dia (ou o último
 * antes dele, para cripto/feriados). Ativo sem histórico entra pelo preço médio.
 */
export function evolucao(ops: Operacao[], cotacoes: Map<string, Cotacao>, desde: string) {
  const datas = new Set<string>();
  for (const c of cotacoes.values()) for (const [d] of c.historico) if (d >= desde) datas.add(d);
  const dias = [...datas].sort();
  if (dias.length < 2) return [] as { data: string; valor: number; investido: number }[];

  const ordem = [...ops].sort((a, b) => a.data.localeCompare(b.data));
  const tickers = [...new Set(ordem.map((o) => o.ticker))];
  const indice = new Map(tickers.map((t) => [t, 0])); // posição no histórico de cada ativo
  const ultimoFech = new Map<string, number>();

  return dias.map((dia) => {
    const posicaoDia = posicoes(ordem.filter((o) => o.data <= dia));
    let valor = 0;
    let investido = 0;
    for (const p of posicaoDia) {
      const h = cotacoes.get(p.ticker)?.historico ?? [];
      let i = indice.get(p.ticker) ?? 0;
      while (i < h.length && h[i][0] <= dia) {
        ultimoFech.set(p.ticker, h[i][1]);
        i++;
      }
      indice.set(p.ticker, i);
      const fech = ultimoFech.get(p.ticker);
      const preco = fech != null ? Math.round(fech * 100) : p.precoMedio;
      valor += Math.round(p.quantidade * preco);
      investido += Math.round(p.quantidade * p.precoMedio);
    }
    return { data: dia, valor, investido };
  });
}

/** Novo preço médio se comprar `qtd` a `preco` com `taxas` (centavos). */
export function novoPrecoMedio(atual: { quantidade: number; precoMedio: number } | undefined, qtd: number, preco: number, taxas: number) {
  const q0 = atual?.quantidade ?? 0;
  const pm0 = atual?.precoMedio ?? 0;
  return (q0 * pm0 + qtd * preco + taxas) / (q0 + qtd);
}

/**
 * Quantidade digitada → número. Aceita fração (cripto): "0,5", "0.005", "1.234,5".
 * Ponto em grupos de 3 começando por 1–9 é milhar ("1.000" = mil cotas); senão é decimal.
 */
export function parseQuantidade(texto: string): number | null {
  let t = texto.trim().replace(/\s/g, '');
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return n > 0 ? n : null;
}

/** Quantidade para mostrar: inteiro sem casas; fração com até 8 casas. */
export function formatQuantidade(n: number): string {
  return n.toLocaleString('pt-BR', { maximumFractionDigits: Number.isInteger(n) ? 0 : 8 });
}
