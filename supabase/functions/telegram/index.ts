// Edge Function "telegram" (Supabase → Edge Functions, com "Verify JWT" DESLIGADO: quem chama
// é o próprio Telegram). É o webhook de um bot só para o app de finanças.
//
// Fluxo: mensagem no bot → Telegram faz POST aqui com o update → a IA (OpenAI) entende o texto →
// public.lancar_pelo_telegram grava → a resposta vai no corpo da resposta do webhook
// ({ method: "sendMessage", ... }), então a função nem precisa do token do bot.
//
// Proteção: no setWebhook vai secret_token=<TELEGRAM_SEGREDO>; o Telegram manda esse valor
// no cabeçalho X-Telegram-Bot-Api-Secret-Token e tudo sem ele é recusado.
//
// Áudio (mensagem de voz) também vale: é transcrito pela OpenAI e segue como texto.
//
// Comandos: "vincular 123456" ou /start 123456 (código gerado no app), "desfazer", "saldo",
// "ajuda". Qualquer outro texto vira lançamento: "gastei 30 na sorveteria", "recebi 500 do
// freela", "paguei a luz 180 ontem no nubank", "celular 1200 em 10x".
//
// Segredos (Edge Functions → Secrets):
//   TELEGRAM_SEGREDO   o mesmo usado no setWebhook (letras, números, _ e -)
//   OPENAI_API_KEY     chave da API da OpenAI (platform.openai.com → API keys)
//   OPENAI_MODEL       opcional; padrão gpt-4o-mini
//   TELEGRAM_BOT_TOKEN token do bot (BotFather); só para baixar os áudios
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY o Supabase já coloca sozinho.
import { createClient } from 'npm:@supabase/supabase-js@2';

const env = (k: string) => Deno.env.get(k) ?? '';
const MODELO = env('OPENAI_MODEL') || 'gpt-4o-mini';
const MAX_TEXTO = 500;
const MAX_AUDIO_SEG = 90;
const MAX_AUDIO_BYTES = 5 * 1024 * 1024;
const MAX_TENTATIVAS_SEM_VINCULO = 10; // por hora, de um chat que não está vinculado

const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false },
});

// ------------------------------------------------------------------ utilidades
const hojeBR = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

