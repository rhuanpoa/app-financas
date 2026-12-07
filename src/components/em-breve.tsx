import { Cartao, Tela, Texto } from '@/components/ui';
import { cores } from '@/theme';

/** Tela provisória até a etapa correspondente da ordem de construção. */
export function EmBreve({ titulo, descricao }: { titulo: string; descricao: string }) {
  return (
    <Tela>
      <Texto variante="titulo">{titulo}</Texto>
      <Cartao>
        <Texto cor={cores.textoSecundario}>{descricao}</Texto>
      </Cartao>
    </Tela>
  );
}
