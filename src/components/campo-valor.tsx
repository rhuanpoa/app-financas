import { StyleSheet, TextInput, View } from 'react-native';

import { Texto } from '@/components/ui';
import { formatBRL } from '@/lib/format';
import { cores, fontes } from '@/theme';

/** Valor grande, digitado como no app do banco: cada dígito entra pela direita (centavos). */
export function CampoValor({
  centavos,
  onChange,
  cor,
  rotulo = 'Valor',
  autoFocus,
}: {
  centavos: number;
  onChange: (c: number) => void;
  cor: string;
  rotulo?: string;
  autoFocus?: boolean;
}) {
  const texto = centavos ? formatBRL(centavos).replace('R$ ', '') : '';
  // largura acompanha o número, para o "R$" ficar colado nele
  const largura = Math.max(4, texto.length) * 26 + 8;
  return (
    <View style={estilos.bloco}>
      <Texto variante="legenda">{rotulo}</Texto>
      <View style={estilos.linha}>
        <Texto style={[estilos.prefixo, { color: cor }]}>R$</Texto>
        <TextInput
          accessibilityLabel={rotulo}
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
          autoFocus={autoFocus}
          style={[estilos.input, { color: cor, width: largura }]}
        />
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  bloco: { alignItems: 'center', gap: 4, paddingVertical: 10 },
  linha: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  prefixo: { fontFamily: fontes.bold, fontSize: 30 },
  input: {
    fontFamily: fontes.bold,
    fontSize: 42,
    letterSpacing: -1,
    maxWidth: 300,
    textAlign: 'left',
    paddingVertical: 0,
    outlineWidth: 0, // web: sem a moldura de foco (o cursor já mostra o foco)
  },
});
