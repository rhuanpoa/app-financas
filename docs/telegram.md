# Lançar pelo Telegram: passo a passo

Você manda "gastei 30 na sorveteria" para um bot só do app e o lançamento entra sozinho.

Caminho: **bot do Telegram** → **função `telegram` no Supabase** (webhook) → **a IA (OpenAI) interpreta** → banco →
a resposta volta no chat. A função responde pelo próprio webhook; o token do bot só é usado para baixar áudios.

---

## 1. Banco (Supabase → SQL Editor)

Rode `supabase/migrations/20261209130000_telegram.sql` e depois `20261209160000_telegram_conversa.sql`.

## 2. Função (Supabase → Edge Functions)

1. Função **`telegram`**, com o conteúdo de `supabase/functions/telegram/index.ts`, **Verify JWT desligado**.
2. **Secrets**: `TELEGRAM_BOT_TOKEN` (token do bot, para ouvir áudios), `OPENAI_API_KEY` (platform.openai.com → API keys, conta com créditos) e `TELEGRAM_SEGREDO`
   (texto longo com letras, números, `_` ou `-`).

## 3. Bot novo (no Telegram)

1. Abra **@BotFather** → `/newbot` → dê um nome e um usuário terminado em `bot`.
2. Ele devolve o **token** (`123456:ABC...`). Não mande para ninguém.

## 4. Ligar o bot à função (uma vez só)

Abra no navegador, trocando as três partes:

```
https://api.telegram.org/bot<TOKEN>/setWebhook?url=<URL_DA_FUNCAO>&secret_token=<TELEGRAM_SEGREDO>&allowed_updates=["message"]
```

Tem que aparecer `"ok":true, ... "Webhook was set"`.

Para conferir depois: `https://api.telegram.org/bot<TOKEN>/getWebhookInfo` (mostra o último erro, se houver).

## 5. No app

1. Foto do perfil → **Telegram** → salve o **usuário do bot**.
2. **Gerar código** → **Abrir no Telegram** → **Iniciar** (ou mande `vincular 123456`).
3. Chegou "✅ Telegram vinculado"? Mande "gastei 30 na sorveteria".

## Comandos

- Qualquer frase com valor vira lançamento: "recebi 500 do freela", "paguei a luz 180 ontem no nubank",
  "celular 1200 em 10x", "vou pagar o aluguel 1500 dia 10" (fica previsto).
- Parcelas com vencimento: "comprei uma TV de 300 em 2x de 150, vencimento todo dia 10" (1ª parcela no próximo dia 10).
- Conta futura sem valor ("vou ter que pagar dia 20 a peça do carro"): o bot pergunta o valor; é só responder "350".
  Ele lembra os últimos 15 minutos de conversa.
- Eventos na agenda: "tenho barbeiro dia 20 às 15h, marca pra mim" (com os lembretes da Agenda).
- Áudio também vale: ele transcreve, mostra o que ouviu (🎤) e lança.
- **saldo**, **desfazer** (último lançamento feito pelo Telegram, até 24h), **ajuda**.

## Se não responder

- `getWebhookInfo`: `last_error_message` mostra o problema (401 = segredo diferente do setWebhook).
- Supabase → Edge Functions → `telegram` → **Logs**: erros da função (chave da IA etc.).
