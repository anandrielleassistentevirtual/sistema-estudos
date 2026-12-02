"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, BookOpen, Check, Download, Pencil, Plus, RotateCcw, Sparkles } from "lucide-react";
import { Empty, Page } from "@/components/page";
import { NotasTabs } from "@/components/notas-tabs";
import { CartaoMini } from "@/components/fichario/cartao";
import { EditorDeCartao } from "@/components/fichario/editor";
import { LiteraryModal, type BookLite } from "@/components/literary-modal";
import { HL_COLORS } from "@/components/reader/types";
import { supabase } from "@/lib/supabase/client";
import { todas } from "@/lib/supabase/todas";
import { baixarArquivo } from "@/lib/baixar";
import { bookName } from "@/lib/folders";
import { locationLabel, setStatus } from "@/lib/zettel";
import { cartaoVazio, useCartoes, useLetra } from "@/lib/fichario";
import type { Note } from "@/lib/types";

/** Uma marca do livro: um destaque/trecho (nota literária) ou uma nota de margem. */
type Marca = {
  tipo: "trecho" | "margem";
  id: string;
  quote: string;
  texto: string;
  /** o começo do parágrafo onde a margem foi escrita */
  paragrafo: string;
  location: string;
  ordem: number;
  criada: string;
  processada: boolean;
  nota?: Note;
};
type MargemLinha = { id: string; texto: string; trecho: string; pagina: number | null; processada: boolean | null; updated_at: string };

