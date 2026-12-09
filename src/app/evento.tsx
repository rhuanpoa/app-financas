// Novo evento / editar evento da Agenda (barbeiro, médico...), com lembrete no app.
// Com ?id=... abre para editar; ?data=aaaa-mm-dd já vem com a data preenchida.
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Botao, Campo, Chip, Interruptor, Texto } from '@/components/ui';
import { useEvento, useExcluirEvento, useSalvarEvento, type Evento } from '@/lib/api';
import { formatData, hojeISO, mascaraData, parseData } from '@/lib/format';
import { horaCurta, horarioAviso, mascaraHora, parseHora } from '@/lib/lembretes';
import { cores, espaco, fontes, raio } from '@/theme';

export default function TelaEvento() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const evento = useEvento(id);
  if (id && evento.isLoading) {
    return (
      <SafeAreaView style={estilos.tela}>
        <Texto cor={cores.textoSecundario} style={{ padding: espaco.lg }}>
          Carregando…
        </Texto>
      </SafeAreaView>
    );
  }
  if (id && !evento.data) {
    return (
      <SafeAreaView style={estilos.tela}>
        <Texto cor={cores.saida} style={{ padding: espaco.lg }}>
          Evento não encontrado.
        </Texto>
      </SafeAreaView>
    );
  }
  return <Formulario evento={evento.data ?? null} />;
}

