"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, Download, LayoutGrid, Plus, Rows3, Search, Upload } from "lucide-react";
import { Empty, Page } from "@/components/page";
import { NotasTabs } from "@/components/notas-tabs";
import { CartaoMini } from "@/components/fichario/cartao";
import { EditorDeCartao, type Fonte, type LivroFonte } from "@/components/fichario/editor";
import { ProcessoDeCriacao, type NovoCartao } from "@/components/fichario/processo";
import { todas } from "@/lib/supabase/todas";
import { supabase } from "@/lib/supabase/client";
import { baixarArquivo } from "@/lib/baixar";
import { bookName } from "@/lib/folders";
import { wikilinks } from "@/lib/text";
import { locationLabel } from "@/lib/zettel";
import { profundidade, proximoTema, useCartoes, useLetra } from "@/lib/fichario";
import type { Note } from "@/lib/types";

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/**
 * Fichário: a caixa de cartões (as notas permanentes do Zettelkasten).
 * À esquerda a caixa em ordem de número (1, 1a, 1b, 2…), à direita o cartão aberto; ou a caixa inteira vista de cima.
 */
export default function Fichario() {
  const { cartoes, pronto, salvando, carregar, criar, atualizar, apagar, renomear } = useCartoes();
  const [letra, setLetra] = useLetra();
  const [livros, setLivros] = useState<Map<string, LivroFonte>>(new Map());
  const [aulas, setAulas] = useState<Map<string, { id: string; title: string; course: string }>>(new Map());
  const [atualId, setAtualId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [vista, setVista] = useState<"cartao" | "caixa">("cartao");
  // celular: a caixa ou o cartão aberto (com botão de voltar)
  const [naNota, setNaNota] = useState(false);
  const [importando, setImportando] = useState<string | null>(null);
  // o processo de criação (uma pergunta por vez) aberto no lugar do cartão
  const [criando, setCriando] = useState(false);
  const [todosLivros, setTodosLivros] = useState<LivroFonte[]>([]);
  const arquivos = useRef<HTMLInputElement>(null);

  // o cartão pedido no endereço (?id=), ou o primeiro da caixa
  useEffect(() => {
    if (!pronto || atualId) return;
    const pedido = new URLSearchParams(window.location.search).get("id");
    if (pedido && cartoes.some((c) => c.id === pedido)) { setAtualId(pedido); setNaNota(true); }
    else if (cartoes[0]) setAtualId(cartoes[0].id);
  }, [pronto]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (atualId) window.history.replaceState(null, "", `?id=${atualId}`); }, [atualId]);

  // os livros de onde vieram os cartões (para o rodapé "fonte")
  const idsLivros = useMemo(() => [...new Set(cartoes.map((c) => c.book_id).filter(Boolean) as string[])].sort().join(","), [cartoes]);
  useEffect(() => {
    if (!idsLivros) return;
    void supabase().from("books").select("id,title,author").in("id", idsLivros.split(",")).then(({ data }) => {
      setLivros(new Map(((data as LivroFonte[]) ?? []).map((b) => [b.id, b])));
    });
  }, [idsLivros]);
  // e as aulas
  const idsAulas = useMemo(() => [...new Set(cartoes.map((c) => c.aula_id).filter(Boolean) as string[])].sort().join(","), [cartoes]);
  useEffect(() => {
    if (!idsAulas) return;
    void supabase().from("notes").select("id,title,course").in("id", idsAulas.split(",")).then(({ data }) => {
      setAulas(new Map(((data as { id: string; title: string; course: string }[]) ?? []).map((a) => [a.id, a])));
    });
  }, [idsAulas]);

  /** de onde veio o cartão (para o rodapé, com o caminho até a mesa do livro ou da aula) */
  const fonteDe = (c: Note): Fonte | null => {
    const l = c.book_id ? livros.get(c.book_id) : undefined;
    if (l) return { rotulo: bookName(l), href: `/notas/livros/${l.id}` };
    const a = c.aula_id ? aulas.get(c.aula_id) : undefined;
    if (a) return { rotulo: `${a.title}${a.course ? ` (${a.course})` : ""}`, href: `/notas/aulas/${a.id}` };
    return null;
  };

  const atual = cartoes.find((c) => c.id === atualId) ?? null;
  const visiveis = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return cartoes;
    return cartoes.filter((c) => c.title.toLowerCase().includes(t) || c.content.toLowerCase().includes(t) || (c.quote ?? "").toLowerCase().includes(t) || c.numero === t);
  }, [cartoes, q]);
  const ligacoes = useMemo(() => {
    const titulos = new Set(cartoes.map((c) => c.title.trim().toLowerCase()).filter(Boolean));
    return cartoes.reduce((a, c) => a + new Set(wikilinks(c.content).map((l) => l.toLowerCase()).filter((l) => titulos.has(l))).size, 0);
  }, [cartoes]);

  const abrir = useCallback((id: string) => { setCriando(false); setAtualId(id); setNaNota(true); setVista("cartao"); }, []);

  /** abre o processo de criação (os livros para a fonte vêm na primeira vez) */
  function comecar() {
    setCriando(true);
    setNaNota(true);
    setVista("cartao");
    if (!todosLivros.length) {
      void todas<LivroFonte>((de, ate) => supabase().from("books").select("id,title,author").order("author").order("title").order("id").range(de, ate)).then(setTodosLivros);
    }
  }

  async function guardarNovo(dados: NovoCartao) {
    const c = await criar(dados);
    if (c.book_id) {
      const b = todosLivros.find((x) => x.id === c.book_id);
      if (b) setLivros((m) => new Map(m).set(b.id, b));
    }
    abrir(c.id);
  }

  async function novo(extra: Parameters<typeof criar>[0] = {}) {
    const c = await criar(extra);
    abrir(c.id);
  }

  async function remover(c: Note) {
    if (!confirm(`Apagar o cartão ${c.numero ?? ""}${c.title ? ` “${c.title}”` : ""}?`)) return;
    const i = cartoes.findIndex((x) => x.id === c.id);
    await apagar(c.id);
    const resto = cartoes.filter((x) => x.id !== c.id);
    setAtualId(resto[Math.min(i, resto.length - 1)]?.id ?? null);
    setNaNota(false);
  }

  async function exportar() {
    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();
    const usados = new Set<string>();
    for (const c of cartoes) {
      let nome = `${c.numero ?? ""} ${c.title || "sem título"}`.replace(/[\\/:*?"<>|]/g, "-").trim();
      while (usados.has(nome.toLowerCase())) nome += " (2)";
      usados.add(nome.toLowerCase());
      const origem = fonteDe(c);
      const fonte = origem ? `${origem.rotulo}${c.location ? `, ${locationLabel(c.location)}` : ""}` : "";
      const frente = ["---", `numero: "${c.numero ?? ""}"`, ...(fonte ? [`fonte: "${fonte.replace(/"/g, "'")}"`] : []), "---", ""].join("\n");
      const citacao = c.quote?.trim() ? `> ${c.quote.trim().replace(/\n/g, "\n> ")}\n\n` : "";
      zip.file(`${nome}.md`, `${frente}${citacao}${c.content}\n`);
    }
    baixarArquivo(await zip.generateAsync({ type: "blob" }), `fichario-${new Date().toISOString().slice(0, 10)}.zip`);
  }

  /** arquivos .md (de um vault do Obsidian, por exemplo): cada arquivo vira um cartão; "1a Título.md" mantém o número */
  async function importar(lista: FileList) {
    const fs = Array.from(lista).filter((f) => /\.(md|markdown|txt)$/i.test(f.name));
    if (!fs.length) return;
    const linhas: Record<string, unknown>[] = [];
    const existentes = [...cartoes];
    for (let i = 0; i < fs.length; i++) {
      setImportando(`Lendo ${i + 1} de ${fs.length}…`);
      let texto = await fs[i].text();
      let numero: string | null = null;
      const frente = texto.match(/^---\n([\s\S]*?)\n---\n?/);
      if (frente) {
        numero = frente[1].match(/^numero:\s*"?([0-9a-z]+)"?\s*$/im)?.[1] ?? null;
        texto = texto.slice(frente[0].length);
      }
      let titulo = fs[i].name.replace(/\.(md|markdown|txt)$/i, "");
      const m = titulo.match(/^(\d+[0-9a-z]*)\s+(.+)$/i);
      if (m) { numero ??= m[1].toLowerCase(); titulo = m[2]; }
      if (!numero || existentes.some((c) => c.numero === numero)) numero = proximoTema(existentes);
      existentes.push({ numero } as Note);
      linhas.push({ kind: "atomica", title: titulo, content: texto.trim(), numero });
    }
    for (let i = 0; i < linhas.length; i += 100) {
      setImportando(`Guardando ${Math.min(linhas.length, i + 100)} de ${linhas.length}…`);
      await supabase().from("notes").insert(linhas.slice(i, i + 100));
    }
    setImportando(`${plural(linhas.length, "cartão importado", "cartões importados")}.`);
    setTimeout(() => setImportando(null), 4000);
    await carregar();
  }

  const convite = (
    <Empty>
      <p className="font-medium text-ink mb-2">Uma ideia por cartão, com as suas palavras.</p>
      Comece pequeno: escolha o livro que mais mexeu com você e escreva <b>5 cartões</b>. Um título que afirma alguma coisa,
      poucas linhas explicando como você explicaria a um amigo, e de onde veio. No próximo livro, ligue cada cartão novo a um destes.
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <Link className="btn btn-primary" href="/notas/livros">Processar um livro</Link>
        <button className="btn" onClick={comecar}><Plus size={15} /> Criar um cartão</button>
      </div>
    </Empty>
  );

  return (
    <Page
      tabs={<NotasTabs />}
      title="Fichário"
      subtitle={pronto && cartoes.length ? `${plural(cartoes.length, "cartão", "cartões")} · ${plural(ligacoes, "ligação", "ligações")}` : undefined}
      ajuda={<>
        <p>O seu Zettelkasten, em cartões. Cada cartão guarda <b>uma</b> ideia, escrita com as suas palavras, para ser entendida daqui a anos sem o livro na mão.</p>
        <p className="mt-2">O número diz onde o cartão mora na caixa: um tema novo ganha o próximo número (1, 2, 3…); um cartão que continua outro fica logo atrás dele (1 → 1a, 1b; 1a → 1a1). Ligue cartões com “Ligar a…” e diga sempre <i>por que</i> eles se ligam.</p>
        <p className="mt-2">“Criar cartão” leva você por um processo de seis perguntas — de onde veio, com as suas palavras, por que importa, em uma frase, onde mora — e no fim monta o cartão.</p>
        <p className="mt-2">Revisar aqui não é decorar: é abrir um cartão antigo e perguntar com qual outro ele conversa.</p>
      </>}
      actions={<>
        <div className="seg" role="group" aria-label="Letra dos cartões">
          <button type="button" aria-pressed={letra === "sistema"} onClick={() => setLetra("sistema")} title="Letra do sistema (Apple)" className="px-2.5 font-sans">Aa</button>
          <button type="button" aria-pressed={letra === "livro"} onClick={() => setLetra("livro")} title="Letra de livro" className="px-2.5 font-serif">Aa</button>
        </div>
        <button className="btn btn-ghost px-2" title="Importar arquivos .md" aria-label="Importar arquivos .md" onClick={() => arquivos.current?.click()}><Upload size={15} /></button>
        <button className="btn btn-ghost px-2" title="Exportar para o Obsidian (.zip)" aria-label="Exportar" onClick={exportar} disabled={!cartoes.length}><Download size={15} /></button>
        <button className="btn btn-primary" onClick={comecar}><Plus size={15} /> Criar cartão</button>
        <input ref={arquivos} type="file" multiple accept=".md,.markdown,.txt" hidden onChange={(e) => { if (e.target.files) void importar(e.target.files); e.target.value = ""; }} />
      </>}
    >
      {importando && <p className="text-sm text-muted mb-3">{importando}</p>}
      {!pronto ? null : criando && cartoes.length === 0 ? (
        <div className="max-w-[680px]">
          <ProcessoDeCriacao chave="fichario-novo" livros={todosLivros} cartoes={cartoes} letra={letra} onGuardar={guardarNovo} onCancelar={() => setCriando(false)} />
        </div>
      ) : cartoes.length === 0 ? convite : (
        <div className="grade-indice">
          {/* a caixa: os cartões em ordem de número, recuados como ficam atrás um do outro */}
          <aside className={`card p-2 h-fit lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:flex lg:flex-col ${(naNota && vista === "cartao") || criando ? "hidden lg:flex" : ""}`}>
            <div className="flex items-center gap-1.5 p-1">
              <div className="relative flex-1">
                <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
                <input className="input pl-8 py-1.5 text-sm" placeholder="Buscar" value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
              <div className="seg shrink-0" role="group" aria-label="Ver">
                <button type="button" aria-pressed={vista === "cartao"} onClick={() => setVista("cartao")} title="Um cartão por vez" className="px-2"><Rows3 size={14} /></button>
                <button type="button" aria-pressed={vista === "caixa"} onClick={() => setVista("caixa")} title="A caixa inteira, vista de cima" className="px-2"><LayoutGrid size={14} /></button>
              </div>
            </div>
            <div className="mt-1 lg:overflow-y-auto lg:min-h-0">
              {visiveis.length === 0 && <p className="text-xs text-faint px-2 py-2">Nada com “{q}”.</p>}
              {visiveis.map((c) => (
                <button key={c.id} onClick={() => abrir(c.id)}
                  className={`w-full flex items-baseline gap-2 rounded-md pr-2 py-2.5 lg:py-1.5 text-left text-sm ${atualId === c.id ? "bg-accent-soft font-medium" : "hover:bg-surface-2"}`}
                  style={{ paddingLeft: 8 + (q ? 0 : profundidade(c.numero) - 1) * 14 }}>
                  <span className="font-mono text-xs tabular-nums shrink-0 min-w-[2.5ch]" data-tinta={c.tinta ?? "grafite"} style={{ color: "var(--tinta)" }}>{c.numero}</span>
                  <span className={`truncate ${c.title ? "" : "text-faint"}`}>{c.title || "sem título"}</span>
                </button>
              ))}
            </div>
          </aside>

          <div className="min-w-0">
            {criando ? (
              <div className="max-w-[680px]">
                <ProcessoDeCriacao chave="fichario-novo" livros={todosLivros} cartoes={cartoes} letra={letra} onGuardar={guardarNovo}
                  onCancelar={() => { setCriando(false); setNaNota(false); }} />
              </div>
            ) : vista === "caixa" ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {visiveis.map((c) => <CartaoMini key={c.id} cartao={c} letra={letra} ativo={c.id === atualId} onClick={() => abrir(c.id)} />)}
              </div>
            ) : atual ? (
              <div className={`max-w-[680px] ${naNota ? "" : "hidden lg:block"}`}>
                <button className="lg:hidden btn btn-ghost px-1.5 -ml-1.5 mb-2" onClick={() => setNaNota(false)}><ChevronLeft size={18} /> Caixa</button>
                <EditorDeCartao
                  cartao={atual} cartoes={cartoes} fonte={fonteDe(atual)} letra={letra} salvando={salvando}
                  onPatch={(p) => atualizar(atual.id, p)}
                  onRenomear={(a, n) => renomear(atual.id, a, n)}
                  onApagar={() => void remover(atual)}
                  onAbrir={abrir}
                  onContinuar={(numero) => void novo({ numero, book_id: atual.book_id ?? null, aula_id: atual.aula_id ?? null, tinta: atual.tinta ?? null })}
                  onCriarComTitulo={(title) => void novo({ title })}
                />
              </div>
            ) : (
              <Empty>Escolha um cartão na caixa.</Empty>
            )}
          </div>
        </div>
      )}
    </Page>
  );
}
