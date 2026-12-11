-- Ciro App: Calendario Unificado (Google Agenda), Configuracoes Globais,
-- Status Nao Concluida / Arquivo de Tarefas e Quebra de Rotina 2x
-- Execute este script no SQL Editor do projeto Supabase (TonyBoy).

-- 1. Novas colunas de configuracoes globais em public.profiles
alter table public.profiles
  add column if not exists date_format text not null default 'DD-MM-YYYY',
  add column if not exists time_format text not null default '24h',
  add column if not exists currency_code text not null default 'BRL',
  add column if not exists hide_zero_cents boolean not null default false,
  add column if not exists auto_archive_tasks boolean not null default true;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_date_format_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_date_format_check
      check (date_format in ('DD-MM-YYYY', 'DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'));
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_time_format_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_time_format_check
      check (time_format in ('24h', '12h'));
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_currency_code_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_currency_code_check
      check (currency_code in ('BRL', 'USD', 'EUR', 'GBP'));
  end if;
end $$;

-- 2. Extensoes em public.tasks (horarios opcionais, Nao Concluida + nota, arquivo e 2x pontos)
alter table public.tasks
  add column if not exists start_time time,
  add column if not exists end_time time,
  add column if not exists status_note text,
  add column if not exists archived boolean not null default false,
  add column if not exists is_routine_breaker boolean not null default false;

-- Atualiza constraint de status em public.tasks para incluir 'not_done'
do $$
declare
  c_name text;
begin
  for c_name in
    select conname
    from pg_constraint
    where conrelid = 'public.tasks'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
      and pg_get_constraintdef(oid) not ilike '%not_done%'
  loop
    execute format('alter table public.tasks drop constraint %I', c_name);
  end loop;

  if not exists (
    select 1 from pg_constraint
    where conname = 'tasks_status_v2_check'
      and conrelid = 'public.tasks'::regclass
  ) then
    alter table public.tasks
      add constraint tasks_status_v2_check
      check (status in ('todo', 'in_progress', 'done', 'not_done'));
  end if;
end $$;

create index if not exists idx_tasks_user_due_archived
  on public.tasks(user_id, archived, due_date);

-- 3. Nova tabela public.calendar_events (Eventos pontuais e Aniversarios anuais)
create table if not exists public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null default 'event' check (kind in ('event', 'birthday')),
  title text not null,
  event_date date not null,
  start_time time,
  end_time time,
  all_day boolean not null default false,
  color_variant text not null default 'peach'
    check (color_variant in ('peach', 'sage', 'slate', 'amber', 'lavender', 'neutral')),
  notes text,
  completed boolean not null default false,
  points_awarded integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint calendar_events_time_order_check
    check (start_time is null or end_time is null or end_time > start_time)
);

create index if not exists idx_calendar_events_user_date
  on public.calendar_events(user_id, event_date);

create index if not exists idx_calendar_events_user_kind
  on public.calendar_events(user_id, kind);

-- 4. Row Level Security para public.calendar_events
alter table public.calendar_events enable row level security;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'calendar_events'
      and policyname = 'calendar_events_own_all'
  ) then
    create policy "calendar_events_own_all"
      on public.calendar_events
      for all
      using (auth.uid() = user_id)
      with check (auth.uid() = user_id);
  end if;
end $$;

-- 5. Permissoes explicitas e recarga do schema no PostgREST
grant select, insert, update, delete on table public.calendar_events to authenticated, service_role;

notify pgrst, 'reload schema';
