// Compromissos (design/06-parcelas-gastos-fixos.html): quanto falta pagar no mês,
// parcelas e gastos fixos, com "Marcar como pago" (pode pagar adiantado — regra 2).
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Segmentado, TelaRolavel, Texto } from '@/components/ui';
import {
  limitesDoMes,
  useCompromissosMes,
  useMarcarPago,
  useParcelamentos,
  type LancamentoExtrato,
  type ParcelamentoComParcelas,
} from '@/lib/api';
import { formatBRL } from '@/lib/format';
import { cores, espaco, fontes, raio } from '@/theme';

const ABAS = ['Parcelas', 'Gastos fixos'] as const;
type Aba = (typeof ABAS)[number];
const MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

/** "2026-12-04" → "04/12" */
const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export default function Agenda() {
  const [aba, setAba] = useState<Aba>('Parcelas');
  const hoje = new Date();
  const { inicio, fim } = limitesDoMes(hoje);
  const mes = useCompromissosMes(hoje);
  const parcelamentos = useParcelamentos();
  const marcar = useMarcarPago();
  const [erro, setErro] = useState<string | null>(null);

  const alternar = (id: string, pago: boolean) => {
    setErro(null);
    marcar.mutate({ id, pago }, { onError: (e) => setErro(e.message) });
  };
  const ocupado = (id: string) => marcar.isPending && marcar.variables?.id === id;

  // Resumo do mês: parcelas + gastos fixos (despesas) do mês, incluindo atrasados.
  const lancs = mes.data ?? [];
  const compromissos = lancs.filter(
    (l) => l.tipo === 'despesa' && (l.parcelamento_id || l.recorrencia_id),
  );
  const total = compromissos.reduce((s, l) => s + l.valor_centavos, 0);
  const pago = compromissos.filter((l) => l.status === 'pago').reduce((s, l) => s + l.valor_centavos, 0);
  const atrasado = compromissos
    .filter((l) => l.status === 'previsto' && l.data_vencimento < inicio)
    .reduce((s, l) => s + l.valor_centavos, 0);
  const pendente = total - pago;

  const atualizando = mes.isRefetching || parcelamentos.isRefetching;

  return (
    <TelaRolavel
      atualizando={atualizando}
      onAtualizar={() => {
        mes.refetch();
        parcelamentos.refetch();
      }}>
      <View style={estilos.cabecalho}>
        <Texto variante="titulo" style={{ flex: 1 }}>
          Compromissos
        </Texto>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/novo-lancamento')}
          style={({ pressed }) => [estilos.botaoCabecalho, pressed && { opacity: 0.8 }]}>
          <Texto style={{ fontFamily: fontes.medio, fontSize: 13 }}>+ Cadastrar despesa</Texto>
        </Pressable>
      </View>

      <View style={estilos.resumo}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <View style={{ gap: 2, flex: 1 }}>
            <Texto variante="legenda">Falta pagar em {MESES[hoje.getMonth()]}</Texto>
            <Texto style={estilos.grande}>{formatBRL(pendente)}</Texto>
          </View>
          <Texto variante="legenda" style={{ textAlign: 'right' }}>
            {`de ${formatBRL(total)}\ncomprometido`}
          </Texto>
        </View>
        <View style={estilos.trilhoResumo}>
          <View
            style={{
              height: 8,
              width: `${total > 0 ? (pago / total) * 100 : 0}%`,
              backgroundColor: cores.entrada,
            }}
          />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: espaco.lg }}>
          <Legenda cor={cores.entrada} texto={`Já pago ${formatBRL(pago)}`} />
          <Legenda cor={cores.saida} texto={`Pendente ${formatBRL(pendente)}`} />
        </View>
        {atrasado > 0 && (
          <Texto style={{ fontSize: 12, color: cores.saida }}>
            Inclui {formatBRL(atrasado)} atrasado de meses anteriores.
          </Texto>
        )}
        <Texto style={{ fontSize: 11, color: cores.textoSecundario }}>
          Ao marcar como pago, o valor sai do previsto e entra no gasto do mês.
        </Texto>
      </View>

      <Segmentado grande opcoes={ABAS} valor={aba} onChange={setAba} />

      {erro && <Texto cor={cores.saida}>{erro}</Texto>}
      {(mes.isError || parcelamentos.isError) && (
        <Texto cor={cores.saida}>Não foi possível carregar. Puxe a tela para baixo para tentar de novo.</Texto>
      )}
      {(mes.isLoading || parcelamentos.isLoading) && <Texto cor={cores.textoSecundario}>Carregando…</Texto>}

      {aba === 'Parcelas' ? (
        <ListaParcelas
          parcelamentos={parcelamentos.data ?? []}
          inicio={inicio}
          fim={fim}
          onAlternar={alternar}
          ocupado={ocupado}
          carregado={parcelamentos.isSuccess}
        />
      ) : (
        <ListaFixos lancs={lancs} inicio={inicio} onAlternar={alternar} ocupado={ocupado} carregado={mes.isSuccess} />
      )}
    </TelaRolavel>
  );
}

