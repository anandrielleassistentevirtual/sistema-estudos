"use client";
/**
 * Saúde › Alimentação: dieta flexível (balanço energético + macros), no passo do curso.
 *  - Aula 1: o que manda é o balanço energético; os macros valem 4 kcal (proteína e carboidrato) e 9 kcal (gordura) por grama.
 *  - Aula 2 (perder gordura): ~20% abaixo da manutenção, até ~0,7% do peso por semana; proteína 2,3–3,1 g/kg;
 *    gordura 0,6–1 g/kg (mulheres perto de 1); carboidrato = o resto ÷ 4; fibra 10–15 g a cada 1.000 kcal;
 *    proteína em 4+ refeições; 80% de alimentos inteiros.
 *  - Aula 3 (ganhar massa): +200 a +400 kcal (iniciante +400, avançado +200), 1–2 kg por mês; proteína ~2,2 g/kg.
 * Com muita gordura (≥ 30% homens, ≥ 25% mulheres) proteína e gordura saem do peso magro.
 * Tabelas: dieta_alimentos, dieta_registros, dieta_pesos (migração 0060). A meta fica no user_metadata.
 */
import { supabase } from "./supabase/client";
import { todas } from "./supabase/todas";

export interface Macros { kcal: number; proteina: number; carbo: number; gordura: number; fibra: number }
export const ZERO: Macros = { kcal: 0, proteina: 0, carbo: 0, gordura: 0, fibra: 0 };

export interface Ingrediente { alimento_id: string; gramas: number }

/** Um alimento: os valores são POR 100 g (do alimento pronto para comer; numa receita, do prato pronto). */
export interface Alimento {
  id: string;
  nome: string;
  marca: string | null;
  kcal: number;
  proteina: number;
  carbo: number;
  gordura: number;
  fibra: number | null;
  medida: string | null;
  medida_g: number | null;
  fonte: string | null;
  processado: boolean;
  receita: Ingrediente[] | null;
  peso_pronto_g: number | null;
  arquivado: boolean;
}
export type NovoAlimento = Omit<Alimento, "id" | "arquivado">;

export interface Registro { id: string; dia: string; refeicao: number; alimento_id: string; gramas: number; created_at: string }
export interface Peso { dia: string; kg: number }

export const REFEICOES = ["Café da manhã", "Almoço", "Lanche", "Jantar", "Ceia"] as const;

/* ---------------- contas ---------------- */

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Os macros de `gramas` de um alimento (valores por 100 g). */
export function macrosDe(a: Pick<Alimento, "kcal" | "proteina" | "carbo" | "gordura" | "fibra">, gramas: number): Macros {
  const f = gramas / 100;
  return { kcal: a.kcal * f, proteina: a.proteina * f, carbo: a.carbo * f, gordura: a.gordura * f, fibra: (a.fibra ?? 0) * f };
}

export function somar(xs: Macros[]): Macros {
  return xs.reduce((s, m) => ({
    kcal: s.kcal + m.kcal, proteina: s.proteina + m.proteina, carbo: s.carbo + m.carbo, gordura: s.gordura + m.gordura, fibra: s.fibra + m.fibra,
  }), { ...ZERO });
}

/** As calorias pelos macros (4 · 4 · 9): para conferir um rótulo digitado. */
export const kcalPelosMacros = (m: Pick<Macros, "proteina" | "carbo" | "gordura">) => m.proteina * 4 + m.carbo * 4 + m.gordura * 9;

/**
 * Uma receita: soma os ingredientes crus e divide pelo peso da panela pronta (a água que evapora ou que o arroz
 * absorve muda o peso, não as calorias). Devolve os valores por 100 g do prato pronto.
 */
