/** Montagem das páginas do leitor de TXT e Markdown (função pura, testável). */
import { countWords } from "@/lib/text";
import type { TocItem } from "./types";

export const WORDS_PER_PAGE = 320;
const SEPARADOR = /^([-*_]\s*){3,}$/;

const TXT_HEADING = /^(cap[ií]tulo|parte|livro|canto|se[cç][aã]o|pr[oó]logo|ep[ií]logo|introdu[cç][aã]o|pref[aá]cio|chapter|part|book|prologue|epilogue)\b/i;

/** Título de um parágrafo, se ele for um título (# do Markdown ou "Capítulo X" no TXT). */
export function headingOf(par: string, md: boolean): { label: string; level: number } | null {
  const first = par.split("\n")[0].trim();
  const m = first.match(/^(#{1,3})\s+(.+?)\s*#*$/);
  if (m) return { label: m[2].replace(/[*_`]/g, ""), level: m[1].length };
  if (md) return null;
  if (first.length <= 80 && TXT_HEADING.test(first)) return { label: first, level: 1 };
  if (first.length >= 3 && first.length <= 60 && first === first.toUpperCase() && /\p{L}/u.test(first) && !/[.!?,;]$/.test(first) && par.split("\n").length === 1)
    return { label: first, level: 2 };
  return null;
}

/**
 * Parágrafo que não pode terminar uma página: título (#), separador (---, ***) ou linha curta toda em
 * negrito/itálico (nome de capítulo, autor, datas como "(1912–1982)").
 */
export function presoAoSeguinte(par: string, md: boolean): boolean {
  const t = par.trim();
  if (SEPARADOR.test(t)) return true;
  if (headingOf(t, md)) return true;
  const enfatico = /^(\*\*|__|\*|_)[^\n]+(\*\*|__|\*|_)$/.test(t);
  return enfatico && countWords(t) <= 14 && t.split("\n").length <= 2;
}

/** Linha de Markdown que não é texto corrido: título, item de lista, tabela, código, imagem, HTML, nota. */
const ESPECIAL_MD = /^(#{1,6}\s|[-*+]\s|\d+[.)]\s|\||```|~~~|!\[|<|\[\^)/;
const CERCA = /^\s*(```|~~~)/;
/** fim de frase (com aspas, parênteses ou ênfase fechando depois) */
const FIM_DE_FRASE = /[.!?…]["'”’»)\]*_]*$/;
/** começo de fala de diálogo */
const FALA = /^[—–-]|^["“«]/;

/**
 * Estrofe: bloco de várias linhas em que as quebras são do autor (poema, verso livre, endereço, ficha), e não a quebra
 * de linha do arquivo no meio da prosa. Prosa quebrada pelo arquivo tem as linhas (menos a última) quase do mesmo
 * tamanho, ou palavras partidas com hífen no fim; verso não.
 */
export function ehEstrofe(bloco: string, md: boolean): boolean {
  let ls = bloco.replace(/\r/g, "").split("\n").map((l) => l.replace(/\s+$/, ""));
  while (ls.length && !ls[0].trim()) ls.shift();
  // poema citado no Markdown (> verso): vale o que está dentro da citação
  if (md && ls.length && ls.every((l) => /^\s*>/.test(l))) ls = ls.map((l) => l.replace(/^\s*>[ \t]?/, ""));
  const vs = ls.filter((l) => l.trim());
  if (vs.length < 2) return false;
  if (headingOf(vs.join("\n").trim(), md)) return false;
  // no Markdown, recuo na 1ª linha é código ou continuação de lista; e lista, tabela, código… não são verso
  if (md && (/^\s/.test(vs[0]) || vs.some((l) => ESPECIAL_MD.test(l.trim()) || /^\s*>/.test(l)))) return false;
  const ts = vs.map((l) => l.trim().replace(/\\$/, "").trim());
  const lens = ts.map((l) => l.length);
  const max = Math.max(...lens);
  if (max > 80) return false;
  for (let i = 0; i < ts.length - 1; i++) if (/\p{L}-$/u.test(ts[i]) && /^\p{Ll}/u.test(ts[i + 1])) return false;
  const n = ts.length;
  const corpo = lens.slice(0, -1);
  const cheias = corpo.filter((x) => x >= max * 0.85).length / corpo.length;
  const minusculas = ts.slice(1).filter((l) => /^\p{Ll}/u.test(l)).length / (n - 1);
  if (n === 2 && lens[0] >= 55) return false;
  if (n >= 3 && max >= 50 && cheias >= 0.6) return false;
  if (n >= 4 && cheias >= 0.75 && minusculas >= 0.5) return false;
  return true;
}

/** Linha solta (um parágrafo de uma linha só) que pode ser verso de um poema com uma linha em branco entre os versos. */
function versoSolto(t: string, md: boolean): boolean {
  return !t.includes("\n") && t.length <= 70 && /\p{L}/u.test(t) && !SEPARADOR.test(t) && !headingOf(t, md)
    && !(md && (ESPECIAL_MD.test(t) || t.startsWith(">")));
}

/**
 * Os parágrafos do texto (separados por linha em branco) e quais deles são estrofes de poema.
 * Poemas com uma linha em branco entre cada verso (comum em TXT convertido) viram estrofes de verdade: os versos
 * seguidos se juntam, e a estrofe nova começa onde o arquivo deixou um vão maior.
 * O recuo dos versos fica (poesia moderna usa o espaço da página); na prosa, o recuo some como antes.
 */
export function paragrafosComVersos(text: string, md: boolean): { paras: string[]; versos: Set<string> } {
  const partes = text.replace(/\r/g, "").split(/(\n[^\S\n]*\n(?:[^\S\n]*\n)*)/);
  const brutos: { bruto: string; t: string; vao: number; codigo: boolean }[] = [];
  let vao = 0, cerca = false;
  for (let i = 0; i < partes.length; i++) {
    if (i % 2) { vao = (partes[i].match(/\n/g) ?? []).length - 1; continue; }
    const t = partes[i].trim();
    if (!t) continue;
    let codigo = cerca;
    if (md) for (const l of partes[i].split("\n")) if (CERCA.test(l)) { cerca = !cerca; codigo = true; }
    brutos.push({ bruto: partes[i].replace(/\s+$/, "").replace(/^(?:[^\S\n]*\n)+/, ""), t, vao, codigo });
  }
  const paras: string[] = [];
  const versos = new Set<string>();
  for (let i = 0; i < brutos.length; ) {
    // uma sequência de linhas soltas que parece poema: ao menos 3, poucas terminando em ponto, quase nenhuma fala
    let j = i;
    while (j < brutos.length && !brutos[j].codigo && versoSolto(brutos[j].t, md)) j++;
    // a frase que apresenta o poema ("Diz o poeta:", "Prosa.") fica fora dele
    let a = i;
    while (a < j && /[.!?…:]["'”’»)\]*_]*$/.test(brutos[a].t)) a++;
    const corrida = brutos.slice(a, j);
    if (j - i >= 3) {
      const fins = corrida.filter((b) => FIM_DE_FRASE.test(b.t)).length / (corrida.length || 1);
      const falas = corrida.filter((b) => FALA.test(b.t)).length / (corrida.length || 1);
      const poema = corrida.length >= 3 && fins <= 0.5 && falas < 0.5;
      for (const b of poema ? brutos.slice(i, a) : brutos.slice(i, j)) paras.push(b.t);
      if (poema) {
        const menor = Math.min(...corrida.slice(1).map((b) => b.vao));
        let estrofe: string[] = [];
        const fecha = () => { if (estrofe.length) { const e = estrofe.join("\n"); paras.push(e); versos.add(e); estrofe = []; } };
        corrida.forEach((b, k) => {
          if (k > 0 && b.vao > menor) fecha();
          estrofe.push(md ? b.t : b.bruto);
        });
        fecha();
      }
      i = j;
      continue;
    }
    const b = brutos[i];
    if (!b.codigo && ehEstrofe(b.bruto, md)) {
      const e = md ? b.t : b.bruto;
      paras.push(e);
      versos.add(e);
    } else paras.push(b.t);
    i++;
  }
  return { paras, versos };
}

/** Páginas de ~320 palavras, quebrando entre parágrafos; título e subtítulo nunca ficam soltos no fim. */
export function paginar(text: string, md: boolean): { pages: { text: string; words: number }[]; toc: TocItem[]; versos: Set<string> } {
  const { paras, versos } = paragrafosComVersos(text, md);
  const out: { text: string; words: number }[] = [];
  let cur: { p: string; w: number }[] = [];
  let n = 0;
  for (const p of paras) {
    const w = countWords(p);
    if (n > 0 && n + w > WORDS_PER_PAGE * 1.15) {
      // título, subtítulo curto e separador não ficam soltos no fim da página: vão com o texto seguinte
      let k = cur.length;
      while (k > 1 && presoAoSeguinte(cur[k - 1].p, md)) k--;
      const levar = cur.slice(k);
      cur = cur.slice(0, k);
      out.push({ text: cur.map((x) => x.p).join("\n\n"), words: cur.reduce((a, x) => a + x.w, 0) });
      cur = levar;
      n = levar.reduce((a, x) => a + x.w, 0);
    }
    cur.push({ p, w });
    n += w;
  }
  if (cur.length) out.push({ text: cur.map((x) => x.p).join("\n\n"), words: n });
  // o separador (---) que cair no alto de uma página não aparece: a página nova já separa as seções
  for (let i = 1; i < out.length; i++) {
    const ps = out[i].text.split("\n\n");
    let k = 0;
    while (k < ps.length - 1 && SEPARADOR.test(ps[k].trim())) k++;
    if (k) out[i] = { ...out[i], text: ps.slice(k).join("\n\n") };
  }
  // sumário depois de montar as páginas (cada título aponta para a página onde ficou)
  const toc: TocItem[] = [];
  out.forEach((pg, i) => {
    for (const p of pg.text.split("\n\n")) {
      const h = headingOf(p, md);
      if (h) toc.push({ ...h, location: `p:${i}`, ordem: i });
    }
  });
  return { pages: out, toc, versos };
}
