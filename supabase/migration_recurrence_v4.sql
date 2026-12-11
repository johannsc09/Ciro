-- Ciro App: Recorrencia Personalizada (Eventos/Rotinas e Tarefas) + Logs por Ocorrencia
-- Execute este script no SQL Editor do projeto Supabase (TonyBoy).

-- 1. Colunas de recorrencia personalizada em public.routine_blocks
alter table public.routine_blocks
  add column if not exists series_id uuid,
  add column if not exists recurrence_frequency text not null default 'weekly',
  add column if not exists recurrence_interval integer not null default 1,
  add column if not exists recurrence_weekdays smallint[],
  add column if not exists recurrence_start_date date,
  add column if not exists recurrence_end_type text not null default 'never',
  add column if not exists recurrence_end_date date,
  add column if not exists recurrence_count integer,
  add column if not exists recurrence_duration_value integer,
  add column if not exists recurrence_duration_unit text,
  add column if not exists recurrence_excluded_dates text[] not null default '{}';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'routine_blocks_rec_freq_check'
      and conrelid = 'public.routine_blocks'::regclass
  ) then
    alter table public.routine_blocks
      add constraint routine_blocks_rec_freq_check
      check (recurrence_frequency in ('daily', 'weekly', 'monthly', 'yearly'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'routine_blocks_rec_end_type_check'
      and conrelid = 'public.routine_blocks'::regclass
  ) then
    alter table public.routine_blocks
      add constraint routine_blocks_rec_end_type_check
      check (recurrence_end_type in ('never', 'until', 'count', 'duration'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'routine_blocks_rec_interval_check'
      and conrelid = 'public.routine_blocks'::regclass
  ) then
    alter table public.routine_blocks
      add constraint routine_blocks_rec_interval_check
      check (recurrence_interval >= 1 and recurrence_interval <= 365);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'routine_blocks_rec_dur_unit_check'
      and conrelid = 'public.routine_blocks'::regclass
  ) then
    alter table public.routine_blocks
      add constraint routine_blocks_rec_dur_unit_check
      check (
        recurrence_duration_unit is null
        or recurrence_duration_unit in ('days', 'weeks', 'months', 'years')
      );
  end if;
end $$;

create index if not exists idx_routine_blocks_user_series
  on public.routine_blocks(user_id, series_id);

-- 2. Colunas de recorrencia personalizada em public.calendar_events
alter table public.calendar_events
  add column if not exists series_id uuid,
  add column if not exists recurrence_frequency text not null default 'none',
  add column if not exists recurrence_interval integer not null default 1,
  add column if not exists recurrence_weekdays smallint[],
  add column if not exists recurrence_start_date date,
  add column if not exists recurrence_end_type text not null default 'never',
  add column if not exists recurrence_end_date date,
  add column if not exists recurrence_count integer,
  add column if not exists recurrence_duration_value integer,
  add column if not exists recurrence_duration_unit text,
  add column if not exists recurrence_excluded_dates text[] not null default '{}';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'calendar_events_rec_freq_check'
      and conrelid = 'public.calendar_events'::regclass
  ) then
    alter table public.calendar_events
      add constraint calendar_events_rec_freq_check
      check (recurrence_frequency in ('none', 'daily', 'weekly', 'monthly', 'yearly'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'calendar_events_rec_end_type_check'
      and conrelid = 'public.calendar_events'::regclass
  ) then
    alter table public.calendar_events
      add constraint calendar_events_rec_end_type_check
      check (recurrence_end_type in ('never', 'until', 'count', 'duration'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'calendar_events_rec_interval_check'
      and conrelid = 'public.calendar_events'::regclass
  ) then
    alter table public.calendar_events
      add constraint calendar_events_rec_interval_check
      check (recurrence_interval >= 1 and recurrence_interval <= 365);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'calendar_events_rec_dur_unit_check'
      and conrelid = 'public.calendar_events'::regclass
  ) then
    alter table public.calendar_events
      add constraint calendar_events_rec_dur_unit_check
      check (
        recurrence_duration_unit is null
        or recurrence_duration_unit in ('days', 'weeks', 'months', 'years')
      );
  end if;
end $$;

-- 3. Colunas de recorrencia personalizada em public.tasks
alter table public.tasks
  add column if not exists series_id uuid,
  add column if not exists recurrence_frequency text not null default 'none',
  add column if not exists recurrence_interval integer not null default 1,
  add column if not exists recurrence_weekdays smallint[],
  add column if not exists recurrence_start_date date,
  add column if not exists recurrence_end_type text not null default 'never',
  add column if not exists recurrence_end_date date,
  add column if not exists recurrence_count integer,
  add column if not exists recurrence_duration_value integer,
  add column if not exists recurrence_duration_unit text,
  add column if not exists recurrence_excluded_dates text[] not null default '{}';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'tasks_rec_freq_check'
      and conrelid = 'public.tasks'::regclass
  ) then
    alter table public.tasks
      add constraint tasks_rec_freq_check
      check (recurrence_frequency in ('none', 'daily', 'weekly', 'monthly', 'yearly'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'tasks_rec_end_type_check'
      and conrelid = 'public.tasks'::regclass
  ) then
    alter table public.tasks
      add constraint tasks_rec_end_type_check
      check (recurrence_end_type in ('never', 'until', 'count', 'duration'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'tasks_rec_interval_check'
      and conrelid = 'public.tasks'::regclass
  ) then
    alter table public.tasks
      add constraint tasks_rec_interval_check
      check (recurrence_interval >= 1 and recurrence_interval <= 365);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'tasks_rec_dur_unit_check'
      and conrelid = 'public.tasks'::regclass
  ) then
    alter table public.tasks
      add constraint tasks_rec_dur_unit_check
      check (
        recurrence_duration_unit is null
        or recurrence_duration_unit in ('days', 'weeks', 'months', 'years')
      );
  end if;
end $$;

create index if not exists idx_tasks_user_recurrence
  on public.tasks(user_id, recurrence_frequency);

-- 4. Nova tabela public.task_occurrence_logs (status diario por instancia de tarefa recorrente)
create table if not exists public.task_occurrence_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  date date not null,
  status text not null default 'todo'
    check (status in ('todo', 'in_progress', 'done', 'not_done')),
  status_note text,
  points_awarded integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint task_occurrence_logs_task_date_unique unique (task_id, date)
);

create index if not exists idx_task_occ_logs_user_date
  on public.task_occurrence_logs(user_id, date desc);

create index if not exists idx_task_occ_logs_user_task_date
  on public.task_occurrence_logs(user_id, task_id, date);

-- 5. Row Level Security para public.task_occurrence_logs
alter table public.task_occurrence_logs enable row level security;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'task_occurrence_logs'
      and policyname = 'task_occurrence_logs_own_all'
  ) then
    create policy "task_occurrence_logs_own_all"
      on public.task_occurrence_logs
      for all
      using (auth.uid() = user_id)
      with check (auth.uid() = user_id);
  end if;
end $$;

-- 6. Permissoes explicitas e recarga do schema no PostgREST
grant select, insert, update, delete on table public.task_occurrence_logs to authenticated, service_role;

notify pgrst, 'reload schema';
