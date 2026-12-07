import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Botao, Cartao, Tela, Texto } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth';
import { cores, espaco } from '@/theme';

export default function Inicio() {
  const { session } = useAuth();
  const nome = (session?.user.user_metadata?.nome as string | undefined) || session?.user.email;

  return (
    <Tela>
      <View style={{ gap: espaco.xs }}>
        <Texto variante="legenda">Olá,</Texto>
        <Texto variante="titulo">{nome}</Texto>
      </View>
      <Cartao>
        <Texto variante="subtitulo">Início</Texto>
        <Texto cor={cores.textoSecundario}>
          Saldo, previsão do mês, orçamento e vencimentos chegam no passo 7.
        </Texto>
      </Cartao>
      <Pressable accessibilityRole="button" onPress={() => router.push('/atalho')}>
        <Cartao style={{ borderColor: cores.destaque }}>
          <Texto variante="subtitulo">Atalho do iPhone ›</Texto>
          <Texto cor={cores.textoSecundario}>
            Registre automaticamente as compras feitas com Apple Pay.
          </Texto>
        </Cartao>
      </Pressable>
      <Botao variante="secundario" onPress={() => supabase.auth.signOut()}>
        Sair
      </Botao>
    </Tela>
  );
}
