-- Ciro App: Hábitos v2 (metas quantitativas, unidades, frequências avançadas, folga justificada e exibição na aba Agora)

-- 1. Novas colunas em public.habits (aditivas e compatíveis com registros existentes)
alter table public.habits
  add column if not exists frequency_type text not null default 'daily',
  add column if not exists frequency_days integer[] not null default array[1, 2, 3, 4, 5],
  add column if not exists weekly_target integer not null default 3,
  add column if not exists goal_type text not null default 'check',
  add column if not exists target_value numeric(12, 2) not null default 1,
  add column if not exists step_value numeric(12, 2) not null default 1,
  add column if not exists unit text not null default '',
  add column if not exists show_on_now boolean not null default true;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'habits_frequency_type_check') then
    alter table public.habits
      add constraint habits_frequency_type_check
      check (frequency_type in ('daily', 'days', 'weekly'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'habits_weekly_target_check') then
    alter table public.habits
      add constraint habits_weekly_target_check
      check (weekly_target between 1 and 6);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'habits_goal_type_check') then
    alter table public.habits
      add constraint habits_goal_type_check
      check (goal_type in ('check', 'quant'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'habits_target_value_check') then
    alter table public.habits
      add constraint habits_target_value_check
      check (target_value > 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'habits_step_value_check') then
    alter table public.habits
      add constraint habits_step_value_check
      check (step_value > 0);
  end if;
end $$;

update public.habits
  set frequency_type = 'weekly'
  where frequency = 'weekly' and frequency_type = 'daily';

-- 2. Novas colunas em public.habit_logs (progresso quantitativo e folga justificada)
alter table public.habit_logs
  add column if not exists progress_value numeric(12, 2) not null default 1,
  add column if not exists status text not null default 'done';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'habit_logs_progress_value_check') then
    alter table public.habit_logs
      add constraint habit_logs_progress_value_check
      check (progress_value >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'habit_logs_status_check') then
    alter table public.habit_logs
      add constraint habit_logs_status_check
      check (status in ('done', 'partial', 'excused'));
  end if;
end $$;

grant select, insert, update, delete on table public.habits to authenticated, service_role;
grant select, insert, update, delete on table public.habit_logs to authenticated, service_role;

notify pgrst, 'reload schema';
