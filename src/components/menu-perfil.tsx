// Ícone do perfil (canto da tela Início) e o menu que abre ao tocar nele:
// atalho do iPhone, Telegram, buscar atualização do app e sair.
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Texto } from '@/components/ui';
import { aplicarAtualizacao, useAtualizacao, versaoApp } from '@/lib/atualizacao';
import { formatData } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth';
import { cores, espaco, fontes, raio } from '@/theme';

/** Nome para mostrar: o nome do cadastro, ou a parte do e-mail antes do @ sem números. */
export function nomeExibicao(nome: string | undefined, email: string | undefined) {
  if (nome?.trim()) return nome.trim();
  const local = (email ?? '').split('@')[0].replace(/[^A-Za-zÀ-ÿ]+/g, ' ').trim().split(' ')[0];
  return local ? local[0].toUpperCase() + local.slice(1).toLowerCase() : 'Você';
}

export function BotaoPerfil() {
  const { session } = useAuth();
  const [aberto, setAberto] = useState(false);
  const atualizacao = useAtualizacao();
  const nome = nomeExibicao(session?.user.user_metadata?.nome as string | undefined, session?.user.email);
  const temNova = atualizacao.data === 'nova';

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={temNova ? 'Perfil (nova versão disponível)' : 'Perfil'}
        onPress={() => setAberto(true)}
        hitSlop={4}
        style={({ pressed }) => [estilos.avatar, pressed && { opacity: 0.8 }]}>
        <Texto style={estilos.avatarTexto}>{nome[0]?.toUpperCase()}</Texto>
        {temNova && <View style={estilos.ponto} />}
      </Pressable>
      {aberto && <MenuPerfil nome={nome} email={session?.user.email} onFechar={() => setAberto(false)} />}
    </>
  );
}

function MenuPerfil({ nome, email, onFechar }: { nome: string; email?: string; onFechar: () => void }) {
  const insets = useSafeAreaInsets();
  const atualizacao = useAtualizacao();
  // Mensagem só depois que a pessoa tocou em "Buscar atualização".
  const [buscou, setBuscou] = useState(false);

  const buscar = () => {
    setBuscou(true);
    atualizacao.refetch();
  };

  const buscando = atualizacao.isFetching;
  let status: string | null = null;
  if (atualizacao.data === 'nova') status = 'Tem uma versão nova do app.';
  else if (buscou && !buscando) {
    if (atualizacao.isError) status = (atualizacao.error as Error).message;
    else if (atualizacao.data === 'atual') status = 'Você já está na versão mais recente.';
    else if (atualizacao.data === 'indisponivel') status = 'Atualização só funciona no app publicado.';
  }

  return (
    <Modal transparent animationType="fade" visible onRequestClose={onFechar}>
      <Pressable style={estilos.fundo} onPress={onFechar} accessibilityLabel="Fechar menu">
        {/* Pressable interno sem ação: toque dentro do menu não fecha */}
        <Pressable style={[estilos.folha, { paddingBottom: espaco.lg + insets.bottom }]} onPress={() => {}}>
          <View style={estilos.cabecalho}>
            <View style={[estilos.avatar, estilos.avatarGrande]}>
              <Texto style={[estilos.avatarTexto, { fontSize: 20 }]}>{nome[0]?.toUpperCase()}</Texto>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Texto style={{ fontFamily: fontes.semibold, fontSize: 17 }}>{nome}</Texto>
              {email && (
                <Texto variante="legenda" numberOfLines={1}>
                  {email}
                </Texto>
              )}
            </View>
          </View>

          <View style={estilos.lista}>
            <Item
              titulo="Atalho do iPhone"
              detalhe="Compras do Apple Pay entram sozinhas"
              onPress={() => {
                onFechar();
                router.push('/atalho');
              }}
            />
            <Item
              titulo="Telegram"
              detalhe="Mande “gastei 30 na sorveteria” para o bot"
              onPress={() => {
                onFechar();
                router.push('/telegram');
              }}
            />
            {atualizacao.data === 'nova' ? (
              <Item
                titulo="Atualizar agora"
                detalhe="Tem uma versão nova do app"
                cor={cores.destaque}
                onPress={aplicarAtualizacao}
              />
            ) : (
              <Item
                titulo="Buscar atualização"
                detalhe={`Versão ${versaoApp.commit}${versaoApp.data ? ` · ${formatData(versaoApp.data)}` : ''}`}
                carregando={buscando && buscou}
                onPress={buscar}
              />
            )}
            <Item titulo="Sair" cor={cores.saida} onPress={() => supabase.auth.signOut()} ultimo />
          </View>

          {status && (
            <Texto variante="legenda" style={{ textAlign: 'center' }}>
              {status}
            </Texto>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Item({
  titulo,
  detalhe,
  onPress,
  cor = cores.texto,
  carregando,
  ultimo,
}: {
  titulo: string;
  detalhe?: string;
  onPress: () => void;
  cor?: string;
  carregando?: boolean;
  ultimo?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={carregando}
      style={({ pressed }) => [estilos.item, !ultimo && estilos.divisoria, pressed && { opacity: 0.7 }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Texto style={{ fontFamily: fontes.medio, color: cor }}>{titulo}</Texto>
        {detalhe && <Texto variante="legenda">{detalhe}</Texto>}
      </View>
      {carregando ? (
        <ActivityIndicator color={cores.textoSecundario} />
      ) : (
        <Texto style={{ color: cores.textoSecundario, fontSize: 20 }}>›</Texto>
      )}
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#1C2A4A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarGrande: { width: 52, height: 52, borderRadius: 26 },
  avatarTexto: { fontFamily: fontes.semibold, fontSize: 16, color: '#A9C6FF' },
  ponto: {
    position: 'absolute',
    top: 1,
    right: 1,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: cores.destaque,
    borderWidth: 2,
    borderColor: cores.fundo,
  },
  fundo: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  folha: {
    backgroundColor: cores.cartao,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    borderColor: cores.borda,
    padding: espaco.lg,
    gap: espaco.lg,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  cabecalho: { flexDirection: 'row', alignItems: 'center', gap: espaco.md },
  lista: { backgroundColor: cores.campo, borderRadius: raio.item, borderWidth: 1, borderColor: cores.borda },
  item: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  divisoria: { borderBottomWidth: 1, borderBottomColor: cores.divisoria },
});
