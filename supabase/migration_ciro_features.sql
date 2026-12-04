-- Ciro: Consolidated feature & security migrations
-- Execute after schema.sql, migration_etapa3_finances.sql and migration_resolutions.sql

-- 1. Personal AI memory, tone and cached daily briefing on profiles
alter table public.profiles
  add column if not exists ai_memory text not null default '',
  add column if not exists ai_tone text not null default 'equilibrado',
  add column if not exists daily_briefing_date text,
  add column if not exists daily_briefing_text text;

-- 2. Web Push subscriptions (closed-browser reminder alerts)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, endpoint)
);

alter table public.push_subscriptions enable row level security;

grant select, insert, update, delete on table public.push_subscriptions to authenticated, service_role;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'push_subscriptions'
      and policyname = 'Users can view own push subscriptions'
  ) then
    create policy "Users can view own push subscriptions"
      on public.push_subscriptions for select
      using (auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'push_subscriptions'
      and policyname = 'Users can insert own push subscriptions'
  ) then
    create policy "Users can insert own push subscriptions"
      on public.push_subscriptions for insert
      with check (auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'push_subscriptions'
      and policyname = 'Users can update own push subscriptions'
  ) then
    create policy "Users can update own push subscriptions"
      on public.push_subscriptions for update
      using (auth.uid() = user_id)
      with check (auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'push_subscriptions'
      and policyname = 'Users can delete own push subscriptions'
  ) then
    create policy "Users can delete own push subscriptions"
      on public.push_subscriptions for delete
      using (auth.uid() = user_id);
  end if;
end $$;

create index if not exists push_subscriptions_user_id_idx
  on public.push_subscriptions (user_id);

alter table public.reminders
  add column if not exists notified_at timestamptz;

create index if not exists reminders_due_push_idx
  on public.reminders (remind_at)
  where completed = false and notified_at is null;

-- 3. Fixed bills vs fractional monthly budgets linked to transactions
alter table public.subscriptions
  add column if not exists kind text not null default 'fixed';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'subscriptions_kind_check'
  ) then
    alter table public.subscriptions
      add constraint subscriptions_kind_check
      check (kind in ('fixed', 'budget'));
  end if;
end $$;

alter table public.transactions
  add column if not exists subscription_id uuid references public.subscriptions(id) on delete set null;

create index if not exists transactions_subscription_id_idx
  on public.transactions (user_id, subscription_id)
  where subscription_id is not null;

-- 4. Hardening handle_new_user trigger function
revoke execute on function public.handle_new_user() from public, anon, authenticated;
alter function public.handle_new_user() set search_path = public;
