// Categorias (design/04-categorias.html): despesas/receitas do mês por categoria,
// gráfico de rosca, orçamento (regra 8) e lista expansível com os lançamentos de cada uma.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { Botao, Campo, Segmentado, Texto } from '@/components/ui';
import {
  chaves,
  useCategorias,
  useLancamentosDoMes,
  type Categoria,
  type LancamentoExtrato,
} from '@/lib/api';
import { centavosParaCampo, formatBRL, parseBRL } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { cores, espaco, fontes, raio } from '@/theme';
import type { Enums } from '@/types/database';

const MODOS = ['Despesas', 'Receitas'] as const;
type Modo = (typeof MODOS)[number];
const TIPO: Record<Modo, Enums<'tipo_categoria'>> = { Despesas: 'despesa', Receitas: 'receita' };

const MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];
const MESES_CURTOS = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];

const coresCategoria = [
  '#FF8A5B', '#4C8DFF', '#3DD68C', '#B58CFF', '#F5D547', '#5CC8F0', '#FF6B9A', '#9AA3B2',
];

const SEM_CATEGORIA = 'sem-categoria';

type Grupo = {
  id: string; // id da categoria ou SEM_CATEGORIA
  categoria: Categoria | null;
  nome: string;
  cor: string;
  pago: number;
  previsto: number; // pago + ainda previsto
  itens: LancamentoExtrato[];
};

function agrupar(categorias: Categoria[], lancamentos: LancamentoExtrato[]): Grupo[] {
  const grupos = new Map<string, Grupo>();
  for (const c of categorias) {
    grupos.set(c.id, { id: c.id, categoria: c, nome: c.nome, cor: c.cor, pago: 0, previsto: 0, itens: [] });
  }
  for (const l of lancamentos) {
    const id = l.categoria_id ?? SEM_CATEGORIA;
    let g = grupos.get(id);
    if (!g) {
      g = {
        id,
        categoria: null,
        nome: l.categoria?.nome ?? 'Sem categoria',
        cor: l.categoria?.cor ?? cores.textoSecundario,
        pago: 0,
        previsto: 0,
        itens: [],
      };
      grupos.set(id, g);
    }
    g.previsto += l.valor_centavos;
    if (l.status === 'pago') g.pago += l.valor_centavos;
    g.itens.push(l);
  }
  return [...grupos.values()].sort(
    (a, b) => b.pago - a.pago || b.previsto - a.previsto || a.nome.localeCompare(b.nome, 'pt-BR'),
  );
}