function Legenda({ cor, texto }: { cor: string; texto: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: cor }} />
      <Texto style={{ fontSize: 12, color: '#C4CAD4' }}>{texto}</Texto>
    </View>
  );
}

// ---------------------------------------------------------------- parcelas

/**
 * Qual parcela mostrar de cada compra:
 *   1. a mais antiga ainda prevista com vencimento até o fim do mês (atrasada ou do mês);
 *   2. senão, a do mês já paga (para mostrar "Paga em ..." e poder desfazer);
 *   3. senão, a próxima prevista de um mês futuro (pagar adiantado).
 * Compras já quitadas, sem parcela paga neste mês, não aparecem.
 */
function parcelaDaVez(p: ParcelamentoComParcelas, inicio: string, fim: string) {
  const previstas = p.parcelas.filter((x) => x.status === 'previsto');
  const devida = previstas.find((x) => x.data_vencimento <= fim);
  if (devida) return { parcela: devida, adiantada: false };
  const pagaNoMes = p.parcelas.find(
    (x) => x.status === 'pago' && x.data_pagamento && x.data_pagamento >= inicio && x.data_pagamento <= fim,
  );
  // Se pagou adiantado neste mês, mostra essa (com "desfazer") em vez da seguinte.
  if (pagaNoMes) return { parcela: pagaNoMes, adiantada: false };
  if (previstas[0]) return { parcela: previstas[0], adiantada: true };
  return null;
}

function ListaParcelas({
  parcelamentos,
  inicio,
  fim,
  onAlternar,
  ocupado,
  carregado,
}: {
  parcelamentos: ParcelamentoComParcelas[];
  inicio: string;
  fim: string;
  onAlternar: (id: string, pago: boolean) => void;
  ocupado: (id: string) => boolean;
  carregado: boolean;
}) {
  const itens = parcelamentos
    .map((p) => ({ p, vez: parcelaDaVez(p, inicio, fim) }))
    .filter((x): x is { p: ParcelamentoComParcelas; vez: NonNullable<ReturnType<typeof parcelaDaVez>> } => !!x.vez)
    .sort((a, b) => a.vez.parcela.data_vencimento.localeCompare(b.vez.parcela.data_vencimento));

  if (carregado && itens.length === 0) {
    return (
      <Vazio texto="Nenhuma compra parcelada em aberto. Ao lançar uma despesa, ligue “Compra parcelada”." />
    );
  }

  return (
    <View style={{ gap: espaco.sm }}>
      {itens.map(({ p, vez }) => {
        const atual = vez.parcela;
        const paga = atual.status === 'pago';
        const pagas = p.parcelas.filter((x) => x.status === 'pago').length;
        const faltam = p.num_parcelas - pagas;
        const valorFalta = p.parcelas
          .filter((x) => x.status === 'previsto')
          .reduce((s, x) => s + x.valor_centavos, 0);
        const atrasada = !paga && atual.data_vencimento < inicio;

        let rodape: string;
        if (paga) {
          rodape = `Paga em ${diaMes(atual.data_pagamento!)}${faltam > 0 ? ` · faltam ${faltam}` : ' · quitada'}`;
        } else {
          rodape = `${faltam === 1 ? 'Falta 1 parcela' : `Faltam ${faltam} parcelas`} · ${formatBRL(valorFalta)}`;
        }
        const meta = [p.conta?.nome ?? '—'];
        if (atrasada) meta.push(`venceu ${diaMes(atual.data_vencimento)}`);
        else if (vez.adiantada) meta.push(`próxima vence ${diaMes(atual.data_vencimento)}`);
        else meta.push(`vence dia ${atual.data_vencimento.slice(8, 10)}`);

        return (
          <View key={p.id} style={estilos.cartao}>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push(`/lancamento/${atual.id}`)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Texto style={estilos.nome} numberOfLines={1}>
                  {p.descricao}
                </Texto>
                <Texto style={[estilos.meta, atrasada && { color: cores.saida }]} numberOfLines={1}>
                  {meta.join(' · ')}
                </Texto>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 2 }}>
                <Texto style={[estilos.valor, { color: cores.saida }]}>{formatBRL(atual.valor_centavos)}</Texto>
                <Texto style={estilos.meta}>{`Parcela ${atual.parcela_numero} de ${p.num_parcelas}`}</Texto>
              </View>
            </Pressable>
            <View style={estilos.trilho}>
              <View
                style={{
                  height: 6,
                  borderRadius: 3,
                  width: `${(pagas / p.num_parcelas) * 100}%`,
                  backgroundColor: cores.saida,
                }}
              />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <Texto style={[estilos.meta, { flex: 1 }]}>{rodape}</Texto>
              <BotaoPagar
                pago={paga}
                rotulo={paga ? 'Paga' : vez.adiantada ? 'Pagar adiantado' : 'Marcar como paga'}
                ocupado={ocupado(atual.id)}
                onPress={() => onAlternar(atual.id, !paga)}
              />
            </View>
          </View>
        );
      })}
    </View>
  );
}

