"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, CircleCheck, Download, Highlighter, ListChecks, ListTree, Maximize2, NotebookPen, Pencil, Quote, Trash2, Type, X, ZoomIn, ZoomOut } from "lucide-react";
import { marcaDaAula } from "@/lib/zettel";
import { TextReader } from "@/components/reader/text-reader";
import { TarefasDaAula } from "@/components/tarefas-da-aula";
import { DicaNaoPerturbe, SairDoFoco, useModoFoco } from "@/components/reader/modo-foco";
import { Sumario } from "@/components/reader/sumario";
import { PrefsPanel } from "@/components/reader/prefs-panel";
import { stepZoom, useEffectiveTheme, useReaderPrefs, zoomOf, ZOOM } from "@/components/reader/prefs";
import { fundoEscuro, HL_COLORS, THEMES, textoFaltamNoCapitulo, type NotaDoLivro, type NotaHover, type ReaderHandle, type TocItem } from "@/components/reader/types";
import { NotaLivroBalao, NotasBalao } from "@/components/reader/notas-balao";
import { AnelProgresso } from "@/components/reader/anel-progresso";
import { ReadingTracker } from "@/lib/reading-tracker";
import { useTimerEstado } from "@/components/timer-context";
import { supabase, fire } from "@/lib/supabase/client";
import { fmtClock, fmtDuration, nf } from "@/lib/dates";
import { countWords } from "@/lib/text";
import { baixarAula, camposDaSituacao, ppmMedio } from "@/lib/estudos";
import type { SituacaoAula } from "@/components/status-pill";
import type { Annotation, Note } from "@/lib/types";

type AulaCompleta = Note & { anotacoes: string; palavras: number; progresso: number; situacao: SituacaoAula };

/** a marca da aula (nota literária) no formato de destaque do leitor */
type MarcaBruta = { id: string; quote: string | null; location: string | null; content: string | null; tinta: string | null; created_at: string };
const comoDestaque = (m: MarcaBruta): Annotation => ({
  id: m.id, book_id: "", location: m.location ?? "", quote: m.quote ?? "", note: m.content ?? "",
  color: m.tinta && HL_COLORS[m.tinta] ? m.tinta : "amarelo", created_at: m.created_at,
});