export default function TelaCategorias() {
  const params = useLocalSearchParams<{ tipo?: string; novo?: string }>();
  const [modo, setModo] = useState<Modo>(params.tipo === 'receita' ? 'Receitas' : 'Despesas');
  const [mes, setMes] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [aberta, setAberta] = useState<string | null>(null);
  const [criando, setCriando] = useState(params.novo === '1');
  const [editando, setEditando] = useState<string | null>(null);

  const tipo = TIPO[modo];
  const categorias = useCategorias(tipo);
  const lancamentos = useLancamentosDoMes(tipo, mes);
  const grupos = agrupar(categorias.data ?? [], lancamentos.data ?? []);
  const total = grupos.reduce((s, g) => s + g.pago, 0);
  const totalPrevisto = grupos.reduce((s, g) => s + g.previsto, 0);
  const carregando = categorias.isLoading || lancamentos.isLoading;

  const trocarModo = (m: Modo) => {
    setModo(m);
    setAberta(null);
    setEditando(null);
    setCriando(false);
  };
  const mudarMes = (delta: number) => {
    setMes(new Date(mes.getFullYear(), mes.getMonth() + delta, 1));
    setAberta(null);
  };
  const voltar = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <SafeAreaView style={estilos.tela} edges={['top']}>
      <ScrollView contentContainerStyle={estilos.conteudo} keyboardShouldPersistTaps="handled">
        <View style={estilos.cabecalho}>
          <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={voltar} style={estilos.voltar}>
            <Texto style={{ fontSize: 22, lineHeight: 24 }}>‹</Texto>
          </Pressable>
          <Texto style={estilos.titulo}>Categorias</Texto>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setCriando(true);
              setEditando(null);
            }}
            style={({ pressed }) => [estilos.cadastrar, pressed && { opacity: 0.8 }]}>
            <Texto style={estilos.cadastrarTexto}>+ Cadastrar</Texto>
          </Pressable>
        </View>

        <Segmentado grande opcoes={MODOS} valor={modo} onChange={trocarModo} />

        {criando && (
          <FormCategoria key={`nova-${tipo}`} tipo={tipo} onFechar={() => setCriando(false)} />
        )}

        <View style={estilos.cartaoRosca}>
          <Rosca grupos={grupos} total={total} />
          <View style={{ flex: 1, gap: 4 }}>
            <Texto variante="legenda">{modo === 'Despesas' ? 'Total gasto' : 'Total recebido'}</Texto>
            <Texto style={estilos.total} numberOfLines={1} adjustsFontSizeToFit>
              {formatBRL(total)}
            </Texto>
            {totalPrevisto > total && (
              <Texto variante="legenda">+ {formatBRL(totalPrevisto - total)} previsto</Texto>
            )}
            <View style={estilos.mesNav}>
              <BotaoSeta sentido="anterior" onPress={() => mudarMes(-1)} />
              <Texto variante="legenda" style={{ minWidth: 104, textAlign: 'center' }}>
                {`${MESES[mes.getMonth()]} ${mes.getFullYear()}`}
              </Texto>
              <BotaoSeta sentido="proximo" onPress={() => mudarMes(1)} />
            </View>
          </View>
        </View>

        {carregando && <Texto cor={cores.textoSecundario}>Carregando…</Texto>}
        {(lancamentos.isError || categorias.isError) && (
          <Texto cor={cores.saida}>
            Não foi possível carregar os lançamentos. Verifique a internet e abra a tela de novo.
          </Texto>
        )}

        <View style={{ gap: espaco.sm }}>
          {grupos.map((g) => (
            <CartaoCategoria
              key={g.id}
              g={g}
              modo={modo}
              total={total}
              aberta={aberta === g.id}
              editando={editando === g.id}
              onToggle={() => {
                setAberta(aberta === g.id ? null : g.id);
                setEditando(null);
              }}
              onEditar={() => setEditando(g.id)}
              onFecharEdicao={() => setEditando(null)}
            />
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function BotaoSeta({ sentido, onPress }: { sentido: 'anterior' | 'proximo'; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={sentido === 'anterior' ? 'Mês anterior' : 'Próximo mês'}
      onPress={onPress}
      hitSlop={8}
      style={estilos.seta}>
      <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={cores.textoSecundario} strokeWidth={2.4}>
        <Path d={sentido === 'anterior' ? 'm15 18-6-6 6-6' : 'm9 18 6-6-6-6'} />
      </Svg>
    </Pressable>
  );
}

/** Gráfico de rosca: um arco por categoria, proporcional ao valor pago no mês. */
function Rosca({ grupos, total }: { grupos: Grupo[]; total: number }) {
  const R = 46;
  const C = 2 * Math.PI * R;
  let acumulado = 0;
  return (
    // Gira o desenho todo −90° para os arcos começarem no topo (como no design).
    <Svg
      width={120}
      height={120}
      viewBox="0 0 120 120"
      accessibilityLabel="Distribuição por categoria"
      style={{ transform: [{ rotate: '-90deg' }] }}>
      <Circle cx={60} cy={60} r={R} fill="none" stroke={cores.borda} strokeWidth={16} />
      {total > 0 &&
        grupos
          .filter((g) => g.pago > 0)
          .map((g) => {
            const tamanho = (g.pago / total) * C;
            const arco = (
              <Circle
                key={g.id}
                cx={60}
                cy={60}
                r={R}
                fill="none"
                stroke={g.cor}
                strokeWidth={16}
                strokeDasharray={`${Math.max(tamanho - 2, 0.5)} ${C}`}
                strokeDashoffset={-acumulado}
              />
            );
            acumulado += tamanho;
            return arco;
          })}
    </Svg>
  );
}

function CartaoCategoria({
  g,
  modo,
  total,
  aberta,
  editando,
  onToggle,
  onEditar,
  onFecharEdicao,
}: {
  g: Grupo;
  modo: Modo;
  total: number;
  aberta: boolean;
  editando: boolean;
  onToggle: () => void;
  onEditar: () => void;
  onFecharEdicao: () => void;
}) {
  const despesa = modo === 'Despesas';
  const orcamento = despesa ? g.categoria?.orcamento_mensal_centavos ?? null : null;
  const pctTotal = total > 0 ? Math.round((g.pago / total) * 100) : 0;

  let barra: number; // 0..1
  let nota: string;
  let corBarra = g.cor;
  if (orcamento) {
    barra = Math.min(g.pago / orcamento, 1);
    const resto = orcamento - g.pago;
    nota =
      resto >= 0
        ? `${formatBRL(resto)} restantes de ${formatBRL(orcamento)}`
        : `${formatBRL(-resto)} acima do orçamento de ${formatBRL(orcamento)}`;
    if (resto < 0) corBarra = cores.saida;
  } else {
    barra = total > 0 ? g.pago / total : 0;
    nota =
      g.pago > 0
        ? `${pctTotal}% ${despesa ? 'dos gastos' : 'das entradas'} do mês`
        : despesa
          ? 'Nenhum gasto pago neste mês'
          : 'Nada recebido neste mês';
  }
  if (g.previsto > g.pago) nota += ` · + ${formatBRL(g.previsto - g.pago)} previsto`;

  return (
    <View style={[estilos.cartao, aberta && { borderColor: g.cor }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: aberta }}
        onPress={onToggle}
        style={estilos.cartaoTopo}>
        <View style={estilos.linha}>
          <View style={[estilos.bolinha, { backgroundColor: g.cor }]} />
          <Texto style={estilos.nome} numberOfLines={1}>
            {g.nome}
          </Texto>
          <Texto style={estilos.valor}>{formatBRL(g.pago)}</Texto>
          <Svg
            width={16}
            height={16}
            viewBox="0 0 24 24"
            fill="none"
            stroke={cores.textoSecundario}
            strokeWidth={2}
            style={{ transform: [{ rotate: aberta ? '180deg' : '0deg' }] }}>
            <Path d="m6 9 6 6 6-6" />
          </Svg>
        </View>
        <View style={estilos.trilho}>
          <View style={[estilos.preenchido, { width: `${barra * 100}%`, backgroundColor: corBarra }]} />
        </View>
        <Texto variante="legenda" style={{ fontSize: 12 }}>
          {nota}
        </Texto>
      </Pressable>

      {aberta && (
        <View style={estilos.expandido}>
          {editando && g.categoria ? (
            <View style={{ padding: espaco.md }}>
              <FormCategoria
                tipo={TIPO[modo]}
                categoria={g.categoria}
                onFechar={onFecharEdicao}
              />
            </View>
          ) : (
            <>
              {g.itens.length === 0 && (
                <Texto variante="legenda" style={{ paddingHorizontal: 14, paddingVertical: 12 }}>
                  Nenhum lançamento neste mês.
                </Texto>
              )}
              {g.itens.map((l) => (
                <ItemLancamento key={l.id} l={l} despesa={despesa} />
              ))}
              <View style={estilos.acoes}>
                <Pressable
                  accessibilityRole="link"
                  onPress={() =>
                    router.push({
                      pathname: '/novo-lancamento',
                      params: {
                        tipo: TIPO[modo],
                        ...(g.categoria ? { categoria: g.categoria.id } : {}),
                      },
                    })
                  }
                  style={estilos.acao}>
                  <Texto style={estilos.link}>+ Lançar nesta categoria</Texto>
                </Pressable>
                {g.categoria && (
                  <Pressable accessibilityRole="button" onPress={onEditar} style={estilos.acao}>
                    <Texto style={[estilos.link, { color: cores.textoSecundario }]}>Editar</Texto>
                  </Pressable>
                )}
              </View>
            </>
          )}
        </View>
      )}
    </View>
  );
}

function ItemLancamento({ l, despesa }: { l: LancamentoExtrato; despesa: boolean }) {
  const data = l.data_pagamento ?? l.data_vencimento;
  const [, m, d] = data.split('-');
  const meta = [l.conta?.nome ?? '—'];
  if (l.parcela_numero && l.parcelamento) meta.push(`parcela ${l.parcela_numero}/${l.parcelamento.num_parcelas}`);
  else if (l.recorrencia_id) meta.push('fixo');
  if (l.status === 'previsto') meta.push('previsto');
  const cor = l.status === 'previsto' ? cores.textoSecundario : despesa ? cores.saida : cores.entrada;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push(`/lancamento/${l.id}`)}
      style={({ pressed }) => [estilos.item, pressed && { backgroundColor: cores.campo }]}>
      <View style={estilos.itemData}>
        <Texto style={{ fontFamily: fontes.bold, fontSize: 15 }}>{d}</Texto>
        <Texto style={{ fontSize: 10, color: cores.textoSecundario }}>{MESES_CURTOS[Number(m) - 1]}</Texto>
      </View>
      <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
        <Texto style={{ fontFamily: fontes.medio, fontSize: 13 }} numberOfLines={1}>
          {l.descricao}
        </Texto>
        <Texto style={{ fontSize: 11, color: cores.textoSecundario }} numberOfLines={1}>
          {meta.join(' · ')}
        </Texto>
      </View>
      <Texto style={{ fontFamily: fontes.semibold, fontSize: 13, color: cor }}>
        {`${despesa ? '−' : '+'} ${formatBRL(l.valor_centavos)}`}
      </Texto>
    </Pressable>
  );
}

/** Cadastro / edição de categoria: nome, orçamento mensal (despesas) e cor. */
function FormCategoria({
  tipo,
  categoria,
  onFechar,
}: {
  tipo: Enums<'tipo_categoria'>;
  categoria?: Categoria;
  onFechar: () => void;
}) {
  const qc = useQueryClient();
  const [nome, setNome] = useState(categoria?.nome ?? '');
  const [orcamento, setOrcamento] = useState(
    categoria?.orcamento_mensal_centavos ? centavosParaCampo(categoria.orcamento_mensal_centavos) : '',
  );
  const [cor, setCor] = useState(categoria?.cor ?? coresCategoria[0]);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const atualizar = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: chaves.categorias }),
      qc.invalidateQueries({ queryKey: chaves.lancamentos }),
    ]);

  const salvar = useMutation({
    mutationFn: async () => {
      if (!nome.trim()) throw new Error('Informe o nome.');
      let orc: number | null = null;
      if (tipo === 'despesa' && orcamento.trim()) {
        orc = parseBRL(orcamento);
        if (orc === null || orc < 0) throw new Error('Orçamento inválido. Use o formato 1.234,56.');
        if (orc === 0) orc = null;
      }
      const dados = { nome: nome.trim(), cor, orcamento_mensal_centavos: orc };
      const { error } = categoria
        ? await supabase.from('categorias').update(dados).eq('id', categoria.id)
        : await supabase.from('categorias').insert({ ...dados, tipo });
      if (error) {
        if (error.code === '23505') throw new Error('Já existe uma categoria com esse nome.');
        throw new Error(error.message);
      }
    },
    onSuccess: async () => {
      await atualizar();
      onFechar();
    },
    onError: (e) => setErro(e.message),
  });

  const excluir = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('categorias').delete().eq('id', categoria!.id);
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => {
      await atualizar();
      onFechar();
    },
    onError: (e) => setErro(e.message),
  });

  return (
    <View style={[estilos.form, categoria && estilos.formEmbutido]}>
      <Texto style={{ fontFamily: fontes.semibold, fontSize: 15 }}>
        {categoria ? 'Editar categoria' : tipo === 'despesa' ? 'Nova categoria de despesa' : 'Nova categoria de receita'}
      </Texto>
      <Campo rotulo="Nome" value={nome} onChangeText={setNome} placeholder="ex.: Pets" maxLength={40} />
      {tipo === 'despesa' && (
        <View style={{ gap: espaco.xs }}>
          <Texto variante="legenda">Orçamento mensal (opcional)</Texto>
          <View style={estilos.campoValor}>
            <Texto cor={cores.textoSecundario}>R$</Texto>
            <TextInput
              value={orcamento}
              onChangeText={setOrcamento}
              placeholder="0,00"
              placeholderTextColor={cores.textoSecundario}
              keyboardType="numbers-and-punctuation"
              inputMode="decimal"
              style={estilos.campoValorInput}
            />
          </View>
        </View>
      )}
      <View style={{ gap: espaco.xs }}>
        <Texto variante="legenda">Cor</Texto>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {coresCategoria.map((c) => (
            <Pressable
              key={c}
              accessibilityRole="radio"
              accessibilityLabel={`Cor ${c}`}
              accessibilityState={{ checked: cor === c }}
              onPress={() => setCor(c)}
              style={[estilos.cor, { backgroundColor: c }, cor === c && { borderColor: cores.texto }]}
            />
          ))}
        </View>
      </View>

      {erro && <Texto cor={cores.saida}>{erro}</Texto>}

      <View style={{ flexDirection: 'row', gap: espaco.sm }}>
        <View style={{ flex: 1 }}>
          <Botao variante="secundario" onPress={onFechar}>
            Cancelar
          </Botao>
        </View>
        <View style={{ flex: 1 }}>
          <Botao onPress={() => salvar.mutate()} carregando={salvar.isPending} desabilitado={!nome.trim()}>
            Salvar
          </Botao>
        </View>
      </View>

      {categoria &&
        (confirmarExclusao ? (
          <View style={{ gap: espaco.sm }}>
            <Texto variante="legenda">
              Excluir “{categoria.nome}”? Os lançamentos dela continuam, mas ficam sem categoria.
            </Texto>
            <View style={{ flexDirection: 'row', gap: espaco.sm }}>
              <View style={{ flex: 1 }}>
                <Botao variante="secundario" onPress={() => setConfirmarExclusao(false)}>
                  Não
                </Botao>
              </View>
              <View style={{ flex: 1 }}>
                <Botao onPress={() => excluir.mutate()} carregando={excluir.isPending}>
                  Excluir
                </Botao>
              </View>
            </View>
          </View>
        ) : (
          <Pressable accessibilityRole="button" onPress={() => setConfirmarExclusao(true)} style={{ alignSelf: 'center', padding: espaco.sm }}>
            <Texto style={{ color: cores.saida, fontFamily: fontes.medio, fontSize: 13 }}>Excluir categoria</Texto>
          </Pressable>
        ))}
    </View>
  );
}