export function porCemDaReceita(itens: Ingrediente[], alimentos: Map<string, Alimento>, pesoPronto: number): Macros {
  const total = somar(itens.map((i) => { const a = alimentos.get(i.alimento_id); return a ? macrosDe(a, i.gramas) : ZERO; }));
  if (!(pesoPronto > 0)) return { ...ZERO };
  const f = 100 / pesoPronto;
  return { kcal: r1(total.kcal * f), proteina: r1(total.proteina * f), carbo: r1(total.carbo * f), gordura: r1(total.gordura * f), fibra: r1(total.fibra * f) };
}

/* ---------------- a meta ---------------- */

export type Objetivo = "perder" | "manter" | "ganhar";

export interface MetaDieta {
  objetivo: Objetivo;
  /** calorias para manter o peso (o gasto do dia) */
  manutencao: number;
  /** o peso usado nas contas (kg) */
  peso: number;
  sexo: "f" | "m";
  /** % de gordura, se tiver avaliação física (opcional) */
  gorduraPct: number | null;
  /** perder: % abaixo da manutenção (aula 2: ~20%) */
  deficitPct: number;
  /** ganhar: kcal acima da manutenção (aula 3: iniciante 400, avançado 200) */
  superavit: number;
  /** g de proteína por kg */
  proteinaGkg: number;
  /** g de gordura por kg */
  gorduraGkg: number;
}

export const PROTEINA_PADRAO: Record<Objetivo, number> = { perder: 2.5, manter: 2.2, ganhar: 2.2 };
export const gorduraPadrao = (sexo: "f" | "m") => (sexo === "f" ? 1 : 0.8);

export function metaPadrao(sexo: "f" | "m" = "f", objetivo: Objetivo = "perder"): MetaDieta {
  return {
    objetivo, manutencao: 0, peso: 0, sexo, gorduraPct: null, deficitPct: 20, superavit: 400,
    proteinaGkg: PROTEINA_PADRAO[objetivo], gorduraGkg: gorduraPadrao(sexo),
  };
}

export interface ContaMeta {
  kcal: number;
  proteina: number;
  gordura: number;
  carbo: number;
  fibraMin: number;
  fibraMax: number;
  /** o peso das contas de proteína e gordura: o total, ou o peso magro (muita gordura) */
  pesoBase: number;
  usaPesoMagro: boolean;
  /** carboidrato zerou (proteína + gordura já passam das calorias) */
  semEspacoCarbo: boolean;
  /** o ritmo esperado na balança, kg por semana (negativo: perder) */
  ritmoMin: number;
  ritmoMax: number;
}

/** A conta da meta, como nas aulas: calorias → proteína → gordura → carboidrato (o resto ÷ 4). */
export function calcularMeta(m: MetaDieta): ContaMeta {
  const kcal = Math.round(
    m.objetivo === "perder" ? m.manutencao * (1 - m.deficitPct / 100)
      : m.objetivo === "ganhar" ? m.manutencao + m.superavit
        : m.manutencao,
  );
  const limite = m.sexo === "f" ? 25 : 30;
  const usaPesoMagro = m.gorduraPct != null && m.gorduraPct >= limite;
  const pesoBase = usaPesoMagro ? m.peso * (1 - (m.gorduraPct ?? 0) / 100) : m.peso;
  const proteina = Math.round(m.proteinaGkg * pesoBase);
  const gordura = Math.round(m.gorduraGkg * pesoBase);
  const resto = kcal - proteina * 4 - gordura * 9;
  const carbo = Math.max(0, Math.round(resto / 4));
  // perder: uns 0,7% do peso por semana (aula 2); ganhar: 1 a 2 kg por mês (aula 3)
  const [ritmoMin, ritmoMax] = m.objetivo === "perder" ? [-(m.peso * 0.007), -(m.peso * 0.007)]
    : m.objetivo === "ganhar" ? [1 / 4.345, 2 / 4.345] : [0, 0];
  return {
    kcal, proteina, gordura, carbo,
    fibraMin: Math.round((kcal / 1000) * 10), fibraMax: Math.round((kcal / 1000) * 15),
    pesoBase, usaPesoMagro, semEspacoCarbo: resto < 0, ritmoMin, ritmoMax,
  };
}

