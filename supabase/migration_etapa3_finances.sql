-- Tonyboy - Migração Etapa 3: Finanças Completas (estilo Duo-finn)
-- Rode este script no SQL Editor do seu projeto Supabase.

-- 1. Renda fixa mensal (Pessoal e Negócio) no perfil
alter table public.profiles
  add column if not exists monthly_income_personal numeric(12, 2) not null default 0,
  add column if not exists monthly_income_business numeric(12, 2) not null default 0;

-- 2. Pagamentos mensais das Contas Fixas / Assinaturas (Pago / Pendente por mês YYYY-MM)
create table if not exists public.bill_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  month_key text not null, -- formato YYYY-MM
  paid boolean not null default true,
  paid_at timestamptz not null default now(),
  unique (subscription_id, month_key)
);
create index if not exists idx_bill_payments_user_month on public.bill_payments(user_id, month_key);

-- 3. Cartões de Crédito
create table if not exists public.credit_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  scope text not null default 'personal' check (scope in ('personal', 'business')),
  name text not null,
  brand text not null default 'Visa',
  credit_limit numeric(12, 2) not null default 0,
  closing_day integer not null default 1 check (closing_day between 1 and 31),
  due_day integer not null default 10 check (due_day between 1 and 31),
  color text not null default 'violet',
  created_at timestamptz not null default now()
);
create index if not exists idx_credit_cards_user on public.credit_cards(user_id);

-- 4. Faturas mensais / próximas faturas dos cartões
create table if not exists public.card_invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  card_id uuid not null references public.credit_cards(id) on delete cascade,
  month_key text not null, -- formato YYYY-MM
  amount numeric(12, 2) not null default 0 check (amount >= 0),
  paid boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (card_id, month_key)
);
create index if not exists idx_card_invoices_user_month on public.card_invoices(user_id, month_key);

-- RLS
alter table public.bill_payments enable row level security;
alter table public.credit_cards enable row level security;
alter table public.card_invoices enable row level security;

drop policy if exists "bill_payments_own_all" on public.bill_payments;
create policy "bill_payments_own_all" on public.bill_payments
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "credit_cards_own_all" on public.credit_cards;
create policy "credit_cards_own_all" on public.credit_cards
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "card_invoices_own_all" on public.card_invoices;
create policy "card_invoices_own_all" on public.card_invoices
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Permissões GRANT (authenticated + service_role)
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
