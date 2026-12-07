// Configuração do atalho do iPhone: compras com Apple Pay viram lançamentos automaticamente.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Botao, Campo, Cartao, Texto } from '@/components/ui';
import { formatData } from '@/lib/format';
import { supabase, supabaseKey, supabaseUrl } from '@/lib/supabase';
import { useAuth } from '@/providers/auth';
import { cores, espaco, fontes, raio } from '@/theme';
import type { Enums, Tables } from '@/types/database';

const URL_ATALHO = `${supabaseUrl}/rest/v1/rpc/registrar_compra_atalho`;

type Conta = Pick<Tables<'contas'>, 'id' | 'nome' | 'tipo' | 'cartao_wallet'>;

const tiposConta: { valor: Enums<'tipo_conta'>; rotulo: string }[] = [
  { valor: 'cartao_credito', rotulo: 'Cartão de crédito' },
  { valor: 'corrente', rotulo: 'Conta corrente' },
  { valor: 'digital', rotulo: 'Conta digital' },
  { valor: 'carteira', rotulo: 'Dinheiro' },
];

export default function Atalho() {
  const qc = useQueryClient();
  const { session } = useAuth();
  const [tokenNovo, setTokenNovo] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const contas = useQuery({
    queryKey: ['contas', 'ativas'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('contas')
        .select('id, nome, tipo, cartao_wallet')
        .eq('arquivada', false)
        .order('created_at');
      if (error) throw error;
      return data as Conta[];
    },
  });

  const token = useQuery({
    queryKey: ['token-atalho'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('tokens_atalho')
        .select('created_at, conta_padrao_id, ultimo_uso_em')
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const gerar = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('gerar_token_atalho', {
        conta_padrao: token.data?.conta_padrao_id ?? contas.data?.[0]?.id,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (t) => {
      setTokenNovo(t);
      qc.invalidateQueries({ queryKey: ['token-atalho'] });
    },
  });

  const definirPadrao = useMutation({
    mutationFn: async (contaId: string) => {
      const { error } = await supabase
        .from('tokens_atalho')
        .update({ conta_padrao_id: contaId })
        .eq('user_id', session!.user.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['token-atalho'] }),
  });

  async function copiar(texto: string, oque: string) {
    await Clipboard.setStringAsync(texto);
    setAviso(`${oque} copiado.`);
    setTimeout(() => setAviso(null), 2500);
  }

  const temContas = (contas.data?.length ?? 0) > 0;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: cores.fundo }} edges={['top']}>
      <ScrollView contentContainerStyle={estilos.conteudo}>
        <View style={estilos.cabecalho}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Voltar"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            style={estilos.voltar}>
            <Texto variante="subtitulo">‹</Texto>
          </Pressable>
          <Texto variante="titulo">Atalho do iPhone</Texto>
        </View>
        <Texto cor={cores.textoSecundario}>
          Quando você paga com Apple Pay, o app Atalhos envia o valor e o estabelecimento para cá e o
          gasto entra no extrato como pago. A categoria é a mesma da última compra no mesmo lugar.
        </Texto>

        {/* 1. Contas */}
        <Texto variante="subtitulo">1. Contas e cartões</Texto>
        {contas.isLoading ? (
          <Texto cor={cores.textoSecundario}>Carregando…</Texto>
        ) : temContas ? (
          <Cartao style={{ gap: espaco.md }}>
            <Texto variante="legenda">
              Escreva o nome do cartão como aparece na Carteira do iPhone. Compras com um cartão que
              não bate com nenhuma conta vão para a conta padrão (★).
            </Texto>
            {contas.data!.map((c) => (
              <LinhaConta
                key={c.id}
                conta={c}
                padrao={token.data?.conta_padrao_id === c.id}
                podeSerPadrao={!!token.data}
                onPadrao={() => definirPadrao.mutate(c.id)}
              />
            ))}
          </Cartao>
        ) : null}
        <NovaConta primeira={!temContas} />

        {/* 2. Token */}
        <Texto variante="subtitulo">2. Token</Texto>
        <Cartao>
          {token.data ? (
            <Texto cor={cores.textoSecundario}>
              Token ativo desde {formatData(token.data.created_at)}.{' '}
              {token.data.ultimo_uso_em
                ? `Último uso em ${formatData(token.data.ultimo_uso_em)}.`
                : 'Ainda não foi usado.'}
            </Texto>
          ) : (
            <Texto cor={cores.textoSecundario}>Nenhum token gerado.</Texto>
          )}

          {tokenNovo ? (
            <View style={{ gap: espaco.sm }}>
              <Texto cor={cores.amarelo}>
                Copie agora: o token só aparece uma vez. Se perder, gere outro.
              </Texto>
              <Texto selectable style={estilos.codigo}>
                {tokenNovo}
              </Texto>
              <Botao onPress={() => copiar(tokenNovo, 'Token')}>Copiar token</Botao>
            </View>
          ) : (
            <Botao
              onPress={() => gerar.mutate()}
              carregando={gerar.isPending}
              desabilitado={!temContas}
              variante={token.data ? 'secundario' : 'primario'}>
              {token.data ? 'Gerar novo token (o antigo para de funcionar)' : 'Gerar token'}
            </Botao>
          )}
          {gerar.error && <Texto cor={cores.saida}>{gerar.error.message}</Texto>}
        </Cartao>

        {/* 3. Atalho */}
        <Texto variante="subtitulo">3. Criar a automação no iPhone</Texto>
        <Cartao style={{ gap: espaco.md }}>
          <Passo n={1}>
            Abra o app <B>Atalhos</B> → aba <B>Automação</B> → <B>+</B> → <B>Transação</B>.
          </Passo>
          <Passo n={2}>
            Selecione os cartões da Carteira que devem registrar compras. Marque{' '}
            <B>Executar Imediatamente</B> e toque em <B>Seguinte</B> → <B>Nova Automação em Branco</B>.
          </Passo>
          <Passo n={3}>
            Adicione a ação <B>Obter Conteúdo de URL</B> com esta URL:
          </Passo>
          <Copiavel texto={URL_ATALHO} onCopiar={() => copiar(URL_ATALHO, 'URL')} />
          <Passo n={4}>
            Toque na seta da ação e configure: <B>Método</B> = POST. Em <B>Cabeçalhos</B>, adicione{' '}
            <B>apikey</B> com o valor abaixo e <B>Content-Type</B> = application/json.
          </Passo>
          <Copiavel texto={supabaseKey!} onCopiar={() => copiar(supabaseKey!, 'Chave')} />
          <Passo n={5}>
            Em <B>Corpo da Solicitação</B> escolha <B>JSON</B> e adicione 4 campos de texto:
          </Passo>
          <View style={estilos.tabela}>
            <LinhaJson campo="token" valor="o token do passo 2" />
            <LinhaJson campo="valor" valor="variável Valor (da Transação)" />
            <LinhaJson campo="estabelecimento" valor="variável Comerciante" />
            <LinhaJson campo="cartao" valor="variável Cartão ou Passe" />
          </View>
          <Passo n={6}>
            Adicione <B>Obter Valor do Dicionário</B> com a chave <B>mensagem</B> e depois{' '}
            <B>Mostrar Notificação</B> com o resultado.
          </Passo>
          <Texto variante="legenda">
            Para testar sem comprar nada, rode o atalho manualmente: sem os dados da transação, ele
            responde &quot;Valor não reconhecido&quot;, o que confirma que o token funciona.
          </Texto>
        </Cartao>

        {aviso && <Texto cor={cores.entrada}>{aviso}</Texto>}
      </ScrollView>
    </SafeAreaView>
  );
}

