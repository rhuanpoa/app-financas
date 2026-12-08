// Investimentos (como no app-investimento): carteira de ações, FIIs e cripto a partir das
// operações (preço médio, cotação, lucro/prejuízo), gráfico de evolução, alocação × meta,
// aportes e meta do ano. Renda fixa e afins continuam como antes, com valor atualizado à mão.
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import Svg, { Defs, LinearGradient, Line, Path, Rect, Stop } from 'react-native-svg';

import { CLASSES, Selo } from '@/components/carteira-ui';
import { Campo, Texto, TelaRolavel } from '@/components/ui';
import {
  type Investimento,
  type OperacaoInvestimento,
  useAtualizarCotacoes,
  useAtualizarInvestimento,
  useCotacoes,
  useCriarInvestimento,
  useExcluirInvestimento,
  useExcluirOperacao,
  useInvestimentos,
  useOperacoes,
  useSaldos,
} from '@/lib/api';
import {
  type Ativo,
  type Classe,
  type Cotacao,
  type TipoAtivo,
  alocacao,
  ativos as calcularAtivos,
  evolucao,
  formatQuantidade,
  posicoes,
  totais,
} from '@/lib/carteira';
import { centavosParaCampo, formatBRL, formatData, hojeISO, mascaraData, parseBRL, parseData } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth';
import { alvoToque, cores, espaco, fontes, raio } from '@/theme';
import type { Enums } from '@/types/database';

type TipoInv = Enums<'tipo_investimento'>;

const TIPOS: { tipo: TipoInv; nome: string; cor: string }[] = [
  { tipo: 'renda_fixa', nome: 'Renda fixa', cor: cores.entrada },
  { tipo: 'tesouro', nome: 'Tesouro', cor: cores.destaque },
  { tipo: 'acoes', nome: 'Ações', cor: cores.saida },
  { tipo: 'fiis', nome: 'FIIs', cor: cores.roxo },
  { tipo: 'reserva', nome: 'Reserva', cor: cores.ciano },
  { tipo: 'outro', nome: 'Outro', cor: cores.amarelo },
];
const infoTipo = (t: TipoInv) => TIPOS.find((x) => x.tipo === t) ?? TIPOS[TIPOS.length - 1];

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const SEM_COTACOES = new Map<string, Cotacao>();

/** 0,079 → "7,9%" */
function pct(fracao: number, casas = 1) {
  return `${(fracao * 100).toFixed(casas).replace('.', ',')}%`;
}
const sinal = (v: number) => (v > 0 ? '+ ' : v < 0 ? '− ' : '');
const corDe = (v: number) => (v > 0 ? cores.entrada : v < 0 ? cores.saida : cores.textoSecundario);
/** Preço com fração de centavo (preço médio) → R$ com 2 casas. */
const brl = (centavos: number) => formatBRL(Math.round(centavos));
const custoOp = (o: OperacaoInvestimento) => Math.round(Number(o.quantidade) * o.preco_unitario_centavos);

