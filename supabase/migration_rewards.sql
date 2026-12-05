-- Ciro: Sistema de Recompensas, Pontos de Ritmo e Cosméticos do Personagem
-- Execute após schema.sql, migration_etapa3_finances.sql, migration_resolutions.sql e migration_ciro_features.sql

-- 1. Cosméticos equipados no perfil do usuário
alter table public.profiles
  add column if not exists ciro_equipped_cosmetics jsonb not null default '{}'::jsonb;

-- 2. Recompensas pessoais criadas pelo usuário
create table if not exists public.user_rewards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text not null default '',
  cost_points integer not null default 100 check (cost_points >= 0),
  repeatable boolean not null default true,
  pinned boolean not null default false,
  linked_resolution_node_id uuid references public.resolution_nodes(id) on delete set null,
  category text not null default 'geral' check (category in ('pausa', 'mimo', 'experiencia', 'compra', 'geral')),
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_user_rewards_user
  on public.user_rewards (user_id, archived, created_at desc);

create index if not exists idx_user_rewards_resolution
  on public.user_rewards (user_id, linked_resolution_node_id)
  where linked_resolution_node_id is not null;

-- 3. Ledger idempotente de Pontos de Ritmo (suporta crédito retroativo e estorno exato por source_key)
create table if not exists public.reward_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_key text not null,
  source_type text not null check (source_type in ('task', 'habit', 'resolution_main', 'resolution_sub', 'module_use', 'milestone')),
  source_id text,
  title text not null,
  points integer not null check (points > 0),
  occurred_date text not null,
  created_at timestamptz not null default now(),
  unique (user_id, source_key)
);

create index if not exists idx_reward_events_user_date
  on public.reward_events (user_id, occurred_date desc, created_at desc);

-- 4. Histórico de resgates (recompensas pessoais e cosméticos raros por pontos)
create table if not exists public.reward_redemptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  reward_id uuid references public.user_rewards(id) on delete set null,
  reward_title text not null,
  points_spent integer not null default 0 check (points_spent >= 0),
  linked_resolution_title text,
  redeemed_at timestamptz not null default now()
);

create index if not exists idx_reward_redemptions_user
  on public.reward_redemptions (user_id, redeemed_at desc);

-- 5. Cosméticos do Ciro desbloqueados pelo usuário
create table if not exists public.user_cosmetics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  cosmetic_id text not null,
  unlocked_via text not null default 'milestone' check (unlocked_via in ('milestone', 'points')),
  points_spent integer not null default 0 check (points_spent >= 0),
  unlocked_at timestamptz not null default now(),
  unique (user_id, cosmetic_id)
);

create index if not exists idx_user_cosmetics_user
  on public.user_cosmetics (user_id, unlocked_at desc);

-- RLS
alter table public.user_rewards enable row level security;
alter table public.reward_events enable row level security;
alter table public.reward_redemptions enable row level security;
alter table public.user_cosmetics enable row level security;

drop policy if exists "user_rewards_own_all" on public.user_rewards;
create policy "user_rewards_own_all" on public.user_rewards
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "reward_events_own_all" on public.reward_events;
create policy "reward_events_own_all" on public.reward_events
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "reward_redemptions_own_all" on public.reward_redemptions;
create policy "reward_redemptions_own_all" on public.reward_redemptions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "user_cosmetics_own_all" on public.user_cosmetics;
create policy "user_cosmetics_own_all" on public.user_cosmetics
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Permissões GRANT explícitas
grant select, insert, update, delete on table public.user_rewards to authenticated, service_role;
grant select, insert, update, delete on table public.reward_events to authenticated, service_role;
grant select, insert, update, delete on table public.reward_redemptions to authenticated, service_role;
grant select, insert, update, delete on table public.user_cosmetics to authenticated, service_role;

notify pgrst, 'reload schema';
