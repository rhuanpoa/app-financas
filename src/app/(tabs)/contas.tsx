// Contas e extrato (design/03-contas-extrato.html).
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { LinhaLancamento } from '@/components/linha-lancamento';
import { Botao, Cartao, Chip, Segmentado, TelaRolavel, Texto } from '@/components/ui';
import {
  resumirMes,
  sentido,
  useContas,
  useExtrato,
  useMovimentoDoMes,
  useSaldos,
} from '@/lib/api';
import { escurecer, iniciaisConta, rotuloTipoConta } from '@/lib/contas-ui';
import { formatBRL } from '@/lib/format';
import { cores, espaco, fontes } from '@/theme';

const FILTROS = ['Tudo', 'Entradas', 'Saídas'] as const;
type Filtro = (typeof FILTROS)[number];

export default function Contas() {
  const [selecionada, setContaId] = useState<string | null>(null); // null = todas
  const [filtro, setFiltro] = useState<Filtro>('Tudo');

  const contas = useContas();
  const conta = contas.data?.find((c) => c.id === selecionada) ?? null;
  // Se a conta selecionada foi arquivada, mostra "Todas".
  const contaId = conta ? conta.id : null;

  const saldos = useSaldos();
  const movimento = useMovimentoDoMes();
  const extrato = useExtrato(contaId);

  const linhasSaldo = saldos.data ?? [];
  const saldo = contaId
    ? (linhasSaldo.find((s) => s.conta_id === contaId)?.saldo_centavos ?? 0)
    : linhasSaldo.reduce((t, s) => t + s.saldo_centavos, 0);

  const mes = resumirMes(movimento.data ?? [], contaId);

  const todas = extrato.data ?? [];
  const alvo = filtro === 'Entradas' ? 'entrada' : 'saida';
  const linhas = filtro === 'Tudo' ? todas : todas.filter((l) => sentido(l, contaId) === alvo);

  const atualizando =
    contas.isRefetching || saldos.isRefetching || movimento.isRefetching || extrato.isRefetching;
  const atualizar = () => {
    contas.refetch();
    saldos.refetch();
    movimento.refetch();
    extrato.refetch();
  };

  const qtdContas = contas.data?.length ?? 0;
  const corCartao = conta ? escurecer(conta.cor, 0.5) : '#1E3A7A';

  return (
    <TelaRolavel atualizando={atualizando} onAtualizar={atualizar}>
      <View style={estilos.cabecalho}>
        <Texto style={estilos.titulo}>Contas</Texto>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cadastrar conta"
          onPress={() => router.push('/conta/nova')}
          style={({ pressed }) => [estilos.botaoNova, pressed && { opacity: 0.75 }]}>
          <Texto style={{ fontFamily: fontes.medio, fontSize: 13 }}>+ Nova conta</Texto>
        </Pressable>
      </View>

      {contas.isSuccess && qtdContas === 0 ? (
        <Cartao style={{ gap: espaco.md }}>
          <Texto variante="subtitulo">Nenhuma conta ainda</Texto>
          <Texto cor={cores.textoSecundario}>
            Cadastre suas contas (banco, conta digital, cartão, dinheiro) para ver saldo e extrato.
          </Texto>
          <Botao onPress={() => router.push('/conta/nova')}>Cadastrar conta</Botao>
        </Cartao>
      ) : (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: espaco.sm }}
            style={{ flexGrow: 0 }}>
            <Chip rotulo="Todas" ativo={contaId === null} onPress={() => setContaId(null)} />
            {contas.data?.map((c) => (
              <Chip
                key={c.id}
                rotulo={c.nome}
                ativo={contaId === c.id}
                cor={c.cor}
                onPress={() => setContaId(c.id)}
              />
            ))}
          </ScrollView>

          <View style={[estilos.cartaoSaldo, { backgroundColor: corCartao }]}>
            <View style={estilos.linhaConta}>
              <View style={estilos.iniciais}>
                <Texto style={estilos.iniciaisTexto}>
                  {conta ? iniciaisConta(conta.nome, conta.tipo) : 'Σ'}
                </Texto>
              </View>
              <View style={{ flex: 1 }}>
                <Texto style={estilos.nomeConta}>{conta?.nome ?? 'Todas as contas'}</Texto>
                <Texto style={estilos.textoClaro}>
                  {conta
                    ? rotuloTipoConta(conta.tipo)
                    : `${qtdContas} ${qtdContas === 1 ? 'conta' : 'contas'}`}
                </Texto>
              </View>
              {conta && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Editar ${conta.nome}`}
                  onPress={() => router.push({ pathname: '/conta/[id]', params: { id: conta.id } })}
                  style={estilos.editar}>
                  <Texto style={[estilos.textoClaro, { fontFamily: fontes.semibold }]}>Editar</Texto>
                </Pressable>
              )}
            </View>
            <View style={{ gap: 2 }}>
              <Texto style={estilos.textoClaro}>Saldo atual</Texto>
              <Texto style={estilos.saldo}>{formatBRL(saldo)}</Texto>
            </View>
            <View style={estilos.grade}>
              <View style={estilos.caixinha}>
                <Texto style={[estilos.textoClaro, { fontSize: 11 }]}>Entrou no mês</Texto>
                <Texto style={estilos.valorCaixinha}>{formatBRL(mes.entrou)}</Texto>
              </View>
              <View style={estilos.caixinha}>
                <Texto style={[estilos.textoClaro, { fontSize: 11 }]}>Saiu no mês</Texto>
                <Texto style={estilos.valorCaixinha}>{formatBRL(mes.saiu)}</Texto>
              </View>
            </View>
          </View>

          <View style={estilos.cabecalho}>
            <Texto style={estilos.subtitulo}>Extrato</Texto>
            <Segmentado opcoes={FILTROS} valor={filtro} onChange={setFiltro} />
          </View>

          <View style={{ gap: espaco.sm }}>
            {extrato.isLoading && <Texto cor={cores.textoSecundario}>Carregando…</Texto>}
            {extrato.error && <Texto cor={cores.saida}>Erro ao carregar o extrato.</Texto>}
            {extrato.isSuccess && linhas.length === 0 && (
              <Texto cor={cores.textoSecundario}>
                {filtro === 'Tudo'
                  ? 'Nenhum lançamento pago ainda.'
                  : `Nenhuma ${filtro === 'Entradas' ? 'entrada' : 'saída'} ainda.`}
              </Texto>
            )}
            {linhas.map((l) => (
              <LinhaLancamento
                key={`${l.id}-${contaId ?? 't'}-${sentido(l, contaId)}`}
                l={l}
                contaId={contaId}
                onPress={() => router.push({ pathname: '/lancamento/[id]', params: { id: l.id } })}
              />
            ))}
          </View>
        </>
      )}
    </TelaRolavel>
  );
}

const estilos = StyleSheet.create({
  cabecalho: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titulo: { fontFamily: fontes.bold, fontSize: 22 },
  subtitulo: { fontFamily: fontes.semibold, fontSize: 16 },
  botaoNova: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: cores.borda,
    backgroundColor: cores.cartao,
    justifyContent: 'center',
  },
  cartaoSaldo: { borderRadius: 20, padding: 18, gap: 14 },
  linhaConta: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iniciais: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iniciaisTexto: { color: '#fff', fontFamily: fontes.bold, fontSize: 13 },
  nomeConta: { color: '#fff', fontFamily: fontes.semibold, fontSize: 15 },
  textoClaro: { color: 'rgba(255,255,255,0.8)', fontSize: 12 },
  editar: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'flex-end' },
  saldo: { color: '#fff', fontFamily: fontes.bold, fontSize: 30 },
  grade: { flexDirection: 'row', gap: 10 },
  caixinha: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.28)',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 2,
  },
  valorCaixinha: { color: '#fff', fontFamily: fontes.semibold, fontSize: 15 },
});
