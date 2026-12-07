import { router } from 'expo-router';

import { Botao, Cartao, Tela, Texto } from '@/components/ui';
import { cores } from '@/theme';

export default function NovoLancamento() {
  return (
    <Tela>
      <Texto variante="titulo">Novo lançamento</Texto>
      <Cartao>
        <Texto cor={cores.textoSecundario}>
          Despesa, receita, transferência, parcelado e recorrência chegam no passo 4.
        </Texto>
      </Cartao>
      <Botao variante="secundario" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}>
        Voltar
      </Botao>
    </Tela>
  );
}
