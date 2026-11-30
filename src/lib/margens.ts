"use client";
/**
 * Margem: notas escritas ao lado de cada parágrafo, nos livros (book_id) e nas aulas (note_id).
 * O parágrafo é identificado pelo próprio texto (hash + quantas vezes o mesmo texto já apareceu antes),
 * então a nota continua presa a ele mesmo que a paginação mude.
 */
import { supabase } from "./supabase/client";
import { todas } from "./supabase/todas";

export interface AlvoMargem { book_id?: string; note_id?: string }
export interface Margem { chave: string; texto: string; trecho: string; pagina: number | null; updated_at: string }

/** o texto do parágrafo sem marcas de formatação nem espaços, para a chave não mudar por detalhe de Markdown */
const normal = (p: string) => p.replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, "$1").replace(/[*_`#>\-[\]()!~^|\\]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/** hash curto (FNV-1a, 32 bits) em base 36 */
function hash(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

/** As chaves dos parágrafos de todas as páginas, na ordem (páginas = os parágrafos separados por linha em branco). */
export function chavesDasPaginas(paginas: string[]): string[][] {
  const vistos = new Map<string, number>();
  return paginas.map((pg) => pg.split("\n\n").map((p) => {
    const n = normal(p);
    if (!n) return "";
    const h = hash(n);
    const k = vistos.get(h) ?? 0;
    vistos.set(h, k + 1);
    return k ? `${h}.${k}` : h;
  }));
}

/** Parágrafo que leva margem: texto corrido, citação ou item — não título, separador, imagem ou tabela. */
export function levaMargem(p: string): boolean {
  const t = p.trim();
  if (!t || /^#{1,6}\s/.test(t) || /^([-*_]\s*){3,}$/.test(t) || /^!\[[^\]]*\]\([^)]*\)$/.test(t) || /^\|/.test(t)) return false;
  return normal(t).length >= 12;
}

const filtro = (a: AlvoMargem) => (a.book_id ? { col: "book_id", id: a.book_id } : { col: "note_id", id: a.note_id! });

export async function carregarMargens(a: AlvoMargem): Promise<Map<string, Margem>> {
  const { col, id } = filtro(a);
  const linhas = await todas<Margem>((de, ate) => supabase().from("margens").select("chave,texto,trecho,pagina,updated_at").eq(col, id).order("id").range(de, ate));
  return new Map(linhas.map((m) => [m.chave, m]));
}

/** Grava (ou apaga, se ficou vazia) a nota de margem de um parágrafo. */
export async function salvarMargem(a: AlvoMargem, chave: string, texto: string, paragrafo: string, pagina: number) {
  const { col, id } = filtro(a);
  const sb = supabase();
  if (!texto.trim()) {
    const { error } = await sb.from("margens").delete().eq(col, id).eq("chave", chave);
    if (error) throw new Error(error.message);
    return;
  }
  const trecho = paragrafo.replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, "$1").replace(/[*_`#>]/g, "").replace(/\s+/g, " ").trim().slice(0, 160);
  const { error } = await sb.from("margens").upsert(
    { [col]: id, chave, texto, trecho, pagina: pagina + 1, updated_at: new Date().toISOString() },
    { onConflict: "alvo,chave" },
  );
  if (error) throw new Error(error.message);
}
