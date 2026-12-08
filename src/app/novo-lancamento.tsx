// Novo lançamento (design/02-novo-lancamento.html):
// despesa / receita / transferência, compra parcelada e repetição (todo mês ou por período).
// A gravação é feita pela função public.criar_lancamento (tudo de uma vez, no banco).
import { useMutation } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Botao, Campo, Chip, Contador, Interruptor, Segmentado, Texto } from '@/components/ui';
import { useCategorias, useContas, useInvalidarFinancas, type Conta } from '@/lib/api';
import {
  formatBRL,
  formatData,
  hojeISO,
  mascaraData,
  mesAno,
  parseData,
  somarMeses,
} from '@/lib/format';
import { dividirParcelas } from '@/lib/regras';
import { supabase } from '@/lib/supabase';
import { cores, espaco, fontes, raio } from '@/theme';

const TIPOS = ['Despesa', 'Receita', 'Transferência'] as const;
type TipoTela = (typeof TIPOS)[number];
const TIPO_BANCO = { Despesa: 'despesa', Receita: 'receita', Transferência: 'transferencia' } as const;
const COR_TIPO: Record<TipoTela, string> = {
  Despesa: cores.saida,
  Receita: cores.entrada,
  Transferência: cores.destaqueClaro,
};

const REPETIR = ['Não repete', 'Todo mês', 'Por período'] as const;
type Repetir = (typeof REPETIR)[number];
const REPETIR_BANCO = { 'Não repete': 'nao', 'Todo mês': 'mensal', 'Por período': 'periodo' } as const;
const ATALHOS_MESES = [3, 6, 12, 24];

const voltar = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function NovoLancamento() {
  const contas = useContas();
  if (contas.isLoading) {
    return (
      <Moldura>
        <Texto cor={cores.textoSecundario}>Carregando…</Texto>
      </Moldura>
    );
  }
  if (!contas.data?.length) {
    return (
      <Moldura>
        <Texto cor={cores.textoSecundario}>
          Cadastre uma conta antes de lançar entradas e saídas.
        </Texto>
        <Botao onPress={() => router.replace('/conta/nova')}>Cadastrar conta</Botao>
      </Moldura>
    );
  }
  return <Formulario contas={contas.data} />;
}

