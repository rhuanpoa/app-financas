// Detalhe de um lançamento: corrigir valor, descrição e categoria, marcar como pago ou excluir.
// Útil principalmente para as compras do Apple Pay, que entram como "Outros" na primeira vez.
import { useMutation } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { CabecalhoVoltar } from '@/components/cabecalho-voltar';
import { CampoValor } from '@/components/campo-valor';
import { ConfirmarPagamento } from '@/components/confirmar-pagamento';
import { SecaoRecorrencia } from '@/components/secao-recorrencia';
import { Botao, Campo, Cartao, Chip, TelaRolavel, Texto } from '@/components/ui';
import {
  useCategorias,
  useInvalidarFinancas,
  useLancamento,
  useMarcarPago,
  type LancamentoExtrato,
} from '@/lib/api';
import { formatBRL, formatData } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { cores, espaco, fontes } from '@/theme';

const ROTULO_TIPO = { receita: 'Receita', despesa: 'Despesa', transferencia: 'Transferência' } as const;

export default function TelaLancamento() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const lanc = useLancamento(id);

  if (lanc.isLoading) {
    return (
      <TelaRolavel>
        <Texto cor={cores.textoSecundario}>Carregando…</Texto>
      </TelaRolavel>
    );
  }
  if (!lanc.data) {
    return (
      <TelaRolavel>
        <CabecalhoVoltar titulo="Lançamento" voltarPara="/contas" />
        <Texto cor={cores.textoSecundario}>Lançamento não encontrado.</Texto>
      </TelaRolavel>
    );
  }
  // A chave muda quando valor ou status mudam (ex.: pago com outro valor): o formulário recomeça.
  const l = lanc.data;
  return <DetalheLancamento key={`${l.id}-${l.valor_centavos}-${l.status}`} l={l} />;
}

