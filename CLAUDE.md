# App de Finanças Pessoais — Especificação para desenvolvimento

App mobile de controle financeiro pessoal. Idioma da interface: **português do Brasil**. Moeda: **R$ (BRL)**, formato `R$ 1.234,56`. Datas no formato `dd/mm/aaaa`.

As telas de referência estão em `design/` (HTML estático, abrir no navegador). Elas são a fonte da verdade para layout, cores e comportamento. Os valores nelas são exemplos.

## Stack sugerida

- **Expo (React Native) + TypeScript**, navegação com `expo-router`
- **Supabase**: autenticação, banco Postgres e Row Level Security (cada usuário só vê os próprios dados)
- **TanStack Query** para buscar e cachear dados
- Gráficos: `react-native-svg` (rosca de categorias, linha do saldo, barras de progresso)
- Valores monetários sempre guardados como **inteiro em centavos** (`bigint`), nunca `float`

## Telas (ver `design/`)

| Arquivo | Tela | Conteúdo principal |
|---|---|---|
| `01-dashboard.html` | Início | Saldo total, entradas/saídas do mês, **card de Previsão do mês** (entrada prevista × já entrou %, gasto previsto × já saiu %, saldo previsto), orçamento, gastos por categoria, contas, próximos vencimentos |
| `02-novo-lancamento.html` | Novo lançamento | Despesa / Receita / Transferência, valor, descrição, categoria, conta, data, **compra parcelada** (nº de parcelas), **repetir**: não repete / todo mês / **por período** (N meses, com resumo de início, fim e total) |
| `03-contas-extrato.html` | Contas | Filtro por conta (Todas, Caixa, BB, Mercado Pago, Dinheiro…), saldo atual, entrou e saiu no mês, extrato com filtro Tudo / Entradas / Saídas, cadastro de conta |
| `04-categorias.html` | Categorias | Despesas / Receitas, gráfico de rosca, orçamento por categoria; **tocar na categoria expande a lista de lançamentos dela com data**; cadastro (nome, cor, orçamento mensal) |
| `05-investimentos.html` | Investimentos | Patrimônio investido, rendimento, alocação por tipo, lista de ativos, cadastro (nome, tipo, valor, data, **conta de onde sai o dinheiro**) |
| `06-parcelas-gastos-fixos.html` | Compromissos | Resumo "falta pagar / já pago / total comprometido", abas Parcelas e Gastos fixos, **botão Marcar como pago** (permite pagar adiantado) |

Barra inferior: Início, Contas, botão central "+" (novo lançamento), Investir, Agenda (compromissos).

## Modelo de dados (Postgres / Supabase)

Todas as tabelas têm `id uuid`, `user_id uuid` (referência a `auth.users`, com RLS `user_id = auth.uid()`) e `created_at`.

- **contas**: `nome`, `tipo` (corrente, digital, carteira, cartao_credito), `saldo_inicial_centavos`, `cor`, `icone`, `arquivada`
- **categorias**: `nome`, `tipo` (receita, despesa), `cor`, `orcamento_mensal_centavos` (opcional)
- **recorrencias**: regra que gera lançamentos — `tipo` (receita, despesa), `descricao`, `valor_centavos`, `conta_id`, `categoria_id`, `dia_do_mes`, `data_inicio`, `data_fim` (nula = sem fim), `modo` (fixo, periodo)
- **parcelamentos**: `descricao`, `valor_total_centavos`, `num_parcelas`, `conta_id`, `categoria_id`, `data_primeira_parcela`
- **lancamentos**: `tipo` (receita, despesa, transferencia), `descricao`, `valor_centavos` (sempre positivo), `data_vencimento`, `data_pagamento` (nula = previsto/pendente), `status` (previsto, pago), `conta_id`, `conta_destino_id` (só transferência), `categoria_id`, `recorrencia_id`, `parcelamento_id`, `parcela_numero`
- **investimentos**: `nome`, `tipo` (renda_fixa, tesouro, acoes, fiis, reserva, outro), `instituicao`, `valor_aplicado_centavos`, `valor_atual_centavos`, `data_aplicacao`, `conta_origem_id`
- **movimentos_investimento** (opcional, fase 2): aportes, resgates e atualizações de valor

## Regras de negócio

1. **Saldo da conta** = saldo inicial + receitas pagas − despesas pagas ± transferências pagas. É calculado (view ou função), não guardado.
2. **Previsto × realizado**: todo lançamento futuro nasce com `status = previsto`. Ao marcar como pago, preenche `data_pagamento` e passa a contar no saldo e no "já saiu / já entrou". Pagar antes do vencimento é permitido e tira o valor do previsto do mês.
3. **Previsão do mês** (dashboard): entrada prevista = soma das receitas do mês (pagas + previstas); gasto previsto = soma das despesas do mês (pagas + previstas); % = pago ÷ previsto. Saldo previsto = entrada prevista − gasto previsto.
4. **Parcelamento**: ao salvar, gera N lançamentos mensais (`parcela_numero` de 1 a N). Arredondamento: diferença de centavos vai na última parcela.
5. **Recorrência**: "todo mês" gera lançamentos previstos de forma contínua (por exemplo, sempre 12 meses à frente); "por período" gera exatamente N meses e para. Editar ou cancelar a recorrência afeta só os lançamentos futuros ainda previstos.
6. **Transferência** entre contas não conta como receita nem despesa nos relatórios, só move saldo.
7. **Investimento**: o cadastro gera uma saída da conta de origem (tipo transferência para "investimentos"), para o saldo das contas ficar correto.
8. **Orçamento da categoria**: % usado = despesas pagas do mês na categoria ÷ orçamento.

## Visual (tokens)

- Fonte: Inter (400, 500, 600, 700)
- Fundo `#0A0C11`, cartões `#151922`, bordas `#252B38`, divisórias `#1F2430`
- Texto `#F3F5F8`, texto secundário `#9AA3B2`
- Destaque (azul) `#4C8DFF`; entradas (verde) `#3DD68C`; saídas (laranja) `#FF8A5B`
- Cores extras de categoria: `#B58CFF`, `#F5D547`, `#5CC8F0`
- Raio: cartões 16px, itens de lista 14px, campos 12px, chips 18px. Alvos de toque ≥ 44px.

## Ordem sugerida de construção

1. Projeto Expo + Supabase, autenticação (e-mail) e tema visual
2. Migrações do banco com RLS + seed de categorias padrão
3. Contas (CRUD) e extrato
4. Novo lançamento (simples), depois transferência, parcelado e recorrência
5. Categorias com orçamento e lista expansível
6. Compromissos (parcelas, gastos fixos, marcar como pago)
7. Dashboard com previsão do mês
8. Investimentos
9. Testes das regras de negócio (saldo, parcelas, recorrência, previsão)
