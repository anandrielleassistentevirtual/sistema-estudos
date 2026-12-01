-- Margem: notas escritas ao lado de cada parágrafo (síntese, comentário, pergunta), nos livros e nas aulas.
-- `chave` identifica o parágrafo pelo próprio texto (hash + ocorrência): a nota continua presa a ele mesmo que a
-- paginação mude. `trecho` guarda o começo do parágrafo, para mostrar a nota fora do leitor.
create table if not exists public.margens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  book_id uuid references public.books on delete cascade,
  note_id uuid references public.notes on delete cascade,
  alvo uuid generated always as (coalesce(book_id, note_id)) stored,
  chave text not null,
  trecho text not null default '',
  texto text not null default '',
  pagina int,
  updated_at timestamptz not null default now(),
  constraint margens_um_alvo check ((book_id is null) <> (note_id is null))
);
create unique index if not exists margens_alvo_chave on public.margens (alvo, chave);
create index if not exists margens_user on public.margens (user_id);
alter table public.margens enable row level security;
drop policy if exists dono on public.margens;
create policy dono on public.margens for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
