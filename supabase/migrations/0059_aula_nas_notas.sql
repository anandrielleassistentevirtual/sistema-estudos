-- As aulas (transcrições dos Estudos) entram no mesmo sistema de notas dos livros: as marcas (notas literárias)
-- e os cartões do Fichário podem vir de uma aula, como vêm de um livro (book_id).
alter table public.notes add column if not exists aula_id uuid references public.notes on delete set null;
create index if not exists notes_aula on public.notes (aula_id) where aula_id is not null;