/** Uma aula aberta: o mesmo leitor dos livros, com as suas anotações ao lado. */
export default function AulaAberta() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [aula, setAula] = useState<AulaCompleta | null>(null);
  const aulaRef = useRef<AulaCompleta | null>(null);
  aulaRef.current = aula;
  const [erro, setErro] = useState<string | null>(null);
  const [prefs, setPrefs] = useReaderPrefs();
  const tema = useEffectiveTheme(prefs.theme);
  const view = { ...prefs, theme: tema };
  const t = THEMES[tema];
  const linha = tema === "escuro" ? "#2f2f2c" : "#00000014";
  const zoom = zoomOf(prefs);

  const [painel, setPainel] = useState<null | "aa" | "sumario" | "destaques">(null);
  const [notas, setNotas] = useState(false);
  const [tarefasAberto, setTarefasAberto] = useState(false);
  const [tarefasPendentes, setTarefasPendentes] = useState(0);
  const [editar, setEditar] = useState(false);
  const [toc, setToc] = useState<TocItem[]>([]);
  const [local, setLocal] = useState("");
  const [rotulo, setRotulo] = useState("");
  const [progresso, setProgresso] = useState(0);
  const [sessao, setSessao] = useState({ seconds: 0, words: 0 });
  const [sel, setSel] = useState<{ location: string; quote: string } | null>(null);
  // destaques da aula (as marcas): com cor, pintados no texto, como nos livros
  const [marcas, setMarcas] = useState<Annotation[]>([]);
  const [selNote, setSelNote] = useState("");
  const [selColor, setSelColor] = useState("amarelo");
  const [notaHover, setNotaHover] = useState<NotaHover | null>(null);
  // balão das notas do texto e dos termos do glossário (passar o mouse; clique deixa aberto, Esc ou clique fora fecha)
  const [notaLivro, setNotaLivroEstado] = useState<NotaDoLivro | null>(null);
  const setNotaLivro = useCallback((n: NotaDoLivro | null) => setNotaLivroEstado((atual) => (n === null && atual?.fixa ? atual : n)), []);
  useEffect(() => {
    if (!notaLivro?.fixa) return;
    const fechar = (e: Event) => { if (e instanceof KeyboardEvent && e.key !== "Escape") return; if (e.type === "pointerdown" && (e.target as Element)?.closest?.("[role=tooltip],[data-nota],[data-termo]")) return; setNotaLivroEstado(null); };
    document.addEventListener("pointerdown", fechar);
    document.addEventListener("keydown", fechar);
    return () => { document.removeEventListener("pointerdown", fechar); document.removeEventListener("keydown", fechar); };
  }, [notaLivro]);
  const [aviso, setAviso] = useState<string | null>(null);
  const [salvo, setSalvo] = useState<"salvo" | "salvando" | "pendente">("salvo");
  const [ppmBase, setPpmBase] = useState(220);
  useEffect(() => { void ppmMedio().then((r) => setPpmBase(r.ppm)); }, []);
  const reader = useRef<ReaderHandle>(null);
  const tracker = useRef<ReadingTracker | null>(null);
  const raiz = useRef<HTMLDivElement>(null);
  const [faltamCap, setFaltamCap] = useState<number | null>(null);
  const { foco, entrar: entrarFoco, sair: sairFoco, dica, fecharDica } = useModoFoco(raiz);
  const timer = useTimerEstado();
  const timerOn = useRef(false);
  timerOn.current = timer.running && timer.phase === "foco";

  // carregar a aula
  useEffect(() => {
    void supabase().from("notes").select("*").eq("id", id).single().then(({ data, error }) => {
      if (error || !data) return setErro("Aula não encontrada.");
      setAula(data as AulaCompleta);
    });
    void supabase().from("notes").select("id, quote, location, content, tinta, created_at").eq("aula_id", id).eq("kind", "literaria").order("created_at")
      .then(({ data }) => setMarcas(((data ?? []) as MarcaBruta[]).filter((m) => m.quote).map(comoDestaque)));
    try {
      const p = new URLSearchParams(window.location.search);
      if (p.get("editar")) setEditar(true);
      setNotas(!!p.get("anotacoes") || (localStorage.getItem("estudos-anotacoes") === "1" && window.innerWidth >= 1024));
      if (p.toString()) window.history.replaceState(null, "", window.location.pathname);
    } catch {}
    // só conta nos indicadores quando a aula está como "Lendo" (folhear não conta)
    const tr = new ReadingTracker(null, () => timerOn.current, id, () => aulaRef.current?.situacao === "lendo");
    tr.onChange = () => setSessao({ ...tr.session });
    tracker.current = tr;
    return () => { void tr.close(); };
  }, [id]);
  useEffect(() => { try { if (window.innerWidth >= 1024) localStorage.setItem("estudos-anotacoes", notas ? "1" : "0"); } catch {} }, [notas]);

  // texto da aula para o leitor (refeito ao sair do modo de edição)
  const [versao, setVersao] = useState(0);
  const blob = useMemo(() => (aula ? new Blob([aula.content], { type: "text/markdown" }) : null), [aula?.id, versao]); // eslint-disable-line react-hooks/exhaustive-deps

  // posição: grava com atraso curto e na hora ao sair
  const posPendente = useRef<{ loc: string; p: number } | null>(null);
  const posSalva = useRef<string | null>(null);
  useEffect(() => { posSalva.current = aula?.location ?? "p:0"; }, [aula?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const tPos = useRef<ReturnType<typeof setTimeout> | null>(null);
  const salvarPos = useCallback(() => {
    if (tPos.current) { clearTimeout(tPos.current); tPos.current = null; }
    const pos = posPendente.current;
    posPendente.current = null;
    if (!pos || pos.loc === posSalva.current) return;
    posSalva.current = pos.loc;
    fire(supabase().from("notes").update({ location: pos.loc, progresso: Math.round(pos.p * 1000) / 1000 }).eq("id", id));
  }, [id]);

  // salvar textos (anotações / transcrição) com atraso curto
  const pend = useRef<Partial<AulaCompleta>>({});
  const tSalvar = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = useCallback(async () => {
    if (tSalvar.current) { clearTimeout(tSalvar.current); tSalvar.current = null; }
    const p = pend.current;
    pend.current = {};
    if (!Object.keys(p).length) return;
    setSalvo("salvando");
    // anotações guardam também quando foram mexidas (para a aba Notas → Aulas)
    const dados = "anotacoes" in p ? { ...p, anotacoes_em: (p.anotacoes ?? "").trim() ? new Date().toISOString() : null } : p;
    await supabase().from("notes").update(dados).eq("id", id);
    setSalvo(Object.keys(pend.current).length ? "pendente" : "salvo");
  }, [id]);
  const patch = (p: Partial<AulaCompleta>) => {
    setAula((a) => (a ? { ...a, ...p } : a));
    pend.current = { ...pend.current, ...p };
    setSalvo("pendente");
    if (tSalvar.current) clearTimeout(tSalvar.current);
    tSalvar.current = setTimeout(() => void flush(), 800);
  };
  useEffect(() => {
    const sair = () => { if (document.visibilityState === "hidden") { salvarPos(); void flush(); } };
    document.addEventListener("visibilitychange", sair);
    window.addEventListener("pagehide", salvarPos);
    return () => {
      document.removeEventListener("visibilitychange", sair);
      window.removeEventListener("pagehide", salvarPos);
      salvarPos();
      void flush();
    };
  }, [salvarPos, flush]);

  // zoom pelo teclado (+ e −)
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input,textarea,select") || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "+" || e.key === "=") setPrefs((p) => stepZoom(p, 1));
      if (e.key === "-" || e.key === "_") setPrefs((p) => stepZoom(p, -1));
    };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (!aviso) return; const h = setTimeout(() => setAviso(null), 2500); return () => clearTimeout(h); }, [aviso]);

  const feita = aula?.situacao === "concluida";
  async function alternarConcluida() {
    if (!aula) return;
    // a página aberta (em geral a última) conta antes de a aula deixar de estar "Lendo"
    if (!feita) tracker.current?.creditarPaginaAtual();
    const campos = camposDaSituacao(feita ? "lendo" : "concluida", aula);
    setAula({ ...aula, ...campos });
    await supabase().from("notes").update(campos).eq("id", id);
    if (!feita) setAviso("Aula concluída. Muito bem!");
  }

  /** Folheando → lendo: só a partir daqui o estudo conta (tempo, palavras, posição e porcentagem). */
  async function comecarAEstudar(peloTimer = false) {
    const atual = aulaRef.current ?? aula;
    if (!atual || atual.situacao === "lendo") return;
    const campos = camposDaSituacao("lendo", atual);
    const nova = { ...atual, ...campos };
    aulaRef.current = nova;
    setAula(nova);
    // as páginas que você já leu nesta visita, antes de começar, contam também
    const jaLidas = tracker.current?.assumirSombra() ?? 0;
    await supabase().from("notes").update(campos).eq("id", id);
    if (local) { posPendente.current = { loc: local, p: progresso }; salvarPos(); }
    setAviso(`${peloTimer ? "O Timer está nesta aula: estudo iniciado" : "Estudo iniciado"}${jaLidas ? ` (as ${nf.format(jaLidas)} palavras já lidas contam)` : ""}.`);
  }

  // Timer ligado nesta aula (Estudos, esta transcrição) com ela ainda pendente: é estudo — começa a contar sozinho
  useEffect(() => {
    if (!aula || aula.situacao !== "pendente" || !timer.running || timer.phase !== "foco") return;
    const t = timer.ver();
    if (t.category === "Estudos" && t.noteId === id) void comecarAEstudar(true);
  }, [aula?.situacao, timer.running, timer.phase, timer.lastSaved, id]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Marca o trecho selecionado: vira uma marca da aula, à espera de ser processada em Notas › Aulas (como o destaque do livro). */
  async function marcarTrecho() {
    if (!sel || !aula) return;
    const { data, error } = await marcaDaAula({ aulaId: aula.id, quote: sel.quote.trim(), location: sel.location, note: selNote, cor: selColor });
    if (data) setMarcas((ms) => [...ms, comoDestaque(data as MarcaBruta)]);
    setSel(null);
    setSelNote("");
    window.getSelection()?.removeAllRanges();
    setAviso(error ? `Não consegui destacar o trecho: ${error.message}` : "Destaque salvo — e enviado para Notas › Aulas.");
  }

  /** Leva o trecho selecionado para as anotações, como citação. */
  function citar() {
    if (!sel || !aula) return;
    const pagina = sel.location.startsWith("p:") ? Number(sel.location.slice(2)) + 1 : null;
    const bloco = `> ${sel.quote.replace(/\s+/g, " ").trim()}${pagina ? ` (p. ${pagina})` : ""}\n\n`;
    const atual = aula.anotacoes ?? "";
    patch({ anotacoes: atual + (atual && !atual.endsWith("\n\n") ? (atual.endsWith("\n") ? "\n" : "\n\n") : "") + bloco });
    setNotas(true);
    setSel(null);
    window.getSelection()?.removeAllRanges();
    setAviso("Trecho levado para as anotações.");
  }

  function sairDaEdicao() {
    void flush();
    setEditar(false);
    setVersao((v) => v + 1);
  }

  const wpm = sessao.seconds > 30 ? Math.round(sessao.words / (sessao.seconds / 60)) : 0;

  if (erro) {
    return (
      <div className="p-8 text-sm">
        <p className="text-critical">{erro}</p>
        <Link href="/estudos" className="underline">← Voltar aos Estudos</Link>
      </div>
    );
  }

  return (
    <div ref={raiz} className="leitor fixed inset-0 z-20 flex flex-col pt-safe pb-safe" data-fundo={fundoEscuro(t.bg) ? "escuro" : "claro"} style={{ background: t.bg, color: t.fg, "--l-bg": t.bg, "--l-fg": t.fg, "--leitor-area": "var(--area-estudos)" } as React.CSSProperties}>
      {!foco && (
      <header className="leitor-topo">
        <button onClick={() => { void flush(); router.push("/estudos"); }} className="leitor-btn leitor-redondo" title="Voltar aos Estudos" aria-label="Voltar"><ChevronLeft size={18} /></button>
        <div className="leitor-titulo">
          <div>{aula?.title ?? "Abrindo a aula…"}</div>
          <div>{[aula?.course, aula?.folder, rotulo].filter(Boolean).join(" · ")}</div>
        </div>
        {!editar && (
          <>
            <div className="leitor-sessao hidden lg:flex" title="Esta sessão de leitura: tempo, palavras e ritmo">
              <span>{fmtClock(sessao.seconds)}</span>
              <span>{nf.format(sessao.words)} pal.</span>
              <span>{wpm ? `${wpm} ppm` : "— ppm"}</span>
              {aula?.situacao === "lendo" && <AnelProgresso valor={progresso} title="Progresso na aula" />}
              {aula?.situacao === "lendo" && !!aula.palavras && (
                <span title={`Tempo que falta no seu ritmo médio (${ppmBase} ppm)`}>faltam ≈ {fmtDuration((aula.palavras * (1 - progresso)) / ppmBase * 60)}</span>
              )}
            </div>
            {aula?.situacao === "lendo" && <span className="leitor-sessao lg:hidden"><AnelProgresso valor={progresso} title="Progresso na aula" /></span>}
            <div className="leitor-grupo hidden sm:inline-flex" title="Zoom (teclas + e −)">
              <button className="leitor-btn" onClick={() => setPrefs((p) => stepZoom(p, -1))} disabled={zoom <= ZOOM[0]} aria-label="Diminuir"><ZoomOut size={15} /></button>
              <button className="leitor-btn tabular-nums w-12" onClick={() => setPrefs((p) => ({ ...p, sizePt: 12 }))} title="Voltar a 100%">{zoom}%</button>
              <button className="leitor-btn" onClick={() => setPrefs((p) => stepZoom(p, 1))} disabled={zoom >= ZOOM[ZOOM.length - 1]} aria-label="Aumentar"><ZoomIn size={15} /></button>
            </div>
          </>
        )}
        {aula && (
          <button onClick={alternarConcluida} title={feita ? "Voltar para “Lendo”" : "Marcar a aula como concluída"}
            className={feita || progresso < 0.97 ? "leitor-btn leitor-redondo !px-3" : "leitor-primario"}
            style={feita ? { color: "var(--good)" } : undefined}>
            {feita ? <CircleCheck size={15} /> : <Check size={15} />}
            <span className="hidden sm:inline">{feita ? "Concluída" : "Concluir aula"}</span>
          </button>
        )}
        {editar ? (
          <button className="leitor-primario" onClick={sairDaEdicao}><Check size={14} /> Voltar a ler</button>
        ) : null}
        <div className="leitor-grupo">
          {!editar && (
            <>
              <button className="leitor-btn" title="Modo foco: tela cheia, sem distrações (Ctrl + Shift + F)" aria-label="Modo foco" onClick={() => { setPainel(null); void entrarFoco(); }}><Maximize2 size={15} /></button>
              {toc.length > 0 && (
                <button className="leitor-btn" aria-pressed={painel === "sumario"} title="Sumário" aria-label="Sumário" onClick={() => setPainel(painel === "sumario" ? null : "sumario")}><ListTree size={16} /></button>
              )}
              <button className="leitor-btn" aria-pressed={painel === "aa"} title="Aparência: tema, fonte, tamanho" aria-label="Aparência" onClick={() => setPainel(painel === "aa" ? null : "aa")}><Type size={16} /></button>
              <button className="leitor-btn" aria-pressed={painel === "destaques"} title="Destaques da aula" aria-label="Destaques da aula" onClick={() => setPainel(painel === "destaques" ? null : "destaques")}>
                <Highlighter size={16} />
                {marcas.length > 0 && <span className="leitor-contador">{marcas.length}</span>}
              </button>
            </>
          )}
          {aula && (
            <button className="leitor-btn relative" aria-pressed={tarefasAberto} title="Tarefas desta aula" aria-label="Tarefas desta aula"
              onClick={() => { setTarefasAberto(!tarefasAberto); if (!tarefasAberto && window.innerWidth < 1024) setNotas(false); }}>
              <ListChecks size={16} />
              {tarefasPendentes > 0 && !tarefasAberto && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-0.5 rounded-full text-[10px] leading-[15px] text-center tabular-nums"
                  style={{ background: "var(--warn)", color: "var(--accent-ink)" }}>{tarefasPendentes}</span>
              )}
            </button>
          )}
          <button className="leitor-btn relative" aria-pressed={notas} title="Minhas anotações da aula" aria-label="Minhas anotações da aula" onClick={() => { setNotas(!notas); if (!notas) setTarefasAberto(false); }}>
            <NotebookPen size={16} />
            {!!aula?.anotacoes?.trim() && !notas && <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full" style={{ background: "var(--l-acento)" }} />}
          </button>
          {!editar && (
            <>
              <button className="leitor-btn hidden sm:inline-flex" title="Editar a transcrição" aria-label="Editar a transcrição" onClick={() => { setEditar(true); setPainel(null); }}><Pencil size={15} /></button>
              <button className="leitor-btn hidden sm:inline-flex" title="Baixar a transcrição (.md)" aria-label="Baixar a transcrição" onClick={() => aula && void baixarAula(aula)}><Download size={15} /></button>
            </>
          )}
        </div>
      </header>
      )}
      {aula && !editar && !foco && aula.situacao !== "lendo" && (
        <div className="leitor-aviso-faixa">
          <span style={{ color: "var(--l-suave)" }}>
            {aula.situacao === "concluida" ? "Aula concluída — folheando: não conta nos indicadores." : "Folheando: não conta nos indicadores nem muda a porcentagem."}
          </span>
          {aula.situacao === "pendente" && <button className="leitor-primario !h-8" data-cor onClick={() => void comecarAEstudar()}>Começar a estudar</button>}
        </div>
      )}

      <div className="flex-1 min-h-0 flex">
        <div className="relative flex-1 min-w-0">
          {editar && aula ? (
            <div className="h-full flex flex-col">
              <textarea className="flex-1 w-full resize-none bg-transparent outline-none p-4 md:p-8 font-mono text-sm leading-relaxed max-w-4xl mx-auto"
                value={aula.content} spellCheck lang="pt-BR" autoFocus
                onChange={(e) => patch({ content: e.target.value })} placeholder="# Título da aula&#10;&#10;Texto da transcrição em Markdown…" />
              <div className="shrink-0 px-4 py-1.5 text-xs opacity-60 flex justify-between max-w-4xl mx-auto w-full">
                <span>Markdown: # título, ## seção, **negrito**, _itálico_</span>
                <span>{nf.format(countWords(aula.content))} palavras · {salvo === "salvo" ? "salvo" : "salvando…"}</span>
              </div>
            </div>
          ) : blob && aula ? (
            <TextReader ref={reader} data={blob} format="md" startAt={local || (aula.location && /^p:\d+$/.test(aula.location) ? aula.location : null)} prefs={view}
              annotations={marcas} onNotaHover={setNotaHover}
              onTurn={(w, fwd) => tracker.current?.turn(w, fwd)}
              onView={(w, last) => tracker.current?.see(w, last)}
              onToc={setToc} onCapitulo={setFaltamCap} onNotaLivro={setNotaLivro} margem={{ note_id: aula.id }}
              onLocation={(loc, p, l) => {
                if (loc) setLocal(loc);
                setProgresso(p);
                if (l) setRotulo(l);
                if (!loc) return;
                if (aulaRef.current?.situacao !== "lendo") return; // folheando: não grava posição nem porcentagem
                posPendente.current = { loc, p };
                if (tPos.current) clearTimeout(tPos.current);
                tPos.current = setTimeout(salvarPos, 1200);
              }}
              onSelect={setSel} onWordCount={() => {}} onAnnotationClick={() => setPainel("destaques")}
              onAnnotationMoved={(mid, location) => {
                setMarcas((all) => all.map((x) => (x.id === mid ? { ...x, location } : x)));
                fire(supabase().from("notes").update({ location }).eq("id", mid));
              }} />
          ) : (
            <div className="p-10 opacity-60 text-sm">Abrindo a aula…</div>
          )}

          {painel === "sumario" && (
            <Sumario toc={toc} escolha="ultimo" atual={local.startsWith("p:") ? Number(local.slice(2)) : null}
              onIr={(l) => reader.current?.goTo(l)} onFechar={() => setPainel(null)}
              faltaTexto={aula?.situacao === "lendo" && aula.palavras
                ? `≈ ${fmtDuration((aula.palavras * (1 - progresso)) / ppmBase * 60)} de leitura pela frente` : null} />
          )}
          {painel === "aa" && <PrefsPanel prefs={prefs} setPrefs={setPrefs} />}
          {painel === "destaques" && (
            <aside className="leitor-painel absolute right-0 top-0 bottom-0 z-30 w-full sm:w-[400px] flex flex-col">
              <div className="leitor-painel-topo">
                <span className="leitor-painel-titulo"><Highlighter size={16} style={{ color: "var(--l-acento)" }} /> Destaques
                  {marcas.length > 0 && <span className="leitor-contador">{marcas.length}</span>}</span>
                <button className="leitor-btn leitor-redondo" onClick={() => setPainel(null)} aria-label="Fechar"><X size={17} /></button>
              </div>
              <div className="overflow-y-auto flex-1 p-4 space-y-3.5">
                {marcas.length === 0 && (
                  <div className="text-center px-6 py-12 text-sm leading-relaxed" style={{ color: "var(--l-suave)" }}>
                    <span className="mx-auto mb-4 w-12 h-12 rounded-full grid place-items-center" style={{ background: "var(--l-acento-suave)", color: "var(--l-acento)" }}><Highlighter size={20} /></span>
                    Selecione um trecho da aula para destacar e escrever o que ele provoca em você.
                    <div className="mt-2 text-xs" style={{ color: "var(--l-fraco)" }}>Cada destaque também vai para Notas › Aulas, para virar cartão depois.</div>
                  </div>
                )}
                {marcas.map((a) => (
                  <div key={a.id} className="leitor-destaque" style={{ "--c": HL_COLORS[a.color] ?? HL_COLORS.amarelo } as React.CSSProperties}>
                    <button title="Ir para o trecho" onClick={() => a.location && reader.current?.goTo(a.location)}>
                      “{a.quote.length > 280 ? a.quote.slice(0, 280) + "…" : a.quote}”
                    </button>
                    <textarea className="leitor-campo mt-3 min-h-[60px] resize-none" placeholder="O que este trecho diz para você?" defaultValue={a.note}
                      style={{ fieldSizing: "content" } as React.CSSProperties}
                      onBlur={(e) => {
                        const note = e.target.value;
                        if (note === a.note) return;
                        setMarcas((all) => all.map((x) => (x.id === a.id ? { ...x, note } : x)));
                        fire(supabase().from("notes").update({ content: note }).eq("id", a.id));
                      }} />
                    <div className="flex justify-end gap-1 mt-2">
                      <button className="leitor-btn !h-8 hover:!text-critical" title="Apagar o destaque" aria-label="Apagar o destaque"
                        onClick={() => {
                          setMarcas((all) => all.filter((x) => x.id !== a.id));
                          fire(supabase().from("notes").delete().eq("id", a.id));
                        }}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </aside>
          )}

          {!sel && !editar && <NotasBalao hover={notaHover} anotacoes={marcas} />}
          {!sel && !editar && <NotaLivroBalao nota={notaLivro} onFechar={() => setNotaLivroEstado(null)} />}
          {sel && !editar && (
            <div data-barra-selecao className="leitor-cartao absolute left-1/2 -translate-x-1/2 bottom-6 z-30 p-4 w-[min(620px,calc(100%-2rem))]">
              <p className="text-[13.5px] line-clamp-2 font-serif italic border-l-[3px] pl-3 transition-colors" style={{ borderColor: HL_COLORS[selColor], color: "var(--l-suave)" }}>“{sel.quote}”</p>
              <div className="flex gap-2.5 mt-3.5 items-center">
                <div className="flex gap-2 shrink-0 pl-0.5">
                  {Object.entries(HL_COLORS).map(([k, c]) => (
                    <button key={k} title={k} aria-label={`Destacar em ${k}`} aria-pressed={selColor === k} onClick={() => setSelColor(k)}
                      className="leitor-cor" style={{ "--c": c } as React.CSSProperties} />
                  ))}
                </div>
                <input className="leitor-campo" placeholder="Escreva o que pensou (opcional)" value={selNote} onChange={(e) => setSelNote(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && void marcarTrecho()} />
                <button className="leitor-primario" onClick={() => void marcarTrecho()} title="Destacar o trecho (vai também para Notas › Aulas, para virar cartão depois)">Destacar</button>
                <button className="leitor-btn leitor-redondo" onClick={citar} title="Levar o trecho para as suas anotações desta aula" aria-label="Levar para as anotações"><Quote size={15} /></button>
                <button className="leitor-btn leitor-redondo" onClick={() => setSel(null)} aria-label="Cancelar"><X size={16} /></button>
              </div>
            </div>
          )}
          {aviso && (
            <div role="status" className="toast absolute left-1/2 -translate-x-1/2 top-4 z-40 max-w-[calc(100vw-2rem)]">
              {aviso}
            </div>
          )}
          {dica && foco && <DicaNaoPerturbe onFechar={fecharDica} />}
        </div>

        {/* minhas anotações, ao lado do texto */}
        {notas && aula && (
          <aside className="leitor-painel fixed lg:static inset-y-0 right-0 z-40 w-[min(420px,92vw)] lg:w-[380px] shrink-0 flex flex-col pt-safe lg:pt-0"
            style={{ background: "var(--l-cartao)" }}>
            <div className="leitor-painel-topo">
              <span className="leitor-painel-titulo"><NotebookPen size={16} style={{ color: "var(--l-acento)" }} /> Minhas anotações</span>
              <span className="flex items-center gap-2">
                <span className="text-xs" style={{ color: "var(--l-fraco)" }}>{salvo === "salvo" ? "salvo" : "salvando…"}</span>
                <button onClick={() => setNotas(false)} className="leitor-btn leitor-redondo" aria-label="Fechar"><X size={17} /></button>
              </span>
            </div>
            <textarea className="flex-1 w-full resize-none bg-transparent outline-none px-5 py-4 text-[15px] leading-[1.7] placeholder:text-[var(--l-fraco)]"
              value={aula.anotacoes ?? ""} spellCheck lang="pt-BR"
              onChange={(e) => patch({ anotacoes: e.target.value })}
              placeholder={"Suas anotações desta aula…\n\nDica: selecione um trecho do texto e toque em “Levar para as anotações” para citar."} />
            <div className="shrink-0 px-5 py-2.5 text-xs flex justify-between" style={{ borderTop: "1px solid var(--l-linha)", color: "var(--l-fraco)" }}>
              <span>{nf.format(countWords(aula.anotacoes ?? ""))} palavras</span>
            </div>
          </aside>
        )}
      </div>

      {aula && (
        <TarefasDaAula aula={{ id: aula.id, title: aula.title, pasta_id: (aula as { pasta_id?: string | null }).pasta_id ?? null, situacao: aula.situacao }}
          aberto={tarefasAberto} onFechar={() => setTarefasAberto(false)} onPendentes={setTarefasPendentes} avisar={setAviso} />
      )}

      {!editar && (
        <footer className={`leitor-rodape transition-opacity ${foco ? "opacity-30 hover:opacity-100" : ""}`}>
          <button className="leitor-btn" onClick={() => reader.current?.prev()} aria-label="Página anterior"><ChevronLeft size={16} /></button>
          <div className="leitor-progresso" title={`${Math.round(progresso * 100)}% da aula`}><span style={{ width: `${progresso * 100}%` }} /></div>
          {faltamCap !== null && <span className="whitespace-nowrap tabular-nums" title="Páginas que faltam até a próxima parte da aula">{textoFaltamNoCapitulo(faltamCap, "trecho")}</span>}
          <button className="leitor-btn" onClick={() => reader.current?.next()} aria-label="Próxima página"><ChevronRight size={16} /></button>
          {foco && (
            <>
              <span className="hidden sm:flex items-center gap-3 tabular-nums font-mono ml-1" title="Esta sessão de leitura">
                <span>{fmtClock(sessao.seconds)}</span><span>{nf.format(sessao.words)} pal.</span>
                {aula?.situacao === "lendo" && <span>{Math.round(progresso * 100)}%</span>}
              </span>
              <button className="leitor-btn !h-7 !text-[11.5px]" aria-pressed={notas} title="Minhas anotações" onClick={() => setNotas(!notas)}>
                <NotebookPen size={12} /> <span className="hidden sm:inline">anotações</span>
              </button>
              <SairDoFoco onClick={sairFoco} />
            </>
          )}
        </footer>
      )}
    </div>
  );
}
