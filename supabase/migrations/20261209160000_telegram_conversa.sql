-- Bot do Telegram: memória curta da conversa e eventos.
-- - texto/resposta: o bot lembra os últimos minutos de conversa, para completar um pedido
--   em duas mensagens ("vou pagar a peça do carro dia 20" → "Qual o valor?" → "350");
-- - evento_id: evento da Agenda criado pela mensagem (para o "desfazer").
alter table public.telegram_mensagens
  add column texto text check (texto is null or length(texto) <= 1000),
  add column resposta text check (resposta is null or length(resposta) <= 1000),
  add column evento_id uuid;