/** ordem de leitura: página do leitor, depois "p. 42" escrito à mão; o resto no fim */
function ordemDe(loc: string) {
  const r = loc.match(/^p:(\d+)$/);
  if (r) return Number(r[1]) + 1;
  const m = loc.match(/(\d+)/);
  return m ? Number(m[1]) : 1e9;
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/**
 * A mesa de processar um livro (Ahrens: das notas literárias às permanentes). À esquerda as marcas que a leitura
 * deixou (destaques, margens, trechos anotados à mão); à direita o cartão que se está escrevendo. Cada marca vira um
 * cartão — com as suas palavras — ou fica de lado. Embaixo, os cartões que já saíram deste livro.
 */
export default function MesaDoLivro() {
  const { id } = useParams<{ id: string }>();
  const { cartoes, pronto: cartoesProntos, salvando, criar, atualizar, apagar, renomear } = useCartoes();
  const [letra] = useLetra();
  const [livro, setLivro] = useState<BookLite | null>(null);
  const [notas, setNotas] = useState<Note[]>([]);
  const [margens, setMargens] = useState<MargemLinha[]>([]);
  const [pronto, setPronto] = useState(false);
  const [filtro, setFiltro] = useState<"pendentes" | "todas">("pendentes");
  const [atualId, setAtualId] = useState<string | null>(null);
  const [editando, setEditando] = useState<Note | "nova" | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const mesa = useRef<HTMLDivElement>(null);
  // de que marca saiu o cartão que está na mesa (se for largado vazio, a marca volta a esperar)
  const origem = useRef<Marca | null>(null);

  const carregar = useCallback(async () => {
    const sb = supabase();
    const [b, n, m] = await Promise.all([
      sb.from("books").select("id,title,author,format,folder_id").eq("id", id).single(),
      todas<Note>((de, ate) => sb.from("notes").select("*").eq("kind", "literaria").eq("book_id", id).order("id").range(de, ate)),
      todas<MargemLinha>((de, ate) => sb.from("margens").select("id,texto,trecho,pagina,processada,updated_at").eq("book_id", id).order("id").range(de, ate)).catch(() => []),
    ]);
    setLivro((b.data as BookLite) ?? null);
    setNotas(n);
    setMargens(m);
    setPronto(true);
  }, [id]);
  useEffect(() => { void carregar(); }, [carregar]);

  const marcas = useMemo<Marca[]>(() => [
    ...notas.map((n) => ({
      tipo: "trecho" as const, id: n.id, quote: n.quote ?? "", texto: n.content, paragrafo: "", location: n.location ?? "",
      ordem: ordemDe(n.location ?? ""), criada: n.created_at, processada: n.status === "concluida", nota: n,
    })),
    ...margens.map((m) => ({
      tipo: "margem" as const, id: m.id, quote: "", texto: m.texto, paragrafo: m.trecho, location: m.pagina ? `p:${m.pagina - 1}` : "",
      ordem: m.pagina ?? 1e9, criada: m.updated_at, processada: !!m.processada,
    })),
  ].sort((a, b) => a.ordem - b.ordem || a.criada.localeCompare(b.criada)), [notas, margens]);
  const pendentes = marcas.filter((m) => !m.processada);
  const vistas = filtro === "pendentes" ? pendentes : marcas;

  const doLivro = useMemo(() => cartoes.filter((c) => c.book_id === id), [cartoes, id]);
  const atual = cartoes.find((c) => c.id === atualId) ?? null;
  const atualRef = useRef<Note | null>(null);
  atualRef.current = atual;

  async function marcar(m: Marca, processada: boolean) {
    if (m.tipo === "trecho") {
      setNotas((all) => all.map((n) => (n.id === m.id ? { ...n, status: processada ? "concluida" : "a_tratar" } : n)));
      await setStatus({ id: m.id }, processada ? "concluida" : "a_tratar");
    } else {
      setMargens((all) => all.map((x) => (x.id === m.id ? { ...x, processada } : x)));
      await supabase().from("margens").update({ processada }).eq("id", m.id);
    }
  }

  /** o cartão que sai da mesa sem nada escrito não fica no fichário (e a marca de onde veio volta a esperar) */
  const largarSeVazio = useCallback(async () => {
    const c = atualRef.current;
    if (!c || !cartaoVazio(c)) return;
    const o = origem.current;
    origem.current = null;
    await apagar(c.id);
    if (o) await marcar(o, false);
  }, [apagar]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { void largarSeVazio(); }, [largarSeVazio]);

  function levarParaMesa(cid: string) {
    setAtualId(cid);
    setAviso(null);
    // no celular a mesa fica embaixo das marcas: rola até ela
    requestAnimationFrame(() => { if (window.innerWidth < 1024) mesa.current?.scrollIntoView({ behavior: "smooth", block: "start" }); });
  }

  async function virarCartao(m: Marca) {
    await largarSeVazio();
    const c = await criar({
      book_id: id, location: m.location, quote: m.quote, content: m.texto.trim(),
      source_id: m.tipo === "trecho" ? m.id : null,
    });
    origem.current = m;
    await marcar(m, true);
    levarParaMesa(c.id);
  }

  async function cartaoEmBranco() {
    await largarSeVazio();
    origem.current = null;
    const c = await criar({ book_id: id });
    levarParaMesa(c.id);
  }

  async function abrirCartao(cid: string) {
    if (cid === atualId) return;
    await largarSeVazio();
    origem.current = null;
    levarParaMesa(cid);
  }

  function guardar() {
    if (atual && cartaoVazio(atual)) {
      setAviso("O cartão ainda está sem as suas palavras. Escreva ao menos o título — ou apague o cartão.");
      return;
    }
    origem.current = null;
    setAtualId(null);
    setAviso(null);
  }

  async function removerAtual() {
    if (!atual) return;
    if (!cartaoVazio(atual) && !confirm(`Apagar o cartão ${atual.numero ?? ""}?`)) return;
    const o = origem.current;
    origem.current = null;
    await apagar(atual.id);
    if (o) await marcar(o, false);
    setAtualId(null);
  }

  function exportar() {
    if (!livro) return;
    const md = [
      `# ${bookName(livro)}`, "",
      "## Cartões", "",
      ...doLivro.flatMap((c) => [`### ${c.numero ?? ""} ${c.title}`, "", c.quote?.trim() ? `> ${c.quote.trim().replace(/\n/g, "\n> ")}\n` : "", c.content, c.location ? `\n_${locationLabel(c.location)}_` : "", ""]),
      "## Marcas", "",
      ...marcas.flatMap((m) => [`- ${locationLabel(m.location) || "—"}${m.quote ? ` · “${m.quote}”` : ""}${m.texto ? ` — ${m.texto}` : ""}`]),
    ].join("\n");
    const nome = `${bookName(livro).replace(/[\\/:*?"<>|]/g, "-")} - cartões.md`;
    baixarArquivo(new File([md], nome, { type: "text/markdown" }), nome);
  }

  if (pronto && !livro) {
    return <Page tabs={<NotasTabs />} title="Livro"><Empty>Livro não encontrado. <Link className="text-accent" href="/notas/livros">Voltar aos livros</Link></Empty></Page>;
  }

  return (
    <Page tabs={<NotasTabs />}
      title={livro?.title ?? "…"}
      subtitle={livro && <>
        <Link href="/notas/livros" className="inline-flex items-center gap-1 hover:text-ink"><ArrowLeft size={13} /> Livros</Link>
        {livro.author ? <> · {livro.author}</> : null}
        {pronto && <> · {plural(pendentes.length, "marca", "marcas")} por processar · {plural(doLivro.length, "cartão", "cartões")}</>}
      </>}
      ajuda={<>
        <p>Processar é transformar o que você marcou em cartões. Para cada marca, pergunte: <i>isto me diz algo que eu quero lembrar e usar?</i></p>
        <p className="mt-2">Se sim, “Virar cartão” e escreva a ideia com as suas palavras. Se não, “Deixar de lado” — a maioria das marcas fica de lado, e isso é o filtro funcionando.</p>
        <p className="mt-2">Livro físico ou sem marcas? Escreva os cartões direto, de memória: o que você lembra é o que importou.</p>
      </>}
      actions={<>
        {livro && livro.format !== "fisico" && <Link className="btn btn-ghost" href={`/ler/${id}`}><BookOpen size={15} /> Abrir o livro</Link>}
        <button className="btn btn-ghost px-2" title="Exportar marcas e cartões (.md)" aria-label="Exportar" onClick={exportar} disabled={!marcas.length && !doLivro.length}><Download size={15} /></button>
        <button className="btn" onClick={() => setEditando("nova")} title="Anotar um trecho do livro físico"><Plus size={15} /> Marca</button>
        <button className="btn btn-primary" onClick={() => void cartaoEmBranco()}><Plus size={15} /> Cartão</button>
      </>}>
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,600px)] gap-5 lg:gap-6 items-start">
        {/* as marcas */}
        <section aria-label="Marcas" className="min-w-0">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="card-title">Marcas</h2>
            <div className="seg" role="group" aria-label="Mostrar">
              <button type="button" aria-pressed={filtro === "pendentes"} onClick={() => setFiltro("pendentes")}>Por processar <span className="tabular-nums">{pendentes.length}</span></button>
              <button type="button" aria-pressed={filtro === "todas"} onClick={() => setFiltro("todas")}>Todas <span className="tabular-nums">{marcas.length}</span></button>
            </div>
          </div>
          {!pronto ? null : vistas.length === 0 ? (
            <Empty icone={marcas.length ? Sparkles : undefined}>
              {marcas.length ? "Todas as marcas deste livro já foram processadas." : (
                <>Nenhuma marca deste livro. Destaque trechos ou escreva na margem do leitor — ou, se é um livro físico, use <b>+ Marca</b>
                  para anotar um trecho, ou escreva os cartões direto com <b>+ Cartão</b>.</>
              )}
            </Empty>
          ) : (
            <ul className="space-y-2.5">
              {vistas.map((m) => {
                const saiu = m.tipo === "trecho" ? cartoes.filter((c) => c.source_id === m.id) : [];
                return (
                  <li key={`${m.tipo}-${m.id}`} className={`card p-3.5 group ${m.processada ? "opacity-60" : ""}`}>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-faint mb-1.5">
                      <span>{m.tipo === "margem" ? "Margem" : m.nota?.annotation_id ? "Destaque" : "Trecho"}{m.location ? ` · ${locationLabel(m.location)}` : ""}</span>
                      {m.tipo === "trecho" && m.nota && (
                        <button className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 -m-1 hover:text-ink" title="Editar a marca" aria-label="Editar a marca" onClick={() => setEditando(m.nota!)}><Pencil size={12} /></button>
                      )}
                    </div>
                    {m.quote && <p className="font-serif text-[0.98rem] leading-relaxed border-l-[3px] pl-2.5" style={{ borderColor: HL_COLORS.amarelo }}>“{m.quote}”</p>}
                    {m.paragrafo && <p className="text-xs text-faint italic line-clamp-2 mb-1">{m.paragrafo}…</p>}
                    {m.texto && <p className={`text-sm leading-relaxed whitespace-pre-wrap ${m.quote ? "mt-2" : ""}`}>{m.texto}</p>}
                    <div className="flex flex-wrap items-center gap-1.5 mt-3">
                      {!m.processada ? (
                        <>
                          <button className="btn py-1 text-sm" onClick={() => void virarCartao(m)}><Plus size={14} /> Virar cartão</button>
                          <button className="btn btn-ghost py-1 text-sm" onClick={() => void marcar(m, true)} title="Esta marca não vira cartão"><Check size={14} /> Deixar de lado</button>
                        </>
                      ) : (
                        <>
                          {saiu.map((c) => (
                            <button key={c.id} className="inline-flex items-center gap-1 rounded-md bg-accent-soft px-2 py-0.5 text-xs hover:underline" onClick={() => void abrirCartao(c.id)}>
                              <span className="font-mono">{c.numero}</span> {c.title || "sem título"}
                            </button>
                          ))}
                          {!saiu.length && <span className="text-xs text-faint">{m.tipo === "margem" ? "processada" : "deixada de lado"}</span>}
                          <button className="btn btn-ghost py-0.5 px-1.5 text-xs ml-auto" onClick={() => void marcar(m, false)} title="Voltar para “por processar”"><RotateCcw size={12} /> Reabrir</button>
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* a mesa: o cartão que está sendo escrito */}
        <section ref={mesa} aria-label="Cartão" className="min-w-0 lg:sticky lg:top-4 scroll-mt-4">
          {atual ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="card-title">Na mesa</h2>
                <button className="btn btn-primary py-1" onClick={guardar}><Check size={14} /> Guardar no fichário</button>
              </div>
              {aviso && <p className="text-sm text-critical">{aviso}</p>}
              <EditorDeCartao
                cartao={atual} cartoes={cartoes} livro={livro} letra={letra} salvando={salvando} linkDoLivro={false}
                onPatch={(p) => atualizar(atual.id, p)}
                onRenomear={(a, n) => renomear(atual.id, a, n)}
                onApagar={() => void removerAtual()}
                onAbrir={(cid) => { const c = cartoes.find((x) => x.id === cid); if (c?.book_id === id) void abrirCartao(cid); else window.location.href = `/notas?id=${cid}`; }}
                onContinuar={async (numero) => {
                  if (cartaoVazio(atual)) return;
                  origem.current = null;
                  const c = await criar({ numero, book_id: id, tinta: atual.tinta ?? null });
                  levarParaMesa(c.id);
                }}
                onCriarComTitulo={async (title) => { origem.current = null; const c = await criar({ title }); window.location.href = `/notas?id=${c.id}`; }}
              />
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-line px-6 py-10 text-center text-sm text-muted leading-relaxed">
              <p className="font-medium text-ink mb-1.5">A mesa está livre.</p>
              <p className="max-w-sm mx-auto">Escolha uma marca e clique em <b>Virar cartão</b>, ou escreva um cartão novo deste livro.</p>
              <button className="btn btn-primary mt-4" onClick={() => void cartaoEmBranco()}><Plus size={15} /> Novo cartão</button>
            </div>
          )}
        </section>
      </div>

      {cartoesProntos && doLivro.length > 0 && (
        <section className="mt-10" aria-label="Cartões deste livro">
          <div className="flex items-baseline justify-between gap-3 mb-3">
            <h2 className="card-title">Cartões deste livro <span className="text-faint font-normal tabular-nums">{doLivro.length}</span></h2>
            <Link href="/notas" className="text-sm text-muted hover:text-ink">Abrir o fichário →</Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {doLivro.map((c) => <CartaoMini key={c.id} cartao={c} letra={letra} ativo={c.id === atualId} onClick={() => void abrirCartao(c.id)} />)}
          </div>
        </section>
      )}

      {editando && livro && (
        <LiteraryModal note={editando === "nova" ? null : editando} books={[livro]} fixedBookId={id}
          onClose={() => setEditando(null)} onSaved={() => { setEditando(null); void carregar(); }} />
      )}
    </Page>
  );
}
