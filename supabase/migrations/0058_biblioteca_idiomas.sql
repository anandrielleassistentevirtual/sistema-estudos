-- Biblioteca de cada idioma (em Idiomas): os livros lidos para aprender a língua e minerar palavras, e as mesas
-- (a fila de leitura) desse idioma. `idioma` = o nome do idioma (como em languages.name); nulo = Biblioteca principal.
alter table public.books add column if not exists idioma text;
alter table public.objetivos add column if not exists idioma text;
create index if not exists books_idioma on public.books (user_id, idioma);
create index if not exists objetivos_idioma on public.objetivos (user_id, idioma);
