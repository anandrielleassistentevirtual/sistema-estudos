"use client";
/**
 * O processo de criação de um cartão, uma pergunta por vez (Ahrens):
 *   1. De onde veio      — o livro, a página e (se quiser) o trecho exato; ou "uma ideia minha"
 *   2. Com as suas palavras — explicar sem copiar (dá para esconder o trecho e escrever de memória)
 *   3. Por que importa   — o que isso muda no que você pensa, faz ou vai escrever
 *   4. Em uma frase      — o título: uma afirmação, destilada do que você acabou de escrever
 *   5. Onde mora         — o lugar na caixa (tema novo ou depois de um cartão) e as ligações, cada uma com o porquê
 *   6. O cartão          — tudo montado num cartão 4x6, para o último retoque antes de guardar
 * Nada vai para o banco antes do fim; o rascunho fica guardado no aparelho (fechar sem querer não perde nada).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, Link2, X } from "lucide-react";
import { Cartao } from "./cartao";
import { TINTAS, compararNumero, proximoFilho, proximoTema, type Letra } from "@/lib/fichario";
import { bookName } from "@/lib/folders";
import { locationLabel } from "@/lib/zettel";
import { countWords } from "@/lib/text";
import type { Book, Note } from "@/lib/types";

type Livro = Pick<Book, "id" | "title" | "author">;
const RELACOES = ["conversa com", "completa", "contradiz", "é um exemplo de", "explica"] as const;
type Ligacao = { titulo: string; numero: string | null; relacao: string; porque: string };

export type Inicio = {
  book_id?: string | null;
  location?: string;
  quote?: string;
  /** o que já está escrito com as palavras da pessoa (a síntese da margem, o comentário do destaque) */
  palavras?: string;
};
export type NovoCartao = Pick<Note, "title" | "content" | "quote" | "book_id" | "location" | "numero" | "tinta">;

type Rascunho = {
  passo: number;
  fonte: "livro" | "minha";
  book_id: string;
  pagina: string;
  quote: string;
  palavras: string;
  porque: string;
  titulo: string;
  lugar: string; // "tema" ou o número do cartão que este continua
  ligacoes: Ligacao[];
  tinta: string;
};

const PASSOS = ["De onde veio", "Com as suas palavras", "Por que importa", "Em uma frase", "Onde mora", "O cartão"];

/** página escrita à mão ("p. 42") pode ser editada; a do leitor ("p:3") e o EPUB ficam como vieram */
const pagEditavel = (loc: string) => !loc.startsWith("p:") && !loc.startsWith("epubcfi");

