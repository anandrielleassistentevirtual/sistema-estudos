-- Fichário: as notas atômicas viram cartões.
--   numero: a posição do cartão na caixa, à moda de Luhmann/Greene (1, 1a, 1b, 1a1…): um cartão que continua
--           outro leva o número dele com uma letra (ou um algarismo) a mais.
--   tinta:  a cor da "caneta" com que o cartão foi escrito (sem significado, como as tintas do Greene).
alter table public.notes add column if not exists numero text;
alter table public.notes add column if not exists tinta text;

-- Margem: uma nota de margem também é uma marca do livro, que se processa (vira cartão ou fica de lado).
alter table public.margens add column if not exists processada boolean not null default false;
