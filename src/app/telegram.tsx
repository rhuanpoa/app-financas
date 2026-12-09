// Lançar pelo Telegram: vincular o chat (código de 6 dígitos mandado ao bot), escolher a
// conta padrão e ver exemplos. O bot manda as mensagens para a Edge Function "telegram".
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Botao, Campo, Cartao, Texto } from '@/components/ui';
import { useSaldos } from '@/lib/api';
import { formatData } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth';
import { cores, espaco, fontes, raio } from '@/theme';

const CHAVE = ['telegram-vinculo'];

const EXEMPLOS = [
  'gastei 30 na sorveteria',
  'recebi 500 do freela',
  'paguei a luz 180 ontem no nubank',
  'celular 1200 em 10x',
  'vou pagar o aluguel 1500 dia 10',
  'saldo',
  'desfazer',
];

export default function Telegram() {
  const qc = useQueryClient();
  const { session } = useAuth();
  const saldos = useSaldos();
  const contas = (saldos.data ?? []).filter((c) => !c.arquivada);
  const [codigo, setCodigo] = useState<string | null>(null);
  const [confirmarSair, setConfirmarSair] = useState(false);

  const botSalvo = String(session?.user.user_metadata?.telegram_bot ?? '');
  const [bot, setBot] = useState(botSalvo);
  const botLimpo = bot.trim().replace(/^@/, '').replace(/^https?:\/\/t\.me\//, '');
  const botValido = /^[A-Za-z0-9_]{5,32}$/.test(botLimpo);

  const vinculo = useQuery({
    queryKey: CHAVE,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('telegram_vinculos')
        .select('chat_id, nome_chat, conta_padrao_id, codigo_expira_em, vinculado_em, ultimo_uso_em')
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const v = vinculo.data;

  const gerar = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('gerar_codigo_telegram', {
        conta_padrao: v?.conta_padrao_id ?? contas[0]?.conta_id,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (c) => {
      setCodigo(c);
      qc.invalidateQueries({ queryKey: CHAVE });
    },
  });

  const salvarBot = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.auth.updateUser({ data: { telegram_bot: botLimpo || null } });
      if (error) throw error;
    },
  });

  const definirConta = useMutation({
    mutationFn: async (conta: string) => {
      const { error } = await supabase.rpc('definir_conta_telegram', { conta });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: CHAVE }),
  });

  const desvincular = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('telegram_vinculos').delete().eq('user_id', session!.user.id);
      if (error) throw error;
    },
    onSuccess: () => {
      setConfirmarSair(false);
      setCodigo(null);
      qc.invalidateQueries({ queryKey: CHAVE });
    },
  });

  const abrirBot = (start?: string) =>
    Linking.openURL(`https://t.me/${botLimpo}${start ? `?start=${start}` : ''}`);

  const naoExiste = vinculo.error && /schema cache|does not exist/.test(vinculo.error.message);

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
          <Texto variante="titulo">Telegram</Texto>
        </View>
        <Texto cor={cores.textoSecundario}>
          Mande uma mensagem ou um áudio como &quot;gastei 30 na sorveteria&quot; para o seu bot e o lançamento entra sozinho, com
          categoria e conta. Você recebe a confirmação na hora.
        </Texto>

        {naoExiste ? (
          <Cartao>
            <Texto cor={cores.saida}>A integração ainda não foi criada no banco (falta rodar o SQL no Supabase).</Texto>
          </Cartao>
        ) : (
          <>
            {/* 1. Bot */}
            <Texto variante="subtitulo">1. Seu bot</Texto>
            <Cartao style={{ gap: espaco.md }}>
              <Texto variante="legenda">O nome de usuário do bot (o que termina em &quot;bot&quot;). Fica salvo para os botões abrirem o chat.</Texto>
              <View style={estilos.linha}>
                <View style={{ flex: 1 }}>
                  <Campo
                    rotulo="Usuário do bot"
                    value={bot}
                    onChangeText={setBot}
                    placeholder="@meu_financas_bot"
                    autoCapitalize="none"
                    autoCorrect={false}
                    maxLength={60}
                  />
                </View>
                {botLimpo !== botSalvo && (botValido || !botLimpo) && (
                  <View style={{ alignSelf: 'flex-end' }}>
                    <Botao onPress={() => salvarBot.mutate()} carregando={salvarBot.isPending}>
                      Salvar
                    </Botao>
                  </View>
                )}
              </View>
              {salvarBot.error && <Texto cor={cores.saida}>{salvarBot.error.message}</Texto>}
            </Cartao>

            {/* 2. Vincular */}
            <Texto variante="subtitulo">2. Vincular o chat</Texto>
            <Cartao style={{ gap: espaco.md }}>
              {vinculo.isLoading ? (
                <Texto cor={cores.textoSecundario}>Carregando…</Texto>
              ) : v?.chat_id ? (
                <Texto cor={cores.textoSecundario}>
                  <Texto cor={cores.entrada} style={{ fontFamily: fontes.semibold }}>
                    ✓ Vinculado
                  </Texto>
                  {v.nome_chat ? ` ao chat de ${v.nome_chat}` : ''}
                  {v.ultimo_uso_em ? ` · último lançamento em ${formatData(v.ultimo_uso_em)}` : ''}.
                </Texto>
              ) : (
                <Texto cor={cores.textoSecundario}>
                  Gere um código e mande para o bot. Vale por 10 minutos.
                </Texto>
              )}

              {codigo ? (
                <View style={{ gap: espaco.sm }}>
                  {botValido ? (
                    <>
                      <Botao onPress={() => abrirBot(codigo)}>Abrir no Telegram e tocar em Iniciar</Botao>
                      <Texto variante="legenda" style={{ textAlign: 'center' }}>
                        ou mande para o bot:
                      </Texto>
                    </>
                  ) : (
                    <Texto variante="legenda">Mande esta mensagem para o bot:</Texto>
                  )}
                  <Texto selectable style={estilos.codigo}>
                    vincular {codigo}
                  </Texto>
                  <Botao variante="secundario" onPress={() => vinculo.refetch()} carregando={vinculo.isRefetching}>
                    Já mandei, conferir
                  </Botao>
                </View>
              ) : (
                <Botao
                  onPress={() => gerar.mutate()}
                  carregando={gerar.isPending}
                  desabilitado={contas.length === 0}
                  variante={v?.chat_id ? 'secundario' : 'primario'}>
                  {v?.chat_id ? 'Trocar de chat (gerar código)' : 'Gerar código'}
                </Botao>
              )}
              {contas.length === 0 && !saldos.isLoading && (
                <Texto variante="legenda">Cadastre uma conta antes (aba Contas).</Texto>
              )}
              {gerar.error && <Texto cor={cores.saida}>{gerar.error.message}</Texto>}
            </Cartao>

            {/* 3. Conta padrão */}
            {v && contas.length > 0 && (
              <>
                <Texto variante="subtitulo">3. Conta padrão</Texto>
                <Cartao style={{ gap: espaco.md }}>
                  <Texto variante="legenda">
                    Usada quando a mensagem não diz o banco. Se você escrever &quot;no nubank&quot;, vai para a conta com
                    esse nome.
                  </Texto>
                  <View style={estilos.chips}>
                    {contas.map((c) => {
                      const ativo = (v.conta_padrao_id ?? contas[0].conta_id) === c.conta_id;
                      return (
                        <Pressable
                          key={c.conta_id}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: ativo }}
                          onPress={() => definirConta.mutate(c.conta_id!)}
                          style={[estilos.chip, ativo && estilos.chipAtivo]}>
                          <Texto variante="legenda" cor={ativo ? cores.texto : undefined}>
                            {c.nome}
                          </Texto>
                        </Pressable>
                      );
                    })}
                  </View>
                  {definirConta.error && <Texto cor={cores.saida}>{definirConta.error.message}</Texto>}
                </Cartao>
              </>
            )}

            {/* Exemplos */}
            <Texto variante="subtitulo">O que mandar</Texto>
            <Cartao style={{ gap: espaco.sm }}>
              {EXEMPLOS.map((e) => (
                <View key={e} style={estilos.exemplo}>
                  <Texto style={{ fontSize: 14 }}>“{e}”</Texto>
                </View>
              ))}
              <Texto variante="legenda">
                Sem data, entra como hoje e pago. &quot;Vou pagar&quot; ou uma data futura entram como previstos (não
                mexem no saldo até você marcar como pago). &quot;desfazer&quot; apaga o último lançamento feito pelo
                Telegram nas últimas 24h.
              </Texto>
              {botValido && v?.chat_id && (
                <Botao variante="secundario" onPress={() => abrirBot()}>
                  Abrir o bot
                </Botao>
              )}
            </Cartao>

            {v?.chat_id &&
              (confirmarSair ? (
                <Cartao style={{ gap: espaco.md }}>
                  <Texto>Desvincular? As mensagens desse chat deixam de virar lançamentos.</Texto>
                  <View style={estilos.linha}>
                    <View style={{ flex: 1 }}>
                      <Botao variante="secundario" onPress={() => setConfirmarSair(false)}>
                        Não
                      </Botao>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Botao onPress={() => desvincular.mutate()} carregando={desvincular.isPending}>
                        Desvincular
                      </Botao>
                    </View>
                  </View>
                  {desvincular.error && <Texto cor={cores.saida}>{desvincular.error.message}</Texto>}
                </Cartao>
              ) : (
                <Pressable accessibilityRole="button" onPress={() => setConfirmarSair(true)} style={estilos.sair}>
                  <Texto cor={cores.saida} style={{ fontFamily: fontes.medio, fontSize: 13 }}>
                    Desvincular Telegram
                  </Texto>
                </Pressable>
              ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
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
  linha: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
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
  codigo: {
    fontFamily: 'monospace',
    fontSize: 22,
    letterSpacing: 2,
    color: cores.texto,
    textAlign: 'center',
    paddingVertical: espaco.md,
    borderRadius: raio.campo,
    borderWidth: 1,
    borderColor: cores.borda,
    backgroundColor: cores.campo,
  },
  exemplo: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: espaco.md,
    borderRadius: raio.campo,
    backgroundColor: cores.campo,
  },
  sair: { alignSelf: 'center', padding: espaco.md },
});