/** "Sex, 19/12 às 09:00" */
function quandoAvisa(ms: number) {
  const d = new Date(ms);
  const dias = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const p = (n: number) => String(n).padStart(2, '0');
  return `${dias[d.getDay()]}, ${p(d.getDate())}/${p(d.getMonth() + 1)} às ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function Formulario({ evento }: { evento: Evento | null }) {
  const { data: dataParam } = useLocalSearchParams<{ data?: string }>();
  const [titulo, setTitulo] = useState(evento?.titulo ?? '');
  const [dataTexto, setDataTexto] = useState(
    formatData(evento?.data ?? (dataParam && /^\d{4}-\d{2}-\d{2}$/.test(dataParam) ? dataParam : hojeISO(1))),
  );
  const [horaTexto, setHoraTexto] = useState(horaCurta(evento?.hora ?? null) ?? '');
  const [obs, setObs] = useState(evento?.observacao ?? '');
  const [diaAntes, setDiaAntes] = useState(evento?.avisar_dia_antes ?? true);
  const [noDia, setNoDia] = useState(evento?.avisar_no_dia ?? true);
  const [confirmarExcluir, setConfirmarExcluir] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const salvar = useSalvarEvento();
  const excluir = useExcluirEvento();

  const dataISO = parseData(dataTexto);
  const hora = parseHora(horaTexto);
  const valido = !!dataISO && hora !== undefined;

  const voltar = () => (router.canGoBack() ? router.back() : router.replace('/agenda'));

  const onSalvar = () => {
    setErro(null);
    if (!titulo.trim()) return setErro('Dê um nome ao evento (ex.: Barbeiro).');
    if (!dataISO) return setErro('Data inválida. Use o formato dd/mm/aaaa.');
    if (hora === undefined) return setErro('Hora inválida. Use hh:mm (ex.: 15:30) ou deixe vazio.');
    salvar.mutate(
      {
        id: evento?.id,
        titulo: titulo.trim(),
        data: dataISO,
        hora,
        observacao: obs.trim() || null,
        avisar_dia_antes: diaAntes,
        avisar_no_dia: noDia,
      },
      { onSuccess: voltar, onError: (e) => setErro(e.message) },
    );
  };

  const avisos = valido
    ? [
        diaAntes && `1 dia antes: ${quandoAvisa(horarioAviso({ data: dataISO!, hora: hora ?? null }, 'dia_antes'))}`,
        noDia && `No dia: ${quandoAvisa(horarioAviso({ data: dataISO!, hora: hora ?? null }, 'no_dia'))}`,
      ].filter(Boolean)
    : [];

  return (
    <SafeAreaView style={estilos.tela} edges={['top']}>
      <View style={estilos.topo}>
        <Pressable accessibilityRole="button" onPress={voltar} style={estilos.fechar}>
          <Texto style={{ fontFamily: fontes.medio, color: cores.textoSecundario }}>Cancelar</Texto>
        </Pressable>
        <Texto variante="subtitulo">{evento ? 'Editar evento' : 'Novo evento'}</Texto>
        <View style={{ width: 72 }} />
      </View>

      <ScrollView contentContainerStyle={estilos.conteudo} keyboardShouldPersistTaps="handled">
        <Campo
          rotulo="O que é"
          value={titulo}
          onChangeText={setTitulo}
          placeholder="Barbeiro, dentista, reunião…"
          maxLength={80}
          autoFocus={!evento}
        />

        <View style={{ gap: espaco.sm }}>
          <View style={{ flexDirection: 'row', gap: espaco.md }}>
            <View style={{ flex: 3 }}>
              <Campo
                rotulo="Data"
                value={dataTexto}
                onChangeText={(t) => setDataTexto(mascaraData(t))}
                keyboardType="number-pad"
                inputMode="numeric"
                placeholder="dd/mm/aaaa"
                maxLength={10}
              />
            </View>
            <View style={{ flex: 2 }}>
              <Campo
                rotulo="Hora (opcional)"
                value={horaTexto}
                onChangeText={(t) => setHoraTexto(mascaraHora(t))}
                keyboardType="number-pad"
                inputMode="numeric"
                placeholder="hh:mm"
                maxLength={5}
              />
            </View>
          </View>
          <View style={estilos.chips}>
            <Chip rotulo="Hoje" ativo={dataISO === hojeISO()} onPress={() => setDataTexto(formatData(hojeISO()))} />
            <Chip rotulo="Amanhã" ativo={dataISO === hojeISO(1)} onPress={() => setDataTexto(formatData(hojeISO(1)))} />
          </View>
        </View>

        <Campo
          rotulo="Observação (opcional)"
          value={obs}
          onChangeText={setObs}
          placeholder="Endereço, o que levar…"
          maxLength={300}
          multiline
          style={{ minHeight: 72, textAlignVertical: 'top' }}
        />

        <View style={estilos.opcoes}>
          <Texto variante="legenda">Lembrete no app</Texto>
          <Linha titulo="1 dia antes" detalhe="Às 09:00 da véspera" ligado={diaAntes} onChange={setDiaAntes} />
          <View style={estilos.divisoria} />
          <Linha
            titulo="No dia"
            detalhe={hora ? '1 hora antes do horário' : 'Às 08:00 (sem horário marcado)'}
            ligado={noDia}
            onChange={setNoDia}
          />
          {avisos.length > 0 && (
            <Texto style={{ fontSize: 12, color: cores.textoSecundario }}>{avisos.join('\n')}</Texto>
          )}
        </View>

        {erro && <Texto cor={cores.saida}>{erro}</Texto>}

        <Botao onPress={onSalvar} carregando={salvar.isPending}>
          {evento ? 'Salvar alterações' : 'Salvar evento'}
        </Botao>

        {evento &&
          (confirmarExcluir ? (
            <View style={{ flexDirection: 'row', gap: espaco.sm }}>
              <View style={{ flex: 1 }}>
                <Botao variante="secundario" onPress={() => setConfirmarExcluir(false)}>
                  Não
                </Botao>
              </View>
              <View style={{ flex: 1 }}>
                <Botao
                  carregando={excluir.isPending}
                  onPress={() =>
                    excluir.mutate(evento.id, { onSuccess: voltar, onError: (e) => setErro(e.message) })
                  }>
                  Excluir
                </Botao>
              </View>
            </View>
          ) : (
            <Pressable accessibilityRole="button" onPress={() => setConfirmarExcluir(true)} style={estilos.excluir}>
              <Texto cor={cores.saida} style={{ fontFamily: fontes.medio, fontSize: 13 }}>
                Excluir evento
              </Texto>
            </Pressable>
          ))}
      </ScrollView>
    </SafeAreaView>
  );
}

function Linha({
  titulo,
  detalhe,
  ligado,
  onChange,
}: {
  titulo: string;
  detalhe: string;
  ligado: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: espaco.md, minHeight: 44 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Texto style={{ fontFamily: fontes.medio, fontSize: 14 }}>{titulo}</Texto>
        <Texto style={{ fontSize: 12, color: cores.textoSecundario }}>{detalhe}</Texto>
      </View>
      <Interruptor rotulo={titulo} ligado={ligado} onChange={onChange} />
    </View>
  );
}

const estilos = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  topo: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: espaco.md,
    minHeight: 52,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  fechar: { width: 72, minHeight: 44, justifyContent: 'center' },
  conteudo: {
    padding: espaco.lg,
    gap: espaco.lg,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    paddingBottom: espaco.xxl * 2,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
  opcoes: {
    backgroundColor: cores.cartao,
    borderWidth: 1,
    borderColor: cores.borda,
    borderRadius: raio.cartao,
    padding: espaco.lg,
    gap: espaco.sm,
  },
  divisoria: { height: 1, backgroundColor: cores.divisoria },
  excluir: { alignSelf: 'center', padding: espaco.md },
});
