// Consultas ao Supabase (TanStack Query). Valores sempre em centavos.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { hojeISO } from '@/lib/format';
import { limitesDoMes } from '@/lib/regras';
import { supabase } from '@/lib/supabase';
import type { Enums, Tables } from '@/types/database';

export { limitesDoMes, resumirMes, sentido } from '@/lib/regras';

export type Conta = Tables<'contas'>;
export type Categoria = Tables<'categorias'>;
export type SaldoConta = {
  conta_id: string;
  nome: string;
  tipo: Enums<'tipo_conta'>;
  cor: string;
  arquivada: boolean;
  saldo_centavos: number;
};

/** Chaves usadas para invalidar o cache depois de gravar algo. */
export const chaves = {
  contas: ['contas'] as const,
  saldos: ['saldos'] as const,
  categorias: ['categorias'] as const,
  lancamentos: ['lancamentos'] as const,
};

export function useInvalidarFinancas() {
  const qc = useQueryClient();
  return () =>
    Promise.all(
      [chaves.contas, chaves.saldos, chaves.lancamentos].map((k) =>
        qc.invalidateQueries({ queryKey: k }),
      ),
    );
}

async function ok<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw error;
  return data as T;
}

export function useContas(incluirArquivadas = false) {
  return useQuery({
    queryKey: [...chaves.contas, { incluirArquivadas }],
    queryFn: () => {
      let q = supabase.from('contas').select('*').order('created_at');
      if (!incluirArquivadas) q = q.eq('arquivada', false);
      return ok<Conta[]>(q);
    },
  });
}

export function useConta(id: string | undefined) {
  return useQuery({
    queryKey: [...chaves.contas, 'uma', id],
    enabled: !!id,
    queryFn: () => ok<Conta>(supabase.from('contas').select('*').eq('id', id!).single()),
  });
}

export function useSaldos() {
  return useQuery({
    queryKey: chaves.saldos,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('saldos_contas')
        .select('conta_id, nome, tipo, cor, arquivada, saldo_centavos')
        .eq('arquivada', false);
      if (error) throw error;
      // Colunas de view vêm como anuláveis nos tipos gerados; na prática não são.
      return (data ?? []).map(
        (s): SaldoConta => ({
          conta_id: s.conta_id!,
          nome: s.nome ?? '',
          tipo: s.tipo!,
          cor: s.cor ?? '#4C8DFF',
          arquivada: !!s.arquivada,
          saldo_centavos: s.saldo_centavos ?? 0,
        }),
      );
    },
  });
}

export function useCategorias(tipo?: Enums<'tipo_categoria'>) {
  return useQuery({
    queryKey: [...chaves.categorias, tipo ?? 'todas'],
    queryFn: () => {
      let q = supabase.from('categorias').select('*').order('nome');
      if (tipo) q = q.eq('tipo', tipo);
      return ok<Categoria[]>(q);
    },
  });
}

// ---------------------------------------------------------------- extrato

export type LancamentoExtrato = {
  id: string;
  tipo: Enums<'tipo_lancamento'>;
  descricao: string;
  valor_centavos: number;
  data_vencimento: string;
  data_pagamento: string | null;
  status: Enums<'status_lancamento'>;
  conta_id: string;
  conta_destino_id: string | null;
  categoria_id: string | null;
  recorrencia_id: string | null;
  parcelamento_id: string | null;
  parcela_numero: number | null;
  investimento_id: string | null;
  origem: string;
  categoria: { nome: string; cor: string } | null;
  conta: { nome: string } | null;
  destino: { nome: string } | null;
  parcelamento: { num_parcelas: number } | null;
};

const SELECT_EXTRATO = `
  id, tipo, descricao, valor_centavos, data_vencimento, data_pagamento, status,
  conta_id, conta_destino_id, categoria_id, recorrencia_id, parcelamento_id, parcela_numero,
  investimento_id, origem,
  categoria:categorias!lancamentos_categoria_id_user_id_fkey ( nome, cor ),
  conta:contas!lancamentos_conta_id_user_id_fkey ( nome ),
  destino:contas!lancamentos_conta_destino_id_user_id_fkey ( nome ),
  parcelamento:parcelamentos!lancamentos_parcelamento_id_user_id_fkey ( num_parcelas )
`;