export default function Investir() {
  const investimentos = useInvestimentos();
  const saldos = useSaldos();
  const operacoes = useOperacoes();
  const [formAberto, setFormAberto] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);

  // ---- renda variável (operações + cotação)
  const ops = (operacoes.data ?? []).map((o) => ({ ...o, quantidade: Number(o.quantidade) }));
  const abertas = posicoes(ops);
  const tickers = [...new Set(ops.map((o) => o.ticker))];
  const atualizacao = useAtualizarCotacoes(abertas.map((p) => ({ ticker: p.ticker, tipo: p.tipo })));
  const cotacoes = useCotacoes(tickers);
  const mapaCot = cotacoes.data ?? SEM_COTACOES;
  const linhas = calcularAtivos(ops, mapaCot);
  const rv = totais(linhas);
  const variacaoHoje = linhas.reduce(
    (s, a) => (a.semCotacao ? s : s + a.valor - a.valor / (1 + a.variacaoDia / 100)),
    0,
  );

  // ---- renda fixa e outros (valor atualizado à mão)
  const lista = investimentos.data ?? [];
  const rfAtual = lista.reduce((s, i) => s + i.valor_atual_centavos, 0);
  const rfAplicado = lista.reduce((s, i) => s + i.valor_aplicado_centavos, 0);

  const patrimonio = rv.valor + rfAtual;
  const investido = rv.investido + rfAplicado;
  const lucro = patrimonio - investido;

  const hoje = hojeISO();
  const mesAtual = hoje.slice(0, 7);
  const anoAtual = hoje.slice(0, 4);
  const aportesDesde = (prefixo: string) =>
    ops
      .filter((o) => o.lado === 'compra' && o.data.startsWith(prefixo))
      .reduce((s, o) => s + custoOp(o) + o.taxas_centavos, 0) +
    lista.filter((i) => i.data_aplicacao.startsWith(prefixo)).reduce((s, i) => s + i.valor_aplicado_centavos, 0);
  const aportesMes = aportesDesde(mesAtual);
  const aportesAno = aportesDesde(anoAtual);

  const fracoes = alocacao(linhas, rfAtual);
  const carregando = investimentos.isLoading || operacoes.isLoading;
  const erroCarregar = investimentos.isError;

  const atualizar = () => {
    investimentos.refetch();
    saldos.refetch();
    operacoes.refetch();
    cotacoes.refetch();
    atualizacao.refetch();
  };

  return (
    <TelaRolavel atualizando={investimentos.isRefetching || operacoes.isRefetching} onAtualizar={atualizar}>
      <FundoVerde />
      <View style={estilos.cabecalho}>
        <Texto style={{ fontFamily: fontes.bold, fontSize: 22 }}>Investimentos</Texto>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/nova-operacao')}
          style={({ pressed }) => [estilos.botaoPilula, pressed && { opacity: 0.8 }]}>
          <Texto style={estilos.botaoPilulaTexto}>+ Nova operação</Texto>
        </Pressable>
      </View>

      {erroCarregar ? (
        <Texto variante="legenda">Não foi possível carregar os investimentos. Puxe para tentar de novo.</Texto>
      ) : (
        <>
          <View style={{ gap: 4, paddingVertical: 4 }}>
            <Texto style={{ fontSize: 13, color: cores.textoSecundario }}>Patrimônio investido</Texto>
            <Texto style={estilos.patrimonio} numberOfLines={1} adjustsFontSizeToFit>
              {formatBRL(patrimonio)}
            </Texto>
            {investido > 0 && (
              <Texto style={{ fontSize: 13, color: corDe(lucro) }}>
                {sinal(lucro)}
                {formatBRL(Math.abs(lucro))} de rendimento ({pct(Math.abs(lucro) / investido)})
              </Texto>
            )}
            {Math.round(variacaoHoje) !== 0 && (
              <Texto style={{ fontSize: 12, color: cores.textoSecundario }}>
                Hoje na bolsa:{' '}
                <Texto style={{ fontSize: 12, color: corDe(variacaoHoje) }}>
                  {sinal(variacaoHoje)}
                  {formatBRL(Math.abs(Math.round(variacaoHoje)))}
                </Texto>
              </Texto>
            )}
          </View>

          <View style={estilos.grade}>
            <Kpi rotulo="Total investido" valor={formatBRL(investido)} />
            <Kpi
              rotulo="Lucro / prejuízo"
              valor={`${sinal(lucro)}${formatBRL(Math.abs(lucro))}`}
              cor={corDe(lucro)}
              detalhe={investido ? `${sinal(lucro)}${pct(Math.abs(lucro) / investido)}` : undefined}
            />
          </View>
          <View style={estilos.grade}>
            <Kpi rotulo={`Aportes em ${MESES[Number(hoje.slice(5, 7)) - 1]}`} valor={formatBRL(aportesMes)} />
            <MetaDoAno aportesAno={aportesAno} />
          </View>

          {ops.length > 0 && <GraficoEvolucao ops={ops} cotacoes={mapaCot} />}

          {patrimonio > 0 && <AlocacaoMeta fracoes={fracoes} total={patrimonio} />}

          {/* ---------------- ações, FIIs e cripto */}
          <View style={estilos.cabecalho}>
            <Texto style={{ fontFamily: fontes.semibold, fontSize: 16 }}>Ações, FIIs e cripto</Texto>
            {rv.valor > 0 && <Texto style={{ fontSize: 13, fontFamily: fontes.semibold }}>{formatBRL(rv.valor)}</Texto>}
          </View>
          <StatusCotacoes
            temAtivos={abertas.length > 0}
            erro={atualizacao.error?.message}
            atualizandoAgora={atualizacao.isFetching}
            atualizadoEm={ultimaCotacao(linhas, mapaCot)}
            erros={atualizacao.data?.erros}
          />
          {operacoes.isError ? (
            <Texto variante="legenda">
              {/schema cache|does not exist/.test(operacoes.error.message)
                ? 'A carteira ainda não foi criada no banco (falta rodar o SQL no Supabase).'
                : `Não foi possível carregar a carteira (${operacoes.error.message}). Puxe para tentar de novo.`}
            </Texto>
          ) : carregando ? (
            <Texto variante="legenda">Carregando…</Texto>
          ) : (
            <Carteira linhas={linhas} ops={ops} />
          )}

          {/* ---------------- renda fixa e outros */}
          <View style={[estilos.cabecalho, { marginTop: espaco.sm }]}>
            <Texto style={{ fontFamily: fontes.semibold, fontSize: 16 }}>Renda fixa e outros</Texto>
            <Pressable
              accessibilityRole="button"
              onPress={() => setFormAberto((v) => !v)}
              hitSlop={8}
              style={({ pressed }) => [estilos.botaoContorno, pressed && { opacity: 0.8 }]}>
              <Texto style={{ color: cores.entrada, fontFamily: fontes.semibold, fontSize: 13 }}>
                {formAberto ? 'Fechar' : '+ Cadastrar'}
              </Texto>
            </Pressable>
          </View>

          {formAberto && <FormInvestimento onFechar={() => setFormAberto(false)} />}

          {carregando ? null : lista.length === 0 ? (
            <View style={[estilos.cartao, { alignItems: 'center' }]}>
              <Texto variante="legenda" style={{ textAlign: 'center' }}>
                CDB, Tesouro, reserva… cadastre aqui e atualize o valor quando quiser.
              </Texto>
            </View>
          ) : (
            <View style={{ gap: espaco.sm }}>
              {lista.map((i) =>
                editando === i.id ? (
                  <EditarAtivo key={i.id} inv={i} onFechar={() => setEditando(null)} />
                ) : (
                  <LinhaAtivo key={i.id} inv={i} onPress={() => setEditando(i.id)} />
                ),
              )}
            </View>
          )}
        </>
      )}
    </TelaRolavel>
  );
}

function Kpi({ rotulo, valor, cor, detalhe }: { rotulo: string; valor: string; cor?: string; detalhe?: string }) {
  return (
    <View style={[estilos.cartaoPequeno, { flex: 1 }]}>
      <Texto style={{ fontSize: 12, color: cores.textoSecundario }}>{rotulo}</Texto>
      <Texto style={[estilos.valorPequeno, cor ? { color: cor } : null]} numberOfLines={1} adjustsFontSizeToFit>
        {valor}
      </Texto>
      {detalhe && <Texto style={{ fontSize: 11, color: cor ?? cores.textoSecundario }}>{detalhe}</Texto>}
    </View>
  );
}

/** Data/hora da cotação mais antiga entre os ativos da carteira (a mais "velha" manda). */
function ultimaCotacao(linhas: Ativo[], mapa: Map<string, Cotacao>) {
  let menor: string | null = null;
  for (const a of linhas) {
    const em = (mapa.get(a.ticker) as (Cotacao & { atualizado_em?: string }) | undefined)?.atualizado_em;
    if (em && (!menor || em < menor)) menor = em;
  }
  return menor;
}

function StatusCotacoes({
  temAtivos,
  erro,
  erros,
  atualizandoAgora,
  atualizadoEm,
}: {
  temAtivos: boolean;
  erro?: string;
  erros?: string[];
  atualizandoAgora: boolean;
  atualizadoEm: string | null;
}) {
  if (!temAtivos) return null;
  let texto: string;
  let cor: string = cores.textoSecundario;
  if (erro) {
    texto = erro;
    cor = cores.saida;
  } else if (atualizandoAgora) texto = 'Atualizando cotações…';
  else if (atualizadoEm) {
    const d = new Date(atualizadoEm);
    const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const dia = d.toLocaleDateString('pt-BR');
    const hojeBR = new Date().toLocaleDateString('pt-BR');
    texto = `Cotações de ${dia === hojeBR ? 'hoje' : dia}, ${hora} (B3 com atraso de ~15 min)`;
  } else texto = 'Sem cotação ainda: valores pelo preço médio.';
  return (
    <View style={{ gap: 2, marginTop: -4 }}>
      <Texto style={{ fontSize: 12, color: cor }}>{texto}</Texto>
      {!erro && erros && erros.length > 0 && (
        <Texto style={{ fontSize: 12, color: cores.saida }}>Sem cotação: {erros.map((e) => e.split(':')[0]).join(', ')}</Texto>
      )}
    </View>
  );
}

