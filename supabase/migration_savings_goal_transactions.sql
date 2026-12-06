-- Ciro App: Vínculo entre lançamentos (transactions) e metas de economia (savings_goals)

alter table public.transactions
  add column if not exists savings_goal_id uuid references public.savings_goals(id) on delete set null;

create index if not exists idx_transactions_savings_goal
  on public.transactions(user_id, savings_goal_id);

alter table public.transactions
  drop constraint if exists transactions_single_link_check;

alter table public.transactions
  add constraint transactions_single_link_check
  check (not (subscription_id is not null and savings_goal_id is not null));

notify pgrst, 'reload schema';
