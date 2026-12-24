-- Oração › Novena: o progresso de uma novena (hoje, a de Nossa Senhora Desatadora dos Nós).
--  - dias: a data em que cada dia da novena foi rezado, em ordem (o 1º elemento é o 1º dia).
--  - intencao: a graça pedida (opcional, só do usuário).
--  - concluida_em: quando o 9º dia foi rezado. Uma novena nova começa outra linha.
create table if not exists public.novenas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  tipo text not null default 'desatadora',
  intencao text,
  dias date[] not null default '{}' check (cardinality(dias) <= 9),
  concluida_em timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists novenas_user on public.novenas (user_id, created_at desc);

alter table public.novenas enable row level security;
drop policy if exists dono on public.novenas;
create policy dono on public.novenas for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.novenas from anon;