export async function lerMeta(): Promise<MetaDieta | null> {
  const { data } = await supabase().auth.getUser();
  const m = data.user?.user_metadata?.dieta_meta as Partial<MetaDieta> | undefined;
  if (!m || !(Number(m.manutencao) > 0) || !(Number(m.peso) > 0)) return null;
  const sexo = m.sexo === "m" ? "m" : "f";
  const objetivo: Objetivo = m.objetivo === "ganhar" || m.objetivo === "manter" ? m.objetivo : "perder";
  const base = metaPadrao(sexo, objetivo);
  return {
    ...base,
    manutencao: Number(m.manutencao), peso: Number(m.peso),
    gorduraPct: m.gorduraPct == null ? null : Number(m.gorduraPct),
    deficitPct: Number(m.deficitPct) || base.deficitPct,
    superavit: Number(m.superavit) || base.superavit,
    proteinaGkg: Number(m.proteinaGkg) || base.proteinaGkg,
    gorduraGkg: Number(m.gorduraGkg) || base.gorduraGkg,
  };
}

export async function salvarMeta(m: MetaDieta) {
  const { error } = await supabase().auth.updateUser({ data: { dieta_meta: m } });
  if (error) throw new Error(error.message);
}

/* ---------------- banco ---------------- */

const COLUNAS = "id,nome,marca,kcal,proteina,carbo,gordura,fibra,medida,medida_g,fonte,processado,receita,peso_pronto_g,arquivado";

const num = (v: unknown) => (v == null ? 0 : Number(v));
const numOuNull = (v: unknown) => (v == null ? null : Number(v));
/** O Postgres devolve numeric como texto: tudo vira número aqui. */
function normalizar(a: Record<string, unknown>): Alimento {
  return {
    ...(a as unknown as Alimento),
    kcal: num(a.kcal), proteina: num(a.proteina), carbo: num(a.carbo), gordura: num(a.gordura),
    fibra: numOuNull(a.fibra), medida_g: numOuNull(a.medida_g), peso_pronto_g: numOuNull(a.peso_pronto_g),
    receita: Array.isArray(a.receita) ? (a.receita as Ingrediente[]).map((i) => ({ alimento_id: i.alimento_id, gramas: Number(i.gramas) })) : null,
  };
}

/** Todos os alimentos (também os arquivados: o diário antigo ainda aponta para eles). */
export async function carregarAlimentos(): Promise<Alimento[]> {
  const linhas = await todas<Record<string, unknown>>((de, ate) => supabase().from("dieta_alimentos")
    .select(COLUNAS).order("nome").order("id").range(de, ate));
  return linhas.map(normalizar);
}

export async function salvarAlimento(a: NovoAlimento, id?: string): Promise<Alimento> {
  const linha = { ...a, atualizado_em: new Date().toISOString() };
  const q = id
    ? supabase().from("dieta_alimentos").update(linha).eq("id", id).select(COLUNAS).single()
    : supabase().from("dieta_alimentos").insert(linha).select(COLUNAS).single();
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return normalizar(data as Record<string, unknown>);
}

/** Apaga o alimento; se já está no diário (ou numa receita), só arquiva. Devolve o que fez. */
export async function apagarAlimento(id: string, todos: Alimento[]): Promise<"apagado" | "arquivado"> {
  const emReceita = todos.some((a) => a.receita?.some((i) => i.alimento_id === id));
  if (!emReceita) {
    const { error } = await supabase().from("dieta_alimentos").delete().eq("id", id);
    if (!error) return "apagado";
    if (error.code !== "23503") throw new Error(error.message); // 23503: usado no diário
  }
  const { error } = await supabase().from("dieta_alimentos").update({ arquivado: true }).eq("id", id);
  if (error) throw new Error(error.message);
  return "arquivado";
}

