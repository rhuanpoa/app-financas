// Peças visuais da carteira usadas em mais de uma tela.
import { View } from 'react-native';

import { Texto } from '@/components/ui';
import type { Classe, TipoAtivo } from '@/lib/carteira';
import { cores, fontes } from '@/theme';

export const ROTULO_TIPO_ATIVO: Record<TipoAtivo, string> = { acao: 'Ação', fii: 'FII', cripto: 'Cripto' };

export const CLASSES: { classe: Classe; nome: string; cor: string }[] = [
  { classe: 'acao', nome: 'Ações', cor: cores.saida },
  { classe: 'fii', nome: 'FIIs', cor: cores.roxo },
  { classe: 'cripto', nome: 'Cripto', cor: cores.amarelo },
  { classe: 'renda_fixa', nome: 'Renda fixa e outros', cor: cores.entrada },
];

export function Selo({ tipo }: { tipo: TipoAtivo }) {
  const cor = CLASSES.find((c) => c.classe === tipo)?.cor ?? cores.textoSecundario;
  return (
    <View style={{ borderWidth: 1, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1, borderColor: cor }}>
      <Texto style={{ fontSize: 11, fontFamily: fontes.semibold, color: cor }}>{ROTULO_TIPO_ATIVO[tipo]}</Texto>
    </View>
  );
}