function brl(centavos: number) {
  const s = (Math.abs(centavos) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${centavos < 0 ? '-' : ''}R$ ${s}`;
}
function dataBR(iso: string) {
  if (iso === hojeBR()) return 'hoje';
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}
function semAcento(t: string) {
  return t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}
/** Compara sem vazar pelo tempo de resposta. */
function iguais(a: string, b: string) {
  if (!a || a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const AJUDA =
  'É só me contar o que entrou ou saiu, do seu jeito:\n' +
  '• gastei 30 na sorveteria\n' +
  '• recebi 500 do freela\n' +
  '• paguei a luz 180 ontem no nubank\n' +
  '• celular 1200 em 10x\n' +
  '• vou pagar o aluguel 1500 dia 10 (fica previsto)\n\n' +
  'Pode mandar por texto ou áudio. 🎤\n\n' +
  'Comandos: saldo · desfazer (apaga o último lançamento feito por aqui) · ajuda';

// ------------------------------------------------------------------ IA: texto → lançamento
type Interpretacao = {
  acao: 'lancar' | 'nao_entendi';
  tipo: 'despesa' | 'receita';
  valor_centavos: number;
  descricao: string;
  categoria_id: string;
  conta_id: string;
  data: string;
  parcelas: number;
  ja_pago: boolean;
  pergunta: string;
};

const ESQUEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['acao', 'tipo', 'valor_centavos', 'descricao', 'categoria_id', 'conta_id', 'data', 'parcelas', 'ja_pago', 'pergunta'],
  properties: {
    acao: { type: 'string', enum: ['lancar', 'nao_entendi'] },
    tipo: { type: 'string', enum: ['despesa', 'receita'] },
    valor_centavos: { type: 'integer', description: 'Valor TOTAL em centavos (30 reais = 3000).' },
    descricao: { type: 'string', description: 'Curta, com inicial maiúscula: "Sorveteria", "Conta de luz", "Freela".' },
    categoria_id: { type: 'string', description: 'id de uma categoria da lista, do mesmo tipo; "" se nenhuma servir.' },
    conta_id: { type: 'string', description: 'id da conta citada na mensagem; "" se não citou.' },
    data: { type: 'string', description: 'aaaa-mm-dd' },
    parcelas: { type: 'integer', description: '1 se à vista; N em "em Nx" (só despesa).' },
    ja_pago: { type: 'boolean', description: 'false se ainda vai pagar/receber; true se já aconteceu.' },
    pergunta: { type: 'string', description: 'Se acao = nao_entendi: pergunta curta pedindo o que falta. Senão "".' },
  },
};

const SISTEMA = `Você transforma mensagens de chat em lançamentos de um app de finanças pessoais brasileiro.
Regras:
- "gastei", "paguei", "comprei" = despesa; "recebi", "ganhei", "caiu", "entrou" = receita.
- Valores em reais: "30" = 3000 centavos, "30,50" = 3050, "1.200" = 120000, "1,2 mil" = 120000, "dez reais" = 1000.
- Data: hoje se não disser; "ontem", "anteontem", "dia 10" resolva pela data de hoje informada. "dia 10" sem mês = o próximo dia 10 se for algo a pagar, senão o último dia 10 que passou.
- ja_pago: true quando já aconteceu ("gastei", "paguei", "recebi"); false para algo futuro ou ainda não pago ("vou pagar", "vence", "tenho que pagar", "a receber").
- Parcelas: "em 10x", "10 vezes" = 10, e valor_centavos é o TOTAL da compra (se disser "10x de 120", total = 1200 reais). Receita nunca é parcelada.
- Categoria: escolha a mais adequada da lista do mesmo tipo (sorveteria, restaurante, mercado → alimentação; uber, gasolina → transporte...). Use "" só se nenhuma servir.
- Conta: só preencha se a mensagem citar o banco/cartão/carteira; compare com os nomes da lista.
- Se não houver valor ou não der para saber se entrou ou saiu, use acao = "nao_entendi" e escreva a pergunta.
- Use só ids que aparecem nas listas.`;

async function interpretar(
  texto: string,
  contas: { id: string; nome: string; tipo: string }[],
  categorias: { id: string; nome: string; tipo: string }[],
): Promise<Interpretacao | { erro: string }> {
  const hoje = hojeBR();
  const dias = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const contexto =
    `Hoje: ${hoje} (${dias[new Date(hoje + 'T12:00:00Z').getUTCDay()]}).\n` +
    `Contas: ${JSON.stringify(contas)}\n` +
    `Categorias: ${JSON.stringify(categorias)}\n\n` +
    `Mensagem: """${texto}"""`;

  try {
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env('OPENAI_API_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: MODELO,
        temperature: 0,
        max_tokens: 600,
        messages: [
          { role: 'system', content: SISTEMA },
          { role: 'user', content: contexto },
        ],
        // Saída sempre no formato do ESQUEMA (structured outputs).
        response_format: { type: 'json_schema', json_schema: { name: 'lancamento', strict: true, schema: ESQUEMA } },
      }),
      signal: AbortSignal.timeout(25_000),
    });
    if (r.status === 401) {
      console.error('OPENAI_API_KEY inválida');
      return { erro: 'O app está sem acesso à IA (chave da OpenAI inválida).' };
    }
    if (r.status === 429) {
      console.error('OpenAI 429', await r.text());
      return { erro: 'A IA está sem limite ou sem créditos agora. Tente de novo mais tarde.' };
    }
    if (!r.ok) {
      console.error('OpenAI', r.status, await r.text());
      return { erro: 'A IA não respondeu agora. Tente de novo em instantes.' };
    }
    const resp = await r.json();
    const msg = resp.choices?.[0]?.message;
    if (msg?.refusal) return { erro: 'Não consegui registrar essa mensagem.' };
    if (resp.choices?.[0]?.finish_reason === 'length' || !msg?.content) {
      return { erro: 'Não consegui entender. Tente de novo, mais curto.' };
    }
    return JSON.parse(msg.content) as Interpretacao;
  } catch (e) {
    console.error('interpretar', e);
    return { erro: 'Não consegui entender. Tente de novo.' };
  }
}

// ------------------------------------------------------------------ áudio → texto
type Audio = { file_id: string; duration?: number; file_size?: number };

/** Baixa o áudio do Telegram e transcreve com a OpenAI. Devolve o texto ou { erro }. */
async function transcrever(a: Audio): Promise<string | { erro: string }> {
  const token = env('TELEGRAM_BOT_TOKEN');
  if (!token) return { erro: 'Ainda não consigo ouvir áudios (falta o TELEGRAM_BOT_TOKEN no Supabase). Mande por texto. ✍️' };
  if ((a.duration ?? 0) > MAX_AUDIO_SEG) return { erro: `Áudio muito longo. Mande um de até ${MAX_AUDIO_SEG} segundos.` };
  if ((a.file_size ?? 0) > MAX_AUDIO_BYTES) return { erro: 'Áudio muito grande. Mande um mais curto.' };

  try {
    const info = await fetch(`https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(a.file_id)}`, {
      signal: AbortSignal.timeout(10_000),
    }).then((r) => r.json());
    const caminho: string | undefined = info?.result?.file_path;
    if (!info?.ok || !caminho) {
      console.error('getFile', info?.description);
      return { erro: 'Não consegui baixar o áudio. Tente de novo.' };
    }
    const arquivo = await fetch(`https://api.telegram.org/file/bot${token}/${caminho}`, {
      signal: AbortSignal.timeout(15_000),
    });
    if (!arquivo.ok) return { erro: 'Não consegui baixar o áudio. Tente de novo.' };
    const bytes = await arquivo.blob();
    if (bytes.size > MAX_AUDIO_BYTES) return { erro: 'Áudio muito grande. Mande um mais curto.' };

    // A voz do Telegram é .oga (ogg/opus); a OpenAI aceita com o nome .ogg.
    const nome = caminho.endsWith('.oga') ? 'audio.ogg' : (caminho.split('/').pop() ?? 'audio.ogg');
    const pedir = (modelo: string) => {
      const form = new FormData();
      form.append('file', new File([bytes], nome));
      form.append('model', modelo);
      form.append('language', 'pt');
      form.append('prompt', 'Gastos e receitas em reais: gastei 30 reais no mercado, recebi 500 do freela, paguei a luz.');
      return fetch('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env('OPENAI_API_KEY')}` },
        body: form,
        signal: AbortSignal.timeout(30_000),
      });
    };
    let r = await pedir(env('OPENAI_TRANSCRIBE_MODEL') || 'gpt-4o-mini-transcribe');
    if (r.status === 400 || r.status === 404) {
      console.error('transcrição', r.status, await r.text());
      r = await pedir('whisper-1'); // modelo mais antigo, disponível em toda conta
    }
    if (r.status === 401) return { erro: 'O app está sem acesso à IA (chave da OpenAI inválida).' };
    if (r.status === 429) return { erro: 'A IA está sem limite ou sem créditos agora. Tente de novo mais tarde.' };
    if (!r.ok) {
      console.error('transcrição', r.status, await r.text());
      return { erro: 'Não consegui entender o áudio. Tente de novo ou mande por texto.' };
    }
    const texto = String((await r.json())?.text ?? '').trim();
    return texto || { erro: 'Não ouvi nada no áudio. Tente de novo.' };
  } catch (e) {
    console.error('transcrever', e);
    return { erro: 'Não consegui entender o áudio. Tente de novo ou mande por texto.' };
  }
}

