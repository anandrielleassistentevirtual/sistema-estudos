"use client";
/**
 * Fichário: as notas permanentes do Zettelkasten (Ahrens) com cara de cartão 4x6 (Greene).
 *
 * Numeração à moda de Luhmann/Greene: um tema novo leva o próximo número (1, 2, 3…); um cartão que continua
 * outro leva o número dele com uma letra a mais (1 → 1a, 1b…), e quem continua um "1a" leva um algarismo
 * (1a → 1a1, 1a2…). Assim a caixa se lê em ordem e cada ideia nasce ao lado daquela que ela continua.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./supabase/client";
import { todas } from "./supabase/todas";
import { newZid } from "./zettel";
import type { Note } from "./types";

/* ───────────── numeração ───────────── */

const partes = (n: string) => n.toLowerCase().match(/\d+|[a-z]+/g) ?? [];

/** 1 < 1a < 1a1 < 1a2 < 1b < 2 < 10 */
export function compararNumero(a: string | null | undefined, b: string | null | undefined) {
  if (!a || !b) return a ? -1 : b ? 1 : 0;
  const x = partes(a), y = partes(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const p = x[i], q = y[i];
    const np = /^\d/.test(p), nq = /^\d/.test(q);
    if (np && nq) { const d = Number(p) - Number(q); if (d) return d; continue; }
    if (np !== nq) return np ? -1 : 1;
    if (p.length !== q.length) return p.length - q.length;
    if (p !== q) return p < q ? -1 : 1;
  }
  return x.length - y.length;
}

/** quantos níveis o número tem (1 → 1, 1a → 2, 1a1 → 3): o recuo na lista da caixa */
export const profundidade = (n: string | null | undefined) => Math.max(1, n ? partes(n).length : 1);

/** a, b, …, z, aa, ab… */
function letra(i: number): string {
  let s = "";
  for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(97 + ((i - 1) % 26)) + s;
  return s;
}

/** O número do próximo tema (o maior número de primeiro nível + 1). */
export function proximoTema(cartoes: Pick<Note, "numero">[]) {
  let max = 0;
  for (const c of cartoes) {
    const p = c.numero ? partes(c.numero)[0] : undefined;
    if (p && /^\d+$/.test(p)) max = Math.max(max, Number(p));
  }
  return String(max + 1);
}

/** O número livre para um cartão que continua `pai` (1 → 1a, 1b…; 1a → 1a1, 1a2…). */
export function proximoFilho(pai: string, cartoes: Pick<Note, "numero">[]) {
  const usados = new Set(cartoes.map((c) => c.numero?.toLowerCase()));
  const base = pai.trim().toLowerCase();
  const comLetra = /\d$/.test(base);
  for (let i = 0; ; i++) {
    const n = base + (comLetra ? letra(i) : String(i + 1));
    if (!usados.has(n)) return n;
  }
}

export function ordenar<T extends Pick<Note, "numero" | "zid">>(lista: T[]) {
  return [...lista].sort((a, b) => compararNumero(a.numero, b.numero) || (a.zid ?? "").localeCompare(b.zid ?? ""));
}

/* ───────────── tintas e letra ───────────── */

export const TINTAS = [
  { id: "grafite", nome: "Grafite" },
  { id: "azul", nome: "Azul" },
  { id: "sepia", nome: "Sépia" },
  { id: "verde", nome: "Verde" },
  { id: "vermelho", nome: "Vermelho" },
  { id: "roxo", nome: "Roxo" },
] as const;
export type Tinta = (typeof TINTAS)[number]["id"];

export type Letra = "sistema" | "livro";
const CHAVE_LETRA = "fichario-letra";

/** A letra dos cartões (a do sistema, da Apple, ou a de livro), lembrada neste aparelho e igual em todas as telas abertas. */
export function useLetra(): [Letra, (l: Letra) => void] {
  const [letraAtual, setLetra] = useState<Letra>("sistema");
  useEffect(() => {
    try { if (localStorage.getItem(CHAVE_LETRA) === "livro") setLetra("livro"); } catch {}
    const f = (e: Event) => setLetra((e as CustomEvent<Letra>).detail);
    window.addEventListener(CHAVE_LETRA, f);
    return () => window.removeEventListener(CHAVE_LETRA, f);
  }, []);
  const escolher = useCallback((l: Letra) => {
    try { localStorage.setItem(CHAVE_LETRA, l); } catch {}
    window.dispatchEvent(new CustomEvent(CHAVE_LETRA, { detail: l }));
  }, []);
  return [letraAtual, escolher];
}

