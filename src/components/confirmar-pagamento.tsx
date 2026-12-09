// Janela "Confirmar pagamento": ao marcar um previsto como pago, mostra o valor previsto e
// deixa trocar pelo valor que foi pago de fato (ex.: internet de 200 que veio 139) e a data.
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';

import { CampoValor } from '@/components/campo-valor';
import { Botao, Campo, Chip, Texto } from '@/components/ui';
import { useMarcarPago } from '@/lib/api';
import { formatBRL, formatData, hojeISO, mascaraData, parseData } from '@/lib/format';
import { cores, espaco, fontes, raio } from '@/theme';

export type APagar = {
  id: string;
  descricao: string;
  valor_centavos: number;
  data_vencimento: string;
  tipo: 'receita' | 'despesa' | 'transferencia';
};

export function ConfirmarPagamento({ item, onFechar }: { item: APagar; onFechar: () => void }) {
  const marcar = useMarcarPago();
  const receita = item.tipo === 'receita';
  // Transferência (ex.: aporte em investimento) paga sempre o valor combinado.
  const podeMudarValor = item.tipo !== 'transferencia';
  const [valor, setValor] = useState(item.valor_centavos);
  const hoje = hojeISO();
  // Venceu antes de hoje: sugere hoje mesmo (é quando está sendo pago).
  const [dataTexto, setDataTexto] = useState(formatData(hoje));
  const [erro, setErro] = useState<string | null>(null);

  const dataISO = parseData(dataTexto);
  const diferenca = valor - item.valor_centavos;
  const cor = receita ? cores.entrada : cores.saida;

  const confirmar = () => {
    setErro(null);
    if (valor <= 0) return setErro('Informe o valor.');
    if (!dataISO) return setErro('Data inválida. Use dd/mm/aaaa.');
    if (dataISO > hoje) return setErro('A data do pagamento não pode ser no futuro.');
    marcar.mutate(
      { id: item.id, pago: true, valorCentavos: valor !== item.valor_centavos ? valor : undefined, data: dataISO },
      { onSuccess: onFechar, onError: (e) => setErro(e.message) },
    );
  };

  return (
    <Modal transparent animationType="fade" visible onRequestClose={onFechar}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Pressable style={estilos.fundo} onPress={onFechar} accessibilityLabel="Fechar">
          {/* Toque dentro da caixa não fecha */}
          <Pressable style={estilos.caixa} onPress={() => {}}>
            <View style={{ gap: 2 }}>
              <Texto variante="subtitulo">{receita ? 'Confirmar recebimento' : 'Confirmar pagamento'}</Texto>
              <Texto style={{ fontSize: 13, color: cores.textoSecundario }} numberOfLines={2}>
                {item.descricao} · previsto {formatBRL(item.valor_centavos)} para {formatData(item.data_vencimento)}
              </Texto>
            </View>

            {podeMudarValor ? (
              <>
                <CampoValor
                  rotulo={receita ? 'Valor recebido' : 'Valor pago'}
                  centavos={valor}
                  onChange={setValor}
                  cor={cor}
                />
                {diferenca !== 0 && valor > 0 && (
                  <Texto style={{ fontSize: 12, color: cores.textoSecundario, textAlign: 'center', marginTop: -6 }}>
                    {`${formatBRL(Math.abs(diferenca))} ${diferenca < 0 ? 'a menos' : 'a mais'} que o previsto`}
                  </Texto>
                )}
              </>
            ) : (
              <Texto style={{ fontFamily: fontes.bold, fontSize: 30, textAlign: 'center', color: cor }}>
                {formatBRL(item.valor_centavos)}
              </Texto>
            )}

            <View style={{ gap: espaco.sm }}>
              <Campo
                rotulo={receita ? 'Recebido em' : 'Pago em'}
                value={dataTexto}
                onChangeText={(t) => setDataTexto(mascaraData(t))}
                keyboardType="number-pad"
                inputMode="numeric"
                placeholder="dd/mm/aaaa"
                maxLength={10}
              />
              <View style={estilos.chips}>
                <Chip rotulo="Hoje" ativo={dataISO === hoje} onPress={() => setDataTexto(formatData(hoje))} />
                <Chip
                  rotulo="Ontem"
                  ativo={dataISO === hojeISO(-1)}
                  onPress={() => setDataTexto(formatData(hojeISO(-1)))}
                />
                {item.data_vencimento < hoje && item.data_vencimento !== hojeISO(-1) && (
                  <Chip
                    rotulo={`No vencimento (${formatData(item.data_vencimento).slice(0, 5)})`}
                    ativo={dataISO === item.data_vencimento}
                    onPress={() => setDataTexto(formatData(item.data_vencimento))}
                  />
                )}
              </View>
            </View>

            {erro && <Texto style={{ fontSize: 13, color: cores.saida }}>{erro}</Texto>}

            <View style={{ flexDirection: 'row', gap: espaco.sm }}>
              <View style={{ flex: 1 }}>
                <Botao variante="secundario" onPress={onFechar}>
                  Cancelar
                </Botao>
              </View>
              <View style={{ flex: 1 }}>
                <Botao onPress={confirmar} carregando={marcar.isPending}>
                  Confirmar
                </Botao>
              </View>
            </View>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const estilos = StyleSheet.create({
  fundo: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: espaco.lg },
  caixa: {
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
    backgroundColor: cores.cartao,
    borderRadius: raio.cartao,
    borderWidth: 1,
    borderColor: cores.borda,
    padding: espaco.lg,
    gap: espaco.md,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
});
