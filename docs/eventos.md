# Eventos na Agenda com lembrete no app

Agenda → aba **Eventos** → **+ Novo evento** (ex.: Barbeiro, 20/12, 15:00).

Lembretes (horário de Brasília):
- **1 dia antes**: 09:00 da véspera;
- **No dia**: 1 hora antes do horário, ou 08:00 se não tiver horário.

Se o evento for marcado depois da hora do lembrete, aquele lembrete é pulado.

Caminho: **pg_cron** (a cada 15 min) → Edge Function **`lembretes`** → notificação nos aparelhos com o app
instalado (Web Push). Sem aparelho ativo, o lembrete vai pelo bot do Telegram, se ele estiver vinculado.

## Configurar (uma vez)

1. **SQL Editor**: rode `supabase/migrations/20261209150000_eventos.sql` (cria as tabelas e o agendador).
2. **Edge Functions → Secrets**: `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY`. A pública também está em
   `src/lib/push.ts` e as duas precisam ser do mesmo par.
3. **Edge Functions → Deploy via Editor**: nome **`lembretes`**, conteúdo de
   `supabase/functions/lembretes/index.ts`. "Verify JWT" pode ficar ligado.
4. Publicar o app (o `sw.js` precisa estar no site).
5. No iPhone, abra o app **pelo ícone da tela de início** → Agenda → Eventos → **Ativar notificações** → Permitir.

## Conferir

- Supabase → Integrations → Cron → `lembretes-eventos`: histórico das execuções.
- Edge Functions → `lembretes` → Logs.
- Teste rápido: crie um evento para hoje com horário daqui a 1h05. O lembrete "no dia" chega em até 20 minutos.
