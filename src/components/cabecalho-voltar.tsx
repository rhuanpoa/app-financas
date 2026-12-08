import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Texto } from '@/components/ui';
import { espaco, fontes } from '@/theme';

/** Cabeçalho de telas empilhadas: botão voltar + título. */
export function CabecalhoVoltar({ titulo, voltarPara = '/' }: { titulo: string; voltarPara?: '/' | '/contas' }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: espaco.sm, marginLeft: -espaco.sm }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Voltar"
        onPress={() => (router.canGoBack() ? router.back() : router.replace(voltarPara))}
        style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
        <Texto style={{ fontSize: 28, lineHeight: 30, fontFamily: fontes.regular }}>‹</Texto>
      </Pressable>
      <Texto style={{ fontFamily: fontes.bold, fontSize: 22 }}>{titulo}</Texto>
    </View>
  );
}
