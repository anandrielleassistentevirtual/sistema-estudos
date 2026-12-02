"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, BookOpen, Check, ChevronRight, Download, GraduationCap, NotebookPen, Pencil, Plus, RotateCcw, Sprout, Sparkles } from "lucide-react";
import { Empty, Page } from "@/components/page";
import { NotasTabs } from "@/components/notas-tabs";
import { CartaoMini } from "./cartao";
import { EditorDeCartao } from "./editor";
import { ProcessoDeCriacao, type Inicio, type NovoCartao } from "./processo";
import { LiteraryModal, type BookLite } from "@/components/literary-modal";
import { HL_COLORS } from "@/components/reader/types";
import { supabase } from "@/lib/supabase/client";
import { todas } from "@/lib/supabase/todas";
import { baixarArquivo } from "@/lib/baixar";
import { bookName } from "@/lib/folders";
import { locationLabel, setStatus } from "@/lib/zettel";
import { cartaoVazio, useCartoes, useLetra } from "@/lib/fichario";
import type { Note } from "@/lib/types";

/** A aula como fonte (uma transcrição dos Estudos) */
type Aula = { id: string; title: string; course: string; folder: string; professor: string; anotacoes: string | null };

/**
 * Uma marca do livro ou da aula (um destaque ou um trecho anotado: nota literária) ou uma síntese de parágrafo (a margem do
 * leitor). As sínteses NÃO são marcas a processar: são o resumo da leitura; ficam à parte, e a que amadurecer vira cartão.
 */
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
 * A mesa de processar uma fonte — um livro ou uma aula, com o mesmo sistema (Ahrens: das notas literárias às
 * permanentes). À esquerda as marcas que a leitura deixou (destaques e trechos marcados) e, à parte, as sínteses de
 * parágrafo (e, na aula, as anotações livres); à direita o processo de criação do cartão, uma pergunta por vez.
 * Cada marca vira um cartão — com as suas palavras — ou fica de lado. Embaixo, os cartões que já saíram desta fonte.
 */
