"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Compass, Download, Highlighter, Layers, ListTree, Maximize2, Trash2, Type, X, ZoomIn, ZoomOut } from "lucide-react";
import { loadPrefs, useEffectiveTheme } from "@/components/reader/prefs";
import { EpubReader } from "@/components/reader/epub-reader";
import { PrefsPanel } from "@/components/reader/prefs-panel";
import { TextReader } from "@/components/reader/text-reader";
import { Sumario } from "@/components/reader/sumario";
import { DEFAULT_PREFS, fundoEscuro, HL_COLORS, ReaderHandle, ReaderPrefs, THEMES, TocItem, textoFaltamNoCapitulo } from "@/components/reader/types";
import { downloadBook, ppmDosLivros, saveBookFile } from "@/lib/books";
import { fmtClock, fmtDuration, nf } from "@/lib/dates";
import { addBasicNote } from "@/lib/anki";
import { ReadingTracker } from "@/lib/reading-tracker";
import { supabase, fire } from "@/lib/supabase/client";
import type { Annotation, Book } from "@/lib/types";
import { useTimerEstado } from "@/components/timer-context";
import { literaryFromHighlight } from "@/lib/zettel";
import { DicaNaoPerturbe, SairDoFoco, useModoFoco } from "@/components/reader/modo-foco";
import { NotaLivroBalao, NotasBalao } from "@/components/reader/notas-balao";
import { AnelProgresso } from "@/components/reader/anel-progresso";
import { RoteiroLeitura, type LivroRoteiro } from "@/components/roteiro-leitura";
import { COR_NIVEL, MOTIVOS_LEITURA, NIVEIS_LEITURA, progressoDoRoteiro, type Roteiro } from "@/lib/adler";
import type { NotaDoLivro, NotaHover } from "@/components/reader/types";

const PREFS_KEY = "leitor-prefs-v2";
/** Níveis de zoom (100% = Times 12 pt). */
const ZOOM = [75, 90, 100, 110, 125, 150, 175, 200, 250];
const defaultPrefs: ReaderPrefs = DEFAULT_PREFS;

