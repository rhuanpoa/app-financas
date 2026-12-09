// Notificações no app (Web Push). No iPhone só funciona com o app instalado na tela de início
// (iOS 16.4 ou mais novo) e depois que a pessoa toca em "Ativar" (o iOS exige um toque).
// O aparelho fica salvo em push_inscricoes; quem envia é a Edge Function "lembretes".
import { Platform } from 'react-native';

import { baseDoSiteAtual } from '@/lib/atualizacao';
import { supabase } from '@/lib/supabase';

/** Chave pública VAPID (a privada fica só nos Secrets do Supabase). */
export const VAPID_PUBLICA =
  'BDb-TjUuwqpUzdxDDPOKrScT5h4Q3M6QUpW8LPQDPDsA2ps6pDKqNvK8En8N_N4UmlHzTi9oHZdstlUTKY_0Lnc';

export type EstadoPush =
  | 'indisponivel' // navegador sem suporte
  | 'instalar' // iPhone pelo Safari: precisa instalar na tela de início
  | 'negado' // a pessoa bloqueou as notificações
  | 'desativado'
  | 'ativo';

function suportado() {
  return (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

function ehIOS() {
  return typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent);
}

function instalado() {
  return (
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true)
  );
}

async function registrar(): Promise<ServiceWorkerRegistration> {
  const base = baseDoSiteAtual() ?? '';
  const reg = await navigator.serviceWorker.register(`${base}/sw.js`, { scope: `${base}/` });
  await navigator.serviceWorker.ready;
  return reg;
}

function chaveBytes(b64url: string) {
  const b64 = (b64url + '='.repeat((4 - (b64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** Estado deste aparelho (não pede permissão). */
export async function estadoPush(): Promise<EstadoPush> {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return 'indisponivel';
  if (ehIOS() && !instalado()) return 'instalar';
  if (!suportado()) return 'indisponivel';
  if (Notification.permission === 'denied') return 'negado';
  if (Notification.permission !== 'granted') return 'desativado';
  const reg = await navigator.serviceWorker.getRegistration(`${baseDoSiteAtual() ?? ''}/`);
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return 'desativado';
  // Garante que o aparelho está salvo nesta conta (ex.: trocou de conta no mesmo iPhone).
  await salvar(sub).catch(() => {});
  return 'ativo';
}

async function salvar(sub: PushSubscription) {
  const j = sub.toJSON();
  const { error } = await supabase.rpc('salvar_inscricao_push', {
    p_endpoint: sub.endpoint,
    p_p256dh: j.keys?.p256dh ?? '',
    p_auth: j.keys?.auth ?? '',
    p_aparelho: ehIOS() ? 'iPhone' : navigator.userAgent.slice(0, 120),
  });
  if (error) throw error;
}

/** Pede permissão e ativa as notificações neste aparelho. Chamar a partir de um toque. */
export async function ativarPush(): Promise<EstadoPush> {
  if (!suportado()) return ehIOS() && !instalado() ? 'instalar' : 'indisponivel';
  const permissao = await Notification.requestPermission();
  if (permissao !== 'granted') return permissao === 'denied' ? 'negado' : 'desativado';
  const reg = await registrar();
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveBytes(VAPID_PUBLICA) }));
  await salvar(sub);
  return 'ativo';
}

/** Desliga as notificações neste aparelho. */
export async function desativarPush() {
  if (!suportado()) return;
  const reg = await navigator.serviceWorker.getRegistration(`${baseDoSiteAtual() ?? ''}/`);
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await supabase.from('push_inscricoes').delete().eq('endpoint', sub.endpoint);
  await sub.unsubscribe();
}
