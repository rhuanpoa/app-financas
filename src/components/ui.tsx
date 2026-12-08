// Componentes básicos com o tema do app.
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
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

/** Tela com rolagem e "puxar para atualizar". */
export function TelaRolavel({
  children,
  atualizando = false,
  onAtualizar,
}: {
  children: ReactNode;
  atualizando?: boolean;
  onAtualizar?: () => void;
}) {
  return (
    <SafeAreaView style={estilos.tela} edges={['top']}>
      <ScrollView
        contentContainerStyle={[estilos.telaConteudo, { flexGrow: 1, paddingBottom: espaco.xxl }]}
        refreshControl={
          onAtualizar ? (
            <RefreshControl
              refreshing={atualizando}
              onRefresh={onAtualizar}
              tintColor={cores.textoSecundario}
            />
          ) : undefined
        }>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function Cartao({ style, ...props }: ViewProps) {
  return <View {...props} style={[estilos.cartao, style]} />;
}

/** Chip/pílula (filtros, seleção de opção). */
export function Chip({
  rotulo,
  ativo,
  onPress,
  cor,
}: {
  rotulo: string;
  ativo: boolean;
  onPress: () => void;
  /** Cor de destaque quando ativo (padrão: azul). */
  cor?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: ativo }}
      onPress={onPress}
      style={[
        estilos.chip,
        ativo && { borderColor: cor ?? cores.destaque, backgroundColor: cores.destaqueFundo },
      ]}>
      <RNText style={estilos.chipTexto}>{rotulo}</RNText>
    </Pressable>
  );
}

/**
 * Controle segmentado (ex.: Tudo / Entradas / Saídas).
 * `grande`: ocupa a largura toda com opções iguais (ex.: Despesa / Receita / Transferência).
 */
export function Segmentado<T extends string>({
  opcoes,
  valor,
  onChange,
  grande,
  corAtiva,
}: {
  opcoes: readonly T[];
  valor: T;
  onChange: (v: T) => void;
  grande?: boolean;
  /** Cor do texto da opção ativa (padrão: cor do texto). */
  corAtiva?: (v: T) => string;
}) {
  return (
    <View style={[estilos.segmentado, grande && estilos.segmentadoGrande]} accessibilityRole="tablist">
      {opcoes.map((o) => {
        const ativo = o === valor;
        return (
          <Pressable
            key={o}
            accessibilityRole="tab"
            accessibilityState={{ selected: ativo }}
            onPress={() => onChange(o)}
            style={[
              estilos.segmento,
              grande && estilos.segmentoGrande,
              ativo && { backgroundColor: cores.borda },
            ]}>
            <RNText
              style={[
                estilos.segmentoTexto,
                grande && estilos.segmentoTextoGrande,
                { color: ativo ? (corAtiva?.(o) ?? cores.texto) : cores.textoSecundario },
              ]}>
              {o}
            </RNText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Interruptor liga/desliga. */
export function Interruptor({
  ligado,
  onChange,
  rotulo,
}: {
  ligado: boolean;
  onChange: (v: boolean) => void;
  rotulo: string;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={rotulo}
      accessibilityState={{ checked: ligado }}
      onPress={() => onChange(!ligado)}
      hitSlop={8}
      style={[estilos.interruptor, { backgroundColor: ligado ? cores.destaque : cores.inativo }]}>
      <View style={[estilos.interruptorBolinha, { left: ligado ? 23 : 3 }]} />
    </Pressable>
  );
}

/** Contador com botões − e + (ex.: número de parcelas). */
export function Contador({
  rotulo,
  valor,
  min,
  max,
  onChange,
  texto,
}: {
  rotulo: string;
  valor: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  /** Texto mostrado no meio (padrão: o número). */
  texto?: string;
}) {
  const botao = (sinal: '−' | '+', novo: number, desabilitado: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${sinal === '+' ? 'Mais' : 'Menos'} ${rotulo}`}
      disabled={desabilitado}
      onPress={() => onChange(novo)}
      hitSlop={6}
      style={[estilos.contadorBotao, desabilitado && { opacity: 0.4 }]}>
      <RNText style={estilos.contadorSinal}>{sinal}</RNText>
    </Pressable>
  );
  return (
    <View style={estilos.contador}>
      {botao('−', valor - 1, valor <= min)}
      <RNText style={estilos.contadorTexto}>{texto ?? valor}</RNText>
      {botao('+', valor + 1, valor >= max)}
    </View>
  );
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
    // 16 no mínimo: com menos, o iPhone dá zoom na página ao tocar no campo (e o zoom fica).
    fontSize: 16,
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
  chip: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: raio.chip,
    borderWidth: 1,
    borderColor: cores.borda,
    backgroundColor: cores.cartao,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipTexto: { fontFamily: fontes.medio, fontSize: 13, color: cores.texto },
  segmentado: {
    flexDirection: 'row',
    gap: 4,
    padding: 3,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: cores.borda,
    backgroundColor: cores.cartao,
  },
  segmento: { height: 28, paddingHorizontal: 10, borderRadius: 7, justifyContent: 'center' },
  segmentoTexto: { fontFamily: fontes.medio, fontSize: 12 },
  segmentadoGrande: { borderRadius: raio.item, padding: 4 },
  segmentoGrande: { flex: 1, height: 40, borderRadius: 10, alignItems: 'center' },
  segmentoTextoGrande: { fontFamily: fontes.semibold, fontSize: 13 },
  interruptor: { width: 48, height: 28, borderRadius: 14 },
  interruptorBolinha: {
    position: 'absolute',
    top: 3,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#fff',
  },
  contador: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  contadorBotao: {
    width: 36,
    height: 36,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: cores.borda,
    backgroundColor: '#1C212C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  contadorSinal: { color: cores.texto, fontSize: 18, fontFamily: fontes.medio, lineHeight: 20 },
  contadorTexto: {
    minWidth: 76,
    textAlign: 'center',
    color: cores.texto,
    fontFamily: fontes.semibold,
    fontSize: 15,
  },
});
