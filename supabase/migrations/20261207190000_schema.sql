-- Schema do app de finanças pessoais.
-- Dinheiro sempre em centavos (bigint). Datas de negócio em `date`.
--
-- Isolamento entre usuários:
--   * toda tabela tem user_id (default auth.uid()) e RLS (ver migração _rls);
--   * as FKs entre tabelas são compostas (id, user_id), então um lançamento só consegue
--     apontar para conta/categoria/etc. do MESMO usuário, mesmo que alguém envie o id de outro.

-- ---------------------------------------------------------------- enums
create type public.tipo_conta as enum ('corrente', 'digital', 'carteira', 'cartao_credito');
create type public.tipo_categoria as enum ('receita', 'despesa');
create type public.tipo_lancamento as enum ('receita', 'despesa', 'transferencia');
create type public.status_lancamento as enum ('previsto', 'pago');
create type public.modo_recorrencia as enum ('fixo', 'periodo');
create type public.tipo_investimento as enum ('renda_fixa', 'tesouro', 'acoes', 'fiis', 'reserva', 'outro');

-- ---------------------------------------------------------------- contas
create table public.contas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  nome text not null check (length(btrim(nome)) between 1 and 60),
  tipo public.tipo_conta not null,
  saldo_inicial_centavos bigint not null default 0, -- pode ser negativo (ex.: cartão já com fatura)
  cor text not null default '#4C8DFF' check (cor ~ '^#[0-9A-Fa-f]{6}$'),
  icone text,
  arquivada boolean not null default false,
  unique (id, user_id)
);
create index contas_user_idx on public.contas (user_id);

-- ---------------------------------------------------------------- categorias
create table public.categorias (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  nome text not null check (length(btrim(nome)) between 1 and 40),
  tipo public.tipo_categoria not null,
  cor text not null default '#9AA3B2' check (cor ~ '^#[0-9A-Fa-f]{6}$'),
  orcamento_mensal_centavos bigint check (orcamento_mensal_centavos > 0),
  unique (id, user_id)
);
create unique index categorias_nome_unico on public.categorias (user_id, tipo, lower(nome));

-- ---------------------------------------------------------------- recorrencias
create table public.recorrencias (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  tipo public.tipo_categoria not null, -- receita ou despesa
  descricao text not null check (length(btrim(descricao)) between 1 and 100),
  valor_centavos bigint not null check (valor_centavos > 0),
  conta_id uuid not null,
  categoria_id uuid,
  dia_do_mes smallint not null check (dia_do_mes between 1 and 31), -- 29–31 cai no último dia em meses curtos
  data_inicio date not null,
  data_fim date, -- nula = sem fim (modo fixo)
  modo public.modo_recorrencia not null,
  unique (id, user_id),
  foreign key (conta_id, user_id) references public.contas (id, user_id) on delete restrict,
  foreign key (categoria_id, user_id) references public.categorias (id, user_id) on delete set null (categoria_id),
  check (data_fim is null or data_fim >= data_inicio),
  check (modo = 'fixo' or data_fim is not null) -- "por período" sempre tem fim
);
create index recorrencias_conta_idx on public.recorrencias (conta_id, user_id);
create index recorrencias_categoria_idx on public.recorrencias (categoria_id, user_id);

-- ---------------------------------------------------------------- parcelamentos
create table public.parcelamentos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  descricao text not null check (length(btrim(descricao)) between 1 and 100),
  valor_total_centavos bigint not null check (valor_total_centavos > 0),
  num_parcelas smallint not null check (num_parcelas between 2 and 360),
  conta_id uuid not null,
  categoria_id uuid,
  data_primeira_parcela date not null,
  unique (id, user_id),
  foreign key (conta_id, user_id) references public.contas (id, user_id) on delete restrict,
  foreign key (categoria_id, user_id) references public.categorias (id, user_id) on delete set null (categoria_id),
  check (valor_total_centavos >= num_parcelas) -- cada parcela tem pelo menos 1 centavo
);
create index parcelamentos_conta_idx on public.parcelamentos (conta_id, user_id);
create index parcelamentos_categoria_idx on public.parcelamentos (categoria_id, user_id);

-- ---------------------------------------------------------------- investimentos
create table public.investimentos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  nome text not null check (length(btrim(nome)) between 1 and 80),
  tipo public.tipo_investimento not null,
  instituicao text,
  valor_aplicado_centavos bigint not null check (valor_aplicado_centavos > 0),
  valor_atual_centavos bigint not null check (valor_atual_centavos >= 0),
  data_aplicacao date not null default current_date,
  conta_origem_id uuid,
  unique (id, user_id),
  foreign key (conta_origem_id, user_id) references public.contas (id, user_id) on delete restrict
);
create index investimentos_conta_idx on public.investimentos (conta_origem_id, user_id);

