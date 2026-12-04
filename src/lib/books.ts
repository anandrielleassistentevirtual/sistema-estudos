"use client";
import { supabase, userId } from "./supabase/client";
import { baixarArquivo } from "./baixar";
import { countWords } from "./text";
import type { Book } from "./types";
import { aliviarEpub, COMPRIMIR_ACIMA, LIMITE_ENVIO, mb } from "./epub-leve";
import { todas } from "./supabase/todas";
import { addDays, dayKey } from "./dates";

/**
 * Seu ritmo nos livros (palavras por minuto), o mesmo em todas as telas: a leitura de livros dos últimos
 * 30 dias; sem leitura nesse período, as últimas 200 sessões de livros. null = ainda sem dados.
 * Os livros de idioma (Idiomas → Biblioteca) têm o ritmo deles, separado: `idioma` dá o ritmo naquela língua;
 * sem `idioma`, só os livros comuns (a leitura de idiomas não entra nos indicadores gerais).
 */
/** Sessões (de leitura ou do Timer) só dos livros comuns (idioma nulo) ou só dos livros de um idioma. */
export function doIdioma<Q>(q: Q, idioma: string | null = null): Q {
  const f = q as unknown as { eq: (c: string, v: string) => Q; is: (c: string, v: null) => Q };
  return idioma ? f.eq("idioma_livro", idioma) : f.is("idioma_livro", null);
}

export async function ppmDosLivros(idioma: string | null = null): Promise<number | null> {
  const calc = (xs: { seconds: number; words: number }[]) => {
    const secs = xs.reduce((a, x) => a + x.seconds, 0);
    return secs > 120 ? Math.round(xs.reduce((a, x) => a + x.words, 0) / (secs / 60)) : 0;
  };
  const sb = supabase();
  const desde = dayKey(addDays(new Date(), -29));
  const ultimos30 = await todas<{ seconds: number; words: number }>((de, ate) =>
    doIdioma(sb.from("reading_sessions").select("seconds,words").not("book_id", "is", null), idioma).gte("day", desde).order("id").range(de, ate)).catch(() => []);
  const v = calc(ultimos30);
  if (v) return v;
  const { data } = await doIdioma(sb.from("reading_sessions").select("seconds,words").not("book_id", "is", null), idioma).order("started_at", { ascending: false }).limit(200);
  return calc((data as { seconds: number; words: number }[] | null) ?? []) || null;
}

export const ACCEPT = ".epub,.txt,.md,.markdown";

function extOf(name: string): Book["format"] | null {
  const e = name.toLowerCase().split(".").pop();
  if (e === "epub") return "epub";
  if (e === "txt") return "txt";
  if (e === "md" || e === "markdown") return "md";
  return null;
}

async function epubMeta(file: File): Promise<{ title?: string; author?: string }> {
  try {
    const ePub = (await import("epubjs")).default;
    const book = ePub(await file.arrayBuffer());
    const meta = await book.loaded.metadata;
    await book.ready.catch(() => {}); // fechar antes disso deixa o epubjs com tarefas pela metade (erros soltos)
    book.destroy();
    return { title: meta.title || undefined, author: meta.creator || undefined };
  } catch {
    return {};
  }
}

