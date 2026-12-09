// Edge Function "lembretes" (Supabase → Edge Functions; pode deixar "Verify JWT" LIGADO).
// O agendador (pg_cron, ver a migração 20261209150000_eventos.sql) chama a cada 15 minutos.
// Envia os lembretes de eventos da Agenda que chegaram na hora:
//   - "1 dia antes": 09:00 da véspera;
//   - "no dia": 1 hora antes do horário, ou 08:00 se o evento não tem horário.
// Destino: notificação nos aparelhos com o app instalado (push_inscricoes). Se a pessoa não
// tem nenhum aparelho ativo, vai pelo Telegram (se vinculado).
//
// Segredos (Edge Functions → Secrets):
//   VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY  par de chaves das notificações (o Claude gerou)
//   TELEGRAM_BOT_TOKEN                    (já existe) para o envio pelo Telegram
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY o Supabase já coloca sozinho.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';

const env = (k: string) => Deno.env.get(k) ?? '';
const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false },
});
webpush.setVapidDetails('https://rhuanpoa.github.io/app-financas', env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'));

// ------------------------------------------------------------------ regra (igual a src/lib/lembretes.ts)
type Ev = {
  id: string;
  user_id: string;
  created_at: string;
  titulo: string;
  data: string;
  hora: string | null;
  observacao: string | null;
  avisar_dia_antes: boolean;
  avisar_no_dia: boolean;
  aviso_dia_antes_em: string | null;
  aviso_no_dia_em: string | null;
};
type Tipo = 'dia_antes' | 'no_dia';

const instante = (data: string, hora: string) => Date.parse(`${data}T${hora.slice(0, 5)}:00-03:00`);
function diaAntes(iso: string) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
function horarioAviso(e: Ev, tipo: Tipo) {
  if (tipo === 'dia_antes') return instante(diaAntes(e.data), '09:00');
  if (e.hora) return instante(e.data, e.hora) - 3600_000;
  return instante(e.data, '08:00');
}
const fimDoEvento = (e: Ev) => (e.hora ? instante(e.data, e.hora) : instante(e.data, '23:59'));
function decidir(e: Ev, tipo: Tipo, agora: number): 'esperar' | 'enviar' | 'pular' {
  const quando = horarioAviso(e, tipo);
  if (agora < quando) return 'esperar';
  if (Date.parse(e.created_at) > quando || agora >= fimDoEvento(e)) return 'pular';
  return 'enviar';
}

// ------------------------------------------------------------------ envio
const hojeBR = (somar = 0) => new Date(Date.now() - 3 * 3600_000 + somar * 86400_000).toISOString().slice(0, 10);
const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

function mensagem(e: Ev, tipo: Tipo) {
  const hora = e.hora ? ` às ${e.hora.slice(0, 5)}` : '';
  const titulo = tipo === 'dia_antes' ? `Amanhã: ${e.titulo}` : `Hoje${hora}: ${e.titulo}`;
  const corpo = [tipo === 'dia_antes' ? `${diaMes(e.data)}${hora}` : null, e.observacao].filter(Boolean).join(' · ');
  return { titulo, corpo: corpo || 'Lembrete da sua agenda', tag: `evento-${e.id}-${tipo}`, caminho: 'agenda?aba=Eventos' };
}

async function enviarPush(userId: string, msg: ReturnType<typeof mensagem>): Promise<number> {
  const { data: subs } = await admin.from('push_inscricoes').select('endpoint, p256dh, auth').eq('user_id', userId);
  let ok = 0;
  for (const s of subs ?? []) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(msg),
        { TTL: 6 * 3600, urgency: 'high' },
      );
      ok++;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await admin.from('push_inscricoes').delete().eq('endpoint', s.endpoint); // aparelho desativado
      } else {
        console.error('push', status, (err as Error).message);
      }
    }
  }
  return ok;
}

async function enviarTelegram(userId: string, msg: ReturnType<typeof mensagem>): Promise<boolean> {
  const token = env('TELEGRAM_BOT_TOKEN');
  if (!token) return false;
  const { data: v } = await admin.from('telegram_vinculos').select('chat_id').eq('user_id', userId).maybeSingle();
  if (!v?.chat_id) return false;
  const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: v.chat_id, text: `🔔 ${msg.titulo}\n${msg.corpo}` }),
  });
  if (!r.ok) console.error('telegram', r.status, await r.text());
  return r.ok;
}

Deno.serve(async () => {
  const agora = Date.now();
  // Eventos de hoje e amanhã (e depois de amanhã, para horários logo após a meia-noite).
  const { data, error } = await admin
    .from('eventos')
    .select('*')
    .gte('data', hojeBR())
    .lte('data', hojeBR(2))
    .or('and(avisar_dia_antes.eq.true,aviso_dia_antes_em.is.null),and(avisar_no_dia.eq.true,aviso_no_dia_em.is.null)');
  if (error) {
    console.error('eventos', error);
    return Response.json({ erro: error.message }, { status: 500 });
  }

  const resumo = { enviados: 0, pulados: 0 };
  for (const e of (data ?? []) as Ev[]) {
    for (const tipo of ['dia_antes', 'no_dia'] as Tipo[]) {
      const ligado = tipo === 'dia_antes' ? e.avisar_dia_antes : e.avisar_no_dia;
      const coluna = tipo === 'dia_antes' ? 'aviso_dia_antes_em' : 'aviso_no_dia_em';
      if (!ligado || e[coluna]) continue;
      const decisao = decidir(e, tipo, agora);
      if (decisao === 'esperar') continue;

      // Marca antes de enviar (só uma execução fica com cada lembrete).
      const { data: marcado } = await admin
        .from('eventos')
        .update({ [coluna]: new Date().toISOString() })
        .eq('id', e.id)
        .is(coluna, null)
        .select('id');
      if (!marcado?.length) continue;
      if (decisao === 'pular') {
        resumo.pulados++;
        continue;
      }

      const msg = mensagem(e, tipo);
      const nos = await enviarPush(e.user_id, msg);
      if (nos === 0) await enviarTelegram(e.user_id, msg);
      resumo.enviados++;
    }
  }
  return Response.json(resumo);
});