function LinhaConta({
  conta,
  padrao,
  podeSerPadrao,
  onPadrao,
}: {
  conta: Conta;
  padrao: boolean;
  podeSerPadrao: boolean;
  onPadrao: () => void;
}) {
  const qc = useQueryClient();
  const [cartao, setCartao] = useState(conta.cartao_wallet ?? '');
  const salvar = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('contas')
        .update({ cartao_wallet: cartao.trim() || null })
        .eq('id', conta.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['contas'] }),
  });
  const alterado = (conta.cartao_wallet ?? '') !== cartao.trim();

  return (
    <View style={{ gap: espaco.xs }}>
      <View style={estilos.linhaConta}>
        <Texto style={{ flex: 1, fontFamily: fontes.semibold }}>{conta.nome}</Texto>
        {podeSerPadrao && (
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ checked: padrao }}
            accessibilityLabel={`Usar ${conta.nome} como conta padrão`}
            onPress={onPadrao}
            style={estilos.estrela}>
            <Texto cor={padrao ? cores.amarelo : cores.textoSecundario}>{padrao ? '★' : '☆'}</Texto>
          </Pressable>
        )}
      </View>
      <View style={estilos.linhaConta}>
        <View style={{ flex: 1 }}>
          <Campo
            rotulo="Nome do cartão na Carteira"
            value={cartao}
            onChangeText={setCartao}
            placeholder="ex.: Itaú"
          />
        </View>
        {alterado && (
          <View style={{ alignSelf: 'flex-end' }}>
            <Botao onPress={() => salvar.mutate()} carregando={salvar.isPending}>
              Salvar
            </Botao>
          </View>
        )}
      </View>
      {salvar.error && <Texto cor={cores.saida}>{salvar.error.message}</Texto>}
    </View>
  );
}