export async function uploadBook(file: File, folderId: string | null, avisar: (msg: string) => void = () => {}): Promise<Book> {
  const format = extOf(file.name);
  if (!format) throw new Error(`Formato não suportado: ${file.name}. Use EPUB, TXT ou MD.`);
  const uid = await userId();
  const id = crypto.randomUUID();
  const path = `${uid}/${id}.${format}`;
  const base = file.name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim();

  let title = base;
  let author: string | null = null;
  let word_count: number | null = null;
  if (format === "epub") {
    const m = await epubMeta(file);
    title = m.title || base;
    author = m.author || null;
    // livro muito ilustrado: comprime as imagens aqui mesmo, antes de enviar
    if (file.size > COMPRIMIR_ACIMA) {
      const r = await aliviarEpub(file, avisar);
      if (r.depois > LIMITE_ENVIO) {
        throw new Error(`“${title}” continua grande demais mesmo com as imagens comprimidas (${mb(r.antes)} → ${mb(r.depois)}). O limite por arquivo é 50 MB. ${r.detalhe ?? ""}`);
      }
      file = r.arquivo;
      avisar(`Imagens comprimidas: ${mb(r.antes)} → ${mb(r.depois)} (${r.detalhe}). Enviando…`);
    }
  } else {
    const text = await file.text();
    word_count = countWords(text);
    const h1 = text.match(/^#\s+(.+)$/m);
    if (format === "md" && h1) title = h1[1].trim();
  }

  const sb = supabase();
  const up = await sb.storage.from("livros").upload(path, file, {
    contentType: format === "epub" ? "application/epub+zip" : "text/plain; charset=utf-8",
    upsert: false,
  });
  if (up.error) throw new Error(up.error.message);
  const { data, error } = await sb
    .from("books")
    .insert({ id, folder_id: folderId, title, author, format, file_path: path, word_count })
    .select()
    .single();
  if (error) throw new Error(error.message);
  // a capa do EPUB não é guardada automaticamente (economiza espaço): o sistema desenha uma capa
  // tipográfica; quem quiser, usa "Usar a capa do EPUB" na edição do livro.
  return data as Book;
}

/**
 * Arquivo do livro. Fica guardado no aparelho (Cache Storage) depois da primeira vez:
 * reabrir um livro não baixa o arquivo de novo. Os arquivos nunca são substituídos no
 * mesmo caminho (upload sem upsert), então o caminho identifica a versão.
 */
export async function downloadBook(book: Book): Promise<Blob> {
  if (!book.file_path) throw new Error("Este é um livro físico: use o Timer (categoria Leitura) para registrar a leitura.");
  const chave = `/__livros/${encodeURIComponent(book.file_path)}`;
  let cache: Cache | null = null;
  try {
    cache = await caches.open("livros-v1");
    const r = await cache.match(chave);
    if (r) return await r.blob();
  } catch {}
  const { data, error } = await supabase().storage.from("livros").download(book.file_path);
  if (error || !data) throw new Error(error?.message ?? "Arquivo não encontrado");
  try { await cache?.put(chave, new Response(data, { headers: { "content-type": data.type || "application/octet-stream" } })); } catch {}
  return data;
}

/**
 * Apaga do aparelho as cópias de livros que não existem mais (livros apagados ou versões antigas de um arquivo):
 * o espaço do celular/computador não fica ocupado por livros que ninguém vai abrir.
 */
export async function limparCacheDeLivros(caminhosAtuais: (string | null)[]) {
  try {
    if (!("caches" in globalThis)) return;
    const cache = await caches.open("livros-v1");
    const validas = new Set(caminhosAtuais.filter(Boolean).map((p) => `/__livros/${encodeURIComponent(p as string)}`));
    for (const req of await cache.keys()) {
      if (!validas.has(new URL(req.url).pathname)) await cache.delete(req);
    }
  } catch {}
}

/** Baixa o arquivo original do livro para o computador ("Autor - Título.epub"). */
export async function saveBookFile(book: Book) {
  const blob = await downloadBook(book);
  const base = [book.author, book.title].filter(Boolean).join(" - ").replace(/[\\/:*?"<>|]/g, "-").trim() || "livro";
  const file = new File([blob], `${base}.${book.format}`, { type: blob.type || "application/octet-stream" });
  baixarArquivo(file, file.name);
}

export async function deleteBook(book: Book) {
  const sb = supabase();
  const files = [book.file_path, book.cover_path].filter(Boolean) as string[];
  if (files.length) await sb.storage.from("livros").remove(files);
  await sb.from("books").delete().eq("id", book.id);
}

export async function addPhysicalBook(input: {
  title: string; author: string; total_pages: number; current_page: number; words_per_page: number; folder_id: string | null;
}): Promise<Book> {
  const { data, error } = await supabase()
    .from("books")
    .insert({
      title: input.title, author: input.author || null, format: "fisico", file_path: null, folder_id: input.folder_id,
      total_pages: input.total_pages || null, current_page: input.current_page || null, words_per_page: input.words_per_page || 300,
      word_count: input.total_pages ? input.total_pages * (input.words_per_page || 300) : null,
      progress: input.total_pages && input.current_page ? Math.min(1, input.current_page / input.total_pages) : 0,
      status: input.current_page ? "lendo" : "aguardando",
    })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as Book;
}