-- ---------------------------------------------------------------- lancamentos
create table public.lancamentos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  tipo public.tipo_lancamento not null,
  descricao text not null check (length(btrim(descricao)) between 1 and 100),
  valor_centavos bigint not null check (valor_centavos > 0), -- sempre positivo; o tipo dá o sinal
  data_vencimento date not null,
  data_pagamento date, -- nula = previsto/pendente
  status public.status_lancamento not null default 'previsto',
  conta_id uuid not null,
  conta_destino_id uuid, -- só transferência entre contas
  categoria_id uuid,
  recorrencia_id uuid,
  parcelamento_id uuid,
  parcela_numero smallint,
  investimento_id uuid, -- saída para investimento (regra 7): transferência sem conta destino
  unique (id, user_id),

  foreign key (conta_id, user_id) references public.contas (id, user_id) on delete restrict,
  foreign key (conta_destino_id, user_id) references public.contas (id, user_id) on delete restrict,
  foreign key (categoria_id, user_id) references public.categorias (id, user_id) on delete set null (categoria_id),
  foreign key (recorrencia_id, user_id) references public.recorrencias (id, user_id) on delete set null (recorrencia_id),
  foreign key (parcelamento_id, user_id) references public.parcelamentos (id, user_id) on delete cascade,
  -- Apagar o investimento desfaz a saída da conta (cadastro feito por engano).
  foreign key (investimento_id, user_id) references public.investimentos (id, user_id) on delete cascade,

  -- pago ⇔ tem data de pagamento
  constraint lancamentos_status_pagamento check ((status = 'pago') = (data_pagamento is not null)),
  -- transferência: sem categoria; vai para outra conta OU para um investimento
  constraint lancamentos_transferencia check (
    tipo <> 'transferencia'
    or (
      categoria_id is null
      and (
        (conta_destino_id is not null and conta_destino_id <> conta_id and investimento_id is null)
        or (conta_destino_id is null and investimento_id is not null)
      )
    )
  ),
  -- receita/despesa não têm destino nem investimento
  constraint lancamentos_receita_despesa check (
    tipo = 'transferencia' or (conta_destino_id is null and investimento_id is null)
  ),
  -- parcela_numero só junto com parcelamento_id
  constraint lancamentos_parcela check (
    (parcelamento_id is null) = (parcela_numero is null) and (parcela_numero is null or parcela_numero >= 1)
  ),
  -- parcelas e recorrências são despesas/receitas, nunca transferências
  constraint lancamentos_origem check (
    tipo <> 'transferencia' or (recorrencia_id is null and parcelamento_id is null)
  )
);

create unique index lancamentos_parcela_unica on public.lancamentos (parcelamento_id, parcela_numero)
  where parcelamento_id is not null;
-- evita gerar duas vezes o mesmo mês de uma recorrência
create unique index lancamentos_recorrencia_unica on public.lancamentos (recorrencia_id, data_vencimento)
  where recorrencia_id is not null;

create index lancamentos_user_venc_idx on public.lancamentos (user_id, data_vencimento);
create index lancamentos_user_pag_idx on public.lancamentos (user_id, data_pagamento) where data_pagamento is not null;
create index lancamentos_conta_idx on public.lancamentos (conta_id, user_id);
create index lancamentos_conta_destino_idx on public.lancamentos (conta_destino_id, user_id);
create index lancamentos_categoria_idx on public.lancamentos (categoria_id, user_id);
create index lancamentos_recorrencia_idx on public.lancamentos (recorrencia_id, user_id);
create index lancamentos_parcelamento_idx on public.lancamentos (parcelamento_id, user_id);
create index lancamentos_investimento_idx on public.lancamentos (investimento_id, user_id);

-- ---------------------------------------------------------------- tipo da categoria
-- A categoria precisa ser do mesmo tipo do registro (despesa em categoria de despesa etc.).
create function public.validar_tipo_categoria()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  tipo_registro text;
  tipo_cat text;
begin
  if new.categoria_id is null then
    return new;
  end if;

  tipo_registro := case tg_table_name
    when 'parcelamentos' then 'despesa'
    else new.tipo::text
  end;

  select c.tipo::text into tipo_cat
  from public.categorias c
  where c.id = new.categoria_id;

  if tipo_cat is distinct from tipo_registro then
    raise exception 'Categoria de % não pode ser usada em %', tipo_cat, tipo_registro
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger lancamentos_tipo_categoria
  before insert or update of categoria_id, tipo on public.lancamentos
  for each row execute function public.validar_tipo_categoria();

create trigger recorrencias_tipo_categoria
  before insert or update of categoria_id, tipo on public.recorrencias
  for each row execute function public.validar_tipo_categoria();

create trigger parcelamentos_tipo_categoria
  before insert or update of categoria_id on public.parcelamentos
  for each row execute function public.validar_tipo_categoria();
