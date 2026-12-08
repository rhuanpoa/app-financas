// Investimentos (design/05-investimentos.html): patrimônio, rendimento, alocação,
// aportes do mês, meta do ano e lista de ativos. Cadastrar gera a saída da conta (regra 7).
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { Campo, Texto, TelaRolavel } from '@/components/ui';
import {
  type Investimento,
  useAtualizarInvestimento,
  useCriarInvestimento,
  useExcluirInvestimento,
  useInvestimentos,
  useSaldos,
} from '@/lib/api';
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

/** 0,079 → "7,9%" */
function pct(fracao: number, casas = 1) {
  return `${(fracao * 100).toFixed(casas).replace('.', ',')}%`;
}

export default function Investir() {
  const investimentos = useInvestimentos();
  const saldos = useSaldos();
  const [formAberto, setFormAberto] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);

  const lista = investimentos.data ?? [];
  const atual = lista.reduce((s, i) => s + i.valor_atual_centavos, 0);
  const aplicado = lista.reduce((s, i) => s + i.valor_aplicado_centavos, 0);
  const rendimento = atual - aplicado;

  const hoje = hojeISO();
  const mesAtual = hoje.slice(0, 7);
  const anoAtual = hoje.slice(0, 4);
  const aportesMes = lista
    .filter((i) => i.data_aplicacao.slice(0, 7) === mesAtual)
    .reduce((s, i) => s + i.valor_aplicado_centavos, 0);
  const aportesAno = lista
    .filter((i) => i.data_aplicacao.slice(0, 4) === anoAtual)
    .reduce((s, i) => s + i.valor_aplicado_centavos, 0);

  const alocacao = TIPOS.map((t) => ({
    ...t,
    valor: lista.filter((i) => i.tipo === t.tipo).reduce((s, i) => s + i.valor_atual_centavos, 0),
  })).filter((a) => a.valor > 0);

  const atualizar = () => {
    investimentos.refetch();
    saldos.refetch();
  };

  return (
    <TelaRolavel atualizando={investimentos.isRefetching} onAtualizar={atualizar}>
      <FundoVerde />
      <View style={estilos.cabecalho}>
        <Texto style={{ fontFamily: fontes.bold, fontSize: 22 }}>Investimentos</Texto>
        <Pressable
          accessibilityRole="button"
          onPress={() => setFormAberto((v) => !v)}
          style={({ pressed }) => [estilos.botaoPilula, pressed && { opacity: 0.8 }]}>
          <Texto style={estilos.botaoPilulaTexto}>{formAberto ? 'Fechar' : '+ Cadastrar'}</Texto>
        </Pressable>
      </View>

      {formAberto && <FormInvestimento onFechar={() => setFormAberto(false)} />}

      {investimentos.isError ? (
        <Texto variante="legenda">Não foi possível carregar os investimentos. Puxe para tentar de novo.</Texto>
      ) : (
        <>
          <View style={{ gap: 4, paddingVertical: 4 }}>
            <Texto style={{ fontSize: 13, color: cores.textoSecundario }}>Patrimônio investido</Texto>
            <Texto style={estilos.patrimonio} numberOfLines={1} adjustsFontSizeToFit>
              {formatBRL(atual)}
            </Texto>
            {aplicado > 0 && (
              <Texto style={{ fontSize: 13, color: rendimento >= 0 ? cores.entrada : cores.saida }}>
                {rendimento >= 0 ? '+ ' : '− '}
                {formatBRL(Math.abs(rendimento))} de rendimento ({pct(Math.abs(rendimento) / aplicado)})
              </Texto>
            )}
          </View>

          {alocacao.length > 0 && (
            <View style={estilos.cartao}>
              <Texto style={{ fontFamily: fontes.semibold, fontSize: 14 }}>Alocação da carteira</Texto>
              <View style={estilos.barra}>
                {alocacao.map((a) => (
                  <View key={a.tipo} style={{ flex: a.valor, backgroundColor: a.cor }} />
                ))}
              </View>
              <View style={estilos.legenda}>
                {alocacao.map((a) => (
                  <View key={a.tipo} style={estilos.legendaItem}>
                    <View style={[estilos.ponto, { backgroundColor: a.cor }]} />
                    <Texto style={{ flex: 1, fontSize: 12, color: '#C4CAD4' }}>{a.nome}</Texto>
                    <Texto style={{ fontSize: 12, fontFamily: fontes.semibold }}>{pct(a.valor / atual, 0)}</Texto>
                  </View>
                ))}
              </View>
            </View>
          )}

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={[estilos.cartaoPequeno, { flex: 1 }]}>
              <Texto style={{ fontSize: 12, color: cores.textoSecundario }}>
                Aportes em {MESES[Number(hoje.slice(5, 7)) - 1]}
              </Texto>
              <Texto style={estilos.valorPequeno} numberOfLines={1} adjustsFontSizeToFit>
                {formatBRL(aportesMes)}
              </Texto>
            </View>
            <MetaDoAno aportesAno={aportesAno} />
          </View>

          <Texto style={{ fontFamily: fontes.semibold, fontSize: 16 }}>Meus ativos</Texto>
          {investimentos.isLoading ? (
            <Texto variante="legenda">Carregando…</Texto>
          ) : lista.length === 0 ? (
            <View style={[estilos.cartao, { alignItems: 'center' }]}>
              <Texto variante="legenda" style={{ textAlign: 'center' }}>
                Nenhum investimento ainda. Toque em “+ Cadastrar” para registrar o primeiro.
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
});
