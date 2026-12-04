-- Tonyboy - Migração: Aba Resoluções (Mapa estilo Freeform + Rotas com IA)
-- Execute este script no SQL Editor do seu projeto Supabase.

-- 1. Quadros livres de Resoluções (ex: "2027", "Carreira", "Projetos")
create table if not exists public.resolution_boards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists idx_resolution_boards_user on public.resolution_boards(user_id, created_at asc);

-- 2. Nós (Metas Principais e Sub-metas no mapa com posição x/y e tamanho width/height)
create table if not exists public.resolution_nodes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  board_id uuid not null references public.resolution_boards(id) on delete cascade,
  title text not null,
  notes text not null default '',
  kind text not null default 'main' check (kind in ('main', 'sub')),
  category text not null default 'Pessoal',
  color text not null default 'emerald',
  x numeric(10, 1) not null default 240,
  y numeric(10, 1) not null default 180,
  width numeric(10, 1) not null default 260,
  height numeric(10, 1) not null default 140,
  completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_resolution_nodes_board on public.resolution_nodes(user_id, board_id);

-- 3. Conexões / Setas entre Sub-metas e Metas (source -> target)
create table if not exists public.resolution_edges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  board_id uuid not null references public.resolution_boards(id) on delete cascade,
  source_node_id uuid not null references public.resolution_nodes(id) on delete cascade,
  target_node_id uuid not null references public.resolution_nodes(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (source_node_id, target_node_id)
);
create index if not exists idx_resolution_edges_board on public.resolution_edges(user_id, board_id);

-- RLS
alter table public.resolution_boards enable row level security;
alter table public.resolution_nodes enable row level security;
alter table public.resolution_edges enable row level security;

drop policy if exists "resolution_boards_own_all" on public.resolution_boards;
create policy "resolution_boards_own_all" on public.resolution_boards
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "resolution_nodes_own_all" on public.resolution_nodes;
create policy "resolution_nodes_own_all" on public.resolution_nodes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "resolution_edges_own_all" on public.resolution_edges;
create policy "resolution_edges_own_all" on public.resolution_edges
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Permissões GRANT
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
