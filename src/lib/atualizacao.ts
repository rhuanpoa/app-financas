// "Buscar atualização" do app instalado (PWA no iPhone).
//
// Cada publicação no GitHub Pages gera um arquivo principal com nome novo
// (_expo/static/js/web/entry-<hash>.js). Para saber se há versão nova, baixamos o
// index.html publicado (sem cache) e comparamos o nome desse arquivo com o que está rodando.
// Para atualizar, recarregamos a página com um endereço novo (?v=...), o que obriga o
// Safari a buscar o index.html de novo — sem precisar apagar e reinstalar o app.
import { useQuery } from '@tanstack/react-query';
import { Platform } from 'react-native';

const PADRAO_ENTRY = /\/_expo\/static\/js\/web\/entry-[A-Za-z0-9]+\.js/;

/** Versão publicada (definida no deploy). No computador, em desenvolvimento, fica "dev". */
export const versaoApp = {
  commit: (process.env.EXPO_PUBLIC_VERSAO ?? '').slice(0, 7) || 'dev',
  data: process.env.EXPO_PUBLIC_VERSAO_DATA ?? '',
};

/** Script principal em execução, ou null (app nativo ou servidor de desenvolvimento). */
function entryAtual(): string | null {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return null;
  const scripts = Array.from(document.querySelectorAll('script[src]')) as HTMLScriptElement[];
  return scripts.map((s) => s.src).find((src) => PADRAO_ENTRY.test(src)) ?? null;
}

/** Endereço base do site (ex.: https://rhuanpoa.github.io/app-financas). */
function baseDoSite(entry: string) {
  return entry.split('/_expo/')[0];
}

/**
 * Endereço base do site em execução (ex.: https://rhuanpoa.github.io/app-financas).
 * No servidor de desenvolvimento, a origem (http://localhost:8081). Só na web.
 */
export function baseDoSiteAtual(): string | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const atual = entryAtual();
  return atual ? baseDoSite(atual) : window.location.origin;
}

export type EstadoAtualizacao = 'nova' | 'atual' | 'indisponivel';

export async function verificarAtualizacao(): Promise<EstadoAtualizacao> {
  const atual = entryAtual();
  if (!atual) return 'indisponivel';
  const resposta = await fetch(`${baseDoSite(atual)}/index.html?v=${Date.now()}`, {
    cache: 'no-store',
  });
  if (!resposta.ok) throw new Error('Não foi possível falar com o servidor. Verifique a internet.');
  const publicado = PADRAO_ENTRY.exec(await resposta.text())?.[0];
  if (!publicado) throw new Error('Não foi possível ler a versão publicada.');
  return atual.endsWith(publicado) ? 'atual' : 'nova';
}

/** Recarrega o app na versão mais nova. */
export function aplicarAtualizacao() {
  const atual = entryAtual();
  if (!atual) return;
  window.location.replace(`${baseDoSite(atual)}/?v=${Date.now()}`);
}

/**
 * Verifica em segundo plano ao abrir o app (e a cada 30 min de uso), para mostrar o aviso
 * no ícone do perfil. O botão "Buscar atualização" força uma verificação na hora (refetch).
 */
export function useAtualizacao() {
  return useQuery({
    queryKey: ['atualizacao-app'],
    queryFn: verificarAtualizacao,
    staleTime: 30 * 60 * 1000,
    refetchInterval: 30 * 60 * 1000,
    retry: false,
  });
}
