-- Tonyboy - Schema Supabase (Postgres + Auth + Storage + RLS)
-- Execute este script no SQL Editor do seu projeto Supabase.

create extension if not exists "pgcrypto";

-- 1. Perfis de usuário (metas nutricionais e cota de voz)
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Você',
  daily_calorie_goal integer not null default 2100,
  daily_protein_goal integer not null default 140,
  daily_carbs_goal integer not null default 220,
  daily_fat_goal integer not null default 70,
  voice_minutes_limit integer not null default 60,
  voice_minutes_used numeric(10, 2) not null default 0,
  plan_tier text not null default 'basico' check (plan_tier in ('iniciante', 'basico', 'premium')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Mensagens da conversa única (texto, áudio, foto + cards de ações)
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null default '',
  media_type text not null default 'none' check (media_type in ('none', 'audio', 'image')),
  media_url text,
  tool_actions jsonb not null default '[]'::jsonb,
  interaction_id text,
  created_at timestamptz not null default now()
);
create index if not exists idx_messages_user_created on public.messages(user_id, created_at desc);

-- 3. Finanças: Lançamentos (Pessoal e Negócio)
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  scope text not null default 'personal' check (scope in ('personal', 'business')),
  type text not null check (type in ('income', 'expense')),
  amount numeric(12, 2) not null check (amount >= 0),
  category text not null default 'Outros',
  description text not null default '',
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists idx_transactions_user_occurred on public.transactions(user_id, occurred_at desc);

-- 4. Finanças: Metas de economia
create table if not exists public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  scope text not null default 'personal' check (scope in ('personal', 'business')),
  name text not null,
  target_amount numeric(12, 2) not null check (target_amount > 0),
  current_amount numeric(12, 2) not null default 0 check (current_amount >= 0),
  deadline date,
  created_at timestamptz not null default now()
);
create index if not exists idx_savings_goals_user on public.savings_goals(user_id);

-- 5. Finanças: Assinaturas recorrentes
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  scope text not null default 'personal' check (scope in ('personal', 'business')),
  name text not null,
  amount numeric(12, 2) not null check (amount >= 0),
  billing_cycle text not null default 'monthly' check (billing_cycle in ('monthly', 'yearly')),
  billing_day integer not null default 1 check (billing_day between 1 and 31),
  category text not null default 'Assinaturas',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists idx_subscriptions_user on public.subscriptions(user_id);

-- 6. Hábitos
create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  icon text not null default 'sparkles',
  color text not null default 'emerald',
  frequency text not null default 'daily' check (frequency in ('daily', 'weekly')),
  created_at timestamptz not null default now()
);
create index if not exists idx_habits_user on public.habits(user_id);

-- 7. Registros de hábitos (check-ins por data)
create table if not exists public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  habit_id uuid not null references public.habits(id) on delete cascade,
  completed_date date not null,
  created_at timestamptz not null default now(),
  unique (habit_id, completed_date)
);
create index if not exists idx_habit_logs_user_date on public.habit_logs(user_id, completed_date desc);

-- 8. Tarefas (Lista, Kanban e Calendário)
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text not null default '',
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  due_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_tasks_user_status on public.tasks(user_id, status);

-- 9. Lembretes únicos ou recorrentes
create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  remind_at timestamptz not null,
  recurrence text not null default 'once' check (recurrence in ('once', 'daily', 'weekly', 'monthly')),
  completed boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_reminders_user_remind on public.reminders(user_id, remind_at);

-- 10. Dieta e nutrição (refeições + estimativa de macros por foto/texto)
create table if not exists public.meals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  meal_type text not null default 'lunch' check (meal_type in ('breakfast', 'lunch', 'dinner', 'snack')),
  calories integer not null default 0,
  protein_g numeric(8, 1) not null default 0,
  carbs_g numeric(8, 1) not null default 0,
  fat_g numeric(8, 1) not null default 0,
  items jsonb not null default '[]'::jsonb,
  image_url text,
  eaten_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists idx_meals_user_eaten on public.meals(user_id, eaten_at desc);

-- 11. Diário e anotações rápidas
create table if not exists public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default '',
  content text not null,
  mood text not null default 'neutro',
  tags text[] not null default '{}',
  entry_type text not null default 'note' check (entry_type in ('journal', 'note')),
  created_at timestamptz not null default now()
);
create index if not exists idx_journal_user_created on public.journal_entries(user_id, created_at desc);

-- 12. Resumos semanais automáticos aos domingos
create table if not exists public.weekly_summaries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  week_start date not null,
  week_end date not null,
  summary_markdown text not null,
  metrics jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_weekly_summaries_user_week on public.weekly_summaries(user_id, week_end desc);

-- Habilitar Row Level Security (RLS) em todas as tabelas
alter table public.profiles enable row level security;
alter table public.messages enable row level security;
alter table public.transactions enable row level security;
alter table public.savings_goals enable row level security;
alter table public.subscriptions enable row level security;
alter table public.habits enable row level security;
alter table public.habit_logs enable row level security;
alter table public.tasks enable row level security;
alter table public.reminders enable row level security;
alter table public.meals enable row level security;
alter table public.journal_entries enable row level security;
alter table public.weekly_summaries enable row level security;

-- Políticas RLS: cada usuário acessa apenas seus próprios registros
create policy "profiles_own_all" on public.profiles for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "messages_own_all" on public.messages for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "transactions_own_all" on public.transactions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "savings_goals_own_all" on public.savings_goals for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "subscriptions_own_all" on public.subscriptions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "habits_own_all" on public.habits for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "habit_logs_own_all" on public.habit_logs for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "tasks_own_all" on public.tasks for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "reminders_own_all" on public.reminders for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "meals_own_all" on public.meals for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "journal_entries_own_all" on public.journal_entries for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "weekly_summaries_own_all" on public.weekly_summaries for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Trigger para criar perfil padrão ao cadastrar usuário no Supabase Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (user_id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1), 'Você'))
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Bucket de mídia (fotos de refeições e áudios)
insert into storage.buckets (id, name, public)
values ('tonyboy-media', 'tonyboy-media', false)
on conflict (id) do nothing;

create policy "tonyboy_media_select" on storage.objects
  for select using (bucket_id = 'tonyboy-media' and auth.uid()::text = (storage.foldername(name))[1]);

create policy "tonyboy_media_insert" on storage.objects
  for insert with check (bucket_id = 'tonyboy-media' and auth.uid()::text = (storage.foldername(name))[1]);

create policy "tonyboy_media_delete" on storage.objects
  for delete using (bucket_id = 'tonyboy-media' and auth.uid()::text = (storage.foldername(name))[1]);
