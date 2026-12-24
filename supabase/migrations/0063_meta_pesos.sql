-- Meta de contagem que conta sozinha os dias com peso anotado (Saúde → Alimentação): medida = 'pesos'.
alter table temporada_metas drop constraint if exists temporada_metas_medida_check;
alter table temporada_metas add constraint temporada_metas_medida_check
  check (medida = any (array['total', 'criados', 'revisoes', 'pesos']));