// ------------------------------------------------------------------ comandos
type Vinculo = { user_id: string; conta_padrao_id: string | null };

async function lancar(v: Vinculo, texto: string, msgId: string): Promise<string> {
  const [{ data: contas }, { data: categorias }] = await Promise.all([
    admin.from('contas').select('id, nome, tipo').eq('user_id', v.user_id).eq('arquivada', false).order('created_at'),
    admin.from('categorias').select('id, nome, tipo').eq('user_id', v.user_id).order('nome'),
  ]);
  if (!contas?.length) return 'Cadastre uma conta no app antes de lançar por aqui.';

  const r = await interpretar(texto, contas, categorias ?? []);
  if ('erro' in r) return r.erro;
  if (r.acao === 'nao_entendi') return r.pergunta || 'Não entendi. Me diga o valor e se foi gasto ou entrada. Mande "ajuda" para exemplos.';

  // Confere tudo o que a IA devolveu antes de gravar.
  const valor = Math.round(Number(r.valor_centavos));
  if (!Number.isFinite(valor) || valor <= 0 || valor > 100_000_000_00) return 'Não entendi o valor. Ex.: "gastei 30,50 no mercado".';
  const tipo = r.tipo === 'receita' ? 'receita' : 'despesa';
  const conta =
    contas.find((c) => c.id === r.conta_id) ??
    contas.find((c) => c.id === v.conta_padrao_id) ??
    contas[0];
  const categoria = (categorias ?? []).find((c) => c.id === r.categoria_id && c.tipo === tipo) ?? null;
  const data = /^\d{4}-\d{2}-\d{2}$/.test(r.data) && !Number.isNaN(Date.parse(r.data)) ? r.data : hojeBR();
  const parcelas = tipo === 'despesa' ? Math.min(Math.max(Math.round(Number(r.parcelas) || 1), 1), 48) : 1;
  const descricao = (r.descricao || '').trim().slice(0, 100) || (tipo === 'despesa' ? 'Gasto' : 'Entrada');

  const { data: res, error } = await admin.rpc('lancar_pelo_telegram', {
    p_user_id: v.user_id,
    p_tipo: tipo,
    p_descricao: descricao,
    p_valor_centavos: valor,
    p_data: data,
    p_conta_id: conta.id,
    p_categoria_id: categoria?.id ?? null,
    p_num_parcelas: parcelas,
    p_pago: r.ja_pago ? null : false,
  });
  if (error) {
    console.error('lancar_pelo_telegram', error);
    return `Não consegui salvar: ${error.message}`;
  }
  await admin.from('telegram_mensagens').update({ lancamento_id: (res as { id: string }).id }).eq('id', msgId);

  const previsto = !r.ja_pago || data > hojeBR();
  const titulo = tipo === 'despesa' ? (previsto ? 'Conta prevista' : 'Despesa') : previsto ? 'Entrada prevista' : 'Receita';
  return [
    `✅ ${titulo}: ${brl(valor)}${parcelas > 1 ? ` em ${parcelas}x` : ''}`,
    `${descricao} · ${categoria?.nome ?? 'sem categoria'}`,
    `${conta.nome} · ${dataBR(data)}${previsto ? ' (não mexe no saldo até pagar)' : ''}`,
    '',
    'Errou? Responda "desfazer".',
  ].join('\n');
}