const estilos = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  conteudo: {
    padding: 18,
    paddingTop: espaco.md,
    paddingBottom: espaco.xxl,
    gap: espaco.lg,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  cabecalho: { flexDirection: 'row', alignItems: 'center', gap: espaco.md },
  voltar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: cores.cartao,
    borderWidth: 1,
    borderColor: cores.borda,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titulo: { flex: 1, fontFamily: fontes.semibold, fontSize: 18 },
  cadastrar: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: cores.destaque,
    justifyContent: 'center',
  },
  cadastrarTexto: { color: '#fff', fontFamily: fontes.semibold, fontSize: 13 },
  cartaoRosca: {
    backgroundColor: cores.cartao,
    borderWidth: 1,
    borderColor: cores.borda,
    borderRadius: raio.cartao,
    padding: espaco.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
  },
  total: { fontFamily: fontes.bold, fontSize: 24 },
  mesNav: { flexDirection: 'row', alignItems: 'center', gap: 2, marginLeft: -8 },
  seta: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  cartao: {
    backgroundColor: cores.cartao,
    borderWidth: 1,
    borderColor: cores.borda,
    borderRadius: raio.item,
    overflow: 'hidden',
  },
  cartaoTopo: { paddingHorizontal: 14, paddingVertical: espaco.md, gap: espaco.sm },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bolinha: { width: 12, height: 12, borderRadius: 6 },
  nome: { flex: 1, fontFamily: fontes.medio, fontSize: 14 },
  valor: { fontFamily: fontes.semibold, fontSize: 14 },
  trilho: { height: 6, borderRadius: 3, backgroundColor: cores.borda, overflow: 'hidden' },
  preenchido: { height: 6, borderRadius: 3 },
  expandido: { borderTopWidth: 1, borderTopColor: cores.divisoria },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: cores.divisoria,
  },
  itemData: { width: 32, alignItems: 'center' },
  acoes: { flexDirection: 'row', justifyContent: 'space-between' },
  acao: { paddingHorizontal: 14, paddingVertical: espaco.md, minHeight: 44, justifyContent: 'center' },
  link: { color: cores.destaque, fontFamily: fontes.medio, fontSize: 13 },
  form: {
    backgroundColor: cores.cartao,
    borderWidth: 1,
    borderColor: cores.destaque,
    borderRadius: raio.cartao,
    padding: 14,
    gap: espaco.md,
  },
  formEmbutido: { borderWidth: 0, padding: 0, backgroundColor: 'transparent' },
  campoValor: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.sm,
    minHeight: 48,
    backgroundColor: cores.campo,
    borderColor: cores.borda,
    borderWidth: 1,
    borderRadius: raio.campo,
    paddingHorizontal: espaco.md,
  },
  campoValorInput: {
    flex: 1,
    color: cores.texto,
    fontFamily: fontes.regular,
    fontSize: 16,
    minHeight: 46,
    outlineWidth: 0,
  },
  cor: { width: 36, height: 36, borderRadius: 18, borderWidth: 3, borderColor: 'transparent' },
});