export async function desarquivarAlimento(id: string) {
  const { error } = await supabase().from("dieta_alimentos").update({ arquivado: false }).eq("id", id);
  if (error) throw new Error(error.message);
}

const normReg = (r: Record<string, unknown>): Registro => ({ ...(r as unknown as Registro), gramas: Number(r.gramas), refeicao: Number(r.refeicao) });

export async function carregarRegistros(de: string, ate: string): Promise<Registro[]> {
  const linhas = await todas<Record<string, unknown>>((i, f) => supabase().from("dieta_registros")
    .select("id,dia,refeicao,alimento_id,gramas,created_at").gte("dia", de).lte("dia", ate)
    .order("dia").order("created_at").order("id").range(i, f));
  return linhas.map(normReg);
}

export async function registrar(itens: Omit<Registro, "id" | "created_at">[]): Promise<Registro[]> {
  if (!itens.length) return [];
  const { data, error } = await supabase().from("dieta_registros").insert(itens).select("id,dia,refeicao,alimento_id,gramas,created_at");
  if (error) throw new Error(error.message);
  return (data as Record<string, unknown>[]).map(normReg);
}

export async function mudarGramas(id: string, gramas: number) {
  const { error } = await supabase().from("dieta_registros").update({ gramas }).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function apagarRegistro(id: string) {
  const { error } = await supabase().from("dieta_registros").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export async function carregarPesos(desde: string): Promise<Peso[]> {
  const { data, error } = await supabase().from("dieta_pesos").select("dia,kg").gte("dia", desde).order("dia");
  if (error) throw new Error(error.message);
  return (data as { dia: string; kg: unknown }[]).map((p) => ({ dia: p.dia, kg: Number(p.kg) }));
}

export async function salvarPeso(dia: string, kg: number | null) {
  const q = kg == null
    ? supabase().from("dieta_pesos").delete().eq("dia", dia)
    : supabase().from("dieta_pesos").upsert({ dia, kg }, { onConflict: "user_id,dia" });
  const { error } = await q;
  if (error) throw new Error(error.message);
}

/* ---------------- formatação ---------------- */

const nf0 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
/** gramas de macro: inteiro a partir de 10 g, uma casa abaixo disso */
export const fmtG = (g: number) => (Math.abs(g) >= 10 ? nf0.format(g) : nf1.format(g));
export const fmtKcal = (k: number) => nf0.format(k);
export const fmtNum = (n: number) => nf1.format(n);
/** "1,5" ou "1.5" → 1.5; vazio → null */
export function lerNumero(s: string): number | null {
  const t = s.trim().replace(/\s/g, "");
  if (!t) return null;
  // "1.234,5" → 1234.5 · "1,5" → 1.5 · "1.5" → 1.5
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) ? n : null;
}

/**
 * Quantas medidas caseiras dão `gramas`: "2 ovos", "1,5 fatias", "3 colheres de sopa". Medida que não começa
 * com "1 " ou palavra que não sabemos pôr no plural (pão → pães): "2 × 1 pão".
 */
export function fmtMedida(gramas: number, medida: string, medidaG: number): string {
  const q = Math.round((gramas / medidaG) * 10) / 10;
  const m = medida.trim().match(/^1\s+(\S+)(.*)$/);
  if (!m) return `${fmtNum(q)} × ${medida}`;
  const [, palavra, resto] = m;
  if (q <= 1) return `${fmtNum(q)} ${palavra}${resto}`;
  const plural = /[aeiouáéíóúâêô]$/i.test(palavra) ? `${palavra}s` : /[rz]$/i.test(palavra) ? `${palavra}es` : null;
  return plural ? `${fmtNum(q)} ${plural}${resto}` : `${fmtNum(q)} × ${medida}`;
}

export const nomeCompleto = (a: Pick<Alimento, "nome" | "marca">) => (a.marca ? `${a.nome} · ${a.marca}` : a.nome);