async function desfazer(v: Vinculo): Promise<string> {
  const { data: m } = await admin
    .from('telegram_mensagens')
    .select('id, lancamento_id')
    .eq('user_id', v.user_id)
    .eq('desfeita', false)
    .not('lancamento_id', 'is', null)
    .gt('created_at', new Date(Date.now() - 24 * 3600_000).toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!m) return 'Não achei nada lançado por aqui nas últimas 24h para desfazer.';

  const { data: l } = await admin
    .from('lancamentos')
    .select('id, descricao, valor_centavos, parcelamento_id')
    .eq('id', m.lancamento_id)
    .eq('user_id', v.user_id)
    .eq('origem', 'telegram')
    .maybeSingle();
  await admin.from('telegram_mensagens').update({ desfeita: true }).eq('id', m.id);
  if (!l) return 'Esse lançamento já tinha sido apagado no app.';

  const apagar = l.parcelamento_id
    ? admin.from('parcelamentos').delete().eq('id', l.parcelamento_id).eq('user_id', v.user_id) // apaga as parcelas junto
    : admin.from('lancamentos').delete().eq('id', l.id).eq('user_id', v.user_id);
  const { error } = await apagar;
  if (error) return `Não consegui desfazer: ${error.message}`;
  return `↩️ Apagado: ${l.descricao} (${brl(l.valor_centavos)}${l.parcelamento_id ? ', todas as parcelas' : ''}).`;
}

async function saldo(v: Vinculo): Promise<string> {
  const { data } = await admin
    .from('saldos_contas')
    .select('nome, saldo_centavos')
    .eq('user_id', v.user_id)
    .eq('arquivada', false);
  if (!data?.length) return 'Nenhuma conta cadastrada.';
  const total = data.reduce((s, c) => s + Number(c.saldo_centavos), 0);
  const linhas = data.map((c) => `• ${c.nome}: ${brl(Number(c.saldo_centavos))}`);
  return `💰 Saldo atual: ${brl(total)}\n${linhas.join('\n')}`;
}