/** Lançamentos pagos (o que já aconteceu), mais recentes primeiro. contaId = null → todas. */
export function useExtrato(contaId: string | null) {
  return useQuery({
    queryKey: [...chaves.lancamentos, 'extrato', contaId ?? 'todas'],
    queryFn: () => {
      let q = supabase
        .from('lancamentos')
        .select(SELECT_EXTRATO)
        .eq('status', 'pago')
        .order('data_pagamento', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(200);
      if (contaId) q = q.or(`conta_id.eq.${contaId},conta_destino_id.eq.${contaId}`);
      return ok<LancamentoExtrato[]>(q as never);
    },
  });
}

export function useLancamento(id: string | undefined) {
  return useQuery({
    queryKey: [...chaves.lancamentos, 'um', id],
    enabled: !!id,
    queryFn: () =>
      ok<LancamentoExtrato>(
        supabase.from('lancamentos').select(SELECT_EXTRATO).eq('id', id!).single() as never,
      ),
  });
}

/** Movimentos pagos no mês, para "Entrou no mês" / "Saiu no mês". */
export function useMovimentoDoMes(ref = new Date()) {
  const { inicio, fim } = limitesDoMes(ref);
  return useQuery({
    queryKey: [...chaves.lancamentos, 'mes', inicio],
    queryFn: () =>
      ok<
        Pick<
          LancamentoExtrato,
          'tipo' | 'valor_centavos' | 'conta_id' | 'conta_destino_id' | 'data_pagamento'
        >[]
      >(
        supabase
          .from('lancamentos')
          .select('tipo, valor_centavos, conta_id, conta_destino_id, data_pagamento')
          .eq('status', 'pago')
          .gte('data_pagamento', inicio)
          .lte('data_pagamento', fim),
      ),
  });
}


// ---------------------------------------------------------------- recorrências

/**
 * Ao abrir o app: completa as recorrências "todo mês" para ficarem sempre 12 meses à frente
 * (regra 5). Roda uma vez por sessão; se gerou algo, atualiza as listas.
 */
export function useEstenderRecorrencias() {
  const invalidar = useInvalidarFinancas();
  return useQuery({
    queryKey: ['estender-recorrencias'],
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('estender_recorrencias');
      if (error) throw error;
      if (data && data > 0) await invalidar();
      return data ?? 0;
    },
  });
}

// ---------------------------------------------------------------- categorias

/**
 * Receitas ou despesas de um mês (pagas e previstas), para a tela de categorias.
 * Mês de referência: o do pagamento; se ainda está previsto, o do vencimento
 * (mesma regra das views resumo_mes e gastos_categoria_mes).
 */
export function useLancamentosDoMes(tipo: Enums<'tipo_categoria'>, ref: Date) {
  const { inicio, fim } = limitesDoMes(ref);
  return useQuery({
    queryKey: [...chaves.lancamentos, 'mes-tipo', tipo, inicio],
    queryFn: () =>
      ok<LancamentoExtrato[]>(
        supabase
          .from('lancamentos')
          .select(SELECT_EXTRATO)
          .eq('tipo', tipo)
          .or(
            `and(data_pagamento.gte.${inicio},data_pagamento.lte.${fim}),` +
              `and(data_pagamento.is.null,data_vencimento.gte.${inicio},data_vencimento.lte.${fim})`,
          )
          .order('data_vencimento', { ascending: false })
          .order('created_at', { ascending: false }) as never,
      ),
  });
}

// ---------------------------------------------------------------- compromissos (agenda)

/**
 * Para a agenda: tudo que ainda está previsto com vencimento até o fim do mês (inclui
 * atrasados de meses anteriores) + o que foi pago dentro do mês.
 */
export function useCompromissosMes(ref = new Date()) {
  const { inicio, fim } = limitesDoMes(ref);
  return useQuery({
    queryKey: [...chaves.lancamentos, 'compromissos', inicio],
    queryFn: () =>
      ok<LancamentoExtrato[]>(
        supabase
          .from('lancamentos')
          .select(SELECT_EXTRATO)
          .or(
            `and(status.eq.previsto,data_vencimento.lte.${fim}),` +
              `and(data_pagamento.gte.${inicio},data_pagamento.lte.${fim})`,
          )
          .order('data_vencimento')
          .order('created_at') as never,
      ),
  });
}

