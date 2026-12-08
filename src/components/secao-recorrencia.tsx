// Detalhe de um lançamento que vem de uma recorrência (gasto fixo / receita fixa):
// editar daqui em diante ou encerrar (regra 5: só os futuros ainda previstos mudam).
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Botao, Campo, Cartao, Chip, Texto } from '@/components/ui';
import {
  useCategorias,
  useContas,
  useEditarRecorrencia,
  useEncerrarRecorrencia,
  useRecorrencia,
  type LancamentoExtrato,
  type Recorrencia,
} from '@/lib/api';
import { centavosParaCampo, diaAnterior, formatData, mesAno, parseBRL } from '@/lib/format';
import { cores, espaco, fontes } from '@/theme';

type Modo = 'ver' | 'editar' | 'encerrar';

export function SecaoRecorrencia({ l, onConcluir }: { l: LancamentoExtrato; onConcluir: () => void }) {
  const dados = useRecorrencia(l.recorrencia_id);
  const [modo, setModo] = useState<Modo>('ver');

  const rec = dados.data?.recorrencia;
  if (!l.recorrencia_id || dados.isLoading) return null;
  if (!rec) return null;

  const receita = rec.tipo === 'receita';
  // Ocorrências previstas a partir desta (inclusive, se esta ainda está prevista).
  const daquiEmDiante = (dados.data?.previstas ?? []).filter((d) => d >= l.data_vencimento);
  const depoisDesta = daquiEmDiante.filter((d) => d > l.data_vencimento);
  const descricaoRepeticao =
    rec.data_fim && rec.modo === 'periodo'
      ? `Todo dia ${rec.dia_do_mes}, até ${mesAno(rec.data_fim)}`
      : rec.data_fim
        ? `Encerrada em ${mesAno(rec.data_fim)}`
        : `Todo mês, dia ${rec.dia_do_mes}`;

  return (
    <Cartao style={{ gap: espaco.md }}>
      <View style={{ gap: 2 }}>
        <Texto style={{ fontFamily: fontes.semibold }}>{receita ? 'Receita fixa' : 'Gasto fixo'}</Texto>
        <Texto variante="legenda">
          {descricaoRepeticao} · {daquiEmDiante.length}{' '}
          {daquiEmDiante.length === 1 ? 'prevista' : 'previstas'} a partir desta
        </Texto>
      </View>

      {modo === 'ver' && (
        <View style={{ flexDirection: 'row', gap: espaco.sm }}>
          <View style={{ flex: 1 }}>
            <Botao variante="secundario" onPress={() => setModo('editar')}>
              Editar daqui em diante
            </Botao>
          </View>
          {!rec.data_fim || rec.modo === 'periodo' ? (
            <View style={{ flex: 1 }}>
              <Botao variante="secundario" onPress={() => setModo('encerrar')}>
                Encerrar
              </Botao>
            </View>
          ) : null}
        </View>
      )}

      {modo === 'editar' && (
        <FormEditar rec={rec} l={l} afetadas={daquiEmDiante.length} onCancelar={() => setModo('ver')} onConcluir={onConcluir} />
      )}

      {modo === 'encerrar' && (
        <Encerrar
          rec={rec}
          l={l}
          depoisDesta={depoisDesta.length}
          onCancelar={() => setModo('ver')}
          onConcluir={onConcluir}
        />
      )}
    </Cartao>
  );
}