function BotaoPagar({
  pago,
  rotulo,
  ocupado,
  onPress,
}: {
  pago: boolean;
  rotulo: string;
  ocupado: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={pago ? 'Toque para desfazer o pagamento' : undefined}
      disabled={ocupado}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [
        estilos.botaoPagar,
        pago
          ? { backgroundColor: cores.entradaFundo, borderColor: cores.entradaFundo }
          : { backgroundColor: '#1C212C', borderColor: cores.borda },
        pressed && { opacity: 0.7 },
      ]}>
      {ocupado ? (
        <ActivityIndicator size="small" color={cores.textoSecundario} />
      ) : (
        <Texto style={{ fontFamily: fontes.semibold, fontSize: 12, color: pago ? cores.entrada : cores.texto }}>
          {pago ? `✓ ${rotulo}` : rotulo}
        </Texto>
      )}
    </Pressable>
  );
}

// ---------------------------------------------------------------- gastos fixos e outros

function ListaFixos({
  lancs,
  inicio,
  onAlternar,
  ocupado,
  carregado,
}: {
  lancs: LancamentoExtrato[];
  inicio: string;
  onAlternar: (id: string, pago: boolean) => void;
  ocupado: (id: string) => boolean;
  carregado: boolean;
}) {
  const fixos = lancs.filter((l) => l.recorrencia_id);
  // Lançamentos avulsos agendados (data futura no cadastro) que ainda não foram pagos.
  const outros = lancs.filter((l) => !l.recorrencia_id && !l.parcelamento_id && l.status === 'previsto');

  if (carregado && fixos.length === 0 && outros.length === 0) {
    return (
      <Vazio texto="Nenhum gasto fixo neste mês. Ao lançar, escolha “Repetir: todo mês” para contas como aluguel, internet e salário." />
    );
  }

  return (
    <View style={{ gap: espaco.sm }}>
      {fixos.map((l) => (
        <ItemFixo key={l.id} l={l} inicio={inicio} onAlternar={onAlternar} ocupado={ocupado(l.id)} />
      ))}
      {outros.length > 0 && (
        <>
          <Texto variante="legenda" style={{ marginTop: espaco.sm }}>
            Outros agendados
          </Texto>
          {outros.map((l) => (
            <ItemFixo key={l.id} l={l} inicio={inicio} onAlternar={onAlternar} ocupado={ocupado(l.id)} />
          ))}
        </>
      )}
    </View>
  );
}