// ------------------------------------------------------------------ gráfico de evolução
const PERIODOS = [
  { rotulo: '1M', meses: 1 },
  { rotulo: '6M', meses: 6 },
  { rotulo: '1A', meses: 12 },
] as const;

function mesesAtras(meses: number) {
  const d = new Date();
  d.setMonth(d.getMonth() - meses);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function GraficoEvolucao({ ops, cotacoes }: { ops: Parameters<typeof evolucao>[0]; cotacoes: Map<string, Cotacao> }) {
  const [periodo, setPeriodo] = useState<(typeof PERIODOS)[number]['rotulo']>('6M');
  const [largura, setLargura] = useState(0);
  const meses = PERIODOS.find((p) => p.rotulo === periodo)?.meses ?? 6;
  const pontos = evolucao(ops, cotacoes, mesesAtras(meses));
  const ALTURA = 140;

  let conteudo;
  if (pontos.length < 2) {
    conteudo = (
      <View style={{ height: ALTURA, alignItems: 'center', justifyContent: 'center' }}>
        <Texto variante="legenda" style={{ textAlign: 'center' }}>
          O gráfico aparece quando as cotações forem carregadas.
        </Texto>
      </View>
    );
  } else {
    const valores = pontos.flatMap((p) => [p.valor, p.investido]);
    let min = Math.min(...valores);
    let max = Math.max(...valores);
    const folga = Math.max((max - min) * 0.1, 100);
    min -= folga;
    max += folga;
    const x = (i: number) => (i / (pontos.length - 1)) * largura;
    const y = (v: number) => ALTURA - ((v - min) / (max - min)) * ALTURA;
    const linha = (campo: 'valor' | 'investido') =>
      pontos.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[campo]).toFixed(1)}`).join(' ');
    const ultimo = pontos[pontos.length - 1];
    const primeiro = pontos[0];
    const cor = ultimo.valor >= ultimo.investido ? cores.entrada : cores.saida;
    const area = `${linha('valor')} L${largura},${ALTURA} L0,${ALTURA} Z`;
    // Variação no período, descontando o dinheiro que entrou (aportes) ou saiu (vendas).
    const ganho = ultimo.valor - primeiro.valor - (ultimo.investido - primeiro.investido);
    conteudo = (
      <>
        <Texto style={{ fontSize: 12, color: cores.textoSecundario }}>
          No período:{' '}
          <Texto style={{ fontSize: 12, color: corDe(ganho), fontFamily: fontes.semibold }}>
            {sinal(ganho)}
            {formatBRL(Math.abs(ganho))}
          </Texto>{' '}
          de valorização
        </Texto>
        {largura > 0 && (
          <Svg width={largura} height={ALTURA}>
            <Defs>
              <LinearGradient id="areaEvolucao" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={cor} stopOpacity={0.25} />
                <Stop offset="1" stopColor={cor} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Path d={area} fill="url(#areaEvolucao)" />
            <Path d={linha('investido')} stroke={cores.textoSecundario} strokeWidth={1.5} strokeDasharray="4 4" fill="none" />
            <Path d={linha('valor')} stroke={cor} strokeWidth={2} fill="none" strokeLinejoin="round" />
            <Line x1={0} y1={ALTURA - 0.5} x2={largura} y2={ALTURA - 0.5} stroke={cores.divisoria} strokeWidth={1} />
          </Svg>
        )}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Texto style={{ fontSize: 11, color: cores.textoSecundario }}>{formatData(primeiro.data)}</Texto>
          <Texto style={{ fontSize: 11, color: cores.textoSecundario }}>{formatData(ultimo.data)}</Texto>
        </View>
        <View style={{ flexDirection: 'row', gap: 16 }}>
          <Legenda cor={cor} texto="Valor de mercado" />
          <Legenda cor={cores.textoSecundario} texto="Investido" tracejado />
        </View>
      </>
    );
  }

  return (
    <View style={estilos.cartao} onLayout={(e) => setLargura(Math.floor(e.nativeEvent.layout.width - 28))}>
      <View style={estilos.cabecalho}>
        <Texto style={{ fontFamily: fontes.semibold, fontSize: 14 }}>Evolução (ações, FIIs e cripto)</Texto>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          {PERIODOS.map((p) => (
            <Pressable
              key={p.rotulo}
              accessibilityRole="button"
              accessibilityState={{ selected: periodo === p.rotulo }}
              onPress={() => setPeriodo(p.rotulo)}
              hitSlop={6}
              style={[estilos.periodo, periodo === p.rotulo && { backgroundColor: cores.entradaFundo, borderColor: cores.entrada }]}>
              <Texto style={{ fontSize: 12, fontFamily: fontes.semibold }}>{p.rotulo}</Texto>
            </Pressable>
          ))}
        </View>
      </View>
      {conteudo}
    </View>
  );
}

function Legenda({ cor, texto, tracejado }: { cor: string; texto: string; tracejado?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 14, height: 0, borderTopWidth: 2, borderColor: cor, borderStyle: tracejado ? 'dashed' : 'solid' }} />
      <Texto style={{ fontSize: 11, color: cores.textoSecundario }}>{texto}</Texto>
    </View>
  );
}

// ------------------------------------------------------------------ alocação × meta
type Metas = Partial<Record<Classe, number>>; // em % (0–100)

function AlocacaoMeta({ fracoes, total }: { fracoes: Record<Classe, number>; total: number }) {
  const { session } = useAuth();
  const metas: Metas = session?.user.user_metadata?.metas_alocacao ?? {};
  const temMetas = CLASSES.some((c) => (metas[c.classe] ?? 0) > 0);
  const [editando, setEditando] = useState(false);
  const [textos, setTextos] = useState<Record<Classe, string>>({ acao: '', fii: '', cripto: '', renda_fixa: '' });
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const visiveis = CLASSES.filter((c) => fracoes[c.classe] > 0 || (metas[c.classe] ?? 0) > 0);
  const numeros = Object.fromEntries(
    CLASSES.map((c) => [c.classe, Number(textos[c.classe].replace(',', '.')) || 0]),
  ) as Record<Classe, number>;
  const soma = Object.values(numeros).reduce((s, v) => s + v, 0);

  const abrir = () => {
    setTextos(
      Object.fromEntries(CLASSES.map((c) => [c.classe, metas[c.classe] ? String(metas[c.classe]).replace('.', ',') : ''])) as Record<
        Classe,
        string
      >,
    );
    setErro(null);
    setEditando(true);
  };

  const salvar = async () => {
    if (soma !== 0 && Math.abs(soma - 100) > 0.01) return setErro(`As metas somam ${soma.toString().replace('.', ',')}%; precisam dar 100%.`);
    setSalvando(true);
    const { error } = await supabase.auth.updateUser({ data: { metas_alocacao: soma === 0 ? {} : numeros } });
    setSalvando(false);
    if (error) return setErro(error.message);
    setEditando(false);
  };

  return (
    <View style={estilos.cartao}>
      <View style={estilos.cabecalho}>
        <Texto style={{ fontFamily: fontes.semibold, fontSize: 14 }}>Alocação {temMetas ? '× meta' : ''}</Texto>
        {!editando && (
          <Pressable accessibilityRole="button" onPress={abrir} hitSlop={8} style={{ padding: 4 }}>
            <Texto style={{ color: cores.entrada, fontSize: 13, fontFamily: fontes.medio }}>
              {temMetas ? 'Editar metas' : 'Definir metas'}
            </Texto>
          </Pressable>
        )}
      </View>

      <View style={estilos.barra}>
        {visiveis.map((c) => (
          <View key={c.classe} style={{ flex: fracoes[c.classe], backgroundColor: c.cor }} />
        ))}
      </View>

      {editando ? (
        <View style={{ gap: 10 }}>
          {CLASSES.map((c) => (
            <View key={c.classe} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={[estilos.ponto, { backgroundColor: c.cor }]} />
              <Texto style={{ flex: 1, fontSize: 13 }}>{c.nome}</Texto>
              <Texto style={{ fontSize: 12, color: cores.textoSecundario }}>atual {pct(fracoes[c.classe], 0)}</Texto>
              <TextInput
                value={textos[c.classe]}
                onChangeText={(t) => setTextos((v) => ({ ...v, [c.classe]: t.replace(/[^\d,]/g, '') }))}
                placeholder="0"
                placeholderTextColor={cores.textoSecundario}
                keyboardType="decimal-pad"
                maxLength={5}
                accessibilityLabel={`Meta de ${c.nome} em %`}
                style={estilos.campoPct}
              />
              <Texto style={{ fontSize: 13, color: cores.textoSecundario }}>%</Texto>
            </View>
          ))}
          <Texto style={{ fontSize: 12, color: Math.abs(soma - 100) < 0.01 || soma === 0 ? cores.textoSecundario : cores.saida }}>
            Soma: {soma.toString().replace('.', ',')}% {soma === 0 ? '(deixe tudo vazio para tirar as metas)' : ''}
          </Texto>
          {erro && <Texto style={{ color: cores.saida, fontSize: 13 }}>{erro}</Texto>}
          <View style={{ flexDirection: 'row', gap: espaco.sm }}>
            <Pressable accessibilityRole="button" onPress={() => setEditando(false)} style={[estilos.botaoSec, { flex: 1 }]}>
              <Texto style={{ fontFamily: fontes.semibold, fontSize: 14 }}>Cancelar</Texto>
            </Pressable>
            <View style={{ flex: 1 }}>
              <BotaoVerde onPress={salvar} carregando={salvando}>
                Salvar metas
              </BotaoVerde>
            </View>
          </View>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          {visiveis.map((c) => {
            const atual = fracoes[c.classe];
            const meta = (metas[c.classe] ?? 0) / 100;
            const falta = Math.round(meta * total - atual * total);
            return (
              <View key={c.classe} style={{ gap: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={[estilos.ponto, { backgroundColor: c.cor }]} />
                  <Texto style={{ flex: 1, fontSize: 13, color: '#C4CAD4' }}>{c.nome}</Texto>
                  <Texto style={{ fontSize: 13, fontFamily: fontes.semibold }}>{pct(atual, 0)}</Texto>
                  {temMetas && (
                    <Texto style={{ fontSize: 12, color: cores.textoSecundario, minWidth: 64, textAlign: 'right' }}>
                      meta {pct(meta, 0)}
                    </Texto>
                  )}
                </View>
                {temMetas && (
                  <>
                    <View style={estilos.trilho}>
                      <View style={{ width: `${Math.min(atual, 1) * 100}%`, height: '100%', backgroundColor: c.cor, borderRadius: 3 }} />
                      {meta > 0 && <View style={[estilos.marcaMeta, { left: `${Math.min(meta, 1) * 100}%` }]} />}
                    </View>
                    <Texto style={{ fontSize: 11, color: cores.textoSecundario }}>
                      {Math.abs(falta) < total * 0.01
                        ? 'Na meta'
                        : falta > 0
                          ? `Aportar ${formatBRL(falta)} para chegar na meta`
                          : `${formatBRL(-falta)} acima da meta`}
                    </Texto>
                  </>
                )}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

// ------------------------------------------------------------------ carteira (ativos)
type FiltroClasse = 'todos' | TipoAtivo;
const ROTULO_FILTRO: Record<FiltroClasse, string> = { todos: 'Todos', acao: 'Ações', fii: 'FIIs', cripto: 'Cripto' };

function Carteira({ linhas, ops }: { linhas: Ativo[]; ops: OperacaoInvestimento[] }) {
  const [filtro, setFiltro] = useState<FiltroClasse>('todos');
  const [aberto, setAberto] = useState<string | null>(null);

  const abertos = new Set(linhas.map((a) => a.ticker));
  const encerrados = [...new Map(ops.filter((o) => !abertos.has(o.ticker)).map((o) => [o.ticker, o])).values()];
  const classes = (['acao', 'fii', 'cripto'] as const).filter((t) => linhas.some((a) => a.tipo === t));
  const filtroValido = filtro === 'todos' || classes.includes(filtro) ? filtro : 'todos';
  const visiveis = linhas.filter((a) => filtroValido === 'todos' || a.tipo === filtroValido);

  if (linhas.length === 0 && encerrados.length === 0) {
    return (
      <View style={[estilos.cartao, { alignItems: 'center' }]}>
        <Texto variante="legenda" style={{ textAlign: 'center' }}>
          Nenhuma ação, FII ou cripto ainda. Toque em “+ Nova operação” e registre a compra com quantidade e
          preço pago: o app calcula o preço médio e o rendimento pela cotação.
        </Texto>
      </View>
    );
  }

  return (
    <View style={{ gap: espaco.sm }}>
      {classes.length > 1 && (
        <View style={estilos.chips}>
          {(['todos', ...classes] as FiltroClasse[]).map((f) => (
            <ChipVerde key={f} rotulo={ROTULO_FILTRO[f]} ativo={filtroValido === f} onPress={() => setFiltro(f)} />
          ))}
        </View>
      )}
      {visiveis.map((a) => (
        <CartaoAtivo
          key={a.ticker}
          ativo={a}
          ops={ops.filter((o) => o.ticker === a.ticker)}
          aberto={aberto === a.ticker}
          onPress={() => setAberto((t) => (t === a.ticker ? null : a.ticker))}
        />
      ))}
      {encerrados.length > 0 && (
        <>
          <Texto variante="legenda" style={{ marginTop: 4 }}>
            Posições encerradas
          </Texto>
          {encerrados.map((o) => (
            <Encerrado
              key={o.ticker}
              ticker={o.ticker}
              ops={ops.filter((x) => x.ticker === o.ticker)}
              aberto={aberto === o.ticker}
              onPress={() => setAberto((t) => (t === o.ticker ? null : o.ticker))}
            />
          ))}
        </>
      )}
    </View>
  );
}

function CartaoAtivo({ ativo: a, ops, aberto, onPress }: { ativo: Ativo; ops: OperacaoInvestimento[]; aberto: boolean; onPress: () => void }) {
  return (
    <View style={[estilos.cartaoAtivo, aberto && { borderColor: cores.entrada }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: aberto }}
        accessibilityHint="Mostra as compras e vendas deste ativo"
        onPress={onPress}
        style={({ pressed }) => [{ gap: 10 }, pressed && { opacity: 0.8 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Texto style={{ fontSize: 15, fontFamily: fontes.bold }}>{a.ticker}</Texto>
              <Selo tipo={a.tipo} />
            </View>
            {a.nome && (
              <Texto style={{ fontSize: 12, color: cores.textoSecundario }} numberOfLines={1}>
                {a.nome}
              </Texto>
            )}
          </View>
          <View style={{ alignItems: 'flex-end', gap: 2 }}>
            <Texto style={{ fontSize: 15, fontFamily: fontes.semibold }}>{formatBRL(a.valor)}</Texto>
            <Texto style={{ fontSize: 12, color: corDe(a.lucro) }}>
              {sinal(a.lucro)}
              {formatBRL(Math.abs(a.lucro))} ({sinal(a.lucro)}
              {pct(Math.abs(a.lucroPct))})
            </Texto>
          </View>
        </View>
        <View style={estilos.metricas}>
          <Metrica rotulo="Qtd." valor={formatQuantidade(a.quantidade)} />
          <Metrica rotulo="Preço médio" valor={brl(a.precoMedio)} />
          <Metrica
            rotulo={a.semCotacao ? 'Cotação' : `Atual (${a.variacaoDia >= 0 ? '+' : ''}${a.variacaoDia.toFixed(2).replace('.', ',')}%)`}
            valor={a.semCotacao ? '—' : brl(a.precoAtual)}
            cor={a.semCotacao ? undefined : corDe(a.variacaoDia)}
          />
          <Metrica rotulo="Carteira" valor={pct(a.peso)} />
        </View>
      </Pressable>
      {aberto && <Operacoes ticker={a.ticker} tipo={a.tipo} nome={a.nome} ops={ops} podeVender />}
    </View>
  );
}

function Encerrado({ ticker, ops, aberto, onPress }: { ticker: string; ops: OperacaoInvestimento[]; aberto: boolean; onPress: () => void }) {
  const tipo = ops[0].tipo_ativo as TipoAtivo;
  const nome = ops.find((o) => o.nome)?.nome ?? null;
  // Resultado realizado: vendas − compras (com taxas).
  const resultado = ops.reduce(
    (s, o) => s + (o.lado === 'venda' ? custoOp(o) - o.taxas_centavos : -(custoOp(o) + o.taxas_centavos)),
    0,
  );
  return (
    <View style={[estilos.cartaoAtivo, aberto && { borderColor: cores.entrada }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: aberto }}
        onPress={onPress}
        style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 8 }, pressed && { opacity: 0.8 }]}>
        <Texto style={{ fontSize: 14, fontFamily: fontes.semibold, color: cores.textoSecundario }}>{ticker}</Texto>
        <Selo tipo={tipo} />
        <View style={{ flex: 1 }} />
        <Texto style={{ fontSize: 12, color: corDe(resultado) }}>
          {sinal(resultado)}
          {formatBRL(Math.abs(resultado))} realizado
        </Texto>
      </Pressable>
      {aberto && <Operacoes ticker={ticker} tipo={tipo} nome={nome} ops={ops} />}
    </View>
  );
}

function Metrica({ rotulo, valor, cor }: { rotulo: string; valor: string; cor?: string }) {
  return (
    <View style={{ flexBasis: '50%', flexGrow: 1, gap: 1, paddingVertical: 2 }}>
      <Texto style={{ fontSize: 11, color: cores.textoSecundario }} numberOfLines={1}>
        {rotulo}
      </Texto>
      <Texto style={{ fontSize: 13, fontFamily: fontes.semibold, color: cor ?? cores.texto }} numberOfLines={1}>
        {valor}
      </Texto>
    </View>
  );
}

function Operacoes({
  ticker,
  tipo,
  nome,
  ops,
  podeVender,
}: {
  ticker: string;
  tipo: TipoAtivo;
  nome: string | null;
  ops: OperacaoInvestimento[];
  podeVender?: boolean;
}) {
  const excluir = useExcluirOperacao();
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const ir = (lado: 'compra' | 'venda') =>
    router.push({ pathname: '/nova-operacao', params: { ticker, tipo, nome: nome ?? ticker, lado } });

  return (
    <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: cores.divisoria, paddingTop: 10 }}>
      {[...ops].reverse().map((o) => {
        const compra = o.lado === 'compra';
        const total = compra ? custoOp(o) + o.taxas_centavos : custoOp(o) - o.taxas_centavos;
        return (
          <View key={o.id} style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Texto style={{ fontSize: 13 }}>
                  <Texto style={{ fontSize: 13, fontFamily: fontes.semibold, color: compra ? cores.entrada : cores.saida }}>
                    {compra ? 'Compra' : 'Venda'}
                  </Texto>{' '}
                  · {formatData(o.data)}
                </Texto>
                <Texto style={{ fontSize: 12, color: cores.textoSecundario }} numberOfLines={2}>
                  {formatQuantidade(Number(o.quantidade))} × {formatBRL(o.preco_unitario_centavos)}
                  {o.taxas_centavos ? ` + ${formatBRL(o.taxas_centavos)} de taxas` : ''}
                  {o.conta_id ? '' : ' · sem conta'}
                </Texto>
              </View>
              <Texto style={{ fontSize: 13, fontFamily: fontes.semibold }}>{formatBRL(total)}</Texto>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Excluir operação"
                onPress={() => setConfirmando((c) => (c === o.id ? null : o.id))}
                hitSlop={8}
                style={estilos.botaoX}>
                <Texto style={{ color: cores.textoSecundario, fontSize: 16 }}>×</Texto>
              </Pressable>
            </View>
            {confirmando === o.id && (
              <View style={{ gap: 6 }}>
                <Texto variante="legenda">
                  Excluir esta {compra ? 'compra' : 'venda'}?
                  {o.conta_id ? ' O lançamento na conta também é apagado.' : ''}
                </Texto>
                <View style={{ flexDirection: 'row', gap: espaco.sm }}>
                  <Pressable accessibilityRole="button" onPress={() => setConfirmando(null)} style={[estilos.botaoSec, { flex: 1 }]}>
                    <Texto style={{ fontFamily: fontes.semibold, fontSize: 14 }}>Não</Texto>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={excluir.isPending}
                    onPress={() => {
                      setErro(null);
                      excluir.mutate(o.id, { onSuccess: () => setConfirmando(null), onError: (e) => setErro(e.message) });
                    }}
                    style={[estilos.botaoSec, { flex: 1, borderColor: cores.saida }]}>
                    <Texto style={{ fontFamily: fontes.semibold, fontSize: 14, color: cores.saida }}>
                      {excluir.isPending ? 'Excluindo…' : 'Excluir'}
                    </Texto>
                  </Pressable>
                </View>
              </View>
            )}
          </View>
        );
      })}
      {erro && <Texto style={{ color: cores.saida, fontSize: 13 }}>{erro}</Texto>}
      <View style={{ flexDirection: 'row', gap: espaco.sm, marginTop: 2 }}>
        <Pressable
          accessibilityRole="button"
          onPress={() => ir('compra')}
          style={({ pressed }) => [estilos.botaoSec, { flex: 1, borderColor: cores.entrada }, pressed && { opacity: 0.8 }]}>
          <Texto style={{ fontFamily: fontes.semibold, fontSize: 14, color: cores.entrada }}>Comprar mais</Texto>
        </Pressable>
        {podeVender && (
          <Pressable
            accessibilityRole="button"
            onPress={() => ir('venda')}
            style={({ pressed }) => [estilos.botaoSec, { flex: 1, borderColor: cores.saida }, pressed && { opacity: 0.8 }]}>
            <Texto style={{ fontFamily: fontes.semibold, fontSize: 14, color: cores.saida }}>Vender</Texto>
          </Pressable>
        )}
      </View>
    </View>
  );
}


function FundoVerde() {
  return (
    <View pointerEvents="none" style={estilos.fundoTopo}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="topoVerde" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#0E2E24" stopOpacity={0.95} />
            <Stop offset="1" stopColor={cores.fundo} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#topoVerde)" />
      </Svg>
    </View>
  );
}

function LinhaAtivo({ inv, onPress }: { inv: Investimento; onPress: () => void }) {
  const t = infoTipo(inv.tipo);
  const ganho = inv.valor_atual_centavos - inv.valor_aplicado_centavos;
  const fr = ganho / inv.valor_aplicado_centavos;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Toque para atualizar o valor"
      onPress={onPress}
      style={({ pressed }) => [estilos.ativo, pressed && { opacity: 0.8 }]}>
      <View style={[estilos.faixa, { backgroundColor: t.cor }]} />
      <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
        <Texto style={{ fontSize: 14, fontFamily: fontes.medio }} numberOfLines={1}>
          {inv.nome}
        </Texto>
        <Texto style={{ fontSize: 12, color: cores.textoSecundario }} numberOfLines={1}>
          {t.nome}
          {inv.instituicao ? ` · ${inv.instituicao}` : ''}
        </Texto>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Texto style={{ fontSize: 14, fontFamily: fontes.semibold }}>{formatBRL(inv.valor_atual_centavos)}</Texto>
        <Texto style={{ fontSize: 12, color: ganho > 0 ? cores.entrada : ganho < 0 ? cores.saida : cores.textoSecundario }}>
          {ganho > 0 ? '+ ' : ganho < 0 ? '− ' : ''}
          {pct(Math.abs(fr))}
        </Texto>
      </View>
    </Pressable>
  );
}

function FormInvestimento({ onFechar }: { onFechar: () => void }) {
  const saldos = useSaldos();
  const criar = useCriarInvestimento();
  const [nome, setNome] = useState('');
  const [tipo, setTipo] = useState<TipoInv>('renda_fixa');
  const [instituicao, setInstituicao] = useState('');
  const [valor, setValor] = useState('');
  const [data, setData] = useState(formatData(hojeISO()));
  const contas = saldos.data ?? [];
  // Undefined = ainda não escolheu: usa a primeira conta. null = não debitar.
  const [contaEscolhida, setContaEscolhida] = useState<string | null | undefined>(undefined);
  const contaId = contaEscolhida === undefined ? (contas[0]?.conta_id ?? null) : contaEscolhida;
  const [erro, setErro] = useState<string | null>(null);

  const salvar = () => {
    setErro(null);
    const centavos = parseBRL(valor);
    const iso = parseData(data);
    if (!nome.trim()) return setErro('Informe o nome do ativo.');
    if (centavos === null || centavos <= 0) return setErro('Valor inválido. Use o formato 1.234,56.');
    if (!iso) return setErro('Data inválida. Use dd/mm/aaaa.');
    criar.mutate(
      { nome: nome.trim(), tipo, valorCentavos: centavos, data: iso, contaId, instituicao: instituicao.trim() },
      { onSuccess: onFechar, onError: (e) => setErro(e.message) },
    );
  };

  return (
    <View style={[estilos.cartao, { borderColor: cores.entrada, gap: 10 }]}>
      <Texto style={{ fontFamily: fontes.semibold, fontSize: 15 }}>Cadastrar investimento</Texto>
      <Campo rotulo="Nome do ativo" placeholder="Ex.: CDB Banco X 110% CDI" value={nome} onChangeText={setNome} maxLength={80} />
      <View style={estilos.chips}>
        {TIPOS.map((t) => (
          <ChipVerde key={t.tipo} rotulo={t.nome} ativo={tipo === t.tipo} onPress={() => setTipo(t.tipo)} />
        ))}
      </View>
      <Campo
        rotulo="Instituição (opcional)"
        placeholder="Ex.: Banco do Brasil, Corretora"
        value={instituicao}
        onChangeText={setInstituicao}
        maxLength={60}
      />
      <View style={{ flexDirection: 'row', gap: espaco.sm }}>
        <View style={{ flex: 1 }}>
          <Campo
            rotulo="Valor aplicado"
            placeholder="R$ 0,00"
            value={valor}
            onChangeText={setValor}
            keyboardType="numbers-and-punctuation"
          />
        </View>
        <View style={{ flex: 1 }}>
          <Campo
            rotulo="Data"
            value={data}
            onChangeText={(t) => setData(mascaraData(t))}
            keyboardType="number-pad"
            maxLength={10}
          />
        </View>
      </View>
      <View style={{ gap: 6 }}>
        <Texto variante="legenda">Debitar da conta</Texto>
        <View style={estilos.chips}>
          {contas.map((c) => (
            <ChipVerde
              key={c.conta_id}
              rotulo={`${c.nome} · saldo ${formatBRL(c.saldo_centavos)}`}
              ativo={contaId === c.conta_id}
              onPress={() => setContaEscolhida(c.conta_id)}
            />
          ))}
          <ChipVerde rotulo="Não debitar (já investido)" ativo={contaId === null} onPress={() => setContaEscolhida(null)} />
        </View>
      </View>
      {erro && <Texto style={{ color: cores.saida, fontSize: 13 }}>{erro}</Texto>}
      <BotaoVerde onPress={salvar} carregando={criar.isPending}>
        Salvar investimento
      </BotaoVerde>
    </View>
  );
}

function EditarAtivo({ inv, onFechar }: { inv: Investimento; onFechar: () => void }) {
  const saldos = useSaldos();
  const atualizar = useAtualizarInvestimento();
  const excluir = useExcluirInvestimento();
  const [nome, setNome] = useState(inv.nome);
  const [instituicao, setInstituicao] = useState(inv.instituicao ?? '');
  const [valorAtual, setValorAtual] = useState(centavosParaCampo(inv.valor_atual_centavos));
  const [confirmar, setConfirmar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const conta = saldos.data?.find((c) => c.conta_id === inv.conta_origem_id);

  const salvar = () => {
    setErro(null);
    const centavos = parseBRL(valorAtual);
    if (!nome.trim()) return setErro('Informe o nome do ativo.');
    if (centavos === null || centavos < 0) return setErro('Valor inválido. Use o formato 1.234,56.');
    atualizar.mutate(
      { id: inv.id, nome: nome.trim(), instituicao: instituicao.trim() || null, valor_atual_centavos: centavos },
      { onSuccess: onFechar, onError: (e) => setErro(e.message) },
    );
  };

  return (
    <View style={[estilos.cartao, { borderColor: infoTipo(inv.tipo).cor, gap: 10 }]}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Texto style={{ fontFamily: fontes.semibold, fontSize: 15 }}>Atualizar ativo</Texto>
        <Pressable accessibilityRole="button" onPress={onFechar} hitSlop={8} style={{ padding: 4 }}>
          <Texto style={{ color: cores.textoSecundario, fontSize: 13 }}>Fechar</Texto>
        </Pressable>
      </View>
      <Texto variante="legenda">
        Aplicado {formatBRL(inv.valor_aplicado_centavos)} em {formatData(inv.data_aplicacao)}
        {conta ? ` · saiu de ${conta.nome}` : ''}
      </Texto>
      <Campo rotulo="Nome do ativo" value={nome} onChangeText={setNome} maxLength={80} />
      <Campo rotulo="Instituição" value={instituicao} onChangeText={setInstituicao} maxLength={60} />
      <Campo
        rotulo="Valor atual (veja no app do banco ou corretora)"
        value={valorAtual}
        onChangeText={setValorAtual}
        keyboardType="numbers-and-punctuation"
      />
      {erro && <Texto style={{ color: cores.saida, fontSize: 13 }}>{erro}</Texto>}
      <BotaoVerde onPress={salvar} carregando={atualizar.isPending}>
        Salvar
      </BotaoVerde>
      {confirmar ? (
        <View style={{ gap: espaco.sm }}>
          <Texto variante="legenda">
            Excluir “{inv.nome}”?
            {inv.conta_origem_id ? ' A saída da conta também é apagada e o valor volta para o saldo.' : ''}
          </Texto>
          <View style={{ flexDirection: 'row', gap: espaco.sm }}>
            <Pressable accessibilityRole="button" onPress={() => setConfirmar(false)} style={[estilos.botaoSec, { flex: 1 }]}>
              <Texto style={{ fontFamily: fontes.semibold, fontSize: 14 }}>Não</Texto>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={excluir.isPending}
              onPress={() => excluir.mutate(inv.id, { onError: (e) => setErro(e.message) })}
              style={[estilos.botaoSec, { flex: 1, borderColor: cores.saida }]}>
              <Texto style={{ fontFamily: fontes.semibold, fontSize: 14, color: cores.saida }}>
                {excluir.isPending ? 'Excluindo…' : 'Excluir'}
              </Texto>
            </Pressable>
          </View>
        </View>
      ) : (
        <Pressable accessibilityRole="button" onPress={() => setConfirmar(true)} style={{ alignSelf: 'center', padding: espaco.sm }}>
          <Texto style={{ color: cores.saida, fontFamily: fontes.medio, fontSize: 13 }}>Excluir investimento</Texto>
        </Pressable>
      )}
    </View>
  );
}

/** Meta de aportes do ano, guardada no perfil do usuário (user_metadata). */
function MetaDoAno({ aportesAno }: { aportesAno: number }) {
  const { session } = useAuth();
  const meta = Number(session?.user.user_metadata?.meta_investimento_ano_centavos) || 0;
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState('');
  const [salvando, setSalvando] = useState(false);

  const salvar = async () => {
    if (salvando) return;
    const centavos = texto.trim() ? parseBRL(texto) : 0;
    if (centavos === null || centavos < 0) return setEditando(false);
    setSalvando(true);
    await supabase.auth.updateUser({ data: { meta_investimento_ano_centavos: centavos } });
    setSalvando(false);
    setEditando(false);
  };

  if (editando) {
    return (
      <View style={[estilos.cartaoPequeno, { flex: 1 }]}>
        <Texto style={{ fontSize: 12, color: cores.textoSecundario }}>Meta do ano</Texto>
        <TextInput
          autoFocus
          value={texto}
          onChangeText={setTexto}
          placeholder="0,00"
          placeholderTextColor={cores.textoSecundario}
          keyboardType="numbers-and-punctuation"
          onSubmitEditing={salvar}
          onBlur={salvar}
          editable={!salvando}
          style={estilos.campoMeta}
        />
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Toque para definir a meta de aportes do ano"
      onPress={() => {
        setTexto(meta ? centavosParaCampo(meta) : '');
        setEditando(true);
      }}
      style={({ pressed }) => [estilos.cartaoPequeno, { flex: 1 }, pressed && { opacity: 0.8 }]}>
      <Texto style={{ fontSize: 12, color: cores.textoSecundario }}>Meta do ano</Texto>
      {meta ? (
        <>
          <Texto style={estilos.valorPequeno} numberOfLines={1} adjustsFontSizeToFit>
            {formatBRL(meta)}
          </Texto>
          <View style={estilos.barraMeta}>
            <View style={{ width: `${Math.min(aportesAno / meta, 1) * 100}%`, height: '100%', backgroundColor: cores.entrada, borderRadius: 2 }} />
          </View>
          <Texto style={{ fontSize: 11, color: cores.textoSecundario }}>{pct(aportesAno / meta, 0)} aportado</Texto>
        </>
      ) : (
        <Texto style={[estilos.valorPequeno, { color: cores.entrada, fontSize: 15 }]}>Definir meta</Texto>
      )}
    </Pressable>
  );
}

function ChipVerde({ rotulo, ativo, onPress }: { rotulo: string; ativo: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: ativo }}
      onPress={onPress}
      style={[estilos.chip, ativo && { borderColor: cores.entrada, backgroundColor: cores.entradaFundo }]}>
      <Texto style={{ fontSize: 13, fontFamily: fontes.medio }}>{rotulo}</Texto>
    </Pressable>
  );
}

function BotaoVerde({ children, onPress, carregando }: { children: string; onPress: () => void; carregando?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={carregando}
      style={({ pressed }) => [estilos.botaoVerde, (pressed || carregando) && { opacity: 0.75 }]}>
      <Texto style={{ color: cores.fundo, fontFamily: fontes.semibold, fontSize: 15 }}>
        {carregando ? 'Salvando…' : children}
      </Texto>
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  fundoTopo: { position: 'absolute', top: 0, left: 0, right: 0, height: 320 },
  cabecalho: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  botaoPilula: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: raio.chip,
    backgroundColor: cores.entrada,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botaoPilulaTexto: { color: cores.fundo, fontFamily: fontes.semibold, fontSize: 13 },
  patrimonio: { fontFamily: fontes.bold, fontSize: 36, letterSpacing: -1 },
  cartao: {
    backgroundColor: cores.cartao,
    borderColor: cores.borda,
    borderWidth: 1,
    borderRadius: raio.cartao,
    padding: 14,
    gap: 12,
  },
  barra: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', gap: 2 },
  legenda: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 },
  legendaItem: { width: '50%', flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 12 },
  ponto: { width: 8, height: 8, borderRadius: 4 },
  cartaoPequeno: {
    backgroundColor: cores.cartao,
    borderColor: cores.borda,
    borderWidth: 1,
    borderRadius: raio.item,
    padding: 12,
    gap: 4,
  },
  valorPequeno: { fontFamily: fontes.semibold, fontSize: 17 },
  barraMeta: { height: 4, borderRadius: 2, backgroundColor: cores.inativo, overflow: 'hidden', marginTop: 4 },
  campoMeta: {
    height: alvoToque,
    borderRadius: raio.campo,
    borderWidth: 1,
    borderColor: cores.entrada,
    backgroundColor: cores.campo,
    color: cores.texto,
    paddingHorizontal: 10,
    fontSize: 16,
    fontFamily: fontes.medio,
  },
  ativo: {
    backgroundColor: cores.cartao,
    borderColor: cores.borda,
    borderWidth: 1,
    borderRadius: raio.item,
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 60,
  },
  faixa: { width: 4, alignSelf: 'stretch', borderRadius: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: raio.chip,
    borderWidth: 1,
    borderColor: cores.borda,
    backgroundColor: cores.campo,
    justifyContent: 'center',
  },
  botaoVerde: {
    minHeight: alvoToque,
    borderRadius: raio.campo,
    backgroundColor: cores.entrada,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botaoSec: {
    minHeight: alvoToque,
    borderRadius: raio.campo,
    borderWidth: 1,
    borderColor: cores.borda,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grade: { flexDirection: 'row', gap: 10 },
  botaoContorno: {
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: raio.chip,
    borderWidth: 1,
    borderColor: cores.entrada,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodo: {
    minWidth: 36,
    height: 28,
    paddingHorizontal: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: cores.borda,
    alignItems: 'center',
    justifyContent: 'center',
  },
  campoPct: {
    width: 56,
    height: 40,
    borderRadius: raio.campo,
    borderWidth: 1,
    borderColor: cores.borda,
    backgroundColor: cores.campo,
    color: cores.texto,
    textAlign: 'right',
    paddingHorizontal: 8,
    fontSize: 15,
    fontFamily: fontes.medio,
  },
  trilho: { height: 6, borderRadius: 3, backgroundColor: cores.inativo, position: 'relative' },
  marcaMeta: { position: 'absolute', top: -3, width: 2, height: 12, marginLeft: -1, backgroundColor: cores.texto, borderRadius: 1 },
  cartaoAtivo: {
    backgroundColor: cores.cartao,
    borderColor: cores.borda,
    borderWidth: 1,
    borderRadius: raio.item,
    padding: 14,
    gap: 10,
  },
  metricas: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 6 },
  botaoX: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
});
