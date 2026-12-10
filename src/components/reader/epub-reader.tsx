"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { countWords } from "@/lib/text";
import { repararCapitulo } from "./epub-reparo";
import { aoVerMouse, coresDoFoco, cssDoFoco, ligarFocoFrase, modoEfetivo, temMouse } from "./foco-trecho";
import { aoDesfazerSelecao, FONTS, fundoEscuro, HL_COLORS, ReaderHandle, ReaderProps, THEMES, semVariaveis, themeColors } from "./types";

type Pos = { index: number; page: number; total: number };

export const EpubReader = forwardRef<ReaderHandle, ReaderProps>(function EpubReader(props, ref) {
  const el = useRef<HTMLDivElement>(null);
  const rendition = useRef<any>(null);
  const book = useRef<any>(null);
  const sectionWords = useRef<number[] | null>(null);
  const pos = useRef<Pos | null>(null);
  const drawn = useRef<Set<string>>(new Set());
  /** o fundo em que os destaques foram desenhados (claro ou escuro): mudou o tema, redesenha */
  const drawnEscuro = useRef<boolean | null>(null);
  /** capítulos abertos (iframes) e o desligar do realce da frase em cada um */
  const docsFoco = useRef<Map<Document, (() => void) | null>>(new Map());
  const cb = useRef(props);
  cb.current = props;

  useImperativeHandle(ref, () => ({
    goTo: (loc) => rendition.current?.display(loc),
    next: () => rendition.current?.next(),
    prev: () => rendition.current?.prev(),
  }));

  useEffect(() => {
    let cancelled = false;
    let r: any;
    let b: any;
    (async () => {
      const ePub = (await import("epubjs")).default;
      const dados = await props.data.arrayBuffer();
      // desmontado enquanto carregava (ou outro livro chegou): não monta um segundo leitor por baixo do primeiro
      if (cancelled) return;
      drawn.current.clear();
      drawnEscuro.current = null;
      b = ePub(dados);
      book.current = b;
      r = b.renderTo(el.current!, { width: "100%", height: "100%", spread: "none", flow: "paginated", allowScriptedContent: false });
      rendition.current = r;
      // livro convertido de PDF (uma linha por parágrafo): junta as linhas antes de montar as páginas
      r.hooks.content.register((contents: any) => { try { repararCapitulo(contents.document); } catch {} });
      // notas do próprio livro: passar o mouse (ou tocar) numa chamada mostra o texto da nota, sem sair da página
      const cacheNotas = new Map<string, string>();
      const ehChamada = (a: HTMLAnchorElement) => {
        const href = a.getAttribute("href") ?? "";
        if (!href.includes("#")) return false;
        const tipo = `${a.getAttribute("epub:type") ?? ""} ${a.getAttributeNS?.("http://www.idpf.org/2007/ops", "type") ?? ""} ${a.getAttribute("role") ?? ""}`;
        if (/noteref/.test(tipo)) return true;
        const t = (a.textContent ?? "").trim();
        return t.length <= 6 && (!!a.closest("sup") || /^[\[(]?[\d*†‡]{1,4}[\])]?$/.test(t));
      };
      const resolver = (base: string, rel: string) => {
        const partes = base.split("/").slice(0, -1);
        for (const p of rel.split("/")) { if (p === "..") partes.pop(); else if (p && p !== ".") partes.push(p); }
        return partes.join("/");
      };
      async function textoDaNota(contents: any, href: string): Promise<string> {
        const [arq, id0] = href.split("#");
        const id = decodeURIComponent(id0 ?? "");
        const chave = `${arq}#${id}`;
        if (cacheNotas.has(chave)) return cacheNotas.get(chave)!;
        let raiz: Document | Element | null = null;
        if (!arq) raiz = contents.document;
        else {
          const base = b.spine.get(contents.sectionIndex)?.href ?? "";
          const sec = b.spine.get(resolver(base, arq)) ?? b.spine.get(arq);
          if (sec) raiz = await sec.load(b.load.bind(b));
        }
        let el: Element | null = null;
        try { el = raiz?.querySelector(`[id="${id.replace(/"/g, '\\"')}"]`) ?? null; } catch { el = null; }
        // a âncora da nota costuma ser o número (ou um link de volta): o texto é o do bloco em volta
        const bloco = el && (el.textContent ?? "").trim().length < 12 ? el.closest("p,li,aside,div,section,dd") ?? el : el;
        const texto = (bloco?.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 1200);
        cacheNotas.set(chave, texto);
        return texto;
      }
      r.hooks.content.register((contents: any) => {
        try {
          const doc: Document = contents.document;
          let atual: HTMLAnchorElement | null = null;
          const mostrar = async (a: HTMLAnchorElement, fixa: boolean) => {
            atual = a;
            const texto = await textoDaNota(contents, a.getAttribute("href") ?? "");
            if (atual !== a) return;
            const q = a.getBoundingClientRect();
            const f = (doc.defaultView?.frameElement as HTMLElement | null)?.getBoundingClientRect();
            const dx = f?.left ?? 0, dy = f?.top ?? 0;
            cb.current.onNotaLivro?.({ rotulo: (a.textContent ?? "").trim(), texto: texto || "(nota não encontrada)", left: q.left + dx, right: q.right + dx, top: q.top + dy, bottom: q.bottom + dy, fixa });
          };
          doc.addEventListener("mouseover", (e) => {
            const a = (e.target as Element)?.closest?.("a[href]") as HTMLAnchorElement | null;
            if (a && ehChamada(a)) { if (a !== atual) void mostrar(a, false); }
            else if (atual) { atual = null; cb.current.onNotaLivro?.(null); }
          });
          doc.addEventListener("click", (e) => {
            const a = (e.target as Element)?.closest?.("a[href]") as HTMLAnchorElement | null;
            if (!a || !ehChamada(a)) return;
            // o clique na chamada abre o balão em vez de ir para a página das notas
            e.preventDefault(); e.stopPropagation();
            void mostrar(a, true);
          }, true);
        } catch {}
      });
      // passar o mouse sobre um destaque: o balão com as notas (todas as que se sobrepõem ali)
      r.hooks.content.register((contents: any) => {
        try {
          const doc: Document = contents.document;
          let quadro = 0, chave = "";
          const sair = () => { if (chave) { chave = ""; cb.current.onNotaHover?.(null); } };
          const mover = (e: MouseEvent) => {
            if (quadro) return;
            quadro = requestAnimationFrame(() => {
              quadro = 0;
              const ids: string[] = [];
              let caixa: DOMRect | null = null;
              for (const a of cb.current.annotations) {
                let range: Range | null = null;
                try { range = contents.range(a.location); } catch { range = null; }
                if (!range) continue;
                for (const q of Array.from(range.getClientRects())) {
                  if (e.clientX >= q.left && e.clientX <= q.right && e.clientY >= q.top - 1 && e.clientY <= q.bottom + 1) { ids.push(a.id); caixa = caixa ?? q; break; }
                }
              }
              const k = ids.join(",");
              if (k === chave) return;
              chave = k;
              if (!ids.length || !caixa) return cb.current.onNotaHover?.(null);
              const f = (doc.defaultView?.frameElement as HTMLElement | null)?.getBoundingClientRect();
              const dx = f?.left ?? 0, dy = f?.top ?? 0;
              cb.current.onNotaHover?.({ ids, left: caixa.left + dx, right: caixa.right + dx, top: caixa.top + dy, bottom: caixa.bottom + dy });
            });
          };
          doc.addEventListener("mousemove", mover);
          doc.addEventListener("mouseleave", sair);
          contents.on?.("destroy", () => { doc.removeEventListener("mousemove", mover); doc.removeEventListener("mouseleave", sair); sair(); });
        } catch {}
      });
      // foco no trecho: cada capítulo (iframe) recebe o estilo e, no modo frase, o realce da frase sob o mouse
      r.hooks.content.register((contents: any) => {
        try {
          const doc: Document = contents.document;
          docsFoco.current.set(doc, null);
          aplicarFoco(doc);
          // o navegador não disse que há mouse: o primeiro movimento dele no capítulo liga o foco
          const semMouse = temMouse() ? null : aoVerMouse(refazerFoco, doc);
          contents.on?.("destroy", () => { semMouse?.(); docsFoco.current.get(doc)?.(); docsFoco.current.delete(doc); });
        } catch {}
      });
      // cada capítulo é um iframe: desfazer a seleção lá dentro também fecha a barra de anotação
      r.hooks.content.register((contents: any) => {
        try {
          const desliga = aoDesfazerSelecao(contents.document, () => cb.current.onSelect(null));
          contents.on?.("destroy", desliga);
        } catch {}
      });
      for (const [k, t] of Object.entries(THEMES)) {
        r.themes.register(k, {
          body: { background: `${t.bg} !important`, color: `${t.fg} !important` },
          "p, li, blockquote, span, div": { color: `${t.fg} !important` },
          a: { color: "inherit !important", "text-decoration": "underline" },
          // a seleção em azul, visível no claro, no sépia e no escuro
          "::selection": { background: `${fundoEscuro(t.bg) ? "rgba(88,150,255,0.45)" : "rgba(40,110,235,0.28)"} !important`, color: "inherit" },
        });
      }
      applyPrefs();
      await b.ready;
      if (cancelled) return;

      r.on("relocated", (loc: any) => {
        const next: Pos = { index: loc.start.index, page: loc.start.displayed.page, total: loc.start.displayed.total };
        const prev = pos.current;
        if (prev) {
          const forward = next.index > prev.index || (next.index === prev.index && next.page > prev.page);
          cb.current.onTurn(pageWords(prev), forward);
        }
        pos.current = next;
        cb.current.onView?.(pageWords(next), !!loc.atEnd);
        const label = b.navigation?.get?.(loc.start.href)?.label?.trim?.() ?? "";
        cb.current.onLocation(loc.start.cfi, progressOf(next), label);
        cb.current.onSecao?.(loc.start.index);
        cb.current.onNotaHover?.(null);
        cb.current.onNotaLivro?.(null);
        // páginas que faltam neste capítulo (a seção do EPUB na tela)
        const d = loc.start.displayed;
        cb.current.onCapitulo?.(d && d.total > 0 ? Math.max(0, d.total - d.page) : null);
      });
      r.on("selected", async (cfiRange: string) => {
        const range = await Promise.resolve(b.getRange(cfiRange));
        const quote = range?.toString().trim();
        if (quote) cb.current.onSelect({ location: cfiRange, quote });
      });
      r.on("click", () => cb.current.onSelect(null));
      r.on("keyup", onKey);

      try {
        const nav = await b.loaded.navigation;
        await b.loaded.spine;
        // em que capítulo (ordem de leitura) cai cada item do sumário: serve para marcar "onde você está"
        const ordemDe = (href: string) => {
          try { const s = b.spine.get(href) ?? b.spine.get(String(href).split("#")[0]); return typeof s?.index === "number" ? s.index : undefined; } catch { return undefined; }
        };
        const flat: { label: string; location: string; level: number; ordem?: number }[] = [];
        const walk = (items: any[], level: number) => {
          for (const it of items ?? []) {
            flat.push({ label: String(it.label ?? "").trim(), location: it.href, level, ordem: ordemDe(it.href) });
            if (it.subitems?.length) walk(it.subitems, Math.min(3, level + 1));
          }
        };
        walk(nav?.toc ?? [], 1);
        cb.current.onToc?.(flat.filter((x) => x.label && x.location));
      } catch {}
      await r.display(props.startAt || undefined);
      drawAnnotations();
      void countSections();
    })();

    async function countSections() {
      const items: any[] = (b.spine as any).spineItems ?? [];
      const out: number[] = [];
      for (const it of items) {
        try {
          const doc = await it.load(b.load.bind(b));
          out.push(countWords(doc?.textContent ?? ""));
          it.unload();
        } catch {
          out.push(0);
        }
        if (cancelled) return;
      }
      sectionWords.current = out;
      cb.current.onWordCount(out.reduce((a, x) => a + x, 0));
      if (pos.current) cb.current.onLocation(r.currentLocation()?.start?.cfi ?? "", progressOf(pos.current), "");
    }

    return () => {
      cancelled = true;
      try { r?.destroy(); b?.destroy(); } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.data]);

  function onKey(e: KeyboardEvent) {
    if (e.key === "ArrowRight") rendition.current?.next();
    if (e.key === "ArrowLeft") rendition.current?.prev();
  }
  useEffect(() => {
    document.addEventListener("keyup", onKey);
    return () => document.removeEventListener("keyup", onKey);
  }, []);

  function pageWords(p: Pos): number {
    const sw = sectionWords.current;
    if (!sw) return 0;
    return Math.round((sw[p.index] ?? 0) / Math.max(1, p.total));
  }
  function progressOf(p: Pos): number {
    const sw = sectionWords.current;
    if (!sw) return 0;
    const total = sw.reduce((a, x) => a + x, 0) || 1;
    const before = sw.slice(0, p.index).reduce((a, x) => a + x, 0);
    return Math.min(1, (before + (sw[p.index] ?? 0) * (p.page / Math.max(1, p.total))) / total);
  }

  function applyPrefs() {
    const r = rendition.current;
    if (!r) return;
    const p = cb.current.prefs;
    r.themes.select(p.theme);
    r.themes.fontSize(`${p.sizePt}pt`);
    r.themes.default({
      // margens do próprio livro fora: quem define a coluna é o leitor (centralizada, como no Markdown)
      body: { margin: "0 !important" },
      p: { orphans: "2", widows: "2" },
      "body, p, div, li, blockquote, span, td": {
        "font-family": `${semVariaveis(FONTS[p.font].css)} !important`,
        "line-height": `${p.lineHeight} !important`,
      },
      "p, div, li, blockquote": {
        "text-align": `${p.justify ? "justify" : "left"} !important`,
        hyphens: "auto",
      },
      // ilustrações: cabem inteiras na página, centralizadas, sem cortar nem esticar
      "img, svg, image, video": {
        "max-width": "100% !important",
        "max-height": "92vh !important",
        height: "auto !important",
        "object-fit": "contain",
        "break-inside": "avoid",
      },
      // título, subtítulo e separador não ficam soltos no fim da página: seguem com o texto seguinte
      "h1, h2, h3, h4, h5, h6, hr": { "break-after": "avoid !important", "page-break-after": "avoid !important", "break-inside": "avoid !important" },
      // subtítulo: parágrafo que é só itálico ou só negrito, como "(1912–1982)"
      "p:has(> em:only-child), p:has(> i:only-child), p:has(> strong:only-child), p:has(> b:only-child)": { "break-after": "avoid !important" },
      img: { display: "block", margin: "1em auto !important" },
      "figure, .figure": { margin: "1.2em auto !important", "text-align": "center !important", "break-inside": "avoid" },
      "figcaption, .caption": { "font-size": "0.85em !important", opacity: "0.75", "text-align": "center !important", "text-indent": "0 !important" },
    });
  }
  /** o foco no trecho num capítulo: o estilo (cores do tema) e o modo; no modo frase, liga o realce da frase */
  function aplicarFoco(doc: Document) {
    const p = cb.current.prefs;
    const modo = temMouse() ? modoEfetivo(p.foco, doc.defaultView) : "off";
    const t = themeColors(p.theme);
    let st = doc.getElementById("foco-trecho") as HTMLStyleElement | null;
    if (!st) { st = doc.createElement("style"); st.id = "foco-trecho"; doc.head?.appendChild(st); }
    st.textContent = modo === "off" ? "" : cssDoFoco("body", { fg: t.fg, ...coresDoFoco(t.bg, p.theme === "escuro") }, "p, li, h1, h2, h3, h4, h5, h6, figure, pre, dd, dt", true);
    if (doc.body) doc.body.dataset.foco = modo;
    docsFoco.current.get(doc)?.();
    docsFoco.current.set(doc, modo === "frase" ? ligarFocoFrase(doc, () => doc.body, coresDoFoco(t.bg, p.theme === "escuro")) : null);
  }
  /** o foco de novo em todos os capítulos abertos (mudou a preferência ou apareceu o mouse) */
  function refazerFoco() {
    for (const d of docsFoco.current.keys()) { try { aplicarFoco(d); } catch {} }
  }
  useEffect(() => (temMouse() ? undefined : aoVerMouse(refazerFoco)), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    applyPrefs();
    drawAnnotations();
    refazerFoco();
    // a coluna muda de largura com o zoom: o leitor refaz as páginas
    try { rendition.current?.resize?.(); } catch {}
  }, [props.prefs]); // eslint-disable-line react-hooks/exhaustive-deps

  function drawAnnotations() {
    const r = rendition.current;
    if (!r) return;
    // fundo escuro: "multiplicar" apagaria a cor contra o fundo; lá a cor clareia (screen) e fica mais forte
    const escuro = fundoEscuro(themeColors(cb.current.prefs.theme).bg);
    if (drawnEscuro.current !== null && drawnEscuro.current !== escuro) {
      const todas = (r.annotations as any)._annotations ?? {};
      for (const x of Object.values(todas) as any[]) { try { r.annotations.remove(x.cfiRange, "highlight"); } catch {} }
      drawn.current.clear();
    }
    drawnEscuro.current = escuro;
    const ids = new Set(cb.current.annotations.map((a) => a.id));
    for (const a of cb.current.annotations) {
      if (drawn.current.has(a.id)) continue;
      try {
        r.annotations.highlight(a.location, { id: a.id }, () => cb.current.onAnnotationClick(a.id), "hl", {
          fill: HL_COLORS[a.color] ?? HL_COLORS.amarelo,
          "fill-opacity": escuro ? "0.42" : "0.3",
          "mix-blend-mode": escuro ? "screen" : "multiply",
        });
        drawn.current.add(a.id);
      } catch {}
    }
    for (const id of [...drawn.current]) {
      if (!ids.has(id)) {
        const old = (r.annotations as any)._annotations;
        const entry = old && Object.values(old).find((x: any) => x.data?.id === id) as any;
        if (entry) r.annotations.remove(entry.cfiRange, "highlight");
        drawn.current.delete(id);
      }
    }
  }
  useEffect(drawAnnotations, [props.annotations]);

  const bg = themeColors(props.prefs.theme).bg;
  return (
    <div className="relative w-full h-full" style={{ background: bg }}>
      {/* coluna de leitura centralizada (≈ 68 caracteres por linha, como no leitor de Markdown), acompanhando o zoom */}
      <div ref={el} className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-full px-3 md:px-6 py-6"
        style={{ maxWidth: Math.round(720 * (props.prefs.sizePt / 12)) }} />
      <button aria-label="Página anterior" className="absolute left-0 top-0 bottom-0 w-[8%] z-10" onClick={() => rendition.current?.prev()} />
      <button aria-label="Próxima página" className="absolute right-0 top-0 bottom-0 w-[8%] z-10" onClick={() => rendition.current?.next()} />
    </div>
  );
});