export function Mesa({ tipo, id }: { tipo: "livro" | "aula"; id: string }) {
  const ehLivro = tipo === "livro";
  /** onde a marca, a síntese e o cartão se prendem a esta fonte */
  const coluna = ehLivro ? "book_id" : "aula_id";
  const { cartoes, pronto: cartoesProntos, salvando, criar, atualizar, apagar, renomear } = useCartoes();
  const [letra] = useLetra();
  const [livro, setLivro] = useState<BookLite | null>(null);
  const [aula, setAula] = useState<Aula | null>(null);
  const [verAnotacoes, setVerAnotacoes] = useState(false);
  const [notas, setNotas] = useState<Note[]>([]);
  const [margens, setMargens] = useState<MargemLinha[]>([]);
  const [pronto, setPronto] = useState(false);
  const [filtro, setFiltro] = useState<"pendentes" | "todas">("pendentes");
  const [atualId, setAtualId] = useState<string | null>(null);
  const [editando, setEditando] = useState<Note | "nova" | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  // o processo de criação aberto na mesa (de uma marca, de uma síntese ou em branco)
  const [criando, setCriando] = useState<{ chave: string; inicio: Inicio; marca: Marca | null } | null>(null);
  // o último cartão guardado pelo processo (para o "guardado!" e o convite à próxima marca)
  const [feito, setFeito] = useState<Note | null>(null);
  const [verSinteses, setVerSinteses] = useState(false);
  const mesa = useRef<HTMLDivElement>(null);
  // de que marca saiu o cartão que está na mesa (se for largado vazio, a marca volta a esperar)
  const origem = useRef<Marca | null>(null);

  const carregar = useCallback(async () => {
    const sb = supabase();
    const [b, n, m] = await Promise.all([
      ehLivro
        ? sb.from("books").select("id,title,author,format,folder_id").eq("id", id).single()
        : sb.from("notes").select("id,title,course,folder,professor,anotacoes").eq("id", id).eq("kind", "estudo").single(),
      todas<Note>((de, ate) => sb.from("notes").select("*").eq("kind", "literaria").eq(coluna, id).order("id").range(de, ate)),
      todas<MargemLinha>((de, ate) => sb.from("margens").select("id,texto,trecho,pagina,processada,updated_at").eq(ehLivro ? "book_id" : "note_id", id).order("id").range(de, ate)).catch(() => []),
    ]);
    if (ehLivro) setLivro((b.data as BookLite) ?? null);
    else setAula((b.data as Aula) ?? null);
    setNotas(n);
    setMargens(m);
    setPronto(true);
  }, [id, ehLivro, coluna]);
  useEffect(() => { void carregar(); }, [carregar]);

  const existe = ehLivro ? !!livro : !!aula;
    const deste = ehLivro ? "deste livro" : "desta aula";
  /** a fonte por extenso (no rodapé do cartão, no processo, na exportação) */
  const rotulo = livro ? bookName(livro) : aula ? `${aula.title}${aula.course ? ` (${aula.course})` : ""}` : "";
  const alvo = ehLivro ? { book_id: id } : { aula_id: id };

  const porOrdem = (a: Marca, b: Marca) => a.ordem - b.ordem || a.criada.localeCompare(b.criada);
  const marcas = useMemo<Marca[]>(() => notas.map((n) => ({
    tipo: "trecho" as const, id: n.id, quote: n.quote ?? "", texto: n.content, paragrafo: "", location: n.location ?? "",
    ordem: ordemDe(n.location ?? ""), criada: n.created_at, processada: n.status === "concluida", nota: n,
  })).sort(porOrdem), [notas]);
  const sinteses = useMemo<Marca[]>(() => margens.map((m) => ({
    tipo: "margem" as const, id: m.id, quote: "", texto: m.texto, paragrafo: m.trecho, location: m.pagina ? `p:${m.pagina - 1}` : "",
    ordem: m.pagina ?? 1e9, criada: m.updated_at, processada: !!m.processada,
  })).sort(porOrdem), [margens]);
  const pendentes = marcas.filter((m) => !m.processada);
  const vistas = filtro === "pendentes" ? pendentes : marcas;

  const doLivro = useMemo(() => cartoes.filter((c) => (ehLivro ? c.book_id : c.aula_id) === id), [cartoes, id, ehLivro]);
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

  // no celular a mesa fica embaixo das marcas: rola até ela
  const rolarParaMesa = () => requestAnimationFrame(() => { if (window.innerWidth < 1024) mesa.current?.scrollIntoView({ behavior: "smooth", block: "start" }); });

  function levarParaMesa(cid: string) {
    setCriando(null);
    setFeito(null);
    setAtualId(cid);
    setAviso(null);
    rolarParaMesa();
  }

  /** abre o processo de criação na mesa (de uma marca, de uma síntese, ou em branco) */
  async function criarCartao(m: Marca | null) {
    await largarSeVazio();
    origem.current = null;
    setAtualId(null);
    setFeito(null);
    setCriando({
      chave: m ? `${m.tipo}-${m.id}` : `${tipo}-${id}`,
      inicio: m ? { location: m.location, quote: m.quote, palavras: m.texto.trim() } : {},
      marca: m,
    });
    rolarParaMesa();
  }

  async function guardarNovo(dados: NovoCartao) {
    const m = criando?.marca ?? null;
    const c = await criar({ ...dados, book_id: null, ...alvo, source_id: m?.tipo === "trecho" ? m.id : null });
    if (m) await marcar(m, true);
    setCriando(null);
    setFeito(c);
    rolarParaMesa();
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
    if (!existe) return;
    const md = [
      `# ${rotulo}`, "",
      "## Cartões", "",
      ...doLivro.flatMap((c) => [`### ${c.numero ?? ""} ${c.title}`, "", c.quote?.trim() ? `> ${c.quote.trim().replace(/\n/g, "\n> ")}\n` : "", c.content, c.location ? `\n_${locationLabel(c.location)}_` : "", ""]),
      "## Marcas", "",
      ...marcas.flatMap((m) => [`- ${locationLabel(m.location) || "—"}${m.quote ? ` · “${m.quote}”` : ""}${m.texto ? ` — ${m.texto}` : ""}`]),
      ...(sinteses.length ? ["", "## Sínteses de parágrafo", "", ...sinteses.map((m) => `- ${locationLabel(m.location) || "—"} — ${m.texto}`)] : []),
      ...(aula?.anotacoes?.trim() ? ["", "## Anotações da aula", "", aula.anotacoes.trim()] : []),
    ].join("\n");
    const arquivo = `${rotulo.replace(/[\\/:*?"<>|]/g, "-")} - cartões.md`;
    baixarArquivo(new File([md], arquivo, { type: "text/markdown" }), arquivo);
  }

  const voltar = ehLivro ? { href: "/notas/livros", rotulo: "Livros" } : { href: "/notas/aulas", rotulo: "Aulas" };
  if (pronto && !existe) {
    return <Page tabs={<NotasTabs />} title={ehLivro ? "Livro" : "Aula"}><Empty>{ehLivro ? "Livro não encontrado." : "Aula não encontrada."} <Link className="text-accent" href={voltar.href}>Voltar</Link></Empty></Page>;
  }

  return (
    <Page tabs={<NotasTabs />}
      title={livro?.title ?? aula?.title ?? "…"}
      subtitle={existe && <>
        <Link href={voltar.href} className="inline-flex items-center gap-1 hover:text-ink"><ArrowLeft size={13} /> {voltar.rotulo}</Link>
        {livro?.author ? <> · {livro.author}</> : null}
        {aula ? <> · {[aula.course, aula.folder].filter(Boolean).join(" › ") || "Estudos"}{aula.professor ? ` · ${aula.professor}` : ""}</> : null}
        {pronto && <> · {plural(pendentes.length, "marca", "marcas")} por processar · {plural(doLivro.length, "cartão", "cartões")}</>}
      </>}
      ajuda={<>
        <p>Processar é transformar o que você marcou em cartões. Para cada marca, pergunte: <i>isto me diz algo que eu quero lembrar e usar?</i></p>
        <p className="mt-2">Se sim, “Virar cartão”: o cartão nasce passo a passo — de onde veio, com as suas palavras, por que importa, em uma frase, onde mora. Se não, “Deixar de lado” — a maioria das marcas fica de lado, e isso é o filtro funcionando.</p>
        <p className="mt-2">As sínteses de parágrafo (a margem do leitor) ficam à parte: não contam como marcas. A que amadurecer, vira cartão.</p>
        {ehLivro
          ? <p className="mt-2">Livro físico ou sem marcas? Escreva os cartões direto, de memória: o que você lembra é o que importou.</p>
          : <p className="mt-2">Na aula, selecione um trecho e toque em <b>Marcar</b>: a marca aparece aqui. As suas anotações livres da aula também ficam à mão, embaixo das marcas.</p>}
      </>}
      actions={<>
        {livro && livro.format !== "fisico" && <Link className="btn btn-ghost" href={`/ler/${id}`}><BookOpen size={15} /> Abrir o livro</Link>}
        {aula && <Link className="btn btn-ghost" href={`/estudos/${id}`}><GraduationCap size={15} /> Abrir a aula</Link>}
        <button className="btn btn-ghost px-2" title="Exportar marcas e cartões (.md)" aria-label="Exportar" onClick={exportar} disabled={!marcas.length && !sinteses.length && !doLivro.length && !aula?.anotacoes?.trim()}><Download size={15} /></button>
        {ehLivro && <button className="btn" onClick={() => setEditando("nova")} title="Anotar um trecho do livro físico"><Plus size={15} /> Marca</button>}
        <button className="btn btn-primary" onClick={() => void criarCartao(null)}><Plus size={15} /> Cartão</button>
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
              {marcas.length ? `Todas as marcas ${deste} já foram processadas.` : ehLivro ? (
                <>Nenhuma marca deste livro. Destaque trechos no leitor — ou, se é um livro físico, use <b>+ Marca</b>
                  para anotar um trecho, ou crie os cartões direto com <b>+ Cartão</b>.</>
              ) : (
                <>Nenhuma marca desta aula. Na aula, selecione um trecho e toque em <b>Marcar</b> — ou crie os cartões direto com <b>+ Cartão</b>.</>
              )}
            </Empty>
          ) : (
            <ul className="space-y-2.5">
              {vistas.map((m) => {
                const saiu = m.tipo === "trecho" ? cartoes.filter((c) => c.source_id === m.id) : [];
                return (
                  <li key={`${m.tipo}-${m.id}`} className={`card p-3.5 group ${m.processada ? "opacity-60" : ""}`}>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-faint mb-1.5">
                      <span>{m.nota?.annotation_id ? "Destaque" : ehLivro ? "Trecho" : "Marca"}{m.location ? ` · ${locationLabel(m.location)}` : ""}</span>
                      {ehLivro && m.tipo === "trecho" && m.nota && (
                        <button className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 -m-1 hover:text-ink" title="Editar a marca" aria-label="Editar a marca" onClick={() => setEditando(m.nota!)}><Pencil size={12} /></button>
                      )}
                    </div>
                    {m.quote && <p className="italic text-[0.95rem] leading-relaxed border-l-[3px] pl-2.5" style={{ borderColor: HL_COLORS.amarelo }}>“{m.quote}”</p>}
                    {m.texto && <p className={`text-sm leading-relaxed whitespace-pre-wrap ${m.quote ? "mt-2" : ""}`}>{m.texto}</p>}
                    <div className="flex flex-wrap items-center gap-1.5 mt-3">
                      {!m.processada ? (
                        <>
                          <button className="btn py-1 text-sm" onClick={() => void criarCartao(m)}><Plus size={14} /> Virar cartão</button>
                          <button className="btn btn-ghost py-1 text-sm" onClick={() => void marcar(m, true)} title="Esta marca não vira cartão"><Check size={14} /> Deixar de lado</button>
                        </>
                      ) : (
                        <>
                          {saiu.map((c) => (
                            <button key={c.id} className="inline-flex items-center gap-1 rounded-md bg-accent-soft px-2 py-0.5 text-xs hover:underline" onClick={() => void abrirCartao(c.id)}>
                              <span className="font-mono">{c.numero}</span> {c.title || "sem título"}
                            </button>
                          ))}
                          {!saiu.length && <span className="text-xs text-faint">deixada de lado</span>}
                          <button className="btn btn-ghost py-0.5 px-1.5 text-xs ml-auto" onClick={() => void marcar(m, false)} title="Voltar para “por processar”"><RotateCcw size={12} /> Reabrir</button>
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {/* as sínteses de parágrafo: o resumo da leitura, à parte; a que amadurecer vira cartão */}
          {sinteses.length > 0 && (
            <div className="mt-6">
              <button type="button" className="btn btn-ghost text-sm text-muted -ml-2" aria-expanded={verSinteses} onClick={() => setVerSinteses((v) => !v)}>
                <ChevronRight size={15} className={`transition-transform ${verSinteses ? "rotate-90" : ""}`} />
                Suas sínteses de parágrafo <span className="tabular-nums">{sinteses.length}</span>
              </button>
              {verSinteses && (
                <>
                  <p className="text-xs text-faint mt-1 mb-3 max-w-prose">O que você escreveu na margem do leitor. Não são marcas a processar: são o resumo da sua leitura. Quando uma delas amadurecer numa ideia sua, transforme-a em cartão.</p>
                  <ul className="space-y-2">
                    {sinteses.map((m) => (
                      <li key={m.id} className="rounded-lg border border-line px-3.5 py-3">
                        <div className="text-[11px] text-faint mb-1">{m.location ? locationLabel(m.location) : "Margem"}</div>
                        {m.paragrafo && <p className="text-xs text-faint italic line-clamp-2 mb-1">{m.paragrafo}…</p>}
                        <p className="text-sm leading-relaxed whitespace-pre-wrap">{m.texto}</p>
                        <div className="flex items-center gap-2 mt-2">
                          {m.processada
                            ? <span className="text-xs text-faint inline-flex items-center gap-1"><Check size={12} /> virou cartão</span>
                            : <button className="btn btn-ghost py-0.5 px-2 text-xs -ml-2" onClick={() => void criarCartao(m)}><Sprout size={13} /> Amadurecer em cartão</button>}
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}

          {/* na aula: as anotações livres (o caderno ao lado da transcrição), como matéria-prima de cartões */}
          {aula?.anotacoes?.trim() && (
            <div className="mt-4">
              <button type="button" className="btn btn-ghost text-sm text-muted -ml-2" aria-expanded={verAnotacoes} onClick={() => setVerAnotacoes((v) => !v)}>
                <ChevronRight size={15} className={`transition-transform ${verAnotacoes ? "rotate-90" : ""}`} />
                <NotebookPen size={14} /> Suas anotações da aula
              </button>
              {verAnotacoes && (
                <div className="rounded-lg border border-line px-3.5 py-3 mt-2">
                  <p className="text-sm leading-relaxed whitespace-pre-wrap max-h-[50vh] overflow-y-auto">{aula.anotacoes.trim()}</p>
                  <div className="flex flex-wrap items-center gap-2 mt-3">
                    <button className="btn btn-ghost py-0.5 px-2 text-xs -ml-2" onClick={() => void criarCartao(null)}><Sprout size={13} /> Criar um cartão a partir delas</button>
                    <Link href={`/estudos/${id}?anotacoes=1`} className="text-xs text-muted hover:text-ink">Editar na aula →</Link>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* a mesa: o cartão que está sendo escrito */}
        <section ref={mesa} aria-label="Cartão" className="min-w-0 lg:sticky lg:top-4 scroll-mt-4">
          {criando ? (
            <ProcessoDeCriacao key={criando.chave} chave={criando.chave} inicio={criando.inicio} fonteFixa={{ rotulo }}
              cartoes={cartoes} letra={letra} onGuardar={guardarNovo} onCancelar={() => setCriando(null)} />
          ) : atual ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="card-title">Editando o cartão {atual.numero}</h2>
                <button className="btn btn-primary py-1" onClick={guardar}><Check size={14} /> Pronto</button>
              </div>
              {aviso && <p className="text-sm text-critical">{aviso}</p>}
              <EditorDeCartao
                cartao={atual} cartoes={cartoes} fonte={{ rotulo }} letra={letra} salvando={salvando}
                onPatch={(p) => atualizar(atual.id, p)}
                onRenomear={(a, n) => renomear(atual.id, a, n)}
                onApagar={() => void removerAtual()}
                onAbrir={(cid) => { const c = cartoes.find((x) => x.id === cid); if ((ehLivro ? c?.book_id : c?.aula_id) === id) void abrirCartao(cid); else window.location.href = `/notas?id=${cid}`; }}
                onContinuar={async (numero) => {
                  if (cartaoVazio(atual)) return;
                  origem.current = null;
                  const c = await criar({ numero, ...alvo, tinta: atual.tinta ?? null });
                  levarParaMesa(c.id);
                }}
                onCriarComTitulo={async (title) => { origem.current = null; const c = await criar({ title }); window.location.href = `/notas?id=${c.id}`; }}
              />
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-line px-6 py-10 text-center text-sm text-muted leading-relaxed">
              {feito ? (
                <>
                  <p className="font-medium text-ink mb-1.5 inline-flex items-center gap-1.5"><Check size={16} className="text-[var(--good)]" /> Cartão {feito.numero} guardado no fichário.</p>
                  <p className="max-w-sm mx-auto">{pendentes.length ? `Faltam ${plural(pendentes.length, "marca", "marcas")} ${deste}.` : `Todas as marcas ${deste} foram processadas.`}</p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    {pendentes[0] && <button className="btn btn-primary" onClick={() => void criarCartao(pendentes[0])}>Próxima marca <ChevronRight size={15} /></button>}
                    <button className="btn" onClick={() => void criarCartao(null)}><Plus size={15} /> Outro cartão</button>
                  </div>
                </>
              ) : (
                <>
                  <p className="font-medium text-ink mb-1.5">A mesa está livre.</p>
                  <p className="max-w-sm mx-auto">Escolha uma marca e clique em <b>Virar cartão</b>: o cartão nasce passo a passo, uma pergunta por vez. Ou crie um cartão {deste} de memória.</p>
                  <button className="btn btn-primary mt-4" onClick={() => void criarCartao(null)}><Plus size={15} /> Criar cartão</button>
                </>
              )}
            </div>
          )}
        </section>
      </div>

      {cartoesProntos && doLivro.length > 0 && (
        <section className="mt-10" aria-label={`Cartões ${deste}`}>
          <div className="flex items-baseline justify-between gap-3 mb-3">
            <h2 className="card-title">Cartões {deste} <span className="text-faint font-normal tabular-nums">{doLivro.length}</span></h2>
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
