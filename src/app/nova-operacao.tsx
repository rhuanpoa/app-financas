// Nova operação de ações / FIIs / cripto (como no app-investimento): compra ou venda,
// ativo pela busca, quantidade, preço unitário, taxas, data e a conta de onde sai (compra)
// ou para onde vai (venda) o dinheiro. Mostra o total e o novo preço médio.
import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Selo } from '@/components/carteira-ui';
import { Campo, Chip, Segmentado, Texto } from '@/components/ui';
import {
  useAtualizarCotacoes,
  useBuscarAtivos,
  useCotacoes,
  useOperacoes,
  useRegistrarOperacao,
  useSaldos,
  type ResultadoBusca,
} from '@/lib/api';
import { formatQuantidade, novoPrecoMedio, parseQuantidade, posicoes, type TipoAtivo } from '@/lib/carteira';
import { centavosParaCampo, formatBRL, formatData, hojeISO, mascaraData, parseBRL, parseData } from '@/lib/format';
import { cores, espaco, fontes, raio } from '@/theme';

const voltar = () => (router.canGoBack() ? router.back() : router.replace('/investir'));
type Lado = 'Compra' | 'Venda';

export default function NovaOperacao() {
  const params = useLocalSearchParams<{ ticker?: string; tipo?: string; nome?: string; lado?: string }>();
  const inicial: ResultadoBusca | null =
    params.ticker && params.tipo
      ? { ticker: params.ticker, tipo: params.tipo as TipoAtivo, nome: params.nome ?? params.ticker }
      : null;

  const [lado, setLado] = useState<Lado>(params.lado === 'venda' ? 'Venda' : 'Compra');
  const [ativo, setAtivo] = useState<ResultadoBusca | null>(inicial);
  const [busca, setBusca] = useState('');
  const [qtdTexto, setQtdTexto] = useState('');
  const [precoTexto, setPrecoTexto] = useState('');
  const [taxasTexto, setTaxasTexto] = useState('');
  const [dataTexto, setDataTexto] = useState(formatData(hojeISO()));
  const [contaEscolhida, setContaEscolhida] = useState<string | null | undefined>(undefined);
  const [erro, setErro] = useState<string | null>(null);

  const operacoes = useOperacoes();
  const saldos = useSaldos();
  const registrar = useRegistrarOperacao();
  const resultados = useBuscarAtivos(ativo ? '' : busca);
  // Cotação do ativo escolhido (pede para a função atualizar, depois lê da tabela).
  const pedido = ativo ? [{ ticker: ativo.ticker, tipo: ativo.tipo }] : [];
  const atualizacao = useAtualizarCotacoes(pedido);
  const cotacoes = useCotacoes(ativo ? [ativo.ticker] : []);
  const cotacao = ativo ? cotacoes.data?.get(ativo.ticker) : undefined;

  const contas = saldos.data ?? [];
  const contaId = contaEscolhida === undefined ? (contas[0]?.conta_id ?? null) : contaEscolhida;
  const posicao = ativo ? posicoes(operacoes.data ?? []).find((p) => p.ticker === ativo.ticker) : undefined;

  const quantidade = parseQuantidade(qtdTexto);
  // Preço digitado; se vazio, usa a cotação (mostrada como sugestão no campo).
  const precoSugerido = cotacao ? Math.round(cotacao.preco * 100) : null;
  const preco = precoTexto.trim() ? parseBRL(precoTexto) : precoSugerido;
  const taxas = taxasTexto.trim() ? parseBRL(taxasTexto) : 0;
  const dataISO = parseData(dataTexto);
  const compra = lado === 'Compra';
  const bruto = quantidade && preco ? Math.round(quantidade * preco) : 0;
  const total = compra ? bruto + (taxas ?? 0) : bruto - (taxas ?? 0);
  const pmNovo =
    compra && quantidade && preco ? novoPrecoMedio(posicao, quantidade, preco, taxas ?? 0) : null;
  const corLado = compra ? cores.entrada : cores.saida;

  const salvar = () => {
    setErro(null);
    if (!ativo) return setErro('Escolha o ativo.');
    if (!quantidade) return setErro('Informe a quantidade (use vírgula para fração: 0,5).');
    if (!compra && quantidade > (posicao?.quantidade ?? 0) + 1e-9)
      return setErro(`Você tem ${formatQuantidade(posicao?.quantidade ?? 0)} de ${ativo.ticker} para vender.`);
    if (!preco || preco <= 0) return setErro('Informe o preço unitário.');
    if (taxas === null || taxas < 0) return setErro('Taxas inválidas.');
    if (!dataISO) return setErro('Data inválida. Use dd/mm/aaaa.');
    if (dataISO > hojeISO()) return setErro('A data da operação não pode ser no futuro.');
    registrar.mutate(
      {
        ticker: ativo.ticker,
        tipo: ativo.tipo,
        nome: ativo.nome,
        lado: compra ? 'compra' : 'venda',
        quantidade,
        precoCentavos: preco,
        taxasCentavos: taxas,
        data: dataISO,
        contaId,
      },
      { onSuccess: voltar, onError: (e) => setErro(e.message) },
    );
  };

  return (
    <Moldura
      rodape={
        <Pressable
          accessibilityRole="button"
          onPress={salvar}
          disabled={registrar.isPending}
          style={({ pressed }) => [estilos.botaoSalvar, { backgroundColor: corLado }, (pressed || registrar.isPending) && { opacity: 0.75 }]}>
          {registrar.isPending ? (
            <ActivityIndicator color={cores.fundo} />
          ) : (
            <Texto style={{ color: cores.fundo, fontFamily: fontes.semibold, fontSize: 16 }}>
              {compra ? 'Registrar compra' : 'Registrar venda'}
            </Texto>
          )}
        </Pressable>
      }>
      <Segmentado
        grande
        opcoes={['Compra', 'Venda'] as const}
        valor={lado}
        onChange={setLado}
        corAtiva={(v) => (v === 'Compra' ? cores.entrada : cores.saida)}
      />

      {/* ------------------------------------------------ ativo */}
      <View style={{ gap: espaco.sm }}>
        <Texto variante="legenda">Ativo</Texto>
        {ativo ? (
          <View style={estilos.ativoEscolhido}>
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Texto style={{ fontFamily: fontes.bold, fontSize: 16 }}>{ativo.ticker}</Texto>
                <Selo tipo={ativo.tipo} />
              </View>
              <Texto variante="legenda" numberOfLines={1}>
                {ativo.nome}
              </Texto>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setAtivo(null);
                setPrecoTexto('');
              }}
              hitSlop={8}
              style={{ padding: 6 }}>
              <Texto style={{ color: cores.destaqueClaro, fontSize: 13 }}>Trocar</Texto>
            </Pressable>
          </View>
        ) : (
          <>
            <TextInput
              value={busca}
              onChangeText={setBusca}
              placeholder="Busque: PETR4, MXRF11, Bitcoin…"
              placeholderTextColor={cores.textoSecundario}
              autoCapitalize="characters"
              autoCorrect={false}
              style={estilos.campoBusca}
            />
            {busca.trim().length >= 2 && (
              <View style={estilos.listaBusca}>
                {resultados.isFetching && <Texto variante="legenda" style={{ padding: 12 }}>Buscando…</Texto>}
                {resultados.isError && (
                  <Texto variante="legenda" style={{ padding: 12, color: cores.saida }}>
                    {(resultados.error as Error).message}
                  </Texto>
                )}
                {resultados.isSuccess && resultados.data.length === 0 && (
                  <Texto variante="legenda" style={{ padding: 12 }}>Nada encontrado.</Texto>
                )}
                {resultados.data?.map((r, i) => (
                  <Pressable
                    key={r.ticker}
                    accessibilityRole="button"
                    onPress={() => {
                      setAtivo(r);
                      setBusca('');
                    }}
                    style={({ pressed }) => [estilos.itemBusca, i > 0 && estilos.divisoria, pressed && { opacity: 0.7 }]}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Texto style={{ fontFamily: fontes.semibold }}>{r.ticker}</Texto>
                      <Texto variante="legenda" numberOfLines={1}>
                        {r.nome}
                      </Texto>
                    </View>
                    <Selo tipo={r.tipo} />
                  </Pressable>
                ))}
              </View>
            )}
          </>
        )}
        {ativo && (
          <Texto variante="legenda">
            {cotacao
              ? `Cotação ${formatBRL(Math.round(cotacao.preco * 100))}`
              : atualizacao.isFetching || cotacoes.isFetching
                ? 'Buscando cotação…'
                : atualizacao.isError
                  ? (atualizacao.error as Error).message
                  : 'Sem cotação'}
            {posicao
              ? ` · você tem ${formatQuantidade(posicao.quantidade)} · PM ${formatBRL(Math.round(posicao.precoMedio))}`
              : ''}
          </Texto>
        )}
      </View>

      {/* ------------------------------------------------ valores */}
      <View style={estilos.linha2}>
        <View style={{ flex: 1 }}>
          <Campo
            rotulo="Quantidade"
            value={qtdTexto}
            onChangeText={setQtdTexto}
            placeholder="0"
            keyboardType="numbers-and-punctuation"
          />
        </View>
        <View style={{ flex: 1 }}>
          <Campo
            rotulo="Preço unitário"
            value={precoTexto}
            onChangeText={setPrecoTexto}
            placeholder={precoSugerido ? centavosParaCampo(precoSugerido) : '0,00'}
            keyboardType="numbers-and-punctuation"
          />
        </View>
      </View>
      <View style={estilos.linha2}>
        <View style={{ flex: 1 }}>
          <Campo
            rotulo="Taxas (opcional)"
            value={taxasTexto}
            onChangeText={setTaxasTexto}
            placeholder="0,00"
            keyboardType="numbers-and-punctuation"
          />
        </View>
        <View style={{ flex: 1 }}>
          <Campo
            rotulo="Data"
            value={dataTexto}
            onChangeText={(t) => setDataTexto(mascaraData(t))}
            keyboardType="number-pad"
            maxLength={10}
          />
        </View>
      </View>

      {/* ------------------------------------------------ conta */}
      <View style={{ gap: espaco.sm }}>
        <Texto variante="legenda">{compra ? 'Debitar da conta' : 'Creditar na conta'}</Texto>
        <View style={estilos.chips}>
          {contas.map((c) => (
            <Chip
              key={c.conta_id}
              rotulo={`${c.nome} · ${formatBRL(c.saldo_centavos)}`}
              ativo={contaId === c.conta_id}
              cor={corLado}
              onPress={() => setContaEscolhida(c.conta_id)}
            />
          ))}
          <Chip
            rotulo={compra ? 'Não debitar (já tinha)' : 'Não creditar'}
            ativo={contaId === null}
            cor={corLado}
            onPress={() => setContaEscolhida(null)}
          />
        </View>
      </View>

      {/* ------------------------------------------------ resumo */}
      <View style={estilos.resumo}>
        <LinhaResumo
          rotulo={`Subtotal${quantidade && preco ? ` · ${formatQuantidade(quantidade)} × ${formatBRL(preco)}` : ''}`}
          valor={formatBRL(bruto)}
        />
        <LinhaResumo rotulo="Taxas" valor={formatBRL(taxas ?? 0)} />
        <View style={[estilos.linhaResumo, { paddingTop: 8, borderTopWidth: 1, borderTopColor: cores.divisoria }]}>
          <Texto style={{ fontFamily: fontes.semibold }}>{compra ? 'Total da compra' : 'Você recebe'}</Texto>
          <Texto style={{ fontFamily: fontes.semibold, fontSize: 16 }}>{formatBRL(Math.max(0, total))}</Texto>
        </View>
      </View>
      {pmNovo != null && ativo && (
        <Texto variante="legenda">
          Novo preço médio de {ativo.ticker}:{' '}
          <Texto style={{ color: cores.entrada, fontFamily: fontes.semibold, fontSize: 13 }}>
            {formatBRL(Math.round(pmNovo))}
          </Texto>{' '}
          · {formatQuantidade((posicao?.quantidade ?? 0) + (quantidade ?? 0))} no total
        </Texto>
      )}

      {erro && <Texto cor={cores.saida}>{erro}</Texto>}
    </Moldura>
  );
}

