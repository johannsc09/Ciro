-- Ciro App: Rotina Semanal (routine_blocks e routine_block_logs)
-- Execute este script no SQL Editor do projeto Supabase (TonyBoy).

-- 1. Tabela de blocos recorrentes da rotina semanal (um registro independente por dia da semana)
create table if not exists public.routine_blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  day_of_week smallint not null check (day_of_week >= 0 and day_of_week <= 6),
  title text not null,
  start_time time not null,
  end_time time not null,
  color_variant text not null default 'peach'
    check (color_variant in ('peach', 'sage', 'slate', 'amber', 'lavender', 'neutral')),
  notes text,
  linked_habit_id uuid references public.habits(id) on delete set null,
  linked_resolution_id uuid references public.resolution_nodes(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint routine_blocks_time_order_check check (end_time > start_time)
);

create index if not exists idx_routine_blocks_user_day_start
  on public.routine_blocks(user_id, day_of_week, start_time);

-- 2. Tabela de registros diarios de conclusao (preserva o molde das outras semanas)
create table if not exists public.routine_block_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  block_id uuid not null references public.routine_blocks(id) on delete cascade,
  date date not null,
  completed boolean not null default false,
  points_awarded integer not null default 0,
  created_at timestamptz not null default now(),
  constraint routine_block_logs_block_date_unique unique (block_id, date)
);

create index if not exists idx_routine_block_logs_user_date
  on public.routine_block_logs(user_id, date desc);

create index if not exists idx_routine_block_logs_user_block_date
  on public.routine_block_logs(user_id, block_id, date);

-- 3. Row Level Security (acesso restrito ao auth.uid())
alter table public.routine_blocks enable row level security;
alter table public.routine_block_logs enable row level security;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'routine_blocks'
      and policyname = 'routine_blocks_own_all'
  ) then
    create policy "routine_blocks_own_all"
      on public.routine_blocks
      for all
      using (auth.uid() = user_id)
      with check (auth.uid() = user_id);
  end if;
end $$;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'routine_block_logs'
      and policyname = 'routine_block_logs_own_all'
  ) then
    create policy "routine_block_logs_own_all"
      on public.routine_block_logs
      for all
      using (auth.uid() = user_id)
      with check (auth.uid() = user_id);
  end if;
end $$;

-- 4. Permissoes explicitas e recarga do schema no PostgREST
grant select, insert, update, delete on table public.routine_blocks to authenticated, service_role;
grant select, insert, update, delete on table public.routine_block_logs to authenticated, service_role;

notify pgrst, 'reload schema';
