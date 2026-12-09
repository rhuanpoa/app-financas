import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { AuthProvider, useAuth } from '@/providers/auth';
import { cores } from '@/theme';

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
});

const tema = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: cores.destaque,
    background: cores.fundo,
    card: cores.cartao,
    text: cores.texto,
    border: cores.borda,
  },
};

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ThemeProvider value={tema}>
          <StatusBar style="light" />
          <Navegacao />
        </ThemeProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

function Navegacao() {
  const { session, carregando } = useAuth();
  const [fontesProntas] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });
  const pronto = fontesProntas && !carregando;

  useEffect(() => {
    if (pronto) SplashScreen.hideAsync();
  }, [pronto]);

  if (!pronto) return null;

  const logado = !!session;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: cores.fundo } }}>
      <Stack.Protected guard={logado}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="novo-lancamento" options={{ presentation: 'modal' }} />
        <Stack.Screen name="atalho" />
        <Stack.Screen name="telegram" />
        <Stack.Screen name="evento" options={{ presentation: 'modal' }} />
        <Stack.Screen name="conta/[id]" />
        <Stack.Screen name="lancamento/[id]" />
        <Stack.Screen name="categorias" />
        <Stack.Screen name="nova-operacao" options={{ presentation: 'modal' }} />
      </Stack.Protected>
      <Stack.Protected guard={!logado}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
    </Stack>
  );
}
