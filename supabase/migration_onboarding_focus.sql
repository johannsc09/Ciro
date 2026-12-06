-- Onboarding e módulos em foco na aba Agora e navegação adaptativa
alter table public.profiles
  add column if not exists onboarding_completed boolean not null default false,
  add column if not exists focus_modules text[] default null;

notify pgrst, 'reload schema';
