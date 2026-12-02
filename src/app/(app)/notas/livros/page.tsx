"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Folder, FolderOpen } from "lucide-react";
import { Empty, Page } from "@/components/page";
import { NotasTabs } from "@/components/notas-tabs";
import type { BookLite } from "@/components/literary-modal";
import { supabase } from "@/lib/supabase/client";
import { todas } from "@/lib/supabase/todas";
import { bookName, cddCompare, folderLabel } from "@/lib/folders";
import type { Folder as F } from "@/lib/types";

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
type Conta = { marcas: number; pendentes: number; cartoes: number; sinteses: number };
const ZERO: Conta = { marcas: 0, pendentes: 0, cartoes: 0, sinteses: 0 };

/**
 * Livros: de onde saem os cartões. As pastas são as MESMAS da Biblioteca. Cada livro mostra quantas marcas
 * (destaques e trechos anotados à mão) ainda esperam ser processadas e quantos cartões já saíram dele — as sínteses
 * de parágrafo (margem do leitor) aparecem à parte e não contam como marcas;
 * um clique abre a mesa de processar o livro.
 */
export default function Livros() {
  const [folders, setFolders] = useState<F[]>([]);
  const [books, setBooks] = useState<BookLite[]>([]);
  const [contas, setContas] = useState<Map<string, Conta>>(new Map());
  const [sel, setSel] = useState<string | "todos" | "sem-pasta">("todos");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [pronto, setPronto] = useState(false);
  const [indiceNoCelular, setIndiceNoCelular] = useState(false);
  const [verOutros, setVerOutros] = useState(false);

  const load = useCallback(async () => {
    const sb = supabase();
    const [f, b, lit, mar, car] = await Promise.all([
      sb.from("folders").select("*"),
      todas<BookLite>((de, ate) => sb.from("books").select("id,title,author,format,folder_id").order("author").order("title").order("id").range(de, ate)),
      todas<{ book_id: string; status: string | null }>((de, ate) => sb.from("notes").select("book_id,status").eq("kind", "literaria").not("book_id", "is", null).order("id").range(de, ate)),
      todas<{ book_id: string; processada: boolean | null }>((de, ate) => sb.from("margens").select("book_id,processada").not("book_id", "is", null).order("id").range(de, ate)).catch(() => []),
      todas<{ book_id: string }>((de, ate) => sb.from("notes").select("book_id").eq("kind", "atomica").not("book_id", "is", null).order("id").range(de, ate)),
    ]);
    const m = new Map<string, Conta>();
    const de = (id: string) => { let c = m.get(id); if (!c) m.set(id, (c = { ...ZERO })); return c; };
    for (const n of lit) { const c = de(n.book_id); c.marcas++; if (n.status !== "concluida") c.pendentes++; }
    for (const n of mar) de(n.book_id).sinteses++;
    for (const n of car) de(n.book_id).cartoes++;
    setFolders(((f.data as F[]) ?? []).sort(cddCompare));
    setBooks(b);
    setContas(m);
    setPronto(true);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const children = useMemo(() => {
    const m = new Map<string | null, F[]>();
    for (const f of folders) m.set(f.parent_id, [...(m.get(f.parent_id) ?? []), f]);
    for (const list of m.values()) list.sort(cddCompare);
    return m;
  }, [folders]);
  const descendants = useCallback((id: string) => {
    const out = new Set([id]);
    const walk = (x: string) => (children.get(x) ?? []).forEach((c) => { out.add(c.id); walk(c.id); });
    walk(id);
    return out;
  }, [children]);

  const conta = (id: string) => contas.get(id) ?? ZERO;
  const ativo = (id: string) => { const c = conta(id); return c.marcas + c.cartoes + c.sinteses > 0; };
  const pendentesEm = useCallback((fid: string) => {
    const ids = descendants(fid);
    return books.filter((b) => b.folder_id && ids.has(b.folder_id)).reduce((a, b) => a + (contas.get(b.id)?.pendentes ?? 0), 0);
  }, [books, descendants, contas]);

  const shelf = useMemo(() => {
    const list = sel === "todos" ? books : sel === "sem-pasta" ? books.filter((b) => !b.folder_id)
      : books.filter((b) => b.folder_id && descendants(sel).has(b.folder_id));
    // primeiro quem tem marcas esperando, depois quem tem mais cartões
    const peso = (id: string) => { const c = contas.get(id) ?? ZERO; return c.pendentes * 1000 + c.cartoes; };
    return [...list].sort((a, b) => peso(b.id) - peso(a.id) || bookName(a).localeCompare(bookName(b), "pt-BR"));
  }, [books, sel, descendants, contas]);
  const comMarcas = shelf.filter((b) => ativo(b.id));
  const outros = shelf.filter((b) => !ativo(b.id));
  const total = useMemo(() => [...contas.values()].reduce((a, c) => ({ marcas: a.marcas + c.marcas, pendentes: a.pendentes + c.pendentes, cartoes: a.cartoes + c.cartoes, sinteses: a.sinteses + c.sinteses }), { ...ZERO }), [contas]);

  const folderOf = (fid: string | null) => (fid ? folders.find((f) => f.id === fid) : undefined);
  const pastaSel = sel !== "todos" && sel !== "sem-pasta" ? folderOf(sel) : undefined;

  function escolher(k: string) { setSel(k); setIndiceNoCelular(false); }

  function Tree({ parent, depth }: { parent: string | null; depth: number }) {
    return (
      <>
        {(children.get(parent) ?? []).map((f) => {
          const kids = children.get(f.id)?.length ?? 0;
          const n = pendentesEm(f.id);
          return (
            <div key={f.id}>
              <div onClick={() => { escolher(f.id); if (kids) setOpen((o) => new Set(o).add(f.id)); }}
                className={`flex items-center gap-1 rounded-md pr-1 text-sm cursor-pointer ${sel === f.id ? "bg-accent-soft font-medium" : "hover:bg-surface-2"}`}
                style={{ paddingLeft: 4 + depth * 14 }}>
                <button className={`p-0.5 text-faint ${kids ? "" : "invisible"}`} aria-label={open.has(f.id) ? "Recolher" : "Expandir"}
                  onClick={(e) => { e.stopPropagation(); setOpen((o) => { const x = new Set(o); if (x.has(f.id)) x.delete(f.id); else x.add(f.id); return x; }); }}>
                  {open.has(f.id) ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>
                {sel === f.id ? <FolderOpen size={15} className="text-icon" /> : <Folder size={15} className="text-muted" />}
                <span className="truncate flex-1 py-2.5 lg:py-1.5" title={folderLabel(f)}>
                  {f.code && <span className={`font-mono text-xs mr-1.5 ${depth === 0 ? "font-medium text-ink" : "text-muted"}`}>{f.code}</span>}
                  <span className={depth === 0 ? "font-medium" : ""}>{f.name}</span>
                </span>
                {n > 0 && <span className="text-xs text-faint tabular-nums" title="marcas por processar">{n}</span>}
              </div>
              {open.has(f.id) && <Tree parent={f.id} depth={depth + 1} />}
            </div>
          );
        })}
      </>
    );
  }

  function linha(b: BookLite) {
    const c = conta(b.id);
    const f = folderOf(b.folder_id);
    return (
      <Link key={b.id} href={`/notas/livros/${b.id}`} className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-sel/50 transition-colors">
        <span className="min-w-0 flex-1">
          <span className="font-medium leading-snug line-clamp-2 sm:line-clamp-1 break-words" title={b.title}>{b.title}</span>
          <span className="mt-1 flex items-center gap-x-1.5 text-xs text-muted min-w-0">
            {b.author && <><span className="truncate min-w-0 sm:shrink-0 sm:max-w-[min(14rem,55%)]" title={b.author}>{b.author}</span><span className="text-faint shrink-0">·</span></>}
            {f ? <span className="truncate min-w-0" title={folderLabel(f)}>{f.code && <span className="font-mono text-[11px] text-faint">{f.code} </span>}{f.name}</span>
              : <span className="truncate shrink-0">Sem pasta</span>}
          </span>
        </span>
        {c.pendentes > 0 && (
          <span className="inline-flex items-center gap-1.5 text-xs text-ink tabular-nums shrink-0" title="marcas esperando virar cartão">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--area-leitura)]" />{plural(c.pendentes, "por processar", "por processar")}
          </span>
        )}
        {c.sinteses > 0 && <span className="hidden sm:inline text-xs text-faint shrink-0" title="sínteses de parágrafo (a margem do leitor)">{plural(c.sinteses, "síntese", "sínteses")}</span>}
        <span className="text-xs text-muted shrink-0 sm:min-w-[5.5rem] text-right">{c.cartoes ? plural(c.cartoes, "cartão", "cartões") : ""}</span>
      </Link>
    );
  }

  return (
    <Page tabs={<NotasTabs />} title="Livros"
      subtitle={!pronto || !total.marcas && !total.cartoes && !total.sinteses ? undefined
        : `${plural(total.pendentes, "marca", "marcas")} por processar · ${plural(total.cartoes, "cartão", "cartões")} no fichário`}
      ajuda={<>
        <p>Enquanto lê, só marque: destaque no leitor, ou (no livro físico) faça um asterisco. Não pare a leitura.</p>
        <p className="mt-2">Depois, com calma, abra o livro aqui e processe as marcas: cada uma vira um cartão (passo a passo, uma pergunta por vez), ou fica de lado. A maioria fica de lado — e tudo bem.</p>
        <p className="mt-2">As sínteses de parágrafo que você escreve na margem do leitor não contam como marcas: ficam guardadas no livro, e a que amadurecer vira cartão.</p>
        <p className="mt-2">As pastas são as da Biblioteca.</p>
      </>}>
      <div className="grade-indice">
        <button type="button" className="lg:hidden card flex items-center gap-2 px-3 py-2.5 text-sm text-left" aria-expanded={indiceNoCelular} onClick={() => setIndiceNoCelular((v) => !v)}>
          <Folder size={16} className="text-muted shrink-0" />
          <span className="text-muted shrink-0">Pasta:</span>
          <span className="font-medium truncate flex-1">
            {sel === "todos" ? "Todos os livros" : sel === "sem-pasta" ? "Sem pasta" : pastaSel ? <>{pastaSel.code && <span className="font-mono text-xs mr-1.5">{pastaSel.code}</span>}{pastaSel.name}</> : "—"}
          </span>
          <ChevronDown size={16} className={`text-faint shrink-0 transition-transform ${indiceNoCelular ? "rotate-180" : ""}`} />
        </button>
        <aside className={`card p-2 h-fit lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto ${indiceNoCelular ? "" : "hidden lg:block"}`}>
          {(["todos", "sem-pasta"] as const).map((k) => (
            <div key={k} onClick={() => escolher(k)}
              className={`flex items-center justify-between rounded-md px-2 py-2.5 lg:py-1.5 text-sm cursor-pointer ${sel === k ? "bg-accent-soft font-medium" : "hover:bg-surface-2"}`}>
              <span>{k === "todos" ? "Todos os livros" : "Sem pasta"}</span>
              {k === "todos" && total.pendentes > 0 && <span className="text-xs text-faint tabular-nums" title="marcas por processar">{total.pendentes}</span>}
            </div>
          ))}
          <div className="border-t border-line my-2" />
          <Tree parent={null} depth={0} />
        </aside>

        <div className="min-w-0">
          {!pronto ? null : shelf.length === 0 ? <Empty>Nenhum livro nesta pasta.</Empty> : (
            <>
              {comMarcas.length > 0 ? (
                <div className="card divide-y divide-line">{comMarcas.map(linha)}</div>
              ) : (
                <Empty>
                  Nenhuma marca ainda{sel === "todos" ? "" : " nesta pasta"}. Destaque trechos no leitor — ou abra um livro
                  abaixo (inclusive os físicos) e escreva os cartões direto, de memória ou a partir das suas marcas no papel.
                </Empty>
              )}
              {outros.length > 0 && (
                <div className="mt-3">
                  <button type="button" className="btn btn-ghost text-sm text-muted" aria-expanded={verOutros} onClick={() => setVerOutros((v) => !v)}>
                    <ChevronRight size={15} className={`transition-transform ${verOutros ? "rotate-90" : ""}`} />
                    {plural(outros.length, "livro", "livros")} ainda sem marcas
                  </button>
                  {verOutros && <div className="card divide-y divide-line mt-2">{outros.map(linha)}</div>}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </Page>
  );
}
