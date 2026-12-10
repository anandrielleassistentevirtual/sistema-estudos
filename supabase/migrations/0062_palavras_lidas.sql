-- Meta "Palavras lidas" (livros + aulas + artigos: tudo o que se lê no sistema) e a opção da season de contar
-- Leitura e Estudos juntos no plano (um plano só de palavras lidas por dia, a nota da semana e o "Hoje" somados).
alter table public.temporadas add column if not exists leitura_junta boolean not null default false;
alter table public.temporada_metas drop constraint if exists temporada_metas_tipo_check;
alter table public.temporada_metas add constraint temporada_metas_tipo_check
  check (tipo = any (array['livros', 'aulas', 'curso', 'palavras', 'horas', 'anki', 'contagem', 'lidas']));