export type ParcelaResumo = Pick<
  LancamentoExtrato,
  'id' | 'parcela_numero' | 'valor_centavos' | 'data_vencimento' | 'data_pagamento' | 'status'
>;
export type ParcelamentoComParcelas = {
  id: string;
  descricao: string;
  num_parcelas: number;
  valor_total_centavos: number;
  conta: { nome: string } | null;
  categoria: { nome: string; cor: string } | null;
  parcelas: ParcelaResumo[];
};

/** Compras parceladas com todas as parcelas (para contar quantas já foram pagas). */
export function useParcelamentos() {
  return useQuery({
    queryKey: [...chaves.lancamentos, 'parcelamentos'],
    queryFn: async () => {
      const dados = await ok<ParcelamentoComParcelas[]>(
        supabase.from('parcelamentos').select(`
          id, descricao, num_parcelas, valor_total_centavos,
          conta:contas!parcelamentos_conta_id_user_id_fkey ( nome ),
          categoria:categorias!parcelamentos_categoria_id_user_id_fkey ( nome, cor ),
          parcelas:lancamentos!lancamentos_parcelamento_id_user_id_fkey (
            id, parcela_numero, valor_centavos, data_vencimento, data_pagamento, status
          )
        `) as never,
      );
      for (const p of dados) p.parcelas.sort((a, b) => (a.parcela_numero ?? 0) - (b.parcela_numero ?? 0));
      return dados;
    },
  });
}

/**
 * Marcar como pago (data de hoje) ou desfazer (volta para previsto). Regra 2: pagar antes
 * do vencimento é permitido; o valor passa a contar no saldo e no "já saiu" do mês.
 */