export default function Ler() {
  const { id } = useParams<{ id: string }>();
  const [book, setBook] = useState<Book | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [anns, setAnns] = useState<Annotation[]>([]);
  const [prefs, setPrefs] = useState<ReaderPrefs>(defaultPrefs);
  const [showPrefs, setShowPrefs] = useState(false);
  const [showAnns, setShowAnns] = useState(false);
  const [showToc, setShowToc] = useState(false);
  /** o roteiro de leitura (níveis de Adler) e os outros livros, para a bibliografia da leitura sintópica */
  const [showRoteiro, setShowRoteiro] = useState(false);
  const [outros, setOutros] = useState<LivroRoteiro[]>([]);
  useEffect(() => {
    if (!showRoteiro || outros.length) return;
    void supabase().from("books").select("id,title,author,nivel_leitura,motivo_leitura,tema,format").order("title").then(({ data }) => setOutros((data as LivroRoteiro[] | null) ?? []));
  }, [showRoteiro]); // eslint-disable-line react-hooks/exhaustive-deps
  const [toc, setToc] = useState<TocItem[]>([]);
  const [location, setLocation] = useState("");
  const [secao, setSecao] = useState<number | null>(null); // EPUB: capítulo na tela (para o sumário)
  const [ritmo, setRitmo] = useState(0);
  const [faltamCap, setFaltamCap] = useState<number | null>(null);
  const [notaHover, setNotaHover] = useState<NotaHover | null>(null);
  /** nota do próprio livro: aberta pelo mouse (some ao sair) ou por toque/clique (fica até fechar) */
  const [notaLivro, setNotaLivroEstado] = useState<NotaDoLivro | null>(null);
  const setNotaLivro = useCallback((n: NotaDoLivro | null) => setNotaLivroEstado((atual) => (n === null && atual?.fixa ? atual : n)), []);
  useEffect(() => {
    if (!notaLivro?.fixa) return;
    const fechar = (e: Event) => { if (e instanceof KeyboardEvent && e.key !== "Escape") return; if (e.type === "pointerdown" && (e.target as Element)?.closest?.("[role=tooltip],[data-nota],[data-termo]")) return; setNotaLivroEstado(null); };
    document.addEventListener("pointerdown", fechar);
    document.addEventListener("keydown", fechar);
    return () => { document.removeEventListener("pointerdown", fechar); document.removeEventListener("keydown", fechar); };
  }, [notaLivro]);
  // o ritmo do tipo de livro: livro de idioma, o ritmo naquela língua; os outros, o ritmo geral
  const idiomaDoLivro = book ? book.idioma ?? null : undefined;
  useEffect(() => { if (idiomaDoLivro !== undefined) void ppmDosLivros(idiomaDoLivro).then((v) => setRitmo(v ?? 0)); }, [idiomaDoLivro]);
  const [sel, setSel] = useState<{ location: string; quote: string } | null>(null);
  const [selNote, setSelNote] = useState("");
  const [selColor, setSelColor] = useState("amarelo");
  const [progress, setProgress] = useState(0);
  const [label, setLabel] = useState("");
  const [session, setSession] = useState({ seconds: 0, words: 0 });
  const [toast, setToast] = useState<string | null>(null);
  const reader = useRef<ReaderHandle>(null);
  const tracker = useRef<ReadingTracker | null>(null);
  // posição: guarda sempre a última (com atraso curto) e grava na hora ao sair
  const pendingPos = useRef<{ location: string; progress: number } | null>(null);
  const posTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savePos = useCallback(() => {
    if (posTimer.current) { clearTimeout(posTimer.current); posTimer.current = null; }
    const p = pendingPos.current;
    if (!p) return;
    pendingPos.current = null;
    fire(supabase().from("books").update({ last_location: p.location, ...(p.progress > 0 ? { progress: p.progress } : {}) }).eq("id", id));
  }, [id]);
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === "hidden") savePos(); };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", savePos);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", savePos);
      savePos();
    };
  }, [savePos]);
  const bookRef = useRef<Book | null>(null);
  bookRef.current = book;
  const timer = useTimerEstado();
  const raiz = useRef<HTMLDivElement>(null);
  const { foco, entrar: entrarFoco, sair: sairFoco, dica, fecharDica } = useModoFoco(raiz);
  const timerOn = useRef(false);
  timerOn.current = timer.running && timer.phase === "foco";

  useEffect(() => {
    const p = loadPrefs();
    if (p) setPrefs(p);
  }, []);
  useEffect(() => {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch {}
  }, [prefs]);

  useEffect(() => {
    const sb = supabase();
    (async () => {
      const { data, error } = await sb.from("books").select("*").eq("id", id).single();
      if (error || !data) return setError("Livro não encontrado.");
      setBook(data as Book);
      setProgress((data as Book).progress);
      const a = await sb.from("annotations").select("*").eq("book_id", id).order("created_at");
      setAnns((a.data as Annotation[]) ?? []);
      try { setBlob(await downloadBook(data as Book)); } catch (e) { setError((e as Error).message); }
    })();
    // só conta nos indicadores quando o livro está como "Lendo" (folhear não conta)
    const t = new ReadingTracker(id, () => timerOn.current, null, () => bookRef.current?.status === "lendo");
    t.onChange = () => setSession({ ...t.session });
    tracker.current = t;
    return () => { void t.close(); };
  }, [id]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  function onTurn(words: number, forward: boolean) {
    tracker.current?.turn(words, forward);
  }

  /** Folheando → lendo: só a partir daqui a leitura conta (tempo, palavras, posição e porcentagem). */
  async function comecarALer() {
    const b = bookRef.current;
    if (!b) return;
    const patch = { status: "lendo" as const, started_at: b.started_at ?? new Date().toISOString() };
    const novo = { ...b, ...patch };
    bookRef.current = novo;
    setBook(novo);
    await supabase().from("books").update(patch).eq("id", b.id);
    if (location) { pendingPos.current = { location, progress }; savePos(); }
    setToast("Leitura iniciada: a partir de agora conta nos indicadores.");
  }

  function onLocation(location: string, p: number, l: string) {
    if (location) setLocation(location);
    if (p > 0) setProgress(p);
    if (l) setLabel(l);
    if (!location) return;
    const st = bookRef.current?.status;
    if (st !== "lendo") return; // folheando: não grava posição nem porcentagem
    pendingPos.current = { location, progress: p };
    if (posTimer.current) clearTimeout(posTimer.current);
    posTimer.current = setTimeout(savePos, 1200);
  }

  function onWordCount(total: number) {
    const b = bookRef.current;
    if (b && total > 0 && b.word_count !== total) {
      setBook({ ...b, word_count: total });
      fire(supabase().from("books").update({ word_count: total }).eq("id", b.id));
    }
  }

  async function saveHighlight() {
    if (!sel) return;
    const { data, error } = await supabase()
      .from("annotations")
      .insert({ book_id: id, location: sel.location, quote: sel.quote, note: selNote, color: selColor })
      .select()
      .single();
    // sem isso, um destaque recusado pelo banco parecia só "não aparecer"
    if (error) setToast(`Não consegui salvar o destaque: ${error.message}`);
    if (data) {
      setAnns((a) => [...a, data as Annotation]);
      // todo destaque vira uma marca do livro, à espera de ser processada em Notas › Livros
      if (book) {
        void literaryFromHighlight({
          bookId: book.id, bookTitle: book.title, annotationId: (data as Annotation).id,
          quote: sel.quote, note: selNote, location: sel.location,
        });
        setToast("Destaque salvo. Ele espera por você em Notas › Livros.");
      }
    }
    setSel(null);
    setSelNote("");
    window.getSelection()?.removeAllRanges();
  }

  async function markRead() {
    if (!book) return;
    const patch = { status: "lido" as const, finished_at: new Date().toISOString(), progress: 1, queue_position: null };
    setBook({ ...book, ...patch });
    await supabase().from("books").update(patch).eq("id", book.id);
    setToast("Livro marcado como lido. Parabéns!");
  }

  async function toAnki(a: Annotation) {
    const deck = (() => { try { return localStorage.getItem("anki-deck") || "Leituras"; } catch { return "Leituras"; } })();
    try {
      await addBasicNote(deck, a.quote, `${a.note ? a.note + "<br><br>" : ""}<i>${book?.title ?? ""}</i>`, ["leitura"]);
      setToast(`Enviado para o baralho “${deck}”.`);
    } catch (e) {
      setToast(`Anki: ${(e as Error).message || "abra o Anki com o AnkiConnect (veja a página Anki)."}`);
    }
  }

  const zoom = Math.round((prefs.sizePt / 12) * 100);
  function setZoom(dir: 1 | -1) {
    const next = dir > 0 ? ZOOM.find((z) => z > zoom + 1) : [...ZOOM].reverse().find((z) => z < zoom - 1);
    if (next) setPrefs((p) => ({ ...p, sizePt: Math.round((12 * next) / 100 * 10) / 10 }));
  }
  const zoomRef = useRef(setZoom);
  zoomRef.current = setZoom;
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input,textarea,select") || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "+" || e.key === "=") zoomRef.current(1);
      if (e.key === "-" || e.key === "_") zoomRef.current(-1);
    };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, []);

  const tema = useEffectiveTheme(prefs.theme);
  const view = { ...prefs, theme: tema };
  const t = THEMES[tema];
  const wpm = session.seconds > 30 ? Math.round(session.words / (session.seconds / 60)) : 0;

  if (error) {
    return (
      <div className="p-8">
        <p className="text-critical">{error}</p>
        <Link href="/biblioteca" className="text-accent text-sm">← Voltar à biblioteca</Link>
      </div>
    );
  }

  return (
    <div ref={raiz} className="leitor fixed inset-0 z-20 flex flex-col pt-safe pb-safe" data-fundo={fundoEscuro(t.bg) ? "escuro" : "claro"} style={{ background: t.bg, color: t.fg, "--l-bg": t.bg, "--l-fg": t.fg, "--leitor-area": "var(--area-leitura)" } as React.CSSProperties}>
      {!foco && (
      <header className="leitor-topo">
        <Link href={book?.idioma ? "/idiomas#biblioteca" : "/biblioteca"} className="leitor-btn leitor-redondo" title={book?.idioma ? `Voltar a Idiomas (${book.idioma})` : "Voltar à Biblioteca"} aria-label="Voltar"><ChevronLeft size={18} /></Link>
        <div className="leitor-titulo">
          <div>{book?.title ?? "Carregando…"}</div>
          {label && <div>{label}</div>}
        </div>
        <div className="leitor-sessao hidden lg:flex" title="Esta sessão de leitura: tempo, palavras e ritmo">
          <span>{fmtClock(session.seconds)}</span>
          <span>{nf.format(session.words)} pal.</span>
          <span>{wpm ? `${wpm} ppm` : "— ppm"}</span>
          {book?.status === "lendo" && <AnelProgresso valor={progress} title="Progresso no livro" />}
        </div>
        {book?.status === "lendo" && <span className="leitor-sessao lg:hidden"><AnelProgresso valor={progress} title="Progresso no livro" /></span>}
        {progress > 0.97 && book?.status === "lendo" && (
          <button className="leitor-primario" onClick={markRead} title="Marcar o livro como lido" aria-label="Concluir o livro"><Check size={14} /> <span className="hidden sm:inline">Concluir</span></button>
        )}
        <div className="leitor-grupo hidden sm:inline-flex" title="Zoom (teclas + e −)">
          <button className="leitor-btn" onClick={() => setZoom(-1)} disabled={zoom <= ZOOM[0]} aria-label="Diminuir"><ZoomOut size={15} /></button>
          <button className="leitor-btn tabular-nums w-12" onClick={() => setPrefs((p) => ({ ...p, sizePt: 12 }))} title="Voltar a 100%">{zoom}%</button>
          <button className="leitor-btn" onClick={() => setZoom(1)} disabled={zoom >= ZOOM[ZOOM.length - 1]} aria-label="Aumentar"><ZoomIn size={15} /></button>
        </div>
        <div className="leitor-grupo">
          {book && (() => {
            const nv = book.nivel_leitura ?? null;
            const pr = nv ? progressoDoRoteiro(nv, (book.roteiro as Roteiro) ?? {}) : null;
            return (
              <button className="leitor-btn" aria-pressed={showRoteiro}
                title={nv ? `Nível ${NIVEIS_LEITURA[nv].nome.toLowerCase()}${book.motivo_leitura ? ` · ${MOTIVOS_LEITURA[book.motivo_leitura].nome.toLowerCase()}` : ""} (Adler): ${pr?.feitas} de ${pr?.total} etapas` : "Motivo e nível de leitura (Adler, Como ler livros)"}
                onClick={() => { setShowRoteiro(!showRoteiro); setShowAnns(false); setShowPrefs(false); setShowToc(false); }}>
                <Compass size={15} style={nv ? { color: COR_NIVEL[nv] } : undefined} />
                <span className="hidden md:inline">{nv ? NIVEIS_LEITURA[nv].nome : "Como ler"}</span>
                {pr && <span className="hidden xl:inline tabular-nums opacity-70">{pr.feitas}/{pr.total}</span>}
              </button>
            );
          })()}
          <button className="leitor-btn" title="Modo foco: tela cheia, sem distrações (Ctrl + Shift + F)" aria-label="Modo foco"
            onClick={() => { setShowPrefs(false); setShowAnns(false); setShowToc(false); setShowRoteiro(false); void entrarFoco(); }}>
            <Maximize2 size={15} />
          </button>
          {toc.length > 0 && (
            <button className="leitor-btn" aria-pressed={showToc} onClick={() => { setShowToc(!showToc); setShowPrefs(false); setShowAnns(false); setShowRoteiro(false); }} title="Sumário" aria-label="Sumário"><ListTree size={16} /></button>
          )}
          <button className="leitor-btn" aria-pressed={showPrefs} onClick={() => { setShowPrefs(!showPrefs); setShowAnns(false); setShowToc(false); setShowRoteiro(false); }} title="Aparência: tema, fonte, tamanho" aria-label="Aparência"><Type size={16} /></button>
          <button className="leitor-btn" aria-pressed={showAnns} onClick={() => { setShowAnns(!showAnns); setShowPrefs(false); setShowToc(false); setShowRoteiro(false); }} title="Destaques e anotações" aria-label="Destaques e anotações">
            <Highlighter size={16} />
            {anns.length > 0 && <span className="leitor-contador">{anns.length}</span>}
          </button>
          {book && book.format !== "fisico" && (
            <button className="leitor-btn hidden sm:inline-flex" title="Baixar o arquivo do livro" aria-label="Baixar o arquivo do livro" onClick={() => book && void saveBookFile(book)}><Download size={15} /></button>
          )}
        </div>
      </header>
      )}
      {book && book.status !== "lendo" && !foco && (
        <div className="leitor-aviso-faixa">
          <span style={{ color: "var(--l-suave)" }}>
            {book.status === "lido" ? "Livro já lido — folheando: não conta nos indicadores." : "Folheando: não conta nos indicadores nem muda a porcentagem."}
          </span>
          {book.status !== "lido" && (
            <button className="leitor-primario !h-8" data-cor onClick={() => void comecarALer()}>{book.status === "pausado" ? "Retomar a leitura" : "Começar a ler"}</button>
          )}
          {!book.nivel_leitura && book.status !== "lido" && (
            <button className="text-xs underline underline-offset-2 opacity-80 hover:opacity-100" onClick={() => { setShowRoteiro(true); setShowAnns(false); setShowPrefs(false); setShowToc(false); }}>
              Motivo e nível de leitura (Adler)
            </button>
          )}
        </div>
      )}

      <div className="relative flex-1 min-h-0">
        {blob && book && (
          book.format === "epub" ? (
            <EpubReader ref={reader} data={blob} format="epub" startAt={book.last_location} prefs={view} annotations={anns} onSecao={setSecao} onCapitulo={setFaltamCap} onNotaHover={setNotaHover} onNotaLivro={setNotaLivro}
              onTurn={onTurn} onLocation={onLocation} onSelect={setSel} onWordCount={onWordCount}
              onAnnotationClick={() => setShowAnns(true)} onToc={setToc} onView={(w, last) => tracker.current?.see(w, last)} />
          ) : (
            <TextReader ref={reader} data={blob} format={book.format as "txt" | "md"} startAt={book.last_location} prefs={view} annotations={anns} onCapitulo={setFaltamCap} onNotaHover={setNotaHover} onNotaLivro={setNotaLivro}
              onTurn={onTurn} onLocation={onLocation} onSelect={setSel} onWordCount={onWordCount}
              onAnnotationClick={() => setShowAnns(true)} onToc={setToc} onView={(w, last) => tracker.current?.see(w, last)}  margem={{ book_id: book.id }}
              onAnnotationMoved={(aid, location) => {
                setAnns((all) => all.map((x) => (x.id === aid ? { ...x, location } : x)));
                fire(supabase().from("annotations").update({ location }).eq("id", aid));
                fire(supabase().from("notes").update({ location }).eq("annotation_id", aid));
              }} />
          )
        )}
        {!blob && <div className="p-10 opacity-60 text-sm">Baixando o livro…</div>}

        {showToc && (
          <Sumario toc={toc} escolha={book?.format === "epub" ? "primeiro" : "ultimo"}
            atual={book?.format === "epub" ? secao : location.startsWith("p:") ? Number(location.slice(2)) : null}
            onIr={(l) => reader.current?.goTo(l)} onFechar={() => setShowToc(false)}
            faltaTexto={book?.status === "lendo" && book.word_count && ritmo
              ? `≈ ${fmtDuration((book.word_count * (1 - progress)) / ritmo * 60)} de leitura pela frente` : null} />
        )}

        {showPrefs && <PrefsPanel prefs={prefs} setPrefs={setPrefs} />}

        {showRoteiro && book && (
          <RoteiroLeitura className="absolute right-0 top-0 bottom-0 z-30 w-full sm:w-[400px] shadow-xl"
            livro={book} outros={outros} onFechar={() => setShowRoteiro(false)}
            onMudou={(patch) => {
              setBook((b) => (b ? { ...b, ...patch } as Book : b));
              setOutros((l) => l.map((x) => (x.id === book.id ? { ...x, ...patch } : x)));
            }} />
        )}

        {showAnns && (
          <aside className="leitor-painel absolute right-0 top-0 bottom-0 z-30 w-full sm:w-[400px] flex flex-col">
            <div className="leitor-painel-topo">
              <span className="leitor-painel-titulo"><Highlighter size={16} style={{ color: "var(--l-acento)" }} /> Destaques
                {anns.length > 0 && <span className="leitor-contador">{anns.length}</span>}</span>
              <button className="leitor-btn leitor-redondo" onClick={() => setShowAnns(false)} aria-label="Fechar"><X size={17} /></button>
            </div>
            <div className="overflow-y-auto flex-1 p-4 space-y-3.5">
              {anns.length === 0 && (
                <div className="text-center px-6 py-12 text-sm leading-relaxed" style={{ color: "var(--l-suave)" }}>
                  <span className="mx-auto mb-4 w-12 h-12 rounded-full grid place-items-center" style={{ background: "var(--l-acento-suave)", color: "var(--l-acento)" }}><Highlighter size={20} /></span>
                  Selecione um trecho do texto para destacar e escrever o que ele provoca em você.
                  <div className="mt-2 text-xs" style={{ color: "var(--l-fraco)" }}>Para comentar um parágrafo inteiro, escreva direto na margem, ao lado dele.</div>
                </div>
              )}
              {anns.map((a) => (
                <div key={a.id} className="leitor-destaque" style={{ "--c": HL_COLORS[a.color] ?? HL_COLORS.amarelo } as React.CSSProperties}>
                  <button title="Ir para o trecho" onClick={() => reader.current?.goTo(a.location)}>
                    “{a.quote.length > 280 ? a.quote.slice(0, 280) + "…" : a.quote}”
                  </button>
                  <textarea className="leitor-campo mt-3 min-h-[60px] resize-none" placeholder="O que este trecho diz para você?" defaultValue={a.note}
                    style={{ fieldSizing: "content" } as React.CSSProperties}
                    onBlur={(e) => {
                      const note = e.target.value;
                      if (note === a.note) return;
                      setAnns((all) => all.map((x) => (x.id === a.id ? { ...x, note } : x)));
                      fire(supabase().from("annotations").update({ note }).eq("id", a.id));
                    }} />
                  <div className="flex justify-end gap-1 mt-2">
                    <button className="leitor-btn !h-8" onClick={() => toAnki(a)} title="Criar cartão no Anki"><Layers size={14} /> Anki</button>
                    <button className="leitor-btn !h-8 hover:!text-critical" title="Apagar o destaque" aria-label="Apagar o destaque"
                      onClick={async () => {
                        setAnns((all) => all.filter((x) => x.id !== a.id));
                        await supabase().from("notes").delete().eq("annotation_id", a.id).eq("status", "a_tratar");
                        await supabase().from("annotations").delete().eq("id", a.id);
                      }}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </aside>
        )}

        {sel && (
          <div data-barra-selecao className="leitor-cartao absolute left-1/2 -translate-x-1/2 bottom-6 z-30 p-4 w-[min(580px,calc(100%-2rem))]">
            <p className="text-[13.5px] line-clamp-2 font-serif italic border-l-[3px] pl-3 transition-colors" style={{ borderColor: HL_COLORS[selColor], color: "var(--l-suave)" }}>“{sel.quote}”</p>
            <div className="flex gap-2.5 mt-3.5 items-center">
              <div className="flex gap-2 shrink-0 pl-0.5">
                {Object.entries(HL_COLORS).map(([k, c]) => (
                  <button key={k} title={k} aria-label={`Destacar em ${k}`} aria-pressed={selColor === k} onClick={() => setSelColor(k)}
                    className="leitor-cor" style={{ "--c": c } as React.CSSProperties} />
                ))}
              </div>
              <input className="leitor-campo" placeholder="Escreva o que pensou (opcional)" value={selNote} onChange={(e) => setSelNote(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && saveHighlight()} />
              <button className="leitor-primario" onClick={saveHighlight}>Destacar</button>
              <button className="leitor-btn leitor-redondo" onClick={() => setSel(null)} aria-label="Cancelar"><X size={16} /></button>
            </div>
          </div>
        )}

        {toast && (
          <div role="status" className="toast absolute left-1/2 -translate-x-1/2 top-4 z-40 max-w-[calc(100vw-2rem)]">
            {toast}
          </div>
        )}
        {dica && foco && <DicaNaoPerturbe onFechar={fecharDica} />}
        {!sel && <NotasBalao hover={notaHover} anotacoes={anns} />}
        {!sel && <NotaLivroBalao nota={notaLivro} onFechar={() => setNotaLivroEstado(null)} />}
      </div>

      <footer className={`leitor-rodape transition-opacity ${foco ? "opacity-30 hover:opacity-100" : ""}`}>
        <button className="leitor-btn" onClick={() => reader.current?.prev()} aria-label="Página anterior"><ChevronLeft size={16} /></button>
        <div className="leitor-progresso" title={`${Math.round(progress * 100)}% do livro`}><span style={{ width: `${progress * 100}%` }} /></div>
        {faltamCap !== null && <span className="whitespace-nowrap tabular-nums" title="Páginas que faltam até o próximo capítulo">{textoFaltamNoCapitulo(faltamCap)}</span>}
        <button className="leitor-btn" onClick={() => reader.current?.next()} aria-label="Próxima página"><ChevronRight size={16} /></button>
        {foco && (
          <>
            <span className="hidden sm:flex items-center gap-3 tabular-nums font-mono ml-1" title="Esta sessão de leitura">
              <span>{fmtClock(session.seconds)}</span><span>{nf.format(session.words)} pal.</span>
              {book?.status === "lendo" && <span>{Math.round(progress * 100)}%</span>}
            </span>
            <SairDoFoco onClick={sairFoco} />
          </>
        )}
      </footer>
    </div>
  );
}
