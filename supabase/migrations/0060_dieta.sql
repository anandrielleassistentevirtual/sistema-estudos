-- Saúde › Alimentação (dieta flexível): o balanço energético e os macros de cada dia.
--  - dieta_alimentos: os alimentos, com os valores POR 100 g (da Tabela TACO, do rótulo ou de uma receita).
--    Uma receita é um alimento com a lista de ingredientes crus (receita) e o peso da panela pronta (peso_pronto_g):
--    os valores por 100 g do prato pronto são calculados no app ao salvar.
--  - dieta_registros: o diário — quantos gramas de cada alimento, em que refeição, em que dia. Os valores saem do
--    alimento na hora de mostrar (corrigir um rótulo corrige o histórico); alimento usado não se apaga, se arquiva.
--  - dieta_pesos: o peso da manhã (em jejum, depois do banheiro), um por dia.
-- A meta (calorias e macros) fica no user_metadata, como as metas de passos e sono.

create table if not exists public.dieta_alimentos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  nome text not null check (length(trim(nome)) > 0),
  marca text,
  kcal numeric not null default 0 check (kcal >= 0 and kcal <= 900),
  proteina numeric not null default 0 check (proteina >= 0 and proteina <= 100),
  carbo numeric not null default 0 check (carbo >= 0 and carbo <= 100),
  gordura numeric not null default 0 check (gordura >= 0 and gordura <= 100),
  fibra numeric check (fibra >= 0 and fibra <= 100),
  medida text,                 -- medida caseira: "1 ovo", "1 fatia", "1 colher de sopa"
  medida_g numeric check (medida_g > 0),
  fonte text,                  -- "TACO", "Rótulo", "Receita"…
  processado boolean not null default false,   -- regra 80/20: industrializado / ultraprocessado
  receita jsonb,               -- [{ "alimento_id": uuid, "gramas": n }] — ingredientes crus
  peso_pronto_g numeric check (peso_pronto_g > 0),
  arquivado boolean not null default false,
  created_at timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (id, user_id)
);
create index if not exists dieta_alimentos_user_nome on public.dieta_alimentos (user_id, nome);

create table if not exists public.dieta_registros (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  dia date not null,
  refeicao smallint not null check (refeicao between 1 and 6),
  alimento_id uuid not null,
  gramas numeric not null check (gramas > 0 and gramas <= 5000),
  created_at timestamptz not null default now(),
  -- o alimento tem de ser do mesmo dono; usado no diário, não se apaga (arquiva)
  foreign key (alimento_id, user_id) references public.dieta_alimentos (id, user_id) on delete restrict
);
create index if not exists dieta_registros_user_dia on public.dieta_registros (user_id, dia);
create index if not exists dieta_registros_alimento on public.dieta_registros (alimento_id);

create table if not exists public.dieta_pesos (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  dia date not null,
  kg numeric not null check (kg > 20 and kg < 400),
  primary key (user_id, dia)
);

alter table public.dieta_alimentos enable row level security;
alter table public.dieta_registros enable row level security;
alter table public.dieta_pesos enable row level security;

drop policy if exists dono on public.dieta_alimentos;
create policy dono on public.dieta_alimentos for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists dono on public.dieta_registros;
create policy dono on public.dieta_registros for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists dono on public.dieta_pesos;
create policy dono on public.dieta_pesos for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.dieta_alimentos from anon;
revoke all on public.dieta_registros from anon;
revoke all on public.dieta_pesos from anon;