export function ProcessoDeCriacao({ chave, inicio = {}, fonteFixa, livros = [], cartoes, letra, onGuardar, onCancelar }: {
  /** identifica o rascunho no aparelho (ex.: a marca de onde veio) */
  chave: string;
  inicio?: Inicio;
  /** na mesa de um livro ou de uma aula: a fonte já é ela (quem chama prende o cartão a ela) */
  fonteFixa?: { rotulo: string } | null;
  /** no Fichário: os livros para escolher a fonte */
  livros?: Livro[];
  cartoes: Note[];
  letra: Letra;
  onGuardar: (c: NovoCartao) => Promise<void>;
  onCancelar: () => void;
}) {
  const guardado = `fichario-rascunho:${chave}`;
  const vazio: Rascunho = {
    passo: 0, fonte: fonteFixa || inicio.book_id ? "livro" : "minha", book_id: inicio.book_id ?? "",
    pagina: inicio.location ?? "", quote: inicio.quote ?? "", palavras: inicio.palavras ?? "", porque: "", titulo: "",
    lugar: "tema", ligacoes: [], tinta: "grafite",
  };
  const [r, setR] = useState<Rascunho>(vazio);
  const [recuperado, setRecuperado] = useState(false);
  const [semTrecho, setSemTrecho] = useState(false);
  const [busca, setBusca] = useState("");
  const [final, setFinal] = useState<Note | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const campo = useRef<HTMLTextAreaElement & HTMLInputElement>(null);

  // o rascunho deste cartão, se a pessoa já tinha começado
  useEffect(() => {
    try {
      const s = localStorage.getItem(guardado);
      if (s) { setR({ ...vazio, ...(JSON.parse(s) as Rascunho) }); setRecuperado(true); }
    } catch {}
  }, [guardado]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { localStorage.setItem(guardado, JSON.stringify(r)); } catch {} }, [r, guardado]);
  // o campo do passo já vem com o cursor (antes da tela aparecer: nenhuma letra digitada se perde)
  useLayoutEffect(() => { campo.current?.focus(); }, [r.passo]);

  const set = (p: Partial<Rascunho>) => setR((x) => ({ ...x, ...p }));
  const livro = livros.find((b) => b.id === r.book_id) ?? null;
  const daFonte = !!fonteFixa || (r.fonte === "livro" && !!livro);
  const rotuloFonte = fonteFixa?.rotulo ?? (livro ? bookName(livro) : "");

  const numero = useMemo(() => (r.lugar === "tema" ? proximoTema(cartoes) : proximoFilho(r.lugar, cartoes)), [r.lugar, cartoes]);
  const lugares = useMemo(() => cartoes.filter((c) => c.numero).sort((a, b) => compararNumero(a.numero, b.numero)), [cartoes]);
  const sugestoes = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!q) return [];
    const ja = new Set(r.ligacoes.map((l) => l.titulo.toLowerCase()));
    return cartoes.filter((c) => c.title.trim() && !ja.has(c.title.trim().toLowerCase()) && (c.title.toLowerCase().includes(q) || c.numero === q)).slice(0, 6);
  }, [busca, cartoes, r.ligacoes]);

  /** o corpo do cartão: as palavras, o porquê e as ligações (no formato que o editor e o roteiro reconhecem) */
  function montar(): Note {
    const linhas = [r.palavras.trim()];
    if (r.porque.trim()) linhas.push(`Por que importa: ${r.porque.trim()}`);
    for (const l of r.ligacoes) linhas.push(`→ [[${l.titulo}]] — ${l.relacao}${l.porque.trim() ? `: ${l.porque.trim()}` : ""}`);
    const loc = daFonte ? (pagEditavel(r.pagina) ? (r.pagina.trim() ? `p. ${r.pagina.trim().replace(/^p\.\s*/i, "")}` : "") : r.pagina) : "";
    return {
      id: "rascunho", kind: "atomica", folder: "", professor: "", course: "", created_at: "", updated_at: "",
      title: r.titulo.trim(), content: linhas.filter(Boolean).join("\n"), quote: daFonte ? r.quote.trim() : "",
      book_id: !fonteFixa && daFonte && livro ? livro.id : null, location: loc, numero, tinta: r.tinta,
    };
  }

  const pronto = [
    !!fonteFixa || r.fonte === "minha" || !!livro,
    r.palavras.trim().length > 0,
    true,
    r.titulo.trim().length > 0,
    true,
    true,
  ];
  const ir = (passo: number) => {
    if (passo === 5) setFinal(montar());
    set({ passo });
  };
  const avancar = () => { if (pronto[r.passo] && r.passo < 5) ir(r.passo + 1); };

  async function guardar() {
    const c = final ?? montar();
    if (!c.title.trim() && !c.content.trim()) { setErro("O cartão está em branco."); return; }
    if (cartoes.some((x) => x.numero?.toLowerCase() === c.numero?.toLowerCase())) { setErro(`O número ${c.numero} já existe. Volte a “Onde mora” e escolha outro lugar.`); return; }
    setGuardando(true);
    setErro(null);
    try {
      await onGuardar({ title: c.title, content: c.content, quote: c.quote, book_id: c.book_id, location: c.location, numero: c.numero, tinta: c.tinta });
      try { localStorage.removeItem(guardado); } catch {}
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível guardar.");
      setGuardando(false);
    }
  }

  function cancelar() {
    const algo = r.palavras.trim() !== (inicio.palavras ?? "").trim() || r.titulo.trim() || r.porque.trim();
    if (algo && !confirm("Sair do processo? O rascunho fica guardado neste aparelho para você continuar depois.")) return;
    onCancelar();
  }
  function descartar() {
    if (!confirm("Descartar este rascunho?")) return;
    try { localStorage.removeItem(guardado); } catch {}
    onCancelar();
  }

  const atalho = (e: React.KeyboardEvent) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); avancar(); } };
  const trecho = daFonte && r.quote.trim() ? (
    <div className="mb-4">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="label">O trecho</span>
        <button type="button" className="text-xs text-muted hover:text-ink inline-flex items-center gap-1" onClick={() => setSemTrecho((v) => !v)}>
          {semTrecho ? <><Eye size={12} /> Mostrar</> : <><EyeOff size={12} /> Esconder e escrever de memória</>}
        </button>
      </div>
      {!semTrecho && <blockquote className="italic text-[0.95rem] leading-relaxed border-l-[3px] border-[var(--ama-3)] pl-3 text-muted">“{r.quote.trim()}”</blockquote>}
    </div>
  ) : null;

  return (
    <section className="card p-4 sm:p-6" aria-label="Criar um cartão" onKeyDown={atalho}>
      {/* os passos */}
      <div className="flex items-center justify-between gap-3 mb-1">
        <span className="label">Passo {r.passo + 1} de {PASSOS.length}</span>
        <div className="flex items-center gap-1">
          {recuperado && <span className="text-xs text-faint mr-1">rascunho recuperado</span>}
          {recuperado && <button className="btn btn-ghost px-2 py-0.5 text-xs" onClick={descartar}>Descartar</button>}
          <button className="btn btn-ghost px-1.5 py-0.5" onClick={cancelar} title="Sair (o rascunho fica guardado)" aria-label="Sair"><X size={16} /></button>
        </div>
      </div>
      <ol className="flex gap-1 mb-5" aria-label="Passos">
        {PASSOS.map((p, i) => (
          <li key={p} className="flex-1">
            <button type="button" title={p} aria-current={i === r.passo ? "step" : undefined}
              disabled={i > r.passo && !pronto.slice(0, i).every(Boolean)}
              onClick={() => ir(i)}
              className={`w-full h-1.5 rounded-full transition-colors ${i < r.passo ? "bg-[var(--good)]" : i === r.passo ? "bg-accent" : "bg-line"} disabled:cursor-default`} />
          </li>
        ))}
      </ol>

      <h2 className="text-[1.35rem] font-semibold tracking-[-0.02em] leading-snug mb-1.5">{
        ["De onde veio esta ideia?", "O que você entendeu?", "Por que isso importa?", "Diga em uma frase.", "Onde ela mora na sua caixa?", "O seu cartão."][r.passo]
      }</h2>

      {r.passo === 0 && (
        <div className="space-y-4">
          <p className="text-sm text-muted">Guardar a fonte é o que deixa você achar o trecho de novo daqui a anos.</p>
          {fonteFixa ? (
            <p className="text-sm"><span className="text-muted">Fonte:</span> <b className="font-medium">{fonteFixa.rotulo}</b></p>
          ) : (
            <div className="seg seg-md" role="group" aria-label="Fonte">
              <button type="button" aria-pressed={r.fonte === "livro"} onClick={() => set({ fonte: "livro" })}>De um livro</button>
              <button type="button" aria-pressed={r.fonte === "minha"} onClick={() => set({ fonte: "minha" })}>Uma ideia minha</button>
            </div>
          )}
          {(fonteFixa || r.fonte === "livro") && (
            <>
              {!fonteFixa && (
                <select className="input" value={r.book_id} onChange={(e) => set({ book_id: e.target.value })} aria-label="Livro">
                  <option value="">— escolha o livro —</option>
                  {livros.map((b) => <option key={b.id} value={b.id}>{bookName(b)}</option>)}
                </select>
              )}
              <div className="grid sm:grid-cols-[9rem_1fr] gap-3">
                <label className="space-y-1"><span className="label">Página</span>
                  {pagEditavel(r.pagina) ? (
                    <input ref={campo} className="input" value={r.pagina.replace(/^p\.\s*/i, "")} placeholder="ex.: 42" onChange={(e) => set({ pagina: e.target.value })} />
                  ) : <p className="text-sm py-2">{locationLabel(r.pagina)}</p>}
                </label>
                <label className="space-y-1"><span className="label">O trecho exato <span className="text-faint">(opcional)</span></span>
                  <textarea className="input min-h-[84px]" value={r.quote} onChange={(e) => set({ quote: e.target.value })}
                    placeholder="Copie só se as palavras do autor importam. Senão, deixe em branco." style={{ fieldSizing: "content" } as React.CSSProperties} />
                </label>
              </div>
            </>
          )}
          {!fonteFixa && r.fonte === "minha" && <p className="text-sm text-muted">Uma ideia sua não precisa de fonte. Siga em frente.</p>}
        </div>
      )}

      {r.passo === 1 && (
        <div>
          <p className="text-sm text-muted mb-4">Explique como explicaria a um amigo, sem copiar o autor. Se travar, é sinal de que ainda não entendeu — e é exatamente aí que se aprende.</p>
          {trecho}
          <textarea ref={campo} className="input min-h-[160px] text-[1rem] leading-relaxed" value={r.palavras} spellCheck lang="pt-BR"
            onChange={(e) => set({ palavras: e.target.value })} placeholder="Com as suas palavras…" style={{ fieldSizing: "content" } as React.CSSProperties} />
          <p className="text-xs text-faint mt-1.5">{countWords(r.palavras)} palavras · um cartão cabe umas 100. Menos é mais.</p>
        </div>
      )}

      {r.passo === 2 && (
        <div>
          <p className="text-sm text-muted mb-3">Algumas perguntas para puxar o fio (responda a que fizer sentido):</p>
          <ul className="text-sm text-muted mb-4 space-y-1 list-disc pl-5">
            <li>O que isso muda no que você pensa ou faz?</li>
            <li>Que pergunta isso responde? Onde você usaria esta ideia?</li>
            <li>Em que isso discorda do que você achava antes?</li>
          </ul>
          <textarea ref={campo} className="input min-h-[110px] text-[1rem] leading-relaxed" value={r.porque} spellCheck lang="pt-BR"
            onChange={(e) => set({ porque: e.target.value })} placeholder="Isso importa porque…" style={{ fieldSizing: "content" } as React.CSSProperties} />
        </div>
      )}

      {r.passo === 3 && (
        <div>
          <p className="text-sm text-muted mb-3">O título é a ideia inteira numa frase: uma afirmação, não um assunto. É por ele que você vai achar e ligar este cartão.</p>
          <div className="grid sm:grid-cols-2 gap-2 text-sm mb-4">
            <p className="rounded-lg border border-line px-3 py-2"><span className="text-critical text-xs block mb-0.5">Assunto</span>Hábitos</p>
            <p className="rounded-lg border border-line px-3 py-2"><span className="text-[var(--good)] text-xs block mb-0.5">Afirmação</span>Hábitos mudam pela identidade, não pela meta</p>
          </div>
          <div className="rounded-lg bg-surface-2 px-3 py-2 text-sm text-muted mb-3 whitespace-pre-wrap line-clamp-5">{r.palavras.trim()}</div>
          <input ref={campo} className="input text-[1.05rem]" value={r.titulo} spellCheck lang="pt-BR"
            onChange={(e) => set({ titulo: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); avancar(); } }}
            placeholder="A ideia numa frase" />
        </div>
      )}

      {r.passo === 4 && (
        <div className="space-y-5">
          <div>
            <p className="text-sm text-muted mb-2">É um assunto novo, ou continua um cartão que você já tem? O cartão fica logo atrás daquele que ele continua.</p>
            {cartoes.length === 0 ? (
              <p className="text-sm">É o seu primeiro cartão: ele abre o tema <b>1</b>. 🎉</p>
            ) : (
              <label className="flex flex-wrap items-center gap-2 text-sm">
                <select className="input w-auto max-w-full" value={r.lugar} onChange={(e) => set({ lugar: e.target.value })} aria-label="Lugar na caixa">
                  <option value="tema">Um tema novo</option>
                  {lugares.map((c) => <option key={c.id} value={c.numero!}>continua {c.numero} · {c.title.slice(0, 50) || "sem título"}</option>)}
                </select>
                <span className="text-muted">→ este cartão será o <b className="font-mono text-ink">{numero}</b></span>
              </label>
            )}
          </div>
          {cartoes.length > 0 && (
            <div>
              <p className="text-sm text-muted mb-2">Com quais cartões ele se liga? Diga sempre <i>por quê</i> — é a ligação que faz a ideia render.</p>
              <div className="relative">
                <Link2 size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
                <input ref={campo} className="input pl-8" placeholder="Buscar um cartão pelo título ou número" value={busca} onChange={(e) => setBusca(e.target.value)} />
                {sugestoes.length > 0 && (
                  <ul className="popover absolute z-20 left-0 right-0 mt-1 card p-1 max-h-64 overflow-y-auto">
                    {sugestoes.map((c) => (
                      <li key={c.id}>
                        <button type="button" className="w-full text-left px-2 py-1.5 rounded-md hover:bg-surface-2 text-sm flex gap-2"
                          onClick={() => { set({ ligacoes: [...r.ligacoes, { titulo: c.title.trim(), numero: c.numero ?? null, relacao: "conversa com", porque: "" }] }); setBusca(""); }}>
                          <span className="font-mono text-xs text-faint shrink-0 pt-0.5">{c.numero}</span><span className="truncate">{c.title}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <ul className="mt-3 space-y-3">
                {r.ligacoes.map((l, i) => {
                  const muda = (p: Partial<Ligacao>) => set({ ligacoes: r.ligacoes.map((x, j) => (j === i ? { ...x, ...p } : x)) });
                  return (
                    <li key={l.titulo} className="rounded-lg border border-line p-3">
                      <div className="flex items-start gap-2">
                        <span className="text-sm flex-1"><span className="text-muted">Este cartão</span>{" "}
                          <select className="input inline-block w-auto py-0.5 px-1.5 text-sm" value={l.relacao} onChange={(e) => muda({ relacao: e.target.value })} aria-label="Relação">
                            {RELACOES.map((x) => <option key={x}>{x}</option>)}
                          </select>{" "}
                          <span className="font-mono text-xs text-faint">{l.numero}</span> <b className="font-medium">{l.titulo}</b>
                        </span>
                        <button type="button" className="p-1 text-faint hover:text-critical" aria-label="Tirar a ligação" onClick={() => set({ ligacoes: r.ligacoes.filter((_, j) => j !== i) })}><X size={14} /></button>
                      </div>
                      <input className="input mt-2 text-sm" value={l.porque} onChange={(e) => muda({ porque: e.target.value })} placeholder="porque…" />
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}

      {r.passo === 5 && final && (
        <div className="space-y-3">
          <p className="text-sm text-muted">Aqui está, montado. Dê o último retoque direto no cartão, escolha a tinta e guarde.</p>
          <Cartao cartao={final} letra={letra}
            fonte={daFonte && rotuloFonte ? <><span className="truncate">{rotuloFonte}</span><span className="shrink-0">{locationLabel(final.location ?? "")}</span></> : undefined}
            onPatch={(p) => setFinal((f) => (f ? { ...f, ...p } : f))} />
          <div className="flex items-center gap-1.5" role="group" aria-label="Tinta">
            {TINTAS.map((t) => (
              <button key={t.id} type="button" title={t.nome} aria-label={`Tinta ${t.nome}`} aria-pressed={(final.tinta ?? "grafite") === t.id}
                className="tinta-ponto" data-tinta={t.id} onClick={() => { set({ tinta: t.id }); setFinal({ ...final, tinta: t.id }); }} />
            ))}
          </div>
        </div>
      )}

      {erro && <p className="text-sm text-critical mt-3">{erro}</p>}

      <div className="flex items-center justify-between gap-2 mt-6">
        {r.passo > 0 ? <button className="btn btn-ghost" onClick={() => ir(r.passo - 1)}><ArrowLeft size={15} /> Voltar</button> : <span />}
        <div className="flex items-center gap-2">
          {r.passo < 5 && r.passo !== 0 && r.passo !== 1 && r.passo !== 3 && (
            <button className="btn btn-ghost text-sm" onClick={() => ir(r.passo + 1)}>Pular</button>
          )}
          {r.passo < 5 ? (
            <button className="btn btn-primary" disabled={!pronto[r.passo]} onClick={avancar} title="Ctrl + Enter">Próximo <ArrowRight size={15} /></button>
          ) : (
            <button className="btn btn-primary" disabled={guardando} onClick={() => void guardar()}><Check size={15} /> {guardando ? "Guardando…" : "Guardar no fichário"}</button>
          )}
        </div>
      </div>
    </section>
  );
}
