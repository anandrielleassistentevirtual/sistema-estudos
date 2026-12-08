"use client";
import { forwardRef, Fragment, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { aoDesfazerSelecao, FONTS, fundoEscuro, HL_COLORS, ReaderHandle, ReaderProps, themeColors, TocItem } from "./types";
import { paginar } from "./paginar";
import { chamadasTxt, extrairNotas, prepararMd } from "./notas-do-livro";
import { aplicarLigacoes, ligarNotas } from "./notas-auto";
import { coresDoFoco, cssDoFoco, frasesHtml, rehypeFrases, temMouse } from "./foco-trecho";
import { MargemNota } from "./margem-nota";
import { marcarHtml, paginaDoTrecho, rehypeDestaques, textoVisivel } from "./destaques";
import { carregarMargens, chavesDasPaginas, levaMargem, type Margem } from "@/lib/margens";
import { chaveTermo, formasDosTermos, marcarTermos, prepararTermos, separarGlossario, termoDoHref } from "./glossario";

/** Leitor paginado para TXT e Markdown: páginas de ~320 palavras, quebrando em parágrafos. */
export const TextReader = forwardRef<ReaderHandle, ReaderProps>(function TextReader(props, ref) {
  const [text, setText] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const artigo = useRef<HTMLElement>(null);
  const cb = useRef(props);
  cb.current = props;

  useEffect(() => {
    void props.data.text().then(setText);
  }, [props.data]);

  // o glossário no fim do arquivo ("## Glossário…") não vira página: fica guardado para os balões dos termos
  const { texto: corpoDoTexto, verbetes } = useMemo(() => (props.format === "md" && text ? separarGlossario(text) : { texto: text, verbetes: new Map() }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [text]);
  const { pages, toc, versos } = useMemo(() => (corpoDoTexto === null ? { pages: [], toc: [] as TocItem[], versos: new Set<string>() } : paginar(corpoDoTexto, props.format === "md")),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [corpoDoTexto]);

  // as notas do próprio livro (rodapé/fim), para o balão das chamadas: as marcadas ([^1]) e as reconhecidas
  // sozinhas (chamada colada “perfeito1.”, “\*”, “(1)”, “²” + o texto da nota no pé da página ou numa seção de notas)
  const ligacoes = useMemo(() => ligarNotas(corpoDoTexto ?? ""), [corpoDoTexto]);
  // cada termo do glossário marcado todas as vezes que aparece (não só onde o arquivo pôs o link)
  const formas = useMemo(() => formasDosTermos(corpoDoTexto ?? "", verbetes), [corpoDoTexto, verbetes]);
  const notas = useMemo(() => new Map([...extrairNotas(corpoDoTexto ?? ""), ...ligacoes.notas]), [corpoDoTexto, ligacoes]);
  useEffect(() => {
    if (pages.length) cb.current.onToc?.(toc);
  }, [pages, toc]);

  // posição inicial
  useEffect(() => {
    if (!pages.length) return;
    const total = pages.reduce((a, p) => a + p.words, 0);
    cb.current.onWordCount(total);
    const m = props.startAt?.match(/^p:(\d+)$/);
    const start = m ? Math.min(pages.length - 1, Number(m[1])) : 0;
    setPage(start);
    report(start);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages]);

  function report(p: number) {
    const total = pages.reduce((a, x) => a + x.words, 0) || 1;
    const before = pages.slice(0, p + 1).reduce((a, x) => a + x.words, 0);
    cb.current.onView?.(pages[p]?.words ?? 0, p === pages.length - 1);
    const chapter = [...toc].reverse().find((t) => Number(t.location.slice(2)) <= p);
    cb.current.onLocation(`p:${p}`, before / total, `${chapter ? chapter.label + " · " : ""}Página ${p + 1} de ${pages.length}`);
    // até o começo do próximo capítulo (ou o fim do livro)
    const inicios = limitesDeCapitulo(toc);
    const proximo = inicios.filter((n) => n > p).sort((a, b) => a - b)[0] ?? pages.length;
    cb.current.onCapitulo?.(inicios.length ? Math.max(0, proximo - p - 1) : null);
  }

  function go(to: number) {
    if (to < 0 || to >= pages.length || to === page) return;
    cb.current.onTurn(pages[page].words, to === page + 1);
    setPage(to);
    report(to);
    cb.current.onNotaHover?.(null);
    cb.current.onNotaLivro?.(null);
    cb.current.onSelect(null);
    box.current?.scrollTo({ top: 0 });
  }

  useImperativeHandle(ref, () => ({
    goTo: (loc) => {
      const m = loc.match(/^p:(\d+)$/);
      if (m) go(Number(m[1]));
    },
    next: () => go(page + 1),
    prev: () => go(page - 1),
  }));

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input,textarea")) return;
      if (e.key === "ArrowRight") go(page + 1);
      if (e.key === "ArrowLeft") go(page - 1);
    };
    document.addEventListener("keyup", k);
    return () => document.removeEventListener("keyup", k);
  });

  // margem: escrever ao lado de cada parágrafo (livros e aulas em Markdown/TXT)
  // sempre aberta: anotar não pode custar nem um clique
  const comMargem = !!props.margem;
  const alvoMargem = props.margem?.book_id ?? props.margem?.note_id ?? "";
  const chaves = useMemo(() => chavesDasPaginas(pages.map((p) => p.text)), [pages]);
  const [margens, setMargens] = useState<Map<string, Margem> | null>(null);
  /** quantas notas de margem já existem (no livro ou na aula): o rótulo da margem conta, para dar vontade de continuar */
  const [nNotas, setNNotas] = useState(0);
  const contarNotas = (m: Map<string, Margem>) => [...m.values()].filter((x) => x.texto?.trim()).length;
  useEffect(() => {
    setMargens(null);
    if (!comMargem || !props.margem) return;
    let vivo = true;
    void carregarMargens(props.margem).then((m) => { if (vivo) { setMargens(m); setNNotas(contarNotas(m)); } }).catch(() => { if (vivo) setMargens(new Map()); });
    return () => { vivo = false; };
  }, [comMargem, alvoMargem]); // eslint-disable-line react-hooks/exhaustive-deps

  // foco no trecho: o modo que vale aqui (sem mouse → desligado)
  const [modoFoco, setModoFoco] = useState<"off" | "paragrafo" | "frase">("off");
  // (aqui a frase é feita com trechos e CSS comum: funciona em qualquer navegador)
  useEffect(() => { setModoFoco(temMouse() ? props.prefs.foco ?? "off" : "off"); }, [props.prefs.foco]);
  // foco na frase: enquanto há texto selecionado (para levar às anotações), tudo fica legível
  useEffect(() => {
    if (modoFoco !== "frase") return;
    const sel = () => {
      const a = artigo.current;
      const s = document.getSelection();
      if (a) a.dataset.selecao = s && !s.isCollapsed && a.contains(s.anchorNode) ? "1" : "";
    };
    document.addEventListener("selectionchange", sel);
    return () => document.removeEventListener("selectionchange", sel);
  }, [modoFoco]);

  // seleção desfeita (clique fora do trecho, toque, tecla): a barra de anotação some
  useEffect(() => aoDesfazerSelecao(document, () => cb.current.onSelect(null)), []);

  function onMouseUp() {
    const sel = window.getSelection();
    const quote = sel?.toString().trim();
    if (quote && box.current?.contains(sel!.anchorNode)) cb.current.onSelect({ location: `p:${page}`, quote });
    else cb.current.onSelect(null);
  }

  const t = themeColors(props.prefs.theme);
  const current = pages[page];
  // destaques desta página, juntos pelo trecho (o mesmo trecho destacado duas vezes vira uma marca com as duas notas)
  // em que página está cada destaque (a gravada, ou onde o trecho foi parar se a paginação mudou)
  const textosVisiveis = useMemo(() => pages.map((p) => textoVisivel(p.text)), [pages]);
  const paginaDe = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of props.annotations) {
      const gravada = Number(/^p:(\d+)$/.exec(a.location ?? "")?.[1] ?? NaN);
      const achada = textosVisiveis.length ? paginaDoTrecho(textosVisiveis, a.quote, gravada) : -1;
      m.set(a.id, achada >= 0 ? achada : gravada);
    }
    return m;
  }, [props.annotations, textosVisiveis]);
  // achou noutra página: avisa, para a página certa ficar gravada (o painel de destaques passa a levar ao lugar certo)
  const avisados = useRef(new Set<string>());
  useEffect(() => {
    for (const a of props.annotations) {
      const pg = paginaDe.get(a.id);
      if (pg === undefined || !Number.isFinite(pg) || `p:${pg}` === a.location || avisados.current.has(a.id)) continue;
      avisados.current.add(a.id);
      cb.current.onAnnotationMoved?.(a.id, `p:${pg}`);
    }
  }, [paginaDe, props.annotations]);
  const marks = useMemo(() => {
    const m = new Map<string, { ids: string[]; cor: string }>();
    for (const a of props.annotations.filter((x) => paginaDe.get(x.id) === page)) {
      const g = m.get(a.quote) ?? { ids: [], cor: HL_COLORS[a.color] ?? HL_COLORS.amarelo };
      g.ids.push(a.id);
      m.set(a.quote, g);
    }
    return [...m.entries()].map(([quote, g]) => ({ quote, ...g }));
  }, [props.annotations, paginaDe, page]);
  // o texto da página só é refeito quando a página ou os destaques mudam: qualquer outra atualização da tela
  // (a barra de anotação abrindo, o relógio…) reaproveita os mesmos parágrafos, sem apagar a seleção
  const componentesMd = useMemo(() => ({
    a: ({ href, children, node: _n, ...p }: React.ComponentProps<"a"> & { node?: unknown }) => (href?.startsWith("#nota-")
      ? <sup className="nota-ref" data-nota={decodeURIComponent(href.slice(6))} role="button" tabIndex={0}>{children}</sup>
      : href?.startsWith("#termo-")
        ? <span className="termo-ref" data-termo={termoDoHref(href) ?? ""} role="button" tabIndex={0}>{children}</span>
        : <a href={href} {...p}>{children}</a>),
  }), []);
  // as frases do foco primeiro; os destaques depois, dentro delas (a marca pode atravessar frases)
  const plugins = useMemo(() => [...(modoFoco === "frase" ? [rehypeFrases] : []), ...(marks.length ? [[rehypeDestaques, marks] as [typeof rehypeDestaques, typeof marks]] : [])], [modoFoco, marks]);
  const md = (texto: string) => (
    <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={plugins} components={componentesMd}>
      {marcarTermos(prepararTermos(prepararMd(aplicarLigacoes(texto, ligacoes)), verbetes), formas)}
    </ReactMarkdown>
  );
  // verso de Markdown: cada linha é lida sozinha (sem virar lista, título ou parágrafo)
  const componentesVerso = useMemo(() => ({ ...componentesMd, p: ({ children }: { children?: React.ReactNode }) => <>{children}</> }), [componentesMd]);
  const versoMd = (linha: string) => (
    <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={plugins} components={componentesVerso}>
      {linha.replace(/\\$/, "").replace(/^(\d+)([.)])(\s)/, "$1\\$2$3").replace(/^([-*+#])/, "\\$1")}
    </ReactMarkdown>
  );
  const poemaMd = (p: string, key: React.Key) =>
    poema(marcarTermos(prepararTermos(prepararMd(aplicarLigacoes(p, ligacoes)), verbetes), formas), key, true, versoMd);
  /** a página de Markdown: a prosa junta (listas e notas continuam inteiras) e cada estrofe à parte, verso a verso */
  const paginaMd = (texto: string) => {
    const ps = texto.split("\n\n");
    if (!ps.some((p) => versos.has(p))) return md(texto);
    const out: React.ReactNode[] = [];
    let prosa: string[] = [];
    const solta = () => { if (prosa.length) { out.push(<Fragment key={out.length}>{md(prosa.join("\n\n"))}</Fragment>); prosa = []; } };
    for (const p of ps) {
      if (versos.has(p)) { solta(); out.push(poemaMd(p, out.length)); } else prosa.push(p);
    }
    solta();
    return out;
  };
  const htmlTxt = (s: string) => chamadasTxt(marcarHtml((modoFoco === "frase" ? frasesHtml : (x: string) => x)(escape(s)), marks, escape));
  const txt = (p: string, i: number) => {
    if (versos.has(p)) return poema(aplicarLigacoes(p, ligacoes), i, false, (l) => <span dangerouslySetInnerHTML={{ __html: htmlTxt(l) }} />);
    const h = p.match(/^(#{1,3})\s+(.+?)\s*#*$/);
    if (h) {
      const Tag = (["h1", "h2", "h3"] as const)[h[1].length - 1];
      return <Tag key={i} style={{ textAlign: "left" }}>{h[2]}</Tag>;
    }
    return <p key={i} dangerouslySetInnerHTML={{ __html: htmlTxt(aplicarLigacoes(p, ligacoes)) }} />;
  };
  // o texto da página só é refeito quando a página ou os destaques mudam: qualquer outra atualização da tela
  // (a barra de anotação abrindo, o relógio…) reaproveita os mesmos parágrafos, sem apagar a seleção
  const corpo = useMemo(() => {
    if (!current) return <p className="opacity-60">Carregando…</p>;
    // com a margem: cada parágrafo numa linha — o texto e, ao lado, a célula para escrever
    if (comMargem) {
      if (!margens) return <p className="opacity-60">Abrindo a margem…</p>;
      const ks = chaves[page] ?? [];
      const naPagina = ks.filter((k) => k && margens.get(k)?.texto?.trim()).length;
      const onde = props.margem?.book_id ? "no livro" : "na aula";
      const cabeca = (
        <div className="margem-cabeca" aria-hidden>
          Margem
          {nNotas === 0
            ? <span>· escreva ao lado de qualquer parágrafo</span>
            : <><b>{naPagina}</b><span>nesta página · {nNotas} {onde}</span></>}
        </div>
      );
      return current.text.split("\n\n").map((p, i) => {
        const k = ks[i];
        return (
          <div key={`${i}:${k}`} className="margem-linha">
            <div className="margem-texto">{props.format === "md" ? (versos.has(p) ? poemaMd(p, i) : md(p)) : txt(p, i)}</div>
            <div className="margem-col" onMouseDown={(e) => {
              // clique na coluna fora da caixa de texto (bordas, folga): o cursor vai para o fim da nota
              const ta = (e.currentTarget as HTMLElement).querySelector("textarea");
              if (!ta || e.target === ta) return;
              e.preventDefault();
              ta.focus();
              ta.setSelectionRange(ta.value.length, ta.value.length);
            }}>
              {i === 0 && cabeca}
              {k && levaMargem(p) && <MargemNota alvo={props.margem!} chave={k} paragrafo={p} pagina={page} inicial={margens.get(k)?.texto ?? ""}
                aoMudar={(t) => {
                  const antes = !!margens.get(k)?.texto?.trim();
                  margens.set(k, { chave: k, trecho: "", pagina: page + 1, updated_at: "", ...margens.get(k), texto: t });
                  if (antes !== !!t.trim()) setNNotas(contarNotas(margens));
                }} />}
            </div>
          </div>
        );
      });
    }
    return props.format === "md" ? paginaMd(current.text) : current.text.split("\n\n").map(txt);
  }, [current, versos, marks, props.format, ligacoes, verbetes, formas, modoFoco, comMargem, margens, chaves, page, nNotas]); // eslint-disable-line react-hooks/exhaustive-deps
  const sobre = useRef("");
  /** o mouse sobre uma marca: as notas dela e das marcas por fora (trechos que se sobrepõem) */
  const notaSobre = useRef("");
  /** a chamada de uma nota do livro: o balão com o texto dela */
  function notaDoLivro(alvo: EventTarget | null, fixa = false) {
    const el = (alvo as Element | null)?.closest?.("[data-nota],[data-termo]") as HTMLElement | null;
    // termo do glossário: o verbete no balão
    if (el?.dataset.termo !== undefined) {
      const chave = "t:" + el.dataset.termo;
      if (!fixa && chave === notaSobre.current) return;
      notaSobre.current = chave;
      const r = el.getBoundingClientRect();
      return abrirVerbete(el.dataset.termo, { left: r.left, right: r.right, top: r.top, bottom: r.bottom }, fixa);
    }
    const id = el?.dataset.nota ?? "";
    if (!fixa && id === notaSobre.current) return;
    notaSobre.current = id;
    if (!el || !id) return cb.current.onNotaLivro?.(null);
    const r = el.getBoundingClientRect();
    cb.current.onNotaLivro?.({ rotulo: el.textContent?.replace(/[()]/g, "").trim() || id, texto: notas.get(id) ?? "(nota não encontrada no livro)", left: r.left, right: r.right, top: r.top, bottom: r.bottom, fixa });
  }
  function abrirVerbete(termo: string, onde: { left: number; right: number; top: number; bottom: number }, fixa: boolean) {
    const v = verbetes.get(chaveTermo(termo));
    if (!v) return cb.current.onNotaLivro?.(null);
    cb.current.onNotaLivro?.({
      rotulo: v.titulo, texto: v.corpo, verbete: { tipos: v.tipos }, ...onde, fixa,
      // um termo citado dentro do verbete abre no mesmo lugar, já fixo
      irPara: (outro) => { if (verbetes.has(chaveTermo(outro))) { notaSobre.current = "t:" + outro; abrirVerbete(outro, onde, true); } },
    });
  }
  function hover(e: React.MouseEvent) {
    notaDoLivro(e.target);
    const m = (e.target as Element).closest?.("mark[data-anns]") as HTMLElement | null;
    const ids: string[] = [];
    for (let x: HTMLElement | null = m; x; x = x.parentElement?.closest("mark[data-anns]") as HTMLElement | null) ids.push(...(x.dataset.anns ?? "").split(",").filter(Boolean));
    const chave = ids.join(",");
    if (chave === sobre.current) return;
    sobre.current = chave;
    if (!m) return cb.current.onNotaHover?.(null);
    const r = m.getBoundingClientRect();
    cb.current.onNotaHover?.({ ids: [...new Set(ids)], left: r.left, right: r.right, top: r.top, bottom: r.bottom });
  }

  return (
    <div ref={box} className="leitor leitor-folha w-full h-full overflow-y-auto" data-fundo={fundoEscuro(t.bg) ? "escuro" : "claro"} style={{ backgroundColor: t.bg, color: t.fg, "--l-bg": t.bg, "--l-fg": t.fg } as React.CSSProperties} onMouseUp={onMouseUp} onTouchEnd={onMouseUp}
      onMouseMove={hover} onMouseLeave={() => { sobre.current = ""; cb.current.onNotaHover?.(null); notaSobre.current = ""; cb.current.onNotaLivro?.(null); }}
      onScroll={() => { if (sobre.current) { sobre.current = ""; cb.current.onNotaHover?.(null); } if (notaSobre.current) { notaSobre.current = ""; cb.current.onNotaLivro?.(null); } }}
      onClick={(e) => { if ((e.target as Element).closest?.("[data-nota],[data-termo]")) { notaDoLivro(e.target, true); return; } const m = (e.target as Element).closest?.("mark[data-anns]") as HTMLElement | null; const id = m?.dataset.anns?.split(",")[0]; if (id && !window.getSelection()?.toString().trim()) cb.current.onAnnotationClick(id); }}>
      {modoFoco !== "off" && <style>{cssDoFoco(".reading-page", { fg: t.fg, bg: t.bg, ...coresDoFoco(t.bg, props.prefs.theme === "escuro") },
        comMargem
          ? ":scope > .margem-linha > .margem-texto > :not(ul):not(ol), :scope > .margem-linha > .margem-texto > :is(ul, ol) > li"
          : ":scope > :not(.leitor-nav):not(ul):not(ol), :scope > :is(ul, ol) > li")}</style>}
      <article ref={artigo} data-foco={modoFoco} data-margem={comMargem ? "1" : undefined}
        className={`reading-page prose-notes mx-auto px-6 pt-12 pb-28 ${comMargem ? "" : "max-w-[68ch]"}`} /* espaço no fim: Anterior/Próxima ficam acima do Menu e do cronômetro */
        style={{
          fontSize: `${props.prefs.sizePt}pt`,
          lineHeight: props.prefs.lineHeight,
          fontFamily: FONTS[props.prefs.font].css,
          textAlign: props.prefs.justify ? "justify" : "left",
          hyphens: "auto",
        }}
      >
        {corpo}
        {current && (
          <div className={`leitor-nav leitor-pag ${comMargem ? "max-w-[68ch] mx-auto" : ""}`}>
            <button onClick={() => go(page - 1)} disabled={page === 0}><ArrowLeft size={15} /> Anterior</button>
            <span>Página {page + 1} de {pages.length}</span>
            <button onClick={() => go(page + 1)} disabled={page >= pages.length - 1}>Próxima <ArrowRight size={15} /></button>
          </div>
        )}
      </article>
    </div>
  );
});

/**
 * Uma estrofe: cada verso na sua linha, com o recuo que o poeta deu (os espaços do começo) e os vãos de dentro
 * do verso (poesia moderna, concreta). Verso longo demais quebra com recuo pendente, como nos livros de poesia.
 */
function poema(p: string, key: React.Key, md: boolean, verso: (linha: string) => React.ReactNode) {
  let ls = p.split("\n");
  const citacao = md && ls.every((l) => /^\s*>/.test(l));
  if (citacao) ls = ls.map((l) => l.replace(/^\s*>[ \t]?/, ""));
  const corpo = ls.map((l, k) => {
    const recuo = /^[^\S\n]*/.exec(l)![0];
    const t = l.slice(recuo.length).replace(/\s+$/, "");
    if (!t) return <div key={k} className="poema-vao" aria-hidden />;
    const n = recuo.replace(/\t/g, "    ").length;
    return <div key={k} className="verso" style={n ? ({ "--recuo": n } as React.CSSProperties) : undefined}>{verso(t)}</div>;
  });
  return citacao
    ? <blockquote key={key}><div className="poema">{corpo}</div></blockquote>
    : <div key={key} className="poema">{corpo}</div>;
}

function escape(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Onde começa cada capítulo (página). "Capítulo" é o nível do sumário que divide o livro: com poucas partes
 * no nível 1 (título, "Parte 1"…) e capítulos no nível 2, são os do nível 2 (uma parte nova também fecha o capítulo);
 * senão, o nível 1. Subseções (###) não contam.
 */
export function limitesDeCapitulo(toc: TocItem[]): number[] {
  const n1 = toc.filter((t) => t.level === 1).length, n2 = toc.filter((t) => t.level === 2).length;
  const nivel = n2 > 0 && (n1 <= 3 || n2 >= n1 * 2) ? 2 : n1 > 0 ? 1 : Math.min(...toc.map((t) => t.level));
  return [...new Set(toc.filter((t) => t.level <= nivel).map((t) => Number(t.location.slice(2))).filter((n) => Number.isFinite(n)))].sort((a, b) => a - b);
}