function FormEditar({
  rec,
  l,
  afetadas,
  onCancelar,
  onConcluir,
}: {
  rec: Recorrencia;
  l: LancamentoExtrato;
  afetadas: number;
  onCancelar: () => void;
  onConcluir: () => void;
}) {
  const categorias = useCategorias(rec.tipo);
  const contas = useContas();
  const editar = useEditarRecorrencia();
  const [descricao, setDescricao] = useState(rec.descricao);
  const [valor, setValor] = useState(centavosParaCampo(rec.valor_centavos));
  const [contaId, setContaId] = useState(rec.conta_id);
  const [categoriaId, setCategoriaId] = useState<string | null>(rec.categoria_id);
  const [erro, setErro] = useState<string | null>(null);

  const salvar = () => {
    setErro(null);
    const centavos = parseBRL(valor);
    if (!descricao.trim()) return setErro('Informe a descrição.');
    if (centavos === null || centavos <= 0) return setErro('Valor inválido. Use o formato 1.234,56.');
    editar.mutate(
      {
        id: rec.id,
        aPartir: l.data_vencimento,
        descricao: descricao.trim(),
        valorCentavos: centavos,
        contaId,
        categoriaId,
      },
      { onSuccess: onConcluir, onError: (e) => setErro(e.message) },
    );
  };

  return (
    <View style={{ gap: espaco.md }}>
      <Campo rotulo="Descrição" value={descricao} onChangeText={setDescricao} maxLength={100} />
      <Campo rotulo="Valor" value={valor} onChangeText={setValor} keyboardType="numbers-and-punctuation" />
      <View style={{ gap: espaco.xs }}>
        <Texto variante="legenda">Conta</Texto>
        <View style={estilos.chips}>
          {contas.data?.map((c) => (
            <Chip key={c.id} rotulo={c.nome} ativo={contaId === c.id} onPress={() => setContaId(c.id)} />
          ))}
        </View>
      </View>
      <View style={{ gap: espaco.xs }}>
        <Texto variante="legenda">Categoria</Texto>
        <View style={estilos.chips}>
          {categorias.data?.map((c) => (
            <Chip key={c.id} rotulo={c.nome} ativo={categoriaId === c.id} cor={c.cor} onPress={() => setCategoriaId(c.id)} />
          ))}
        </View>
      </View>
      <Texto variante="legenda">
        {afetadas > 0
          ? `Muda ${afetadas === 1 ? 'a ocorrência prevista' : `as ${afetadas} ocorrências previstas`} a partir de ${formatData(l.data_vencimento)} e as que vierem depois. As já pagas continuam como estão.`
          : 'Não há ocorrência prevista a partir desta; a mudança vale para as próximas que forem geradas.'}
      </Texto>
      {erro && <Texto cor={cores.saida}>{erro}</Texto>}
      <View style={{ flexDirection: 'row', gap: espaco.sm }}>
        <View style={{ flex: 1 }}>
          <Botao variante="secundario" onPress={onCancelar}>
            Cancelar
          </Botao>
        </View>
        <View style={{ flex: 1 }}>
          <Botao onPress={salvar} carregando={editar.isPending}>
            Salvar
          </Botao>
        </View>
      </View>
    </View>
  );
}

function Encerrar({
  rec,
  l,
  depoisDesta,
  onCancelar,
  onConcluir,
}: {
  rec: Recorrencia;
  l: LancamentoExtrato;
  depoisDesta: number;
  onCancelar: () => void;
  onConcluir: () => void;
}) {
  const encerrar = useEncerrarRecorrencia();
  const [erro, setErro] = useState<string | null>(null);
  const estaPrevista = l.status === 'previsto';
  const nome = rec.tipo === 'receita' ? 'recebimentos' : 'pagamentos';

  const executar = (ultima: string) =>
    encerrar.mutate({ id: rec.id, ultima }, { onSuccess: onConcluir, onError: (e) => setErro(e.message) });

  return (
    <View style={{ gap: espaco.sm }}>
      <Texto>
        Parar de repetir “{rec.descricao}”? Os {nome} já feitos continuam no extrato.
      </Texto>
      <Opcao
        titulo={`Manter esta (${formatData(l.data_vencimento)}) e apagar as seguintes`}
        detalhe={depoisDesta > 0 ? apagadas(depoisDesta) : 'Nenhuma prevista depois desta; só para de gerar novas'}
        onPress={() => executar(l.data_vencimento)}
        desabilitado={encerrar.isPending}
      />
      {estaPrevista && (
        <Opcao
          titulo="Apagar esta e as seguintes"
          detalhe={apagadas(depoisDesta + 1)}
          onPress={() => executar(diaAnterior(l.data_vencimento))}
          desabilitado={encerrar.isPending}
          perigo
        />
      )}
      {erro && <Texto cor={cores.saida}>{erro}</Texto>}
      <Botao variante="secundario" onPress={onCancelar} carregando={encerrar.isPending}>
        Cancelar
      </Botao>
    </View>
  );
}

const apagadas = (n: number) => (n === 1 ? '1 prevista será apagada' : `${n} previstas serão apagadas`);

function Opcao({
  titulo,
  detalhe,
  onPress,
  desabilitado,
  perigo,
}: {
  titulo: string;
  detalhe: string;
  onPress: () => void;
  desabilitado?: boolean;
  perigo?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={desabilitado}
      style={({ pressed }) => [
        estilos.opcao,
        perigo && { borderColor: cores.saida },
        (pressed || desabilitado) && { opacity: 0.7 },
      ]}>
      <Texto style={{ fontFamily: fontes.medio, color: perigo ? cores.saida : cores.texto }}>{titulo}</Texto>
      <Texto variante="legenda">{detalhe}</Texto>
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
  opcao: {
    minHeight: 56,
    borderWidth: 1,
    borderColor: cores.borda,
    borderRadius: 12,
    backgroundColor: cores.campo,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 2,
    justifyContent: 'center',
  },
});
