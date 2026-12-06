-- Ciro App: Cartões e Faturas v2 (compras detalhadas, parcelamento com juros e pagamento sincronizado)

-- 1. Novas colunas em card_invoices (preservando valores atuais em manual_amount)
alter table public.card_invoices
  add column if not exists manual_amount numeric(12, 2) not null default 0,
  add column if not exists paid_amount numeric(12, 2) not null default 0 check (paid_amount >= 0);

update public.card_invoices
  set manual_amount = amount
  where manual_amount = 0 and amount > 0;

update public.card_invoices
  set paid_amount = amount
  where paid = true and paid_amount = 0 and amount > 0;

-- 2. Tabela de lançamentos (compras / parcelas) nas faturas de cartão
create table if not exists public.card_invoice_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  card_id uuid not null references public.credit_cards(id) on delete cascade,
  month_key text not null,
  installment_group_id uuid,
  installment_number integer not null default 1 check (installment_number >= 1),
  installment_total integer not null default 1 check (installment_total >= 1),
  amount numeric(12, 2) not null check (amount > 0),
  category text not null default 'Outros',
  description text not null,
  purchased_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_card_invoice_items_user_card_month
  on public.card_invoice_items(user_id, card_id, month_key);

create index if not exists idx_card_invoice_items_group
  on public.card_invoice_items(user_id, installment_group_id);

alter table public.card_invoice_items enable row level security;

drop policy if exists "card_invoice_items_own_all" on public.card_invoice_items;
create policy "card_invoice_items_own_all" on public.card_invoice_items
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update, delete on table public.card_invoice_items to authenticated, service_role;

-- 3. Vínculo de pagamento de fatura em transactions (exclusivo com subscription_id e savings_goal_id)
alter table public.transactions
  add column if not exists card_invoice_id uuid references public.card_invoices(id) on delete set null;

create index if not exists idx_transactions_card_invoice
  on public.transactions(user_id, card_invoice_id);

alter table public.transactions
  drop constraint if exists transactions_single_link_check;

alter table public.transactions
  add constraint transactions_single_link_check
  check (
    (
      (subscription_id is not null)::int +
      (savings_goal_id is not null)::int +
      (card_invoice_id is not null)::int
    ) <= 1
  );

notify pgrst, 'reload schema';
