// Componentes básicos com o tema do app.
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  Text as RNText,
  TextInput,
  View,
  StyleSheet,
  type TextInputProps,
  type TextProps,
  type ViewProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { alvoToque, cores, espaco, fontes, raio } from '@/theme';

type Variante = 'titulo' | 'subtitulo' | 'corpo' | 'legenda' | 'valor';

export function Texto({
  variante = 'corpo',
  cor,
  style,
  ...props
}: TextProps & { variante?: Variante; cor?: string }) {
  return <RNText {...props} style={[estilos[variante], cor ? { color: cor } : null, style]} />;
}

export function Tela({ children, style, ...props }: ViewProps) {
  return (
    <SafeAreaView style={estilos.tela} edges={['top']}>
      <View {...props} style={[estilos.telaConteudo, style]}>
        {children}
      </View>
    </SafeAreaView>
  );
}

export function Cartao({ style, ...props }: ViewProps) {
  return <View {...props} style={[estilos.cartao, style]} />;
}

export function Campo({ rotulo, style, ...props }: TextInputProps & { rotulo: string }) {
  return (
    <View style={{ gap: espaco.xs }}>
      <Texto variante="legenda">{rotulo}</Texto>
      <TextInput
        placeholderTextColor={cores.textoSecundario}
        {...props}
        style={[estilos.campo, style]}
      />
    </View>
  );
}

export function Botao({
  children,
  onPress,
  carregando,
  desabilitado,
  variante = 'primario',
}: {
  children: ReactNode;
  onPress: () => void;
  carregando?: boolean;
  desabilitado?: boolean;
  variante?: 'primario' | 'secundario';
}) {
  const inativo = desabilitado || carregando;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={inativo}
      style={({ pressed }) => [
        estilos.botao,
        variante === 'secundario' && estilos.botaoSecundario,
        (pressed || inativo) && { opacity: 0.7 },
      ]}>
      {carregando ? (
        <ActivityIndicator color={cores.texto} />
      ) : (
        <Texto style={estilos.botaoTexto}>{children}</Texto>
      )}
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  titulo: { fontFamily: fontes.bold, fontSize: 24, color: cores.texto },
  subtitulo: { fontFamily: fontes.semibold, fontSize: 17, color: cores.texto },
  corpo: { fontFamily: fontes.regular, fontSize: 15, color: cores.texto },
  legenda: { fontFamily: fontes.medio, fontSize: 13, color: cores.textoSecundario },
  valor: { fontFamily: fontes.bold, fontSize: 30, color: cores.texto },
  tela: { flex: 1, backgroundColor: cores.fundo },
  telaConteudo: {
    flex: 1,
    padding: espaco.lg,
    gap: espaco.lg,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  cartao: {
    backgroundColor: cores.cartao,
    borderColor: cores.borda,
    borderWidth: 1,
    borderRadius: raio.cartao,
    padding: espaco.lg,
    gap: espaco.sm,
  },
  campo: {
    minHeight: alvoToque + 4,
    backgroundColor: cores.campo,
    borderColor: cores.borda,
    borderWidth: 1,
    borderRadius: raio.campo,
    paddingHorizontal: espaco.md,
    color: cores.texto,
    fontFamily: fontes.regular,
    fontSize: 15,
  },
  botao: {
    minHeight: alvoToque + 8,
    borderRadius: raio.campo,
    backgroundColor: cores.destaque,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: espaco.lg,
  },
  botaoSecundario: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: cores.borda,
  },
  botaoTexto: { fontFamily: fontes.semibold, fontSize: 16, color: '#fff' },
});
