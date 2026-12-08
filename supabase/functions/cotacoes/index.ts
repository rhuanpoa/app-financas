// Edge Function "cotacoes" (Supabase → Edge Functions). Mesma fonte do app-investimento:
// Yahoo Finanças, gratuito e sem chave (B3 com atraso de ~15 min).
//   { action: "buscar", q: "petr" }                      → ativos da B3 e cripto
//   { action: "atualizar", ativos: [{ ticker, tipo }] }  → atualiza a tabela public.cotacoes
//                                                          (preço, variação do dia e 1 ano de fechamentos)
// B3: PETR4 → PETR4.SA. Cripto: BTC → BTC-BRL (já em reais).
// Só aceita chamadas de usuários logados (JWT do app). Grava com a chave de serviço,
// que o Supabase já coloca nas variáveis de ambiente da função.
import { createClient } from 'npm:@supabase/supabase-js@2';

type Tipo = 'acao' | 'fii' | 'cripto';

const YH = 'https://query1.finance.yahoo.com';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';
const VALIDADE_MS = 10 * 60 * 1000; // não consulta o mesmo ativo mais de uma vez a cada 10 min
const MAX_ATIVOS = 40;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const simbolo = (ticker: string, tipo: Tipo) => (tipo === 'cripto' ? `${ticker}-BRL` : `${ticker}.SA`);
const diaBR = (segundos: number) => new Date(segundos * 1000 - 3 * 3600000).toISOString().slice(0, 10);

async function yahoo(caminho: string) {
  const r = await fetch(`${YH}${caminho}`, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (!r.ok) throw new Error(`yahoo ${r.status}`);
  return r.json();
}

async function buscar(q: string) {
  const termo = q.trim();
  if (termo.length < 2) return [];
  const y = await yahoo(`/v1/finance/search?q=${encodeURIComponent(termo)}&quotesCount=12&newsCount=0`);
  const saida: { ticker: string; nome: string; tipo: Tipo }[] = [];
  const vistos = new Set<string>();
  for (const r of y?.quotes ?? []) {
    const sym = String(r.symbol ?? '');
    const nome = String(r.longname ?? r.shortname ?? sym);
    let ticker = '';
    let tipo: Tipo = 'acao';
    if (sym.endsWith('.SA')) {
      ticker = sym.slice(0, -3);
      const fii = /11$/.test(ticker) && r.quoteType !== 'ETF' && !/ETF|UNT|UNIT|INDICE|ÍNDICE/i.test(nome);
      tipo = fii ? 'fii' : 'acao';
    } else if (r.quoteType === 'CRYPTOCURRENCY') {
      ticker = sym.split('-')[0];
      tipo = 'cripto';
    } else continue;
    if (!/^[A-Z0-9]{1,12}$/.test(ticker) || vistos.has(ticker)) continue;
    vistos.add(ticker);
    saida.push({ ticker, nome: tipo === 'cripto' ? nome.replace(/ (USD|BRL)$/, '') : nome, tipo });
  }
  return saida;
}

async function cotar(ticker: string, tipo: Tipo) {
  const r = await yahoo(`/v8/finance/chart/${encodeURIComponent(simbolo(ticker, tipo))}?range=1y&interval=1d`);
  const res = r?.chart?.result?.[0];
  const m = res?.meta;
  if (!m?.regularMarketPrice) throw new Error(`sem cotação para ${ticker}`);
  const ts: number[] = res?.timestamp ?? [];
  const fech: (number | null)[] = res?.indicators?.quote?.[0]?.close ?? [];
  const historico: [string, number][] = [];
  ts.forEach((t, i) => {
    const c = fech[i];
    if (c != null) historico.push([diaBR(t), Math.round(Number(c) * 1e4) / 1e4]);
  });
  const preco = Number(m.regularMarketPrice);
  const hoje = diaBR(m.regularMarketTime ?? Date.now() / 1000);
  let anterior: number | null = null;
  for (let i = historico.length - 1; i >= 0; i--) {
    if (historico[i][0] < hoje) {
      anterior = historico[i][1];
      break;
    }
  }
  // O último ponto do histórico vira o preço de agora.
  if (historico.length && historico[historico.length - 1][0] === hoje) historico[historico.length - 1][1] = preco;
  else historico.push([hoje, preco]);
  return {
    ticker,
    tipo,
    nome: (m.longName ?? m.shortName ?? null) as string | null,
    preco,
    variacao_dia: anterior ? Math.round((preco / anterior - 1) * 1e6) / 1e4 : 0,
    historico: historico.slice(-370),
    atualizado_em: new Date().toISOString(),
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ erro: 'use POST' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const auth = req.headers.get('Authorization') ?? '';
  // Confere que é um usuário logado do app (não só a chave pública).
  const comoUsuario = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false },
  });
  const { data: usuario } = await comoUsuario.auth.getUser();
  if (!usuario?.user) return json({ erro: 'entre no app para ver cotações' }, 401);

  let body: { action?: string; q?: string; ativos?: { ticker: string; tipo: Tipo }[] };
  try {
    body = await req.json();
  } catch {
    return json({ erro: 'corpo inválido' }, 400);
  }

  try {
    if (body.action === 'buscar') return json({ resultados: await buscar(String(body.q ?? '')) });

    if (body.action === 'atualizar') {
      const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
        auth: { persistSession: false },
      });
      const pedidos = (body.ativos ?? [])
        .filter((a) => /^[A-Z0-9]{1,12}$/.test(a?.ticker ?? '') && ['acao', 'fii', 'cripto'].includes(a?.tipo))
        .slice(0, MAX_ATIVOS);
      if (!pedidos.length) return json({ atualizados: 0 });

      const { data: cache } = await admin
        .from('cotacoes')
        .select('ticker, atualizado_em')
        .in('ticker', pedidos.map((a) => a.ticker));
      const recente = new Map((cache ?? []).map((c) => [c.ticker, new Date(c.atualizado_em).getTime()]));
      const vencidos = pedidos.filter((a) => Date.now() - (recente.get(a.ticker) ?? 0) > VALIDADE_MS);

      const resultados = await Promise.allSettled(vencidos.map((a) => cotar(a.ticker, a.tipo)));
      const linhas = resultados.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
      const erros = resultados.flatMap((r, i) =>
        r.status === 'rejected' ? [`${vencidos[i].ticker}: ${String(r.reason?.message ?? r.reason)}`] : [],
      );
      if (linhas.length) {
        const { error } = await admin.from('cotacoes').upsert(linhas);
        if (error) throw error;
      }
      return json({ atualizados: linhas.length, erros });
    }

    return json({ erro: 'ação desconhecida' }, 400);
  } catch (e) {
    return json({ erro: String((e as Error)?.message ?? e) }, 500);
  }
});