/* ───────────── ligações ───────────── */

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Troca [[antigo]] (e [[antigo|apelido]], [[antigo#seção]]) por [[novo]] num texto. */
export function trocarLigacao(texto: string, antigo: string, novo: string) {
  return texto.replace(new RegExp(`\\[\\[\\s*${escapar(antigo.trim())}\\s*(?=[\\]|#])`, "gi"), `[[${novo.trim()}`);
}

/** um cartão "vazio" é o que não tem nada com as palavras da pessoa (a citação sozinha não conta) */
export const cartaoVazio = (c: Pick<Note, "title" | "content">) => !c.title.trim() && !c.content.trim();

/* ───────────── a caixa (carregar, criar, salvar) ───────────── */

type Patch = Partial<Pick<Note, "title" | "content" | "quote" | "numero" | "tinta" | "location" | "book_id" | "aula_id">>;

/**
 * Os cartões do fichário, em ordem de numeração. As mudanças aparecem na hora e vão para o banco
 * um instante depois de parar de digitar (cada cartão com o seu relógio).
 */
export function useCartoes() {
  const [cartoes, setCartoes] = useState<Note[]>([]);
  const [pronto, setPronto] = useState(false);
  const [salvando, setSalvando] = useState(0);
  const pendentes = useRef(new Map<string, Patch>());
  const relogios = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const lista = useRef<Note[]>([]);
  lista.current = cartoes;

  const carregar = useCallback(async () => {
    const sb = supabase();
    const linhas = await todas<Note>((de, ate) => sb.from("notes").select("*").eq("kind", "atomica").order("id").range(de, ate));
    // notas atômicas de antes do fichário ganham número na ordem em que foram criadas
    const sem = linhas.filter((c) => !c.numero).sort((a, b) => (a.zid ?? a.created_at).localeCompare(b.zid ?? b.created_at));
    let proximo = Number(proximoTema(linhas));
    for (const c of sem) {
      c.numero = String(proximo++);
      void sb.from("notes").update({ numero: c.numero }).eq("id", c.id);
    }
    setCartoes(ordenar(linhas));
    setPronto(true);
    return linhas;
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const gravar = useCallback(async (id: string) => {
    relogios.current.delete(id);
    const p = pendentes.current.get(id);
    if (!p) return;
    pendentes.current.delete(id);
    setSalvando((n) => n + 1);
    await supabase().from("notes").update(p).eq("id", id);
    setSalvando((n) => n - 1);
  }, []);

  const atualizar = useCallback((id: string, patch: Patch) => {
    setCartoes((all) => {
      const nova = all.map((c) => (c.id === id ? { ...c, ...patch } : c));
      return patch.numero !== undefined ? ordenar(nova) : nova;
    });
    pendentes.current.set(id, { ...pendentes.current.get(id), ...patch });
    const r = relogios.current.get(id);
    if (r) clearTimeout(r);
    relogios.current.set(id, setTimeout(() => void gravar(id), 700));
  }, [gravar]);

  // ao sair da tela, o que ainda estava no relógio é gravado
  useEffect(() => () => {
    for (const [id, r] of relogios.current) { clearTimeout(r); void gravar(id); }
  }, [gravar]);

  const criar = useCallback(async (extra: Patch & { source_id?: string | null } = {}) => {
    const zid = newZid();
    const { data, error } = await supabase().from("notes").insert({
      kind: "atomica", zid, title: "", content: "", numero: proximoTema(lista.current), ...extra,
    }).select().single();
    if (error || !data) throw new Error(error?.message ?? "não foi possível criar o cartão");
    setCartoes((all) => ordenar([...all, data as Note]));
    return data as Note;
  }, []);

  const apagar = useCallback(async (id: string) => {
    const r = relogios.current.get(id);
    if (r) clearTimeout(r);
    relogios.current.delete(id);
    pendentes.current.delete(id);
    setCartoes((all) => all.filter((c) => c.id !== id));
    await supabase().from("notes").delete().eq("id", id);
  }, []);

  /** o título mudou: as ligações [[antigo]] dos outros cartões passam a apontar para o novo */
  const renomear = useCallback((id: string, antigo: string, novo: string) => {
    if (!antigo.trim() || !novo.trim() || antigo.trim() === novo.trim()) return;
    for (const c of lista.current) {
      if (c.id === id) continue;
      const t = trocarLigacao(c.content, antigo, novo);
      if (t !== c.content) atualizar(c.id, { content: t });
    }
  }, [atualizar]);

  return { cartoes, pronto, salvando: salvando > 0, carregar, criar, atualizar, apagar, renomear };
}