function ItemFixo({
  l,
  inicio,
  onAlternar,
  ocupado,
}: {
  l: LancamentoExtrato;
  inicio: string;
  onAlternar: (id: string, pago: boolean) => void;
  ocupado: boolean;
}) {
  const pago = l.status === 'pago';
  const receita = l.tipo === 'receita';
  const transferencia = l.tipo === 'transferencia';
  const atrasado = !pago && l.data_vencimento < inicio;
  const meta = [
    transferencia ? `${l.conta?.nome ?? '?'} → ${l.destino?.nome ?? 'Investimentos'}` : l.categoria?.nome,
    transferencia ? null : l.conta?.nome,
    atrasado ? `atrasado desde ${diaMes(l.data_vencimento)}` : null,
  ].filter(Boolean);

  const corValor = receita ? cores.entrada : transferencia ? cores.destaqueClaro : cores.texto;
  const rotulo = pago
    ? receita
      ? 'Recebido'
      : 'Pago'
    : receita
      ? 'Marcar como recebido'
      : 'Marcar como pago';

  return (
    <View style={[estilos.cartao, { flexDirection: 'row', alignItems: 'center', gap: espaco.md }]}>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push(`/lancamento/${l.id}`)}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: espaco.md, minWidth: 0 }}>
        <View style={{ width: 34, alignItems: 'center' }}>
          <Texto style={{ fontSize: 10, color: cores.textoSecundario }}>DIA</Texto>
          <Texto style={{ fontFamily: fontes.bold, fontSize: 16 }}>{l.data_vencimento.slice(8, 10)}</Texto>
        </View>
        <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
          <Texto style={estilos.nome} numberOfLines={1}>
            {l.descricao}
          </Texto>
          <Texto style={[estilos.meta, atrasado && { color: cores.saida }]} numberOfLines={1}>
            {meta.join(' · ')}
          </Texto>
        </View>
      </Pressable>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <Texto style={[estilos.valor, { color: corValor }]}>
          {`${receita ? '+ ' : ''}${formatBRL(l.valor_centavos)}`}
        </Texto>
        <Pressable
          accessibilityRole="button"
          accessibilityHint={pago ? 'Toque para desfazer' : undefined}
          disabled={ocupado}
          onPress={() => onAlternar(l.id, !pago)}
          hitSlop={8}
          style={({ pressed }) => [
            estilos.selo,
            { backgroundColor: pago ? cores.entradaFundo : receita ? '#1C212C' : cores.saidaFundo },
            pressed && { opacity: 0.7 },
          ]}>
          {ocupado ? (
            <ActivityIndicator size="small" color={cores.textoSecundario} />
          ) : (
            <Texto
              style={{
                fontFamily: fontes.semibold,
                fontSize: 11,
                color: pago ? cores.entrada : receita ? cores.texto : cores.saida,
              }}>
              {pago ? `✓ ${rotulo}` : rotulo}
            </Texto>
          )}
        </Pressable>
      </View>
    </View>
  );
}

function Vazio({ texto }: { texto: string }) {
  return (
    <View style={estilos.cartao}>
      <Texto cor={cores.textoSecundario}>{texto}</Texto>
    </View>
  );
}

const estilos = StyleSheet.create({
  cabecalho: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  botaoCabecalho: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: cores.borda,
    backgroundColor: cores.cartao,
    justifyContent: 'center',
  },
  resumo: {
    backgroundColor: cores.cartao,
    borderWidth: 1,
    borderColor: cores.borda,
    borderRadius: raio.cartao,
    padding: espaco.lg,
    gap: espaco.md,
  },
  grande: { fontFamily: fontes.bold, fontSize: 28 },
  trilhoResumo: { height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: cores.saidaFundo },
  cartao: {
    backgroundColor: cores.cartao,
    borderWidth: 1,
    borderColor: cores.borda,
    borderRadius: raio.item,
    paddingHorizontal: 14,
    paddingVertical: espaco.md,
    gap: espaco.sm,
  },
  nome: { fontFamily: fontes.medio, fontSize: 14 },
  meta: { fontSize: 12, color: cores.textoSecundario },
  valor: { fontFamily: fontes.semibold, fontSize: 14 },
  trilho: { height: 6, borderRadius: 3, backgroundColor: cores.borda, overflow: 'hidden' },
  botaoPagar: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    borderWidth: 1,
    justifyContent: 'center',
    flexShrink: 0,
  },
  selo: { minHeight: 32, paddingHorizontal: 10, borderRadius: 12, justifyContent: 'center' },
});