export function useMarcarPago() {
  const invalidar = useInvalidarFinancas();
  return useMutation({
    mutationFn: async ({
      id,
      pago,
      valorCentavos,
      data,
    }: {
      id: string;
      pago: boolean;
      /** Valor pago de fato, se for diferente do previsto (ex.: internet de 200 que veio 139). */
      valorCentavos?: number;
      /** Data do pagamento (padrão: hoje). */
      data?: string;
    }) => {
      const { error } = await supabase
        .from('lancamentos')
        .update(
          pago
            ? {
                status: 'pago',
                data_pagamento: data ?? hojeISO(),
                ...(valorCentavos && valorCentavos > 0 ? { valor_centavos: valorCentavos } : {}),
              }
            : { status: 'previsto', data_pagamento: null },
        )
        .eq('id', id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => invalidar(),
  });
}

// ---------------------------------------------------------------- início (dashboard)

export type ResumoMes = {
  entradaPrevista: number;
  entradaPaga: number;
  gastoPrevisto: number;
  gastoPago: number;
  saldoPrevisto: number;
};

/** Regra 3 (previsão do mês), da view resumo_mes. Sem lançamentos no mês → tudo zero. */
export function useResumoMes(ref: Date) {
  const { inicio } = limitesDoMes(ref);
  return useQuery({
    queryKey: [...chaves.lancamentos, 'resumo-mes', inicio],
    queryFn: async (): Promise<ResumoMes> => {
      const { data, error } = await supabase
        .from('resumo_mes')
        .select(
          'entrada_prevista_centavos, entrada_paga_centavos, gasto_previsto_centavos, gasto_pago_centavos, saldo_previsto_centavos',
        )
        .eq('mes', inicio)
        .maybeSingle();
      if (error) throw error;
      return {
        entradaPrevista: data?.entrada_prevista_centavos ?? 0,
        entradaPaga: data?.entrada_paga_centavos ?? 0,
        gastoPrevisto: data?.gasto_previsto_centavos ?? 0,
        gastoPago: data?.gasto_pago_centavos ?? 0,
        saldoPrevisto: data?.saldo_previsto_centavos ?? 0,
      };
    },
  });
}

/** Regra 8: gasto pago e previsto por categoria no mês (view gastos_categoria_mes). */
export function useGastosCategoriaMes(ref: Date) {
  const { inicio } = limitesDoMes(ref);
  return useQuery({
    queryKey: [...chaves.lancamentos, 'gastos-categoria', inicio],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('gastos_categoria_mes')
        .select('categoria_id, pago_centavos, previsto_centavos')
        .eq('mes', inicio);
      if (error) throw error;
      return (data ?? []).map((g) => ({
        categoria_id: g.categoria_id!,
        pago: g.pago_centavos ?? 0,
        previsto: g.previsto_centavos ?? 0,
      }));
    },
  });
}

/** Próximos vencimentos: o que ainda está previsto (inclui atrasados), do mais antigo. */
/** Contas a pagar/receber ainda não pagas que vencem até o fim do mês atual (inclui atrasadas). */
export function useProximosVencimentos(limite = 8) {
  const { fim } = limitesDoMes();
  return useQuery({
    queryKey: [...chaves.lancamentos, 'proximos', limite, fim],
    queryFn: () =>
      ok<LancamentoExtrato[]>(
        supabase
          .from('lancamentos')
          .select(SELECT_EXTRATO)
          .eq('status', 'previsto')
          .lte('data_vencimento', fim)
          .order('data_vencimento')
          .order('created_at')
          .limit(limite) as never,
      ),
  });
}

/** Lançamentos previstos (não pagos) com vencimento até `fim` — para o saldo previsto. */
export function usePendentesAte(fim: string) {
  return useQuery({
    queryKey: [...chaves.lancamentos, 'pendentes', fim],
    queryFn: () =>
      ok<Pick<LancamentoExtrato, 'tipo' | 'valor_centavos' | 'conta_id' | 'conta_destino_id'>[]>(
        supabase
          .from('lancamentos')
          .select('tipo, valor_centavos, conta_id, conta_destino_id')
          .eq('status', 'previsto')
          .lte('data_vencimento', fim),
      ),
  });
}

// ---------------------------------------------------------------- investimentos

export type Investimento = Tables<'investimentos'>;
export const chaveInvestimentos = ['investimentos'] as const;

export function useInvestimentos() {
  return useQuery({
    queryKey: chaveInvestimentos,
    queryFn: () =>
      ok<Investimento[]>(
        supabase.from('investimentos').select('*').order('valor_atual_centavos', { ascending: false }),
      ),
  });
}

/** Regra 7: grava o investimento e a saída da conta de origem (se escolhida). */
export function useCriarInvestimento() {
  const qc = useQueryClient();
  const invalidar = useInvalidarFinancas();
  return useMutation({
    mutationFn: async (dados: {
      nome: string;
      tipo: Enums<'tipo_investimento'>;
      valorCentavos: number;
      data: string;
      contaId: string | null;
      instituicao?: string;
    }) => {
      const { data, error } = await supabase.rpc('criar_investimento', {
        p_nome: dados.nome,
        p_tipo: dados.tipo,
        p_valor_centavos: dados.valorCentavos,
        p_data: dados.data,
        p_conta_origem_id: dados.contaId,
        p_instituicao: dados.instituicao ?? null,
      });
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: chaveInvestimentos }), invalidar()]),
  });
}

/** Atualiza nome, instituição e valor atual (o rendimento é valor atual − aplicado). */
export function useAtualizarInvestimento() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ...campos
    }: { id: string; nome?: string; instituicao?: string | null; valor_atual_centavos?: number }) => {
      const { error } = await supabase.from('investimentos').update(campos).eq('id', id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: chaveInvestimentos }),
  });
}

/** Excluir apaga também a saída da conta (cascade): o dinheiro volta para o saldo. */
export function useExcluirInvestimento() {
  const qc = useQueryClient();
  const invalidar = useInvalidarFinancas();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('investimentos').delete().eq('id', id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: chaveInvestimentos }), invalidar()]),
  });
}

// ---------------------------------------------------------------- recorrência (editar / encerrar)

export type Recorrencia = Tables<'recorrencias'>;