function Formulario({ contas }: { contas: Conta[] }) {
  const invalidar = useInvalidarFinancas();
  // Vindo da tela de categorias ("+ Lançar nesta categoria"): já abre no tipo e categoria certos.
  const params = useLocalSearchParams<{ tipo?: string; categoria?: string; pago?: string }>();

  const [tipo, setTipo] = useState<TipoTela>(params.tipo === 'receita' ? 'Receita' : 'Despesa');
  const [valor, setValor] = useState(0); // centavos
  const [descricao, setDescricao] = useState('');
  const [categoriaId, setCategoriaId] = useState<string | null>(params.categoria ?? null);
  const [contaId, setContaId] = useState(contas[0].id);
  const [destinoId, setDestinoId] = useState<string | null>(contas[1]?.id ?? null);
  const [dataTexto, setDataTexto] = useState(formatData(hojeISO()));
  const [parcelado, setParcelado] = useState(false);
  const [parcelas, setParcelas] = useState(2);
  const [repetir, setRepetir] = useState<Repetir>('Não repete');
  const [meses, setMeses] = useState(6);
  // "Já foi pago?" — só vale para data até hoje. A Agenda abre com "não" (é para contas a pagar).
  const [jaPago, setJaPago] = useState(params.pago !== '0');
  const [erro, setErro] = useState<string | null>(null);

  const transferencia = tipo === 'Transferência';
  const categorias = useCategorias(transferencia ? undefined : TIPO_BANCO[tipo]);
  const dataISO = parseData(dataTexto);
  const corValor = COR_TIPO[tipo];
  const usarParcelas = tipo === 'Despesa' && parcelado;
  const usarRepeticao = !transferencia && !usarParcelas && repetir !== 'Não repete';
  const futuro = !!dataISO && dataISO > hojeISO();

  const trocarTipo = (t: TipoTela) => {
    setTipo(t);
    setCategoriaId(null); // categorias de despesa e receita são diferentes
    setErro(null);
  };

  const salvar = useMutation({
    mutationFn: async () => {
      if (valor <= 0) throw new Error('Informe o valor.');
      if (!dataISO) throw new Error('Data inválida. Use o formato dd/mm/aaaa.');
      if (transferencia && (!destinoId || destinoId === contaId)) {
        throw new Error('Escolha a conta de destino (diferente da origem).');
      }
      const desc = descricao.trim() || (transferencia ? 'Transferência' : '');
      if (!desc) throw new Error('Informe a descrição.');

      const { error } = await supabase.rpc('criar_lancamento', {
        p_tipo: TIPO_BANCO[tipo],
        p_descricao: desc,
        p_valor_centavos: valor,
        p_data: dataISO,
        p_conta_id: contaId,
        p_categoria_id: transferencia ? null : categoriaId,
        p_conta_destino_id: transferencia ? destinoId : null,
        p_num_parcelas: usarParcelas ? parcelas : 1,
        p_repetir: usarRepeticao ? REPETIR_BANCO[repetir] : 'nao',
        p_meses: usarRepeticao && repetir === 'Por período' ? meses : null,
        p_pago: futuro ? null : jaPago,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => {
      await invalidar();
      voltar();
    },
    onError: (e) => setErro(e.message),
  });

  return (
    <Moldura
      rodape={
        <Botao onPress={() => salvar.mutate()} carregando={salvar.isPending} desabilitado={valor <= 0}>
          Salvar lançamento
        </Botao>
      }>
      <Segmentado grande opcoes={TIPOS} valor={tipo} onChange={trocarTipo} corAtiva={(t) => COR_TIPO[t]} />

      <CampoValor centavos={valor} onChange={setValor} cor={corValor} />

      <Campo
        rotulo="Descrição"
        value={descricao}
        onChangeText={setDescricao}
        placeholder={transferencia ? 'Transferência' : 'ex.: Supermercado'}
        maxLength={100}
      />

      {!transferencia && (
        <View style={{ gap: espaco.sm }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Texto variante="legenda">Categoria</Texto>
            <Pressable
              accessibilityRole="link"
              hitSlop={10}
              onPress={() =>
                router.push({ pathname: '/categorias', params: { tipo: TIPO_BANCO[tipo], novo: '1' } })
              }>
              <Texto style={{ color: cores.destaque, fontFamily: fontes.medio, fontSize: 13 }}>
                + Nova categoria
              </Texto>
            </Pressable>
          </View>
          <View style={estilos.chips}>
            {categorias.data?.map((c) => (
              <Chip
                key={c.id}
                rotulo={c.nome}
                ativo={categoriaId === c.id}
                cor={c.cor}
                onPress={() => setCategoriaId(categoriaId === c.id ? null : c.id)}
              />
            ))}
          </View>
        </View>
      )}

      <EscolhaConta
        rotulo={transferencia ? 'Sai da conta' : 'Conta'}
        contas={contas}
        valor={contaId}
        onChange={(id) => {
          setContaId(id);
          // origem e destino nunca iguais
          if (id === destinoId) setDestinoId(contas.find((c) => c.id !== id)?.id ?? null);
        }}
      />
      {transferencia &&
        (contas.length < 2 ? (
          <Texto variante="legenda">Cadastre uma segunda conta para transferir entre elas.</Texto>
        ) : (
          <EscolhaConta
            rotulo="Entra na conta"
            contas={contas.filter((c) => c.id !== contaId)}
            valor={destinoId}
            onChange={setDestinoId}
          />
        ))}

      <View style={{ gap: espaco.sm }}>
        <Campo
          rotulo={usarParcelas ? 'Data da 1ª parcela' : 'Data'}
          value={dataTexto}
          onChangeText={(t) => setDataTexto(mascaraData(t))}
          keyboardType="number-pad"
          inputMode="numeric"
          placeholder="dd/mm/aaaa"
          maxLength={10}
        />
        <View style={estilos.chips}>
          <Chip
            rotulo="Hoje"
            ativo={dataISO === hojeISO()}
            onPress={() => setDataTexto(formatData(hojeISO()))}
          />
          <Chip
            rotulo="Ontem"
            ativo={dataISO === hojeISO(-1)}
            onPress={() => setDataTexto(formatData(hojeISO(-1)))}
          />
        </View>
        {futuro ? (
          <Texto variante="legenda">
            Data futura: entra como previsto e só conta no saldo quando for marcado como pago.
          </Texto>
        ) : (
          <View style={[estilos.opcoes, estilos.linhaOpcao]}>
            <View style={{ flex: 1, gap: 2 }}>
              <Texto style={estilos.opcaoTitulo}>
                {transferencia ? 'Já foi feita' : tipo === 'Receita' ? 'Já recebi' : 'Já foi pago'}
              </Texto>
              <Texto variante="legenda">
                {jaPago
                  ? 'Sai do saldo atual agora'
                  : 'Fica como previsto: não mexe no saldo atual até marcar como pago'}
              </Texto>
            </View>
            <Interruptor rotulo="Já foi pago" ligado={jaPago} onChange={setJaPago} />
          </View>
        )}
      </View>

      {!transferencia && (
        <View style={estilos.opcoes}>
          {tipo === 'Despesa' && (
            <>
              <View style={[estilos.linhaOpcao, estilos.divisoria]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Texto style={estilos.opcaoTitulo}>Compra parcelada</Texto>
                  <Texto variante="legenda">Divide o valor em parcelas mensais</Texto>
                </View>
                <Interruptor rotulo="Compra parcelada" ligado={parcelado} onChange={setParcelado} />
              </View>
              {parcelado && (
                <View style={[estilos.linhaOpcao, estilos.divisoria]}>
                  <Texto style={{ flex: 1 }}>Número de parcelas</Texto>
                  <Contador
                    rotulo="parcelas"
                    valor={parcelas}
                    min={2}
                    max={48}
                    onChange={setParcelas}
                    texto={`${parcelas}x ${formatBRL(Math.floor(valor / parcelas))}`}
                  />
                </View>
              )}
            </>
          )}

          {usarParcelas ? (
            dataISO && (
              <View style={estilos.blocoOpcao}>
                <Resumo
                  titulo={`De ${mesAno(dataISO)} até ${mesAno(somarMeses(dataISO, parcelas - 1))}`}
                  detalhe={resumoParcelas(valor, parcelas)}
                />
              </View>
            )
          ) : (
            <View style={estilos.blocoOpcao}>
              <View style={{ gap: 2 }}>
                <Texto style={estilos.opcaoTitulo}>Repetir lançamento</Texto>
                <Texto variante="legenda">Para entradas e saídas recorrentes</Texto>
              </View>
              <Segmentado grande opcoes={REPETIR} valor={repetir} onChange={setRepetir} />

              {repetir === 'Por período' && (
                <>
                  <View style={estilos.linhaContador}>
                    <Texto style={{ flex: 1 }}>Por quantos meses</Texto>
                    <Contador
                      rotulo="meses"
                      valor={meses}
                      min={2}
                      max={120}
                      onChange={setMeses}
                      texto={`${meses} meses`}
                    />
                  </View>
                  <View style={estilos.chips}>
                    {ATALHOS_MESES.map((m) => (
                      <Chip key={m} rotulo={`${m} meses`} ativo={meses === m} onPress={() => setMeses(m)} />
                    ))}
                  </View>
                  {dataISO && (
                    <Resumo
                      titulo={`De ${mesAno(dataISO)} até ${mesAno(somarMeses(dataISO, meses - 1))}`}
                      detalhe={`${meses} lançamentos de ${formatBRL(valor)} · total ${formatBRL(valor * meses)}`}
                    />
                  )}
                </>
              )}
              {repetir === 'Todo mês' && dataISO && (
                <Resumo
                  titulo={`Todo dia ${Number(dataISO.slice(8))}, a partir de ${mesAno(dataISO)}`}
                  detalhe="Sem data para acabar. O app mantém os próximos 12 meses previstos."
                />
              )}
            </View>
          )}
        </View>
      )}

      {erro && <Texto cor={cores.saida}>{erro}</Texto>}
    </Moldura>
  );
}

/** "3x de R$ 33,33" ou "2x de R$ 33,33 e 1x de R$ 33,34" (sobra na última, regra 4) + total. */
function resumoParcelas(total: number, n: number) {
  const parcelas = dividirParcelas(total, n);
  const base = parcelas[0];
  const ultima = parcelas[n - 1];
  const partes =
    ultima === base
      ? `${n}x de ${formatBRL(base)}`
      : `${n - 1}x de ${formatBRL(base)} e a última de ${formatBRL(ultima)}`;
  return `${partes} · total ${formatBRL(total)}`;
}

/** Valor grande, digitado como no app do banco: cada dígito entra pela direita (centavos). */
function CampoValor({
  centavos,
  onChange,
  cor,
}: {
  centavos: number;
  onChange: (c: number) => void;
  cor: string;
}) {
  const texto = centavos ? formatBRL(centavos).replace('R$ ', '') : '';
  // largura acompanha o número, para o "R$" ficar colado nele
  const largura = Math.max(4, texto.length) * 26 + 8;
  return (
    <View style={estilos.valorBloco}>
      <Texto variante="legenda">Valor</Texto>
      <View style={estilos.valorLinha}>
        <Texto style={[estilos.valorPrefixo, { color: cor }]}>R$</Texto>
        <TextInput
          accessibilityLabel="Valor"
          value={texto}
          onChangeText={(t) => {
            const digitos = t.replace(/\D/g, '').slice(0, 11);
            onChange(digitos ? Number(digitos) : 0);
          }}
          placeholder="0,00"
          placeholderTextColor={cores.textoSecundario}
          keyboardType="number-pad"
          inputMode="numeric"
          selectionColor={cor}
          style={[estilos.valorInput, { color: cor, width: largura }]}
        />
      </View>
    </View>
  );
}

function EscolhaConta({
  rotulo,
  contas,
  valor,
  onChange,
}: {
  rotulo: string;
  contas: Conta[];
  valor: string | null;
  onChange: (id: string) => void;
}) {
  return (
    <View style={{ gap: espaco.sm }}>
      <Texto variante="legenda">{rotulo}</Texto>
      <View style={estilos.chips}>
        {contas.map((c) => (
          <Chip key={c.id} rotulo={c.nome} ativo={valor === c.id} cor={c.cor} onPress={() => onChange(c.id)} />
        ))}
      </View>
    </View>
  );
}

function Resumo({ titulo, detalhe }: { titulo: string; detalhe: string }) {
  return (
    <View style={estilos.resumo}>
      <Texto style={{ fontFamily: fontes.medio, fontSize: 14 }}>{titulo}</Texto>
      <Texto variante="legenda">{detalhe}</Texto>
    </View>
  );
}

/** Cabeçalho com voltar, conteúdo rolável e rodapé fixo com o botão de salvar. */
function Moldura({ children, rodape }: { children: ReactNode; rodape?: ReactNode }) {
  return (
    <SafeAreaView style={estilos.tela} edges={['top']}>
      <View style={estilos.cabecalho}>
        <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={voltar} style={estilos.voltar}>
          <Texto style={{ fontSize: 22, lineHeight: 24 }}>‹</Texto>
        </Pressable>
        <Texto style={{ fontFamily: fontes.semibold, fontSize: 18 }}>Novo lançamento</Texto>
      </View>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={estilos.conteudo}
        keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      {rodape && <View style={estilos.rodape}>{rodape}</View>}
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
  conteudo: {
    padding: 18,
    paddingTop: espaco.sm,
    gap: 18,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  rodape: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: Platform.OS === 'web' ? 14 : 24,
    borderTopWidth: 1,
    borderTopColor: cores.divisoria,
    backgroundColor: cores.fundo,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
  valorBloco: { alignItems: 'center', gap: 4, paddingVertical: 10 },
  valorLinha: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  valorPrefixo: { fontFamily: fontes.bold, fontSize: 30 },
  valorInput: {
    fontFamily: fontes.bold,
    fontSize: 42,
    letterSpacing: -1,
    maxWidth: 300,
    textAlign: 'left',
    paddingVertical: 0,
    outlineWidth: 0, // web: sem a moldura de foco (o cursor já mostra o foco)
  },
  opcoes: {
    backgroundColor: cores.cartao,
    borderWidth: 1,
    borderColor: cores.borda,
    borderRadius: raio.item,
  },
  linhaOpcao: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.md,
    paddingHorizontal: 14,
    paddingVertical: espaco.md,
  },
  divisoria: { borderBottomWidth: 1, borderBottomColor: cores.divisoria },
  blocoOpcao: { gap: 10, paddingHorizontal: 14, paddingVertical: espaco.md },
  opcaoTitulo: { fontFamily: fontes.medio, fontSize: 14 },
  linhaContador: { flexDirection: 'row', alignItems: 'center', gap: espaco.md },
  resumo: { backgroundColor: cores.campo, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, gap: 2 },
});
