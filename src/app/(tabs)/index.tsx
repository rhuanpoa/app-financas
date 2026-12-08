// Início (design/01-dashboard.html): saldo total com a linha do mês, entradas e saídas,
// previsão do mês (regra 3), orçamento (regra 8), gastos por categoria, contas e
// próximos vencimentos.
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { BotaoPerfil, nomeExibicao } from '@/components/menu-perfil';
import { TelaRolavel, Texto } from '@/components/ui';
import {
  useCategorias,
  useGastosCategoriaMes,
  useMovimentoDoMes,
  useProximosVencimentos,
  useResumoMes,
  useSaldos,
  type LancamentoExtrato,
} from '@/lib/api';
import { comTransparencia, iniciaisConta } from '@/lib/contas-ui';
import { formatBRL, hojeISO } from '@/lib/format';
import { useAuth } from '@/providers/auth';
import { cores, espaco, fontes, raio } from '@/theme';

const MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];
const MESES_CURTOS = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];

const primeiroDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);
const nomeMes = (d: Date) => `${MESES[d.getMonth()]} ${d.getFullYear()}`;

export default function Inicio() {
  const { session } = useAuth();
  const nome = nomeExibicao(session?.user.user_metadata?.nome as string | undefined, session?.user.email);
  const [mes, setMes] = useState(() => primeiroDia(new Date()));
  const [escolhendoMes, setEscolhendoMes] = useState(false);

  const saldos = useSaldos();
  const movimento = useMovimentoDoMes(); // sempre o mês atual (linha do saldo)
  const resumo = useResumoMes(mes);
  const gastos = useGastosCategoriaMes(mes);
  const categorias = useCategorias('despesa');
  const proximos = useProximosVencimentos();

  const atualizando =
    saldos.isRefetching || resumo.isRefetching || gastos.isRefetching || proximos.isRefetching;
  const atualizar = () => {
    saldos.refetch();
    movimento.refetch();
    resumo.refetch();
    gastos.refetch();
    categorias.refetch();
    proximos.refetch();
  };

  const contas = saldos.data ?? [];
  const saldoTotal = contas.reduce((s, c) => s + c.saldo_centavos, 0);
  const serie = serieDoSaldo(saldoTotal, contas.map((c) => c.conta_id), movimento.data ?? []);
  const variacao = serie.length ? serie[serie.length - 1] - serie[0] : 0;
  const r = resumo.data;

  return (
    <TelaRolavel atualizando={atualizando} onAtualizar={atualizar}>
      <FundoTopo />

      <View style={estilos.cabecalho}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
          <BotaoPerfil />
          <View style={{ flexShrink: 1 }}>
            <Texto style={{ fontSize: 12, color: cores.textoSecundario }}>Olá,</Texto>
            <Texto style={{ fontFamily: fontes.semibold, fontSize: 15 }} numberOfLines={1}>
              {nome}
            </Texto>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Trocar mês"
          onPress={() => setEscolhendoMes(true)}
          style={({ pressed }) => [estilos.pilulaMes, pressed && { opacity: 0.8 }]}>
          <Texto style={{ fontFamily: fontes.medio, fontSize: 13 }}>{nomeMes(mes)}</Texto>
          <Seta />
        </Pressable>
      </View>

      <View style={{ alignItems: 'center', gap: 6, paddingTop: espaco.sm }}>
        <Texto style={{ fontSize: 13, color: cores.textoSecundario }}>Saldo total em contas</Texto>
        <Texto style={estilos.saldo} numberOfLines={1} adjustsFontSizeToFit>
          {formatBRL(saldoTotal)}
        </Texto>
        {serie.length > 1 && (
          <Texto style={{ fontSize: 13, color: variacao >= 0 ? cores.entrada : cores.saida }}>
            {`${variacao >= 0 ? '↑' : '↓'} ${formatBRL(Math.abs(variacao))} vs mês anterior`}
          </Texto>
        )}
      </View>

      <LinhaSaldo serie={serie} />

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <CartaoValor cor={cores.entrada} rotulo="Entradas" valor={r?.entradaPaga ?? 0} />
        <CartaoValor cor={cores.saida} rotulo="Saídas" valor={r?.gastoPago ?? 0} />
      </View>

      <Previsao mes={mes} r={r} />

      <Orcamento
        mes={mes}
        categorias={categorias.data ?? []}
        gastos={gastos.data ?? []}
      />

      <GastosPorCategoria mes={mes} categorias={categorias.data ?? []} gastos={gastos.data ?? []} />

      <Secao titulo="Contas" link="Extrato" onLink={() => router.push('/contas')}>
        <View style={estilos.cartaoLista}>
          {contas.length === 0 && (
            <Pressable onPress={() => router.push('/conta/nova')} style={estilos.linhaConta}>
              <Texto cor={cores.destaque}>+ Cadastrar a primeira conta</Texto>
            </Pressable>
          )}
          {contas.map((c, i) => (
            <Pressable
              key={c.conta_id}
              accessibilityRole="button"
              onPress={() => router.push('/contas')}
              style={({ pressed }) => [
                estilos.linhaConta,
                i < contas.length - 1 && estilos.divisoria,
                pressed && { backgroundColor: cores.campo },
              ]}>
              <View style={[estilos.iniciais, { backgroundColor: comTransparencia(c.cor, 0.2) }]}>
                <Texto style={{ color: c.cor, fontFamily: fontes.bold, fontSize: 12 }}>
                  {iniciaisConta(c.nome, c.tipo)}
                </Texto>
              </View>
              <Texto style={{ flex: 1, fontFamily: fontes.medio, fontSize: 14 }} numberOfLines={1}>
                {c.nome}
              </Texto>
              <Texto
                style={{
                  fontFamily: fontes.semibold,
                  fontSize: 14,
                  color: c.saldo_centavos < 0 ? cores.saida : cores.texto,
                }}>
                {formatBRL(c.saldo_centavos)}
              </Texto>
            </Pressable>
          ))}
        </View>
      </Secao>

      <Secao titulo="Próximos vencimentos" link="Ver tudo" onLink={() => router.push('/agenda')}>
        {proximos.isSuccess && proximos.data.length === 0 && (
          <View style={estilos.cartao}>
            <Texto cor={cores.textoSecundario}>Nada a vencer. Tudo em dia!</Texto>
          </View>
        )}
        {proximos.data?.map((l) => <Vencimento key={l.id} l={l} />)}
      </Secao>

      {escolhendoMes && (
        <EscolherMes
          atual={mes}
          onEscolher={(m) => {
            setMes(m);
            setEscolhendoMes(false);
          }}
          onFechar={() => setEscolhendoMes(false)}
        />
      )}
    </TelaRolavel>
  );
}