// ------------------------------------------------------------------ mensagem recebida
async function tratar(
  chatId: string,
  messageId: string,
  textoBruto: string,
  nome: string,
  audio?: Audio,
): Promise<string> {
  const msgId = `${chatId}:${messageId}`;
  const { data: vinc } = await admin
    .from('telegram_vinculos')
    .select('user_id, conta_padrao_id')
    .eq('chat_id', chatId)
    .maybeSingle();

  // Cada mensagem é tratada uma vez (o Telegram reenvia se a resposta demorar ou falhar).
  const { error: dup } = await admin
    .from('telegram_mensagens')
    .insert({ id: msgId, chat_id: chatId, user_id: vinc?.user_id ?? null });
  if (dup) return '';

  let texto = textoBruto.trim();
  let ouvido = ''; // o que foi entendido do áudio, para mostrar na resposta
  if (!texto && audio) {
    if (!vinc) return 'Primeiro vincule este chat: no app, toque no seu perfil → Telegram → Gerar código.';
    const tr = await transcrever(audio);
    if (typeof tr !== 'string') return tr.erro;
    texto = tr.slice(0, MAX_TEXTO);
    ouvido = `🎤 “${texto}”\n\n`;
  }
  if (!texto) return 'Eu entendo texto e áudio. Mande, por exemplo: gastei 30 na sorveteria. ✍️';
  const t = semAcento(texto).replace(/^\//, ''); // aceita /saldo, /ajuda...

  // Vincular: "vincular 123456", só o código, ou "/start 123456" (link do app: t.me/bot?start=123456).
  const codigo = t.match(/^(?:vincular|start)?\s*(\d{6})$/)?.[1];
  if (codigo) {
    if (!vinc) {
      const { count } = await admin
        .from('telegram_mensagens')
        .select('id', { count: 'exact', head: true })
        .eq('chat_id', chatId)
        .is('user_id', null)
        .gt('created_at', new Date(Date.now() - 3600_000).toISOString());
      if ((count ?? 0) > MAX_TENTATIVAS_SEM_VINCULO) return 'Muitas tentativas. Espere 1 hora e gere um código novo no app.';
    }
    const { data: userId, error } = await admin.rpc('vincular_telegram', {
      p_codigo: codigo,
      p_chat_id: chatId,
      p_nome: nome || null,
    });
    if (error) console.error('vincular_telegram', error);
    return userId
      ? `✅ Telegram vinculado ao app!\n\n${AJUDA}`
      : 'Código inválido ou vencido. No app, toque no seu perfil → Telegram → Gerar código.';
  }

  if (!vinc) {
    return (
      'Olá! Este chat ainda não está ligado a uma conta do app de finanças.\n' +
      'No app: toque no seu perfil (canto da tela Início) → Telegram → Gerar código, e me mande o código.'
    );
  }

  if (/^(start|ajuda|help|oi|ola|menu|\?)[!.]*$/.test(t)) return ouvido + AJUDA;
  if (/^(desfazer|desfaz|apagar|apaga|cancelar|cancela)[!.]*$/.test(t)) return ouvido + (await desfazer(vinc));
  if (/^(saldo|meu saldo|quanto tenho)[?!.]*$/.test(t)) return ouvido + (await saldo(vinc));
  return ouvido + (await lancar(vinc, texto.slice(0, MAX_TEXTO), msgId));
}

// ------------------------------------------------------------------ servidor (webhook)
type Update = {
  update_id?: number;
  message?: {
    message_id: number;
    text?: string;
    voice?: Audio;
    audio?: Audio;
    chat: { id: number; type: string };
    from?: { first_name?: string; is_bot?: boolean };
  };
};

const OK = () => new Response('ok');

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ erro: 'use POST' }, 405);
  if (!iguais(req.headers.get('x-telegram-bot-api-secret-token') ?? '', env('TELEGRAM_SEGREDO'))) {
    return json({ erro: 'proibido' }, 401);
  }

  let up: Update;
  try {
    up = await req.json();
  } catch {
    return OK();
  }
  const m = up.message;
  // Só conversa direta com o bot (nada de grupos, canais ou outros bots).
  if (!m || m.chat?.type !== 'private' || m.from?.is_bot) return OK();

  const chatId = String(m.chat.id);
  let resposta = '';
  try {
    resposta = await tratar(
      chatId,
      String(m.message_id),
      m.text ?? '',
      (m.from?.first_name ?? '').slice(0, 80),
      m.voice ?? m.audio,
    );
  } catch (e) {
    console.error('tratar', e);
    resposta = 'Deu um erro aqui. Tente de novo em instantes.';
  }
  if (!resposta) return OK(); // mensagem repetida (o Telegram reenviou)

  // Resposta direto no corpo do webhook: o Telegram manda a mensagem no chat.
  return json({ method: 'sendMessage', chat_id: m.chat.id, text: resposta, reply_to_message_id: m.message_id });
});
