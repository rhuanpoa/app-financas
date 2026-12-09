import { Pressable, StyleSheet, View } from 'react-native';

import { Texto } from '@/components/ui';
import { sentido, type LancamentoExtrato } from '@/lib/api';
import { formatBRL } from '@/lib/format';
import { cores, espaco, fontes, raio } from '@/theme';

/** "2026-12-04" → "04/12" */
function diaMes(iso: string) {
  const [, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}`;
}

/** Linha do extrato (design/03): ícone ↓/↑, descrição, "dd/mm · conta · categoria", valor. */
export function LinhaLancamento({
  l,
  contaId,
  onPress,
}: {
  l: LancamentoExtrato;
  /** Conta selecionada no filtro (null = todas): define se a transferência é entrada ou saída. */
  contaId: string | null;
  onPress?: () => void;
}) {
  const entrada = sentido(l, contaId) === 'entrada';
  const cor = entrada ? cores.entrada : cores.saida;

  const partes = [diaMes(l.data_pagamento ?? l.data_vencimento)];
  if (l.tipo === 'transferencia') {
    partes.push(`${l.conta?.nome ?? '?'} → ${l.destino?.nome ?? 'Investimentos'}`);
  } else {
    if (l.conta) partes.push(l.conta.nome);
    if (l.categoria) partes.push(l.categoria.nome);
  }
  if (l.parcela_numero && l.parcelamento) {
    partes.push(`parcela ${l.parcela_numero}/${l.parcelamento.num_parcelas}`);
  } else if (l.recorrencia_id) {
    partes.push('fixo');
  }
  if (l.origem === 'atalho') partes.push('Apple Pay');
  else if (l.origem === 'telegram') partes.push('Telegram');

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${l.descricao}, ${entrada ? 'entrada' : 'saída'} de ${formatBRL(l.valor_centavos)}`}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [estilos.linha, pressed && { opacity: 0.75 }]}>
      <View style={[estilos.icone, { backgroundColor: entrada ? cores.entradaFundo : cores.saidaFundo }]}>
        <Texto style={[estilos.iconeTexto, { color: cor }]}>{entrada ? '↓' : '↑'}</Texto>
      </View>
      <View style={estilos.meio}>
        <Texto numberOfLines={1} style={estilos.descricao}>
          {l.descricao}
        </Texto>
        <Texto numberOfLines={1} variante="legenda" style={{ fontSize: 12, fontFamily: fontes.regular }}>
          {partes.join(' · ')}
        </Texto>
      </View>
      <Texto style={[estilos.valor, { color: cor }]}>
        {entrada ? '+ ' : '− '}
        {formatBRL(l.valor_centavos)}
      </Texto>
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  linha: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.md,
    minHeight: 60,
    paddingVertical: espaco.md,
    paddingHorizontal: 14,
    borderRadius: raio.item,
    borderWidth: 1,
    borderColor: cores.borda,
    backgroundColor: cores.cartao,
  },
  icone: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  iconeTexto: { fontFamily: fontes.bold, fontSize: 16 },
  meio: { flex: 1, minWidth: 0, gap: 2 },
  descricao: { fontFamily: fontes.medio, fontSize: 14 },
  valor: { fontFamily: fontes.semibold, fontSize: 14 },
});
