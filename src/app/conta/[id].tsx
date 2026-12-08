// Cadastro e edição de conta. /conta/nova cria; /conta/<id> edita.
import { useMutation } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { CabecalhoVoltar } from '@/components/cabecalho-voltar';
import { Botao, Campo, Chip, TelaRolavel, Texto } from '@/components/ui';
import { useConta, useInvalidarFinancas, type Conta } from '@/lib/api';
import { coresConta, tiposConta } from '@/lib/contas-ui';
import { centavosParaCampo, parseBRL } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { cores, espaco } from '@/theme';
import type { Enums } from '@/types/database';

export default function TelaConta() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const nova = id === 'nova';
  const existente = useConta(nova ? undefined : id);

  if (nova) return <FormConta id={null} />;
  if (existente.isLoading) {
    return (
      <TelaRolavel>
        <Texto cor={cores.textoSecundario}>Carregando…</Texto>
      </TelaRolavel>
    );
  }
  if (!existente.data) {
    return (
      <TelaRolavel>
        <CabecalhoVoltar titulo="Conta" voltarPara="/contas" />
        <Texto cor={cores.textoSecundario}>Conta não encontrada.</Texto>
      </TelaRolavel>
    );
  }
  // key: remonta o formulário se a conta mudar, para os campos começarem com os valores dela.
  return <FormConta key={existente.data.id} id={existente.data.id} conta={existente.data} />;
}

function FormConta({ id, conta }: { id: string | null; conta?: Conta }) {
  const nova = id === null;
  const invalidar = useInvalidarFinancas();

  const [nome, setNome] = useState(conta?.nome ?? '');
  const [tipo, setTipo] = useState<Enums<'tipo_conta'>>(conta?.tipo ?? 'corrente');
  const [saldoInicial, setSaldoInicial] = useState(
    centavosParaCampo(conta?.saldo_inicial_centavos ?? 0),
  );
  const [cor, setCor] = useState(conta?.cor ?? coresConta[0]);
  const [cartao, setCartao] = useState(conta?.cartao_wallet ?? '');
  const [erro, setErro] = useState<string | null>(null);

  const voltar = () => (router.canGoBack() ? router.back() : router.replace('/contas'));

  const salvar = useMutation({
    mutationFn: async () => {
      const saldo = parseBRL(saldoInicial || '0');
      if (!nome.trim()) throw new Error('Informe o nome da conta.');
      if (saldo === null) throw new Error('Saldo inicial inválido. Use o formato 1.234,56.');
      const dados = {
        nome: nome.trim(),
        tipo,
        saldo_inicial_centavos: saldo,
        cor,
        cartao_wallet: cartao.trim() || null,
      };
      const { error } = nova
        ? await supabase.from('contas').insert(dados)
        : await supabase.from('contas').update(dados).eq('id', id!);
      if (error) throw error;
    },
    onSuccess: async () => {
      await invalidar();
      voltar();
    },
    onError: (e) => setErro(e.message),
  });

  const arquivar = useMutation({
    mutationFn: async (arquivada: boolean) => {
      const { error } = await supabase.from('contas').update({ arquivada }).eq('id', id!);
      if (error) throw error;
    },
    onSuccess: async () => {
      await invalidar();
      voltar();
    },
    onError: (e) => setErro(e.message),
  });

  return (
    <TelaRolavel>
      <CabecalhoVoltar titulo={nova ? 'Nova conta' : 'Editar conta'} voltarPara="/contas" />

      <Campo rotulo="Nome" value={nome} onChangeText={setNome} placeholder="ex.: Banco do Brasil" />

      <View style={{ gap: espaco.xs }}>
        <Texto variante="legenda">Tipo</Texto>
        <View style={estilos.chips}>
          {tiposConta.map((t) => (
            <Chip key={t.valor} rotulo={t.rotulo} ativo={tipo === t.valor} onPress={() => setTipo(t.valor)} />
          ))}
        </View>
      </View>

      <Campo
        rotulo={nova ? 'Saldo atual (R$)' : 'Saldo inicial (R$)'}
        value={saldoInicial}
        onChangeText={setSaldoInicial}
        keyboardType="numbers-and-punctuation"
        inputMode="decimal"
        placeholder="0,00"
      />
      <Texto variante="legenda" style={{ marginTop: -espaco.sm }}>
        {tipo === 'cartao_credito'
          ? 'Para cartão, use valor negativo se já houver fatura em aberto (ex.: -350,00).'
          : 'O saldo do app = este valor + entradas − saídas lançadas a partir de agora.'}
      </Texto>

      <View style={{ gap: espaco.xs }}>
        <Texto variante="legenda">Cor</Texto>
        <View style={estilos.chips}>
          {coresConta.map((c) => (
            <Pressable
              key={c}
              accessibilityRole="radio"
              accessibilityState={{ checked: cor === c }}
              accessibilityLabel={`Cor ${c}`}
              onPress={() => setCor(c)}
              style={[estilos.cor, { backgroundColor: c }, cor === c && estilos.corAtiva]}
            />
          ))}
        </View>
      </View>

      <Campo
        rotulo="Nome do cartão na Carteira do iPhone (opcional)"
        value={cartao}
        onChangeText={setCartao}
        placeholder="ex.: OUROCARD"
      />
      <Texto variante="legenda" style={{ marginTop: -espaco.sm }}>
        Compras com Apple Pay nesse cartão entram nesta conta. Basta um pedaço do nome.
      </Texto>

      {erro && <Texto cor={cores.saida}>{erro}</Texto>}

      <Botao onPress={() => salvar.mutate()} carregando={salvar.isPending} desabilitado={!nome.trim()}>
        {nova ? 'Cadastrar conta' : 'Salvar'}
      </Botao>

      {conta && (
        <Botao
          variante="secundario"
          onPress={() => arquivar.mutate(!conta.arquivada)}
          carregando={arquivar.isPending}>
          {conta.arquivada ? 'Reativar conta' : 'Arquivar conta'}
        </Botao>
      )}
      {!nova && (
        <Texto variante="legenda">
          Arquivar esconde a conta das listas e do saldo total, mas mantém o histórico.
        </Texto>
      )}
    </TelaRolavel>
  );
}

const estilos = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
  cor: { width: 44, height: 44, borderRadius: 22, borderWidth: 3, borderColor: 'transparent' },
  corAtiva: { borderColor: cores.texto },
});