function DetalheLancamento({ l }: { l: LancamentoExtrato }) {
  const id = l.id;
  const categorias = useCategorias(l.tipo !== 'transferencia' ? l.tipo : undefined);
  const invalidar = useInvalidarFinancas();
  const marcar = useMarcarPago();

  const [valor, setValor] = useState(l.valor_centavos);
  const [pagando, setPagando] = useState(false);
  const [descricao, setDescricao] = useState(l.descricao);
  const [categoriaId, setCategoriaId] = useState<string | null>(l.categoria_id);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const voltar = () => (router.canGoBack() ? router.back() : router.replace('/contas'));

  const salvar = useMutation({
    mutationFn: async () => {
      if (!descricao.trim()) throw new Error('Informe a descrição.');
      if (valor <= 0) throw new Error('Informe o valor.');
      const { error } = await supabase
        .from('lancamentos')
        .update({
          descricao: descricao.trim(),
          categoria_id: categoriaId,
          ...(valor !== l.valor_centavos ? { valor_centavos: valor } : {}),
        })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: async () => {
      await invalidar();
      voltar();
    },
    onError: (e) => setErro(e.message),
  });

  const excluir = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('lancamentos').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: async () => {
      await invalidar();
      voltar();
    },
    onError: (e) => setErro(e.message),
  });

  const transferencia = l.tipo === 'transferencia';
  const corValor = l.tipo === 'receita' ? cores.entrada : l.tipo === 'despesa' ? cores.saida : cores.destaqueClaro;
  // Transferência (ex.: aporte em investimento) não muda de valor por aqui.
  const podeMudarValor = !transferencia;
  const alterado = descricao.trim() !== l.descricao || categoriaId !== l.categoria_id || valor !== l.valor_centavos;

  return (
    <TelaRolavel>
      <CabecalhoVoltar titulo={ROTULO_TIPO[l.tipo]} voltarPara="/contas" />

      <Cartao style={{ gap: espaco.md }}>
        {podeMudarValor ? (
          <CampoValor centavos={valor} onChange={setValor} cor={corValor} />
        ) : (
          <Texto style={[estilos.valor, { color: corValor }]}>{formatBRL(l.valor_centavos)}</Texto>
        )}
        <Info rotulo={l.status === 'pago' ? 'Pago em' : 'Vence em'}>
          {formatData(l.data_pagamento ?? l.data_vencimento)}
        </Info>
        <Info rotulo={transferencia ? 'De → para' : 'Conta'}>
          {transferencia
            ? `${l.conta?.nome ?? '?'} → ${l.destino?.nome ?? 'Investimentos'}`
            : (l.conta?.nome ?? '—')}
        </Info>
        {l.parcela_numero && l.parcelamento && (
          <Info rotulo="Parcela">{`${l.parcela_numero} de ${l.parcelamento.num_parcelas}`}</Info>
        )}
        {l.origem === 'atalho' && <Info rotulo="Origem">Apple Pay (atalho do iPhone)</Info>}
        {l.origem === 'telegram' && <Info rotulo="Origem">Mensagem no Telegram</Info>}
      </Cartao>

      {/* Regra 2: previsto → pago (pode ser antes do vencimento); pago → volta a previsto. */}
      <Botao
        variante={l.status === 'pago' ? 'secundario' : 'primario'}
        carregando={marcar.isPending}
        onPress={() =>
          l.status === 'pago'
            ? marcar.mutate({ id, pago: false }, { onError: (e) => setErro(e.message) })
            : setPagando(true)
        }>
        {l.status === 'pago'
          ? 'Desfazer pagamento (volta a previsto)'
          : l.tipo === 'receita'
            ? 'Marcar como recebido'
            : 'Marcar como pago'}
      </Botao>
      {pagando && (
        <ConfirmarPagamento
          item={{ ...l, valor_centavos: valor }}
          onFechar={() => setPagando(false)}
        />
      )}

      <Campo rotulo="Descrição" value={descricao} onChangeText={setDescricao} />

      {!transferencia && (
        <View style={{ gap: espaco.xs }}>
          <Texto variante="legenda">Categoria</Texto>
          <View style={estilos.chips}>
            {categorias.data?.map((c) => (
              <Chip
                key={c.id}
                rotulo={c.nome}
                ativo={categoriaId === c.id}
                cor={c.cor}
                onPress={() => setCategoriaId(c.id)}
              />
            ))}
          </View>
          {l.origem === 'atalho' && (
            <Texto variante="legenda">
              As próximas compras em “{l.descricao}” pelo Apple Pay vão usar a categoria escolhida aqui.
            </Texto>
          )}
        </View>
      )}

      {erro && <Texto cor={cores.saida}>{erro}</Texto>}

      <Botao onPress={() => salvar.mutate()} carregando={salvar.isPending} desabilitado={!alterado}>
        {l.recorrencia_id ? 'Salvar só neste lançamento' : 'Salvar alterações'}
      </Botao>

      <SecaoRecorrencia l={l} onConcluir={voltar} />

      {confirmarExclusao ? (
        <Cartao style={{ borderColor: cores.saida }}>
          <Texto>Excluir este lançamento? Ele sai do extrato e o saldo é recalculado.</Texto>
          <View style={{ flexDirection: 'row', gap: espaco.sm }}>
            <View style={{ flex: 1 }}>
              <Botao variante="secundario" onPress={() => setConfirmarExclusao(false)}>
                Cancelar
              </Botao>
            </View>
            <View style={{ flex: 1 }}>
              <Botao onPress={() => excluir.mutate()} carregando={excluir.isPending}>
                Excluir
              </Botao>
            </View>
          </View>
        </Cartao>
      ) : (
        <Botao variante="secundario" onPress={() => setConfirmarExclusao(true)}>
          Excluir lançamento
        </Botao>
      )}
    </TelaRolavel>
  );
}

function Info({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <View style={estilos.info}>
      <Texto variante="legenda">{rotulo}</Texto>
      <Texto style={{ fontFamily: fontes.medio, flexShrink: 1, textAlign: 'right' }}>{children}</Texto>
    </View>
  );
}

const estilos = StyleSheet.create({
  valor: { fontFamily: fontes.bold, fontSize: 30 },
  info: { flexDirection: 'row', justifyContent: 'space-between', gap: espaco.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
});
