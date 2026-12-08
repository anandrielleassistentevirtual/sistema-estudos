/**
 * Destaques no leitor de TXT e Markdown: acha o trecho destacado no texto da página e o embrulha em <mark>.
 * O trecho vem da seleção (o texto como aparece na tela), então a busca é feita no texto já desenhado,
 * atravessando negrito, links, chamadas de nota e as frases do foco — e ignorando diferenças de espaço e quebra de linha.
 * Um trecho que atravessa parágrafos (ou versos) é marcado pedaço por pedaço, um em cada bloco.
 */
export interface Marca { quote: string; ids: string[]; cor: string }

/** os pedaços de um trecho: um por parágrafo/verso, com os espaços normalizados */
export function pedacos(quote: string): string[] {
  return quote.split(/\n+/).map((s) => s.replace(/\s+/g, " ").trim()).filter((s) => s.length >= 2);
}

type Faixa = { seg: number; ini: number; fim: number };

/** texto de uma página de Markdown/TXT perto do que aparece na tela (sem marcas, links só com o texto) */
export function textoVisivel(s: string): string {
  return s.replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, "$1").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\[\^[^\]]*\]/g, "")
    .replace(/[*_`#>\\]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * A página onde o trecho está: a gravada, se ele estiver nela; senão a mais próxima que o tenha (a paginação pode ter
 * mudado depois do destaque — texto editado, poema reconhecido…). -1 se não estiver em nenhuma.
 */
export function paginaDoTrecho(paginas: string[], quote: string, gravada: number): number {
  const alvo = textoVisivel(pedacos(quote)[0] ?? "");
  if (!alvo) return -1;
  const tem = (i: number) => i >= 0 && i < paginas.length && paginas[i].includes(alvo);
  const base = Number.isFinite(gravada) && gravada >= 0 ? gravada : 0;
  if (tem(base)) return base;
  // a gravada pode estar além do fim (o livro ficou com menos páginas): a distância vai até cobrir todas
  for (let d = 1; d <= Math.max(base, paginas.length); d++) {
    if (tem(base - d)) return base - d;
    if (tem(base + d)) return base + d;
  }
  return -1;
}

/** Onde o pedaço aparece numa sequência de textos (os nós de texto de um bloco): as faixas, por texto. */
export function acharFaixas(segs: string[], pedaco: string): Faixa[] {
  // texto normalizado (espaços seguidos viram um) e, para cada letra dele, de onde ela veio
  let norm = "";
  const de: { seg: number; pos: number }[] = [];
  segs.forEach((s, seg) => {
    for (let pos = 0; pos < s.length; pos++) {
      const ch = s[pos];
      if (/\s/.test(ch)) {
        if (!norm || norm.endsWith(" ")) continue;
        norm += " ";
      } else norm += ch;
      de.push({ seg, pos });
    }
  });
  const faixas: Faixa[] = [];
  if (!pedaco) return faixas;
  for (let a = norm.indexOf(pedaco); a >= 0; a = norm.indexOf(pedaco, a + pedaco.length)) {
    const ini = de[a], fim = de[a + pedaco.length - 1];
    for (let seg = ini.seg; seg <= fim.seg; seg++) {
      const i = seg === ini.seg ? ini.pos : 0;
      const f = seg === fim.seg ? fim.pos + 1 : segs[seg].length;
      if (f > i) faixas.push({ seg, ini: i, fim: f });
    }
  }
  return faixas;
}

const estilo = (m: Marca) => `background: color-mix(in srgb, ${m.cor} 32%, transparent); cursor: pointer`;
/** os mais longos primeiro: um trecho menor dentro de outro vira marca dentro da marca (o balão junta as notas) */
const ordem = (ms: Marca[]) => [...ms].sort((a, b) => b.quote.length - a.quote.length);

/** TXT: marca os trechos num HTML (já escapado; as etiquetas nunca são tocadas). `esc` escapa o trecho como o texto. */
export function marcarHtml(html: string, marcas: Marca[], esc: (s: string) => string): string {
  let out = html;
  for (const m of ordem(marcas)) {
    for (const p of pedacos(m.quote)) {
      const partes = out.split(/(<[^>]*>)/);
      const idx: number[] = [];
      partes.forEach((x, i) => { if (!(i % 2)) idx.push(i); });
      const faixas = acharFaixas(idx.map((i) => partes[i]), esc(p));
      if (!faixas.length) continue;
      const abre = `<mark data-anns="${m.ids.join(",")}" style="${estilo(m)}">`;
      // de trás para a frente, para as posições continuarem valendo
      for (const fx of [...faixas].sort((a, b) => b.seg - a.seg || b.ini - a.ini)) {
        const k = idx[fx.seg], s = partes[k];
        partes[k] = s.slice(0, fx.ini) + abre + s.slice(fx.ini, fx.fim) + "</mark>" + s.slice(fx.fim);
      }
      out = partes.join("");
    }
  }
  return out;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const BLOCOS = new Set(["p", "li", "h1", "h2", "h3", "h4", "h5", "h6", "td", "th", "dt", "dd", "figcaption", "blockquote", "div"]);

function temBlocoDentro(n: any): boolean {
  return (n.children ?? []).some((c: any) => c.type === "element" && (BLOCOS.has(c.tagName) || temBlocoDentro(c)));
}
function textos(n: any, out: { no: any; pai: any }[] = []) {
  for (const c of n.children ?? []) {
    if (c.type === "text") out.push({ no: c, pai: n });
    else if (c.type === "element") textos(c, out);
  }
  return out;
}
function folhas(n: any, out: any[] = []) {
  for (const c of n.children ?? []) {
    if (c.type !== "element") continue;
    if (BLOCOS.has(c.tagName) && !temBlocoDentro(c)) out.push(c);
    else folhas(c, out);
  }
  return out;
}

/** Markdown: plugin do rehype que marca os destaques em cada bloco (parágrafo, item, título, célula…). */
export function rehypeDestaques(marcas: Marca[]) {
  return (arvore: any) => {
    const blocos = folhas(arvore);
    // a raiz sem blocos (um verso sozinho): ela mesma é o bloco
    if (!blocos.length) blocos.push(arvore);
    for (const bloco of blocos) {
      for (const m of ordem(marcas)) {
        for (const p of pedacos(m.quote)) {
          const ts = textos(bloco);
          const faixas = acharFaixas(ts.map((t) => t.no.value as string), p);
          if (!faixas.length) continue;
          const porTexto = new Map<number, Faixa[]>();
          for (const fx of faixas) porTexto.set(fx.seg, [...(porTexto.get(fx.seg) ?? []), fx]);
          for (const [seg, fxs] of porTexto) {
            const { no, pai } = ts[seg];
            const v: string = no.value;
            const novos: any[] = [];
            let ult = 0;
            for (const fx of fxs.sort((a, b) => a.ini - b.ini)) {
              if (fx.ini < ult) continue;
              if (fx.ini > ult) novos.push({ type: "text", value: v.slice(ult, fx.ini) });
              novos.push({
                type: "element", tagName: "mark",
                properties: { dataAnns: m.ids.join(","), style: estilo(m) },
                children: [{ type: "text", value: v.slice(fx.ini, fx.fim) }],
              });
              ult = fx.fim;
            }
            if (ult < v.length) novos.push({ type: "text", value: v.slice(ult) });
            pai.children.splice(pai.children.indexOf(no), 1, ...novos);
          }
        }
      }
    }
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */
