import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { BotaoPerfil, nomeExibicao } from '@/components/menu-perfil';
import { Cartao, Tela, Texto } from '@/components/ui';
import { useAuth } from '@/providers/auth';
import { cores, espaco } from '@/theme';

export default function Inicio() {
  const { session } = useAuth();
  const nome = nomeExibicao(session?.user.user_metadata?.nome as string | undefined, session?.user.email);

  return (
    <Tela>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: espaco.md }}>
        <BotaoPerfil />
        <View>
          <Texto variante="legenda">Olá,</Texto>
          <Texto variante="subtitulo">{nome}</Texto>
        </View>
      </View>
      <Cartao>
        <Texto variante="subtitulo">Início</Texto>
        <Texto cor={cores.textoSecundario}>
          Saldo, previsão do mês, orçamento e vencimentos chegam no passo 7.
        </Texto>
      </Cartao>
      <Pressable accessibilityRole="button" onPress={() => router.push('/categorias')}>
        <Cartao>
          <Texto variante="subtitulo">Categorias ›</Texto>
          <Texto cor={cores.textoSecundario}>
            Para onde vai o dinheiro, orçamento por categoria e os lançamentos de cada uma.
          </Texto>
        </Cartao>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => router.push('/atalho')}>
        <Cartao style={{ borderColor: cores.destaque }}>
          <Texto variante="subtitulo">Atalho do iPhone ›</Texto>
          <Texto cor={cores.textoSecundario}>
            Registre automaticamente as compras feitas com Apple Pay.
          </Texto>
        </Cartao>
      </Pressable>
    </Tela>
  );
}
