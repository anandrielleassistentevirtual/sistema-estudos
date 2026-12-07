"use client";
import { supabase } from "./supabase/client";
import type { Note, NoteStatus } from "./types";

/** ID único à moda de Luhmann/Zettelkasten: AAAAMMDDHHmmss. */
export function newZid(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** "p. 42" / "p:3" (página do leitor) / cfi do EPUB → rótulo curto. */
export function locationLabel(loc?: string | null) {
  if (!loc) return "";
  const m = loc.match(/^p:(\d+)$/);
  if (m) return `pág. ${Number(m[1]) + 1} do leitor`;
  if (loc.startsWith("epubcfi(")) return "EPUB";
  return loc;
}

/** Cria a marca do livro (nota literária "a processar") a partir de um destaque do leitor. */
export async function literaryFromHighlight(input: { bookId: string; bookTitle: string; annotationId: string; quote: string; note: string; location: string }) {
  const title = input.quote.length > 70 ? input.quote.slice(0, 70).trim() + "…" : input.quote;
  return await supabase().from("notes").insert({
    kind: "literaria", status: "a_tratar", title, book_id: input.bookId, annotation_id: input.annotationId,
    quote: input.quote, content: input.note, location: input.location,
  });
}

/**
 * Cria a marca da aula (nota literária "a processar") a partir de um trecho selecionado na transcrição — o destaque
 * da aula, como o do livro: a cor fica na tinta da nota e o que você pensou, no conteúdo.
 */
export async function marcaDaAula(input: { aulaId: string; quote: string; location: string; note?: string; cor?: string }) {
  const resumo = input.quote.replace(/\s+/g, " ").trim();
  const title = resumo.length > 70 ? resumo.slice(0, 70).trim() + "…" : resumo;
  return await supabase().from("notes").insert({
    kind: "literaria", status: "a_tratar", title, aula_id: input.aulaId, quote: input.quote, location: input.location,
    content: input.note ?? "", tinta: input.cor ?? "amarelo",
  }).select("id, quote, location, content, tinta, created_at").single();
}

export async function setStatus(n: Pick<Note, "id">, status: NoteStatus) {
  return await supabase().from("notes").update({ status, concluded_at: status === "concluida" ? new Date().toISOString() : null }).eq("id", n.id);
}