// ---------------------------------------------------------------- saldo

/**
 * Saldo total no fim de cada dia do mês atual, até hoje, voltando a partir do saldo de agora:
 * saldo(dia) = saldo atual − movimentos pagos depois desse dia. O primeiro ponto é o fim
 * do mês anterior. Transferência entre contas próprias não muda o total (regra 6).
 */
function serieDoSaldo(
  saldoAtual: number,
  contasAtivas: string[],
  movimentos: {
    tipo: LancamentoExtrato['tipo'];
    valor_centavos: number;
    conta_id: string;
    conta_destino_id: string | null;
    data_pagamento: string | null;
  }[],
): number[] {
  const ativas = new Set(contasAtivas);
  const hoje = hojeISO();
  const diaHoje = Number(hoje.slice(8, 10));
  const porDia = new Array<number>(diaHoje + 1).fill(0); // índice = dia do mês
  for (const l of movimentos) {
    if (!l.data_pagamento || l.data_pagamento > hoje) continue;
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
  return serie; // serie[0] = fim do mês anterior
}

function LinhaSaldo({ serie }: { serie: number[] }) {
  const L = 354;
  const A = 70;
  if (serie.length < 2) return <View style={{ height: A }} />;
  const min = Math.min(...serie);
  const max = Math.max(...serie);
  const faixa = max - min || 1;
  const pontos = serie.map((v, i) => {
    const x = (i / (serie.length - 1)) * L;
    // linha reta no meio quando o saldo não mudou
    const y = max === min ? A / 2 : 8 + (1 - (v - min) / faixa) * (A - 16);
    return `${x.toFixed(1)} ${y.toFixed(1)}`;
  });
  const linha = `M${pontos.join(' L')}`;
  return (
    // A caixa com altura fixa evita que o gráfico fique com altura zero no navegador.
    <View style={{ height: A, width: '100%' }}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${L} ${A}`} preserveAspectRatio="none">
        <Path d={`${linha} L${L} ${A} L0 ${A}Z`} fill={cores.destaque} opacity={0.12} />
        <Path d={linha} fill="none" stroke={cores.destaque} strokeWidth={2.5} strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

/** Brilho azul atrás do topo, como no design. */
function FundoTopo() {
  return (
    <View pointerEvents="none" style={estilos.fundoTopo}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="topo" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#1C2A4A" stopOpacity={0.9} />
            <Stop offset="1" stopColor={cores.fundo} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#topo)" />
      </Svg>
    </View>
  );
}

function CartaoValor({ cor, rotulo, valor }: { cor: string; rotulo: string; valor: number }) {
  return (
    <View style={[estilos.cartao, { flex: 1, gap: 6 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: cor }} />
        <Texto style={{ fontSize: 12, color: cores.textoSecundario }}>{rotulo}</Texto>
      </View>
      <Texto style={{ fontFamily: fontes.semibold, fontSize: 20 }} numberOfLines={1} adjustsFontSizeToFit>
        {formatBRL(valor)}
      </Texto>
    </View>
  );
}

// ---------------------------------------------------------------- previsão (regra 3)

function Previsao({
  mes,
  r,
}: {
  mes: Date;
  r?: { entradaPrevista: number; entradaPaga: number; gastoPrevisto: number; gastoPago: number; saldoPrevisto: number };
}) {
  const saldo = r?.saldoPrevisto ?? 0;
  return (
    <View style={[estilos.cartao, { gap: 14 }]}>
      <View style={estilos.linhaTitulo}>
        <Texto style={{ fontFamily: fontes.semibold, fontSize: 15 }}>Previsão do mês</Texto>
        <Texto style={{ fontSize: 12, color: cores.textoSecundario }}>{nomeMes(mes)}</Texto>
      </View>
      <BarraPrevisao
        titulo="Entrada prevista"
        verbo="já entrou"
        cor={cores.entrada}
        feito={r?.entradaPaga ?? 0}
        previsto={r?.entradaPrevista ?? 0}
      />
      <BarraPrevisao
        titulo="Gasto previsto"
        verbo="já saiu"
        cor={cores.saida}
        feito={r?.gastoPago ?? 0}
        previsto={r?.gastoPrevisto ?? 0}
      />
      <View style={[estilos.linhaTitulo, { paddingTop: 10, borderTopWidth: 1, borderTopColor: cores.divisoria }]}>
        <Texto style={{ fontSize: 13, color: '#C4CAD4' }}>Saldo previsto no fim do mês</Texto>
        <Texto
          style={{ fontFamily: fontes.semibold, fontSize: 15, color: saldo >= 0 ? cores.entrada : cores.saida }}>
          {`${saldo >= 0 ? '+' : '−'} ${formatBRL(Math.abs(saldo))}`}
        </Texto>
      </View>
    </View>
  );
}

function BarraPrevisao({
  titulo,
  verbo,
  cor,
  feito,
  previsto,
}: {
  titulo: string;
  verbo: string;
  cor: string;
  feito: number;
  previsto: number;
}) {
  const pct = previsto > 0 ? Math.round((feito / previsto) * 100) : 0;
  return (
    <View style={{ gap: 6 }}>
      <View style={estilos.linhaTitulo}>
        <Texto style={{ fontSize: 13, color: '#C4CAD4' }}>{titulo}</Texto>
        <Texto style={{ fontSize: 13, fontFamily: fontes.semibold, color: cor }}>{`${pct}% ${verbo}`}</Texto>
      </View>
      <View style={estilos.trilho8}>
        <View style={{ height: 8, borderRadius: 4, width: `${Math.min(pct, 100)}%`, backgroundColor: cor }} />
      </View>
      <View style={estilos.linhaTitulo}>
        <Texto style={{ fontSize: 12, color: cores.textoSecundario }}>
          {`${formatBRL(feito)} de ${formatBRL(previsto)}`}
        </Texto>
        <Texto style={{ fontSize: 12, color: cores.textoSecundario }}>
          {`Faltam ${formatBRL(Math.max(previsto - feito, 0))}`}
        </Texto>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- orçamento (regra 8)

type Gasto = { categoria_id: string; pago: number; previsto: number };
type Cat = { id: string; nome: string; cor: string; orcamento_mensal_centavos: number | null };

function Orcamento({ mes, categorias, gastos }: { mes: Date; categorias: Cat[]; gastos: Gasto[] }) {
  const comOrcamento = categorias.filter((c) => c.orcamento_mensal_centavos);
  const mesNome = MESES[mes.getMonth()].toLowerCase();

  if (comOrcamento.length === 0) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/categorias')}
        style={[estilos.cartao, { flexDirection: 'row', alignItems: 'center', gap: 14 }]}>
        <Anel pct={0} cor={cores.borda} />
        <View style={{ flex: 1, gap: 3 }}>
          <Texto style={{ fontFamily: fontes.semibold, fontSize: 15 }}>Sem orçamento definido</Texto>
          <Texto style={{ fontSize: 12, color: cores.textoSecundario }}>
            Toque para definir quanto quer gastar por categoria.
          </Texto>
        </View>
      </Pressable>
    );
  }

  const limite = comOrcamento.reduce((s, c) => s + (c.orcamento_mensal_centavos ?? 0), 0);
  const ids = new Set(comOrcamento.map((c) => c.id));
  const usado = gastos.filter((g) => ids.has(g.categoria_id)).reduce((s, g) => s + g.pago, 0);
  const livre = limite - usado;
  const pct = limite > 0 ? usado / limite : 0;
  const cor = pct > 1 ? cores.saida : pct >= 0.8 ? cores.amarelo : cores.entrada;
  const titulo =
    livre >= 0 ? `${formatBRL(livre)} livres no orçamento` : `${formatBRL(-livre)} acima do orçamento`;
  const detalhe =
    pct > 1
      ? `Passou do planejado para ${mesNome}.`
      : pct >= 0.8
        ? `${Math.round(pct * 100)}% do orçamento de ${mesNome} já foi usado.`
        : `Dentro do planejado para ${mesNome}.`;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push('/categorias')}
      style={[estilos.cartao, { flexDirection: 'row', alignItems: 'center', gap: 14 }]}>
      <Anel pct={pct} cor={cor} />
      <View style={{ flex: 1, gap: 3 }}>
        <Texto style={{ fontFamily: fontes.semibold, fontSize: 15 }}>{titulo}</Texto>
        <Texto style={{ fontSize: 12, color: cores.textoSecundario }}>{detalhe}</Texto>
      </View>
    </Pressable>
  );
}

/** Anel de progresso com a % no meio. */
function Anel({ pct, cor }: { pct: number; cor: string }) {
  const R = 21;
  const C = 2 * Math.PI * R;
  const p = Math.min(Math.max(pct, 0), 1);
  return (
    <View style={{ width: 52, height: 52, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={52} height={52} viewBox="0 0 52 52" style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={26} cy={26} r={R} fill="none" stroke={cores.borda} strokeWidth={6} />
        {p > 0 && (
          <Circle
            cx={26}
            cy={26}
            r={R}
            fill="none"
            stroke={cor}
            strokeWidth={6}
            strokeLinecap="round"
            strokeDasharray={`${p * C} ${C}`}
          />
        )}
      </Svg>
      <Texto style={{ fontFamily: fontes.semibold, fontSize: 12 }}>{`${Math.round(pct * 100)}%`}</Texto>
    </View>
  );
}

// ---------------------------------------------------------------- gastos por categoria

function iniciaisCategoria(nome: string) {
  return nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z]/g, '')
    .slice(0, 2)
    .toUpperCase();
}

function GastosPorCategoria({ mes, categorias, gastos }: { mes: Date; categorias: Cat[]; gastos: Gasto[] }) {
  const porId = new Map(gastos.map((g) => [g.categoria_id, g]));
  const total = gastos.reduce((s, g) => s + g.pago, 0);
  const itens = categorias
    .map((c) => ({ c, pago: porId.get(c.id)?.pago ?? 0 }))
    .filter((x) => x.pago > 0)
    .sort((a, b) => b.pago - a.pago);

  return (
    <Secao titulo="Gastos por categoria" link="Ver todas" onLink={() => router.push('/categorias')}>
      {itens.length === 0 ? (
        <View style={estilos.cartao}>
          <Texto cor={cores.textoSecundario}>
            {`Nenhum gasto pago em ${MESES[mes.getMonth()].toLowerCase()}.`}
          </Texto>
        </View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
          {itens.map(({ c, pago }) => {
            const base = c.orcamento_mensal_centavos ?? total;
            const pct = base > 0 ? Math.min(pago / base, 1) : 0;
            const passou = !!c.orcamento_mensal_centavos && pago > c.orcamento_mensal_centavos;
            return (
              <Pressable
                key={c.id}
                accessibilityRole="button"
                onPress={() => router.push('/categorias')}
                style={estilos.cartaoCategoria}>
                <View style={[estilos.bolaCategoria, { backgroundColor: comTransparencia(c.cor, 0.2) }]}>
                  <Texto style={{ color: c.cor, fontFamily: fontes.bold, fontSize: 13 }}>
                    {iniciaisCategoria(c.nome)}
                  </Texto>
                </View>
                <Texto style={{ fontFamily: fontes.medio, fontSize: 13 }} numberOfLines={1}>
                  {c.nome}
                </Texto>
                <Texto style={{ fontFamily: fontes.semibold, fontSize: 15 }}>{formatBRL(pago)}</Texto>
                <View style={estilos.trilho4}>
                  <View
                    style={{
                      height: 4,
                      borderRadius: 2,
                      width: `${pct * 100}%`,
                      backgroundColor: passou ? cores.saida : c.cor,
                    }}
                  />
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </Secao>
  );
}

// ---------------------------------------------------------------- vencimentos

function Vencimento({ l }: { l: LancamentoExtrato }) {
  const atrasado = l.data_vencimento < hojeISO();
  const [, m, d] = l.data_vencimento.split('-');
  const cor = l.tipo === 'receita' ? cores.entrada : l.tipo === 'transferencia' ? cores.destaqueClaro : cores.saida;
  let titulo = l.descricao;
  if (l.parcela_numero && l.parcelamento) titulo += ` · parcela ${l.parcela_numero}/${l.parcelamento.num_parcelas}`;
  const meta = [l.conta?.nome ?? '—'];
  if (l.recorrencia_id) meta.push('fixo');
  if (atrasado) meta.push('atrasado');

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push(`/lancamento/${l.id}`)}
      style={({ pressed }) => [
        estilos.cartao,
        { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
        pressed && { opacity: 0.8 },
      ]}>
      <View style={{ width: 36, alignItems: 'center' }}>
        <Texto style={{ fontSize: 11, color: atrasado ? cores.saida : cores.textoSecundario }}>
          {MESES_CURTOS[Number(m) - 1]}
        </Texto>
        <Texto style={{ fontFamily: fontes.bold, fontSize: 17, color: atrasado ? cores.saida : cores.texto }}>{d}</Texto>
      </View>
      <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
        <Texto style={{ fontFamily: fontes.medio, fontSize: 14 }} numberOfLines={1}>
          {titulo}
        </Texto>
        <Texto style={{ fontSize: 12, color: atrasado ? cores.saida : cores.textoSecundario }} numberOfLines={1}>
          {meta.join(' · ')}
        </Texto>
      </View>
      <Texto style={{ fontFamily: fontes.semibold, fontSize: 14, color: cor }}>
        {`${l.tipo === 'receita' ? '+ ' : ''}${formatBRL(l.valor_centavos)}`}
      </Texto>
    </Pressable>
  );
}

// ---------------------------------------------------------------- peças

function Secao({
  titulo,
  link,
  onLink,
  children,
}: {
  titulo: string;
  link: string;
  onLink: () => void;
  children: ReactNode;
}) {
  return (
    <View style={{ gap: 10 }}>
      <View style={estilos.linhaTitulo}>
        <Texto style={{ fontFamily: fontes.semibold, fontSize: 16 }}>{titulo}</Texto>
        <Pressable accessibilityRole="link" onPress={onLink} hitSlop={12}>
          <Texto style={{ fontSize: 13, color: cores.destaque }}>{link}</Texto>
        </Pressable>
      </View>
      {children}
    </View>
  );
}

function Seta() {
  return (
    <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={cores.texto} strokeWidth={2}>
      <Path d="m6 9 6 6 6-6" />
    </Svg>
  );
}

/** Lista de meses (12 para trás, 6 para frente) para trocar o mês da tela. */
function EscolherMes({
  atual,
  onEscolher,
  onFechar,
}: {
  atual: Date;
  onEscolher: (d: Date) => void;
  onFechar: () => void;
}) {
  const hoje = primeiroDia(new Date());
  const meses = Array.from({ length: 19 }, (_, i) => new Date(hoje.getFullYear(), hoje.getMonth() + 6 - i, 1));
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onFechar}>
      <Pressable style={estilos.modalFundo} onPress={onFechar} accessibilityLabel="Fechar">
        <View style={estilos.modalCaixa}>
          <ScrollView contentContainerStyle={{ paddingVertical: 6 }}>
            {meses.map((m) => {
              const ativo = m.getTime() === atual.getTime();
              const eHoje = m.getTime() === hoje.getTime();
              return (
                <Pressable
                  key={m.getTime()}
                  accessibilityRole="button"
                  accessibilityState={{ selected: ativo }}
                  onPress={() => onEscolher(m)}
                  style={({ pressed }) => [
                    estilos.opcaoMes,
                    ativo && { backgroundColor: cores.destaqueFundo },
                    pressed && { opacity: 0.7 },
                  ]}>
                  <Texto style={{ fontFamily: ativo ? fontes.semibold : fontes.regular }}>{nomeMes(m)}</Texto>
                  {eHoje && <Texto style={{ fontSize: 12, color: cores.textoSecundario }}>mês atual</Texto>}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </Pressable>
    </Modal>
  );
}

const estilos = StyleSheet.create({
  // top/left/right 0 = borda da área rolável (a posição conta a partir da borda, não do padding)
  fundoTopo: { position: 'absolute', top: 0, left: 0, right: 0, height: 340 },
  cabecalho: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: espaco.sm },
  pilulaMes: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: cores.borda,
    backgroundColor: cores.cartao,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  saldo: { fontFamily: fontes.bold, fontSize: 40, letterSpacing: -1 },
  cartao: {
    backgroundColor: cores.cartao,
    borderWidth: 1,
    borderColor: cores.borda,
    borderRadius: raio.cartao,
    padding: 14,
  },
  cartaoLista: {
    backgroundColor: cores.cartao,
    borderWidth: 1,
    borderColor: cores.borda,
    borderRadius: raio.cartao,
    overflow: 'hidden',
  },
  linhaTitulo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: espaco.sm },
  trilho8: { height: 8, borderRadius: 4, backgroundColor: cores.borda, overflow: 'hidden' },
  trilho4: { height: 4, borderRadius: 2, backgroundColor: cores.borda, overflow: 'hidden' },
  linhaConta: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, minHeight: 56 },
  divisoria: { borderBottomWidth: 1, borderBottomColor: cores.divisoria },
  iniciais: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  cartaoCategoria: {
    width: 140,
    backgroundColor: cores.cartao,
    borderWidth: 1,
    borderColor: cores.borda,
    borderRadius: raio.cartao,
    padding: 12,
    gap: 8,
  },
  bolaCategoria: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  modalFundo: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: espaco.xl },
  modalCaixa: {
    maxHeight: 440,
    width: '100%',
    maxWidth: 360,
    alignSelf: 'center',
    backgroundColor: cores.cartao,
    borderRadius: raio.cartao,
    borderWidth: 1,
    borderColor: cores.borda,
    overflow: 'hidden',
  },
  opcaoMes: {
    minHeight: 48,
    paddingHorizontal: espaco.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
