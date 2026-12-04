-- Leitura de livros de idioma (books.idioma) conta só nos indicadores de Idiomas, nunca nos gerais.
-- `idioma_livro` = o idioma do livro da sessão (nulo = livro comum ou sessão sem livro); mantido por gatilhos:
-- ao gravar a sessão e quando um livro muda de biblioteca.
alter table public.reading_sessions add column if not exists idioma_livro text;
alter table public.study_sessions add column if not exists idioma_livro text;

create or replace function public.sessao_idioma_livro() returns trigger
language plpgsql set search_path to '' as $$
begin
  new.idioma_livro := case when new.book_id is null then null
    else (select b.idioma from public.books b where b.id = new.book_id) end;
  return new;
end $$;

drop trigger if exists reading_sessions_idioma_livro on public.reading_sessions;
create trigger reading_sessions_idioma_livro before insert or update of book_id on public.reading_sessions
  for each row execute function public.sessao_idioma_livro();
drop trigger if exists study_sessions_idioma_livro on public.study_sessions;
create trigger study_sessions_idioma_livro before insert or update of book_id on public.study_sessions
  for each row execute function public.sessao_idioma_livro();

create or replace function public.livro_idioma_propagar() returns trigger
language plpgsql set search_path to '' as $$
begin
  update public.reading_sessions set idioma_livro = new.idioma where book_id = new.id and idioma_livro is distinct from new.idioma;
  update public.study_sessions set idioma_livro = new.idioma where book_id = new.id and idioma_livro is distinct from new.idioma;
  return null;
end $$;
drop trigger if exists books_idioma_propagar on public.books;
create trigger books_idioma_propagar after update of idioma on public.books
  for each row when (old.idioma is distinct from new.idioma) execute function public.livro_idioma_propagar();

update public.reading_sessions r set idioma_livro = b.idioma from public.books b where b.id = r.book_id and b.idioma is not null;
update public.study_sessions s set idioma_livro = b.idioma from public.books b where b.id = s.book_id and b.idioma is not null;

create index if not exists reading_sessions_idioma_livro on public.reading_sessions (user_id, idioma_livro) where idioma_livro is not null;
create index if not exists study_sessions_idioma_livro on public.study_sessions (user_id, idioma_livro) where idioma_livro is not null;

-- indicadores gerais: sem a leitura de idiomas
create or replace function public.estatisticas_por_dia(desde date)
returns table(dia date, estudo bigint, leitura bigint, leitura_total bigint, palavras bigint, anki bigint, escritas bigint)
language sql stable set search_path to ''
as $function$
  with
  decks as (select unnest(anki_baralhos) as b from public.languages),
  ankiweb as (select exists (select 1 from public.anki_conta) as ligado),
  s as (
    select day as dia, seconds::bigint as estudo, 0::bigint as leitura, 0::bigint as leitura_total, 0::bigint as palavras, 0::bigint as anki, 0::bigint as escritas
      from public.study_sessions
     where day >= desde and idioma_livro is null and not (label like 'Anki ·%' and (select ligado from ankiweb))
    union all
    select day, 0, case when during_timer then 0 else seconds end, seconds, words, 0, 0
      from public.reading_sessions where day >= desde and idioma_livro is null
    union all
    select day, segundos, 0, 0, 0, reviews, 0
      from public.anki_baralho_dia where day >= desde and baralho in (select b from decks)
    union all
    select dia, 0, 0, 0, 0, 0, greatest(0, palavras) from public.escrita_sessoes where dia >= desde
  )
  select dia, sum(estudo), sum(leitura), sum(leitura_total), sum(palavras), sum(anki), sum(escritas)
  from s group by dia order by dia
$function$;
