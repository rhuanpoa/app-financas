# Finanças

App de finanças pessoais (Expo + Supabase), publicado como site no GitHub Pages e instalável no iPhone como app (PWA).
A especificação está em [CLAUDE.md](CLAUDE.md) e as telas de referência em [design/](design/).

## Rodar localmente

```powershell
npm install
copy .env.example .env.local   # preencha com a URL e a chave pública do Supabase
npm run web
```

## Testes

```powershell
npm test
```

Roda os testes das regras calculadas no app ([src/lib/regras.ts](src/lib/regras.ts) e [src/lib/format.ts](src/lib/format.ts)) com o test runner do próprio Node (precisa do Node 23.6 ou mais novo, que executa TypeScript direto).

As regras do banco (saldo, previsto × pago, previsão do mês, parcelas, recorrência, transferência, investimento, orçamento e RLS entre usuários) ficam em [supabase/tests/regras.sql](supabase/tests/regras.sql). O script cria dois usuários de teste numa transação e desfaz tudo no fim (`rollback`), então pode rodar no banco de produção sem deixar dados:

```powershell
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f supabase/tests/regras.sql
```

Ou cole o arquivo no SQL Editor do Supabase. Se passar, a última linha é `OK`; se falhar, o erro diz qual regra quebrou.

## Banco (Supabase)

Projeto `app-financas` (ref `hoziwzzrmnaktkijhaan`, região sa-east-1).
As migrações ficam em [supabase/migrations/](supabase/migrations/) e já foram aplicadas.

- Todas as tabelas têm RLS (`user_id = auth.uid()`). As FKs são compostas `(id, user_id)`, então um registro não consegue apontar para dados de outro usuário.
- Views: `saldos_contas` (regra 1), `resumo_mes` (regras 2 e 3) e `gastos_categoria_mes` (regra 8).
- Categorias padrão são criadas automaticamente quando um usuário é criado.
- Depois de mudar o schema, regenere `src/types/database.ts`.

### Usuário (sem cadastro pelo app)

O app só tem login. O usuário é criado no painel do Supabase:

1. **Authentication → Users → Add user → Create new user**: informe e-mail e senha e marque **Auto Confirm User**.
2. **Authentication → Sign In / Providers**: desligue **Allow new users to sign up**. Com isso ninguém mais consegue criar conta, nem chamando a API direto.

Como não há cadastro nem link por e-mail, a opção **Confirm email** e a URL Configuration não importam.

## Atalho do iPhone (Apple Pay)

Compras feitas com Apple Pay viram lançamentos pagos automaticamente, por uma automação **Transação** do app Atalhos.
No app, abra **Início → Atalho do iPhone** para:

1. cadastrar a conta/cartão e o **nome do cartão na Carteira** (a compra vai para a conta cujo nome de cartão bate; senão, para a conta padrão ★);
2. gerar o **token** (aparece uma vez só; gerar outro invalida o anterior);
3. seguir o passo a passo da automação, com a URL e a chave para copiar.

O atalho faz `POST /rest/v1/rpc/registrar_compra_atalho` com o cabeçalho `apikey` (chave pública) e o corpo:

```json
{ "token": "...", "valor": "R$ 6,59", "estabelecimento": "ARMAZEM", "cartao": "Itaú" }
```

e recebe `{ "ok": true, "mensagem": "R$ 6,59 em ARMAZEM registrado (Outros · Itaú)." }`.

- A categoria é a da última compra no mesmo estabelecimento (na primeira vez, "Outros").
- A mesma compra repetida em até 2 minutos não é duplicada.
- O banco guarda só o hash do token. A função não lança erro: responde `ok: false` com a mensagem para a notificação.

## Publicar no GitHub Pages

O workflow [.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml) gera o build web e publica a cada push na `main`.

1. No GitHub: **Settings → Pages → Source: GitHub Actions**.
2. Em **Settings → Secrets and variables → Actions → Variables**, crie:
   - `EXPO_PUBLIC_SUPABASE_URL`
   - `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

O site fica em `https://<usuario>.github.io/app-financas/`.
Para instalar no iPhone: abra o site no Safari → **Compartilhar → Adicionar à Tela de Início**.

O build ([tools/pos-build-web.mjs](tools/pos-build-web.mjs)) também:
- gera o `manifest.json` e as meta tags do iOS;
- copia `index.html` para `404.html`, para links diretos funcionarem no Pages.

Para testar o build web localmente com o caminho base:

```powershell
$env:EXPO_BASE_URL = "/app-financas"; npm run export:web
```
