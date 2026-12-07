// Ícones da barra inferior, copiados de design/*.html.
import Svg, { Path, Rect } from 'react-native-svg';

export type NomeIcone = 'inicio' | 'contas' | 'investir' | 'agenda' | 'mais';

export function IconeAba({ nome, cor, tamanho = 22 }: { nome: NomeIcone; cor: string; tamanho?: number }) {
  const props = {
    width: tamanho,
    height: tamanho,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: cor,
    strokeWidth: nome === 'mais' ? 2.4 : 2,
  } as const;

  switch (nome) {
    case 'inicio':
      return (
        <Svg {...props}>
          <Path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
        </Svg>
      );
    case 'contas':
      return (
        <Svg {...props}>
          <Rect x="3" y="6" width="18" height="13" rx="2" />
          <Path d="M3 10h18M16 15h2" />
        </Svg>
      );
    case 'investir':
      return (
        <Svg {...props}>
          <Path d="M3 17l6-6 4 4 8-8M15 7h6v6" />
        </Svg>
      );
    case 'agenda':
      return (
        <Svg {...props}>
          <Rect x="4" y="5" width="16" height="16" rx="2" />
          <Path d="M4 10h16M9 3v4M15 3v4" />
        </Svg>
      );
    case 'mais':
      return (
        <Svg {...props}>
          <Path d="M12 5v14M5 12h14" />
        </Svg>
      );
  }
}