/** A recorrência e as datas das ocorrências ainda previstas (para dizer quantas serão afetadas). */
export function useRecorrencia(id: string | null) {
  return useQuery({
    queryKey: [...chaves.lancamentos, 'recorrencia', id],
    enabled: !!id,
    queryFn: async () => {
      const [rec, prev] = await Promise.all([
        supabase.from('recorrencias').select('*').eq('id', id!).maybeSingle(),
        supabase
          .from('lancamentos')
          .select('data_vencimento')
          .eq('recorrencia_id', id!)
          .eq('status', 'previsto')
          .order('data_vencimento'),
      ]);
      if (rec.error) throw rec.error;
      if (prev.error) throw prev.error;
      return { recorrencia: rec.data, previstas: (prev.data ?? []).map((x) => x.data_vencimento) };
    },
  });
}

/** Regra 5: muda a recorrência e as ocorrências previstas a partir de uma data. */
export function useEditarRecorrencia() {
  const invalidar = useInvalidarFinancas();
  return useMutation({
    mutationFn: async (d: {
      id: string;
      aPartir: string;
      descricao: string;
      valorCentavos: number;
      contaId: string;
      categoriaId: string | null;
    }) => {
      const { data, error } = await supabase.rpc('editar_recorrencia', {
        p_recorrencia_id: d.id,
        p_a_partir: d.aPartir,
        p_descricao: d.descricao,
        p_valor_centavos: d.valorCentavos,
        p_conta_id: d.contaId,
        p_categoria_id: d.categoriaId,
      });
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: () => invalidar(),
  });
}

/** Regra 5: encerra a recorrência; `ultima` é a última ocorrência que continua valendo. */
export function useEncerrarRecorrencia() {
  const invalidar = useInvalidarFinancas();
  return useMutation({
    mutationFn: async ({ id, ultima }: { id: string; ultima: string }) => {
      const { data, error } = await supabase.rpc('encerrar_recorrencia', {
        p_recorrencia_id: id,
        p_ultima: ultima,
      });
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: () => invalidar(),
  });
}

// ---------------------------------------------------------------- carteira (ações, FIIs, cripto)

export type OperacaoInvestimento = Tables<'operacoes_investimento'>;
export const chaveCarteira = ['carteira'] as const;

export function useOperacoes() {
  return useQuery({
    queryKey: [...chaveCarteira, 'operacoes'],
    queryFn: () =>
      ok<OperacaoInvestimento[]>(
        supabase.from('operacoes_investimento').select('*').order('data').order('created_at'),
      ),
  });
}

/** Cotações guardadas no banco (a função "cotacoes" atualiza). */
export function useCotacoes(tickers: string[]) {
  const lista = [...new Set(tickers)].sort();
  return useQuery({
    queryKey: [...chaveCarteira, 'cotacoes', lista],
    enabled: lista.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from('cotacoes').select('*').in('ticker', lista);
      if (error) throw error;
      return new Map(
        (data ?? []).map((c) => [
          c.ticker,
          {
            ticker: c.ticker,
            nome: c.nome,
            preco: Number(c.preco),
            variacao_dia: Number(c.variacao_dia),
            historico: (Array.isArray(c.historico) ? c.historico : []) as [string, number][],
            atualizado_em: c.atualizado_em,
          },
        ]),
      );
    },
  });
}

// Endereço (slug) da Edge Function no Supabase. Ela aparece no painel com o nome "cotacoes",
// mas o painel criou o endereço "smart-endpoint" (o código está em supabase/functions/cotacoes).
const FUNCAO_COTACOES = 'smart-endpoint';

async function chamarCotacoes<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(FUNCAO_COTACOES, { body });
  if (error) {
    // Função ainda não publicada no Supabase, ou fora do ar.
    const status = (error as { context?: { status?: number } }).context?.status;
    if (status === 404) throw new Error('Cotações indisponíveis: a função "cotacoes" não foi publicada no Supabase.');
    throw new Error('Não foi possível buscar as cotações agora.');
  }
  if (data?.erro) throw new Error(String(data.erro));
  return data as T;
}

/**
 * Pede para a função atualizar as cotações dos ativos da carteira (no máximo a cada 10 min
 * por ativo) e depois recarrega a tabela. Repete a cada 10 min com a tela aberta.
 */
