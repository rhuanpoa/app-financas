// Regras de negócio calculadas no app (sem acesso a banco nem a React), para poderem
// ser testadas isoladamente: `npm test`. As regras que ficam no banco (saldo das contas,
// parcelas, recorrência, previsão do mês) são testadas em supabase/tests/.
//
// Sem imports de runtime: este arquivo roda direto no Node (node --test).

type TipoLancamento = 'receita' | 'despesa' | 'transferencia';

type Movimento = {
  tipo: TipoLancamento;
  valor_centavos: number;
  conta_id: string;
  conta_destino_id: string | null;
};

/** Primeiro e último dia do mês de `ref`, no formato do Postgres (aaaa-mm-dd). */
export function limitesDoMes(ref = new Date()) {
  const a = ref.getFullYear();
  const m = ref.getMonth();
  const pad = (n: number) => String(n).padStart(2, '0');
  const ultimo = new Date(a, m + 1, 0).getDate();
  return { inicio: `${a}-${pad(m + 1)}-01`, fim: `${a}-${pad(m + 1)}-${pad(ultimo)}` };
}

/**
 * Sentido de um lançamento do ponto de vista de uma conta (ou de todas, contaId = null).
 * Transferência entre contas próprias: sai de uma e entra na outra.
 */
export function sentido(
  l: Pick<Movimento, 'tipo' | 'conta_id' | 'conta_destino_id'>,
  contaId: string | null,
): 'entrada' | 'saida' {
  if (l.tipo === 'receita') return 'entrada';
  if (l.tipo === 'despesa') return 'saida';
  if (contaId && l.conta_destino_id === contaId) return 'entrada';
  return 'saida';
}

/**
 * Entrou/saiu no mês. Para uma conta, transferências contam (movem o saldo dela).
 * Para todas as contas, transferências entre contas próprias se anulam e ficam fora
 * (regra 6); a saída para investimento conta como saída.
 */
export function resumirMes(movimentos: Movimento[], contaId: string | null) {
  let entrou = 0;
  let saiu = 0;
  for (const l of movimentos) {
    if (contaId) {
      if (l.conta_id === contaId) {
        if (l.tipo === 'receita') entrou += l.valor_centavos;
        else saiu += l.valor_centavos;
      } else if (l.conta_destino_id === contaId) {
        entrou += l.valor_centavos;
      }
    } else if (l.tipo === 'receita') {
      entrou += l.valor_centavos;
    } else if (l.tipo === 'despesa' || (l.tipo === 'transferencia' && !l.conta_destino_id)) {
      saiu += l.valor_centavos;
    }
  }
  return { entrou, saiu };
}

/**
 * Saldo total no fim de cada dia do mês atual, até `hoje`, voltando a partir do saldo de agora:
 * saldo(dia) = saldo atual − movimentos pagos depois desse dia. O primeiro ponto (índice 0) é o
 * fim do mês anterior. Transferência entre contas próprias não muda o total (regra 6).
 */
export function serieDoSaldo(
  saldoAtual: number,
  contasAtivas: string[],
  movimentos: (Movimento & { data_pagamento: string | null })[],
  hoje: string,
): number[] {
  const ativas = new Set(contasAtivas);
  const mes = hoje.slice(0, 7);
  const diaHoje = Number(hoje.slice(8, 10));
  const porDia = new Array<number>(diaHoje + 1).fill(0); // índice = dia do mês
  for (const l of movimentos) {
    if (!l.data_pagamento || l.data_pagamento > hoje || l.data_pagamento.slice(0, 7) !== mes) continue;
    let delta = 0;
    if (l.tipo === 'receita' && ativas.has(l.conta_id)) delta = l.valor_centavos;
    else if (l.tipo === 'despesa' && ativas.has(l.conta_id)) delta = -l.valor_centavos;
    else if (l.tipo === 'transferencia') {
      if (l.conta_destino_id && ativas.has(l.conta_destino_id)) delta += l.valor_centavos;
      if (ativas.has(l.conta_id)) delta -= l.valor_centavos;
    }
    porDia[Number(l.data_pagamento.slice(8, 10))] += delta;
  }
  const serie = new Array<number>(diaHoje + 1);
  let saldo = saldoAtual;
  for (let d = diaHoje; d >= 0; d--) {
    serie[d] = saldo;
    saldo -= porDia[d];
  }
  return serie;
}

/**
 * Valor de cada parcela (regra 4): divisão inteira em centavos; a diferença vai na última.
 * Mesma conta do banco (public.criar_lancamento).
 */
export function dividirParcelas(totalCentavos: number, n: number): number[] {
  const base = Math.floor(totalCentavos / n);
  const parcelas = new Array<number>(n).fill(base);
  parcelas[n - 1] = totalCentavos - base * (n - 1);
  return parcelas;
}

type Parcela = {
  status: 'previsto' | 'pago';
  data_vencimento: string;
  data_pagamento: string | null;
};

/**
 * Qual parcela mostrar na Agenda para o mês [inicio, fim]:
 * 1. a prevista vencida ou que vence no mês;
 * 2. senão, a que foi paga neste mês (pode ter sido adiantada; mostra com "desfazer");
 * 3. senão, a próxima prevista (para pagar adiantado).
 * Compras já quitadas, sem parcela paga neste mês, não aparecem (null).
 * `parcelas` em ordem de número.
 */
export function parcelaDaVez<P extends Parcela>(parcelas: P[], inicio: string, fim: string) {
  const previstas = parcelas.filter((x) => x.status === 'previsto');
  const devida = previstas.find((x) => x.data_vencimento <= fim);
  if (devida) return { parcela: devida, adiantada: false };
  const pagaNoMes = parcelas.find(
    (x) => x.status === 'pago' && x.data_pagamento && x.data_pagamento >= inicio && x.data_pagamento <= fim,
  );
  if (pagaNoMes) return { parcela: pagaNoMes, adiantada: false };
  if (previstas[0]) return { parcela: previstas[0], adiantada: true };
  return null;
}

/**
 * Saldo previsto numa data (Início): saldo atual + o que ainda vai entrar − o que ainda vai
 * sair, contando os lançamentos previstos (não pagos) com vencimento até essa data, inclusive
 * os atrasados. Transferência entre contas próprias não muda o total; aplicação em
 * investimento (sem conta de destino) é saída.
 */
export function saldoPrevisto(saldoAtual: number, contasAtivas: string[], pendentes: Movimento[]) {
  const ativas = new Set(contasAtivas);
  let aReceber = 0;
  let aPagar = 0;
  for (const l of pendentes) {
    if (l.tipo === 'receita') {
      if (ativas.has(l.conta_id)) aReceber += l.valor_centavos;
    } else if (l.tipo === 'despesa') {
      if (ativas.has(l.conta_id)) aPagar += l.valor_centavos;
    } else {
      const sai = ativas.has(l.conta_id);
      const entra = !!l.conta_destino_id && ativas.has(l.conta_destino_id);
      if (sai && !entra) aPagar += l.valor_centavos;
      if (entra && !sai) aReceber += l.valor_centavos;
    }
  }
  return { aReceber, aPagar, saldo: saldoAtual + aReceber - aPagar };
}