function LinhaResumo({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <View style={estilos.linhaResumo}>
      <Texto variante="legenda" style={{ flex: 1 }}>
        {rotulo}
      </Texto>
      <Texto style={{ fontSize: 14, color: cores.textoSecundario }}>{valor}</Texto>
    </View>
  );
}

function Moldura({ children, rodape }: { children: ReactNode; rodape: ReactNode }) {
  return (
    <SafeAreaView style={estilos.tela} edges={['top']}>
      <View style={estilos.cabecalho}>
        <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={voltar} style={estilos.voltar}>
          <Texto style={{ fontSize: 22, lineHeight: 24 }}>‹</Texto>
        </Pressable>
        <Texto style={{ fontFamily: fontes.semibold, fontSize: 18 }}>Nova operação</Texto>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={estilos.conteudo} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      <View style={estilos.rodape}>{rodape}</View>
    </SafeAreaView>
  );
}

const estilos = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  cabecalho: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.md,
    paddingHorizontal: 18,
    paddingTop: espaco.md,
    paddingBottom: espaco.sm,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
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
  conteudo: { padding: 18, paddingTop: espaco.sm, gap: 18, width: '100%', maxWidth: 480, alignSelf: 'center' },
  rodape: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: Platform.OS === 'web' ? 14 : 24,
    borderTopWidth: 1,
    borderTopColor: cores.divisoria,
    backgroundColor: cores.fundo,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  botaoSalvar: { minHeight: 50, borderRadius: raio.campo, alignItems: 'center', justifyContent: 'center' },
  ativoEscolhido: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.md,
    backgroundColor: cores.cartao,
    borderWidth: 1,
    borderColor: cores.borda,
    borderRadius: raio.item,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  campoBusca: {
    minHeight: 48,
    backgroundColor: cores.campo,
    borderWidth: 1,
    borderColor: cores.borda,
    borderRadius: raio.campo,
    color: cores.texto,
    paddingHorizontal: 14,
    fontSize: 16,
    fontFamily: fontes.medio,
  },
  listaBusca: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.item },
  itemBusca: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, paddingHorizontal: 14, paddingVertical: 10, minHeight: 52 },
  divisoria: { borderTopWidth: 1, borderTopColor: cores.divisoria },
  linha2: { flexDirection: 'row', gap: espaco.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
  resumo: {
    backgroundColor: cores.campo,
    borderWidth: 1,
    borderColor: cores.borda,
    borderRadius: raio.item,
    padding: 14,
    gap: 6,
  },
  linhaResumo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: espaco.md },
});