export function useAtualizarCotacoes(ativos: { ticker: string; tipo: string }[]) {
  const qc = useQueryClient();
  const chave = ativos.map((a) => a.ticker).sort().join(',');
  return useQuery({
    queryKey: [...chaveCarteira, 'atualizar', chave],
    enabled: ativos.length > 0,
    staleTime: 10 * 60_000,
    refetchInterval: 10 * 60_000,
    retry: false,
    queryFn: async () => {
      const r = await chamarCotacoes<{ atualizados: number; erros?: string[] }>({ action: 'atualizar', ativos });
      if (r.atualizados > 0) await qc.invalidateQueries({ queryKey: [...chaveCarteira, 'cotacoes'] });
      return { ...r, em: new Date() };
    },
  });
}

export type ResultadoBusca = { ticker: string; nome: string; tipo: 'acao' | 'fii' | 'cripto' };

export function useBuscarAtivos(termo: string) {
  const q = termo.trim();
  return useQuery({
    queryKey: [...chaveCarteira, 'buscar', q.toLowerCase()],
    enabled: q.length >= 2,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async ({ signal }) => {
      // Espera a pessoa parar de digitar; se o termo mudar antes, esta busca é cancelada.
      await new Promise((r) => setTimeout(r, 350));
      if (signal.aborted) throw new Error('cancelada');
      return (await chamarCotacoes<{ resultados: ResultadoBusca[] }>({ action: 'buscar', q })).resultados;
    },
  });
}

/** Compra ou venda (regra 7: com conta escolhida, sai/entra dinheiro na conta). */
export function useRegistrarOperacao() {
  const qc = useQueryClient();
  const invalidar = useInvalidarFinancas();
  return useMutation({
    mutationFn: async (d: {
      ticker: string;
      tipo: 'acao' | 'fii' | 'cripto';
      nome: string | null;
      lado: 'compra' | 'venda';
      quantidade: number;
      precoCentavos: number;
      taxasCentavos: number;
      data: string;
      contaId: string | null;
    }) => {
      const { data, error } = await supabase.rpc('registrar_operacao', {
        p_ticker: d.ticker,
        p_tipo_ativo: d.tipo,
        p_nome: d.nome,
        p_lado: d.lado,
        p_quantidade: d.quantidade,
        p_preco_unitario_centavos: d.precoCentavos,
        p_taxas_centavos: d.taxasCentavos,
        p_data: d.data,
        p_conta_id: d.contaId,
      });
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: chaveCarteira }), invalidar()]),
  });
}

/** Excluir a operação apaga também o lançamento na conta (cascade). */
export function useExcluirOperacao() {
  const qc = useQueryClient();
  const invalidar = useInvalidarFinancas();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('operacoes_investimento').delete().eq('id', id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: chaveCarteira }), invalidar()]),
  });
}

// ---------------------------------------------------------------- eventos da agenda

export type Evento = Tables<'eventos'>;
export const chaveEventos = ['eventos'] as const;

/** Eventos de hoje em diante (e os de até 7 dias atrás, para ainda aparecerem como "passados"). */
export function useEventos() {
  return useQuery({
    queryKey: chaveEventos,
    queryFn: () =>
      ok<Evento[]>(
        supabase
          .from('eventos')
          .select('*')
          .gte('data', hojeISO(-7))
          .order('data')
          .order('hora', { nullsFirst: true }),
      ),
  });
}

export function useEvento(id: string | undefined) {
  return useQuery({
    queryKey: [...chaveEventos, id],
    enabled: !!id,
    queryFn: () => ok<Evento>(supabase.from('eventos').select('*').eq('id', id!).single()),
  });
}

export type DadosEvento = Pick<Evento, 'titulo' | 'data' | 'hora' | 'observacao' | 'avisar_dia_antes' | 'avisar_no_dia'>;

export function useSalvarEvento() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...dados }: DadosEvento & { id?: string }) => {
      const { error } = id
        ? await supabase.from('eventos').update(dados).eq('id', id)
        : await supabase.from('eventos').insert(dados);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: chaveEventos }),
  });
}

export function useExcluirEvento() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('eventos').delete().eq('id', id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: chaveEventos }),
  });
}
