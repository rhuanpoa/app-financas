import { router, Tabs } from 'expo-router';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Texto } from '@/components/ui';
import { IconeAba, type NomeIcone } from '@/components/icones';
import { useEstenderRecorrencias } from '@/lib/api';
import { cores, fontes } from '@/theme';

const abas: { name: string; titulo: string; icone: NomeIcone }[] = [
  { name: 'index', titulo: 'Início', icone: 'inicio' },
  { name: 'contas', titulo: 'Contas', icone: 'contas' },
  { name: 'investir', titulo: 'Investir', icone: 'investir' },
  { name: 'agenda', titulo: 'Agenda', icone: 'agenda' },
];

export default function TabsLayout() {
  useEstenderRecorrencias();
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <BarraInferior {...props} />}>
      {abas.map((a) => (
        <Tabs.Screen key={a.name} name={a.name} options={{ title: a.titulo }} />
      ))}
    </Tabs>
  );
}

type BarraProps = {
  state: { index: number; routes: { key: string; name: string }[] };
  navigateToTab: (routeKey: string) => void;
};

// Barra do design: Início, Contas, [+], Investir, Agenda.
function BarraInferior({ state, navigateToTab }: BarraProps) {
  const insets = useSafeAreaInsets();
  const ativa = state.routes[state.index]?.name;

  const botao = (a: (typeof abas)[number]) => {
    const foco = ativa === a.name;
    const cor = foco ? cores.destaque : cores.textoSecundario;
    return (
      <Pressable
        key={a.name}
        accessibilityRole="tab"
        accessibilityState={{ selected: foco }}
        accessibilityLabel={a.titulo}
        onPress={() => {
          const rota = state.routes.find((r) => r.name === a.name);
          if (rota) navigateToTab(rota.key);
        }}
        style={estilos.aba}>
        <IconeAba nome={a.icone} cor={cor} />
        <Texto style={[estilos.rotulo, { color: cor }]}>{a.titulo}</Texto>
      </Pressable>
    );
  };

  return (
    // No web (PWA) a área do indicador de início já é reservada pelo CSS do #root
    // (tools/pos-build-web.mjs); somar o inset aqui deixaria o espaço em dobro.
    <View
      style={[
        estilos.barra,
        { paddingBottom: Platform.OS === 'web' ? 8 : Math.max(insets.bottom, 8) },
      ]}>
      {botao(abas[0])}
      {botao(abas[1])}
      <View style={estilos.aba}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Novo lançamento"
          onPress={() => router.push('/novo-lancamento')}
          style={({ pressed }) => [estilos.mais, pressed && { opacity: 0.8 }]}>
          <Texto style={estilos.maisTexto}>+</Texto>
        </Pressable>
      </View>
      {botao(abas[2])}
      {botao(abas[3])}
    </View>
  );
}

const estilos = StyleSheet.create({
  barra: {
    flexDirection: 'row',
    backgroundColor: cores.cartao,
    borderTopColor: cores.borda,
    borderTopWidth: 1,
    paddingTop: 8,
  },
  aba: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 3 },
  rotulo: { fontFamily: fontes.medio, fontSize: 11 },
  mais: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: cores.destaque,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -22,
    borderWidth: 4,
    borderColor: cores.fundo,
  },
  maisTexto: { color: '#fff', fontFamily: fontes.semibold, fontSize: 28, lineHeight: 30 },
});