// Cadastro rápido de conta (o CRUD completo vem no passo 3 da ordem de construção).
function NovaConta({ primeira }: { primeira: boolean }) {
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState('');
  const [tipo, setTipo] = useState<Enums<'tipo_conta'>>('cartao_credito');
  const [cartao, setCartao] = useState('');

  const criar = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('contas').insert({
        nome: nome.trim(),
        tipo,
        cartao_wallet: cartao.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setNome('');
      setCartao('');
      setAberto(false);
      qc.invalidateQueries({ queryKey: ['contas'] });
    },
  });

  if (!aberto && !primeira) {
    return (
      <Botao variante="secundario" onPress={() => setAberto(true)}>
        + Nova conta
      </Botao>
    );
  }

  return (
    <Cartao style={{ gap: espaco.md }}>
      {primeira && (
        <Texto cor={cores.textoSecundario}>
          Cadastre a conta ou cartão que você usa no Apple Pay.
        </Texto>
      )}
      <Campo rotulo="Nome da conta" value={nome} onChangeText={setNome} placeholder="ex.: Itaú" />
      <View style={estilos.chips}>
        {tiposConta.map((t) => (
          <Pressable
            key={t.valor}
            accessibilityRole="radio"
            accessibilityState={{ checked: tipo === t.valor }}
            onPress={() => setTipo(t.valor)}
            style={[estilos.chip, tipo === t.valor && estilos.chipAtivo]}>
            <Texto variante="legenda" cor={tipo === t.valor ? cores.texto : undefined}>
              {t.rotulo}
            </Texto>
          </Pressable>
        ))}
      </View>
      <Campo
        rotulo="Nome do cartão na Carteira (opcional)"
        value={cartao}
        onChangeText={setCartao}
        placeholder="ex.: Itaú"
      />
      {criar.error && <Texto cor={cores.saida}>{criar.error.message}</Texto>}
      <Botao onPress={() => criar.mutate()} carregando={criar.isPending} desabilitado={!nome.trim()}>
        Salvar conta
      </Botao>
    </Cartao>
  );
}

function Passo({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', gap: espaco.sm }}>
      <Texto style={estilos.passoNumero}>{n}</Texto>
      <Texto style={{ flex: 1 }}>{children}</Texto>
    </View>
  );
}

function B({ children }: { children: React.ReactNode }) {
  return <Texto style={{ fontFamily: fontes.semibold }}>{children}</Texto>;
}

function Copiavel({ texto, onCopiar }: { texto: string; onCopiar: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Copiar" onPress={onCopiar} style={estilos.copiavel}>
      <Texto selectable numberOfLines={2} style={[estilos.codigo, { flex: 1 }]}>
        {texto}
      </Texto>
      <Texto cor={cores.destaque} style={{ fontFamily: fontes.semibold }}>
        Copiar
      </Texto>
    </Pressable>
  );
}

function LinhaJson({ campo, valor }: { campo: string; valor: string }) {
  return (
    <View style={estilos.linhaJson}>
      <Texto style={[estilos.codigo, { width: 130 }]}>{campo}</Texto>
      <Texto variante="legenda" style={{ flex: 1 }}>
        {valor}
      </Texto>
    </View>
  );
}

const estilos = StyleSheet.create({
  conteudo: {
    padding: espaco.lg,
    gap: espaco.lg,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    paddingBottom: espaco.xxl * 2,
  },
  cabecalho: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  voltar: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  linhaConta: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  estrela: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
  chip: {
    minHeight: 36,
    paddingHorizontal: espaco.md,
    justifyContent: 'center',
    borderRadius: raio.chip,
    borderWidth: 1,
    borderColor: cores.borda,
    backgroundColor: cores.campo,
  },
  chipAtivo: { borderColor: cores.destaque, backgroundColor: cores.destaqueFundo },
  codigo: { fontFamily: 'monospace', fontSize: 13, color: cores.texto },
  copiavel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.md,
    minHeight: 44,
    padding: espaco.md,
    borderRadius: raio.campo,
    borderWidth: 1,
    borderColor: cores.borda,
    backgroundColor: cores.campo,
  },
  passoNumero: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: cores.destaqueFundo,
    color: cores.destaqueClaro,
    textAlign: 'center',
    lineHeight: 22,
    fontSize: 12,
    fontFamily: fontes.bold,
  },
  tabela: {
    borderRadius: raio.campo,
    borderWidth: 1,
    borderColor: cores.borda,
    overflow: 'hidden',
  },
  linhaJson: {
    flexDirection: 'row',
    gap: espaco.sm,
    padding: espaco.md,
    borderBottomWidth: 1,
    borderBottomColor: cores.divisoria,
  },
});
