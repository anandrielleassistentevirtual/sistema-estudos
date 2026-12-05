"use client";
/**
 * O cartão aberto, com o que se faz com ele: a tinta, continuar no próximo cartão (1 → 1a), mudar de lugar na
 * caixa, pôr uma citação, e as ligações — os cartões para onde ele leva e os que chegam até ele.
 * É o mesmo nas duas telas (Fichário e a mesa de processar um livro).
 */
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownRight, Check, CornerDownRight, LayoutTemplate, Link2, ListChecks, Quote, Trash2 } from "lucide-react";
import { Cartao } from "./cartao";
import { TINTAS, compararNumero, proximoFilho, proximoTema, type Letra } from "@/lib/fichario";
import { countWords, wikilinks } from "@/lib/text";
import { locationLabel } from "@/lib/zettel";
import type { Book, Note } from "@/lib/types";

type Patch = Partial<Pick<Note, "title" | "content" | "quote" | "numero" | "tinta" | "location">>;
export type LivroFonte = Pick<Book, "id" | "title" | "author">;
/** de onde veio o cartão, para o rodapé: o livro ou a aula, e o endereço da mesa dela */
export type Fonte = { rotulo: string; href?: string };

export function EditorDeCartao({ cartao, cartoes, fonte: origem, letra, salvando, onPatch, onRenomear, onApagar, onAbrir, onContinuar, onCriarComTitulo }: {
  cartao: Note;
  cartoes: Note[];
  fonte?: Fonte | null;
  letra: Letra;
  salvando?: boolean;
  onPatch: (p: Patch) => void;
  onRenomear: (antigo: string, novo: string) => void;
  onApagar: () => void;
  onAbrir: (id: string) => void;
  /** cria o cartão seguinte a este (com o número `numero`) */
  onContinuar: (numero: string) => void;
  /** uma ligação [[…]] para um cartão que ainda não existe: criá-lo */
  onCriarComTitulo: (titulo: string) => void;
}) {
  const textoRef = useRef<HTMLTextAreaElement>(null);
  const [cheio, setCheio] = useState(false);
  const [busca, setBusca] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);

  const porTitulo = useMemo(() => new Map(cartoes.filter((c) => c.title.trim()).map((c) => [c.title.trim().toLowerCase(), c])), [cartoes]);
  const saem = useMemo(() => [...new Set(wikilinks(cartao.content))].map((t) => ({ t, c: porTitulo.get(t.toLowerCase()) })), [cartao.content, porTitulo]);
  const chegam = useMemo(() => {
    const t = cartao.title.trim().toLowerCase();
    if (!t) return [];
    return cartoes.filter((c) => c.id !== cartao.id && wikilinks(c.content).some((l) => l.toLowerCase() === t));
  }, [cartoes, cartao.id, cartao.title]);
  const sugestoes = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!q) return [];
    return cartoes.filter((c) => c.id !== cartao.id && c.title.trim() && (c.title.toLowerCase().includes(q) || (c.numero ?? "") === q)).slice(0, 6);
  }, [busca, cartoes, cartao.id]);
  const lugares = useMemo(() => cartoes.filter((c) => c.id !== cartao.id).sort((a, b) => compararNumero(a.numero, b.numero)), [cartoes, cartao.id]);
  const seguinte = proximoFilho(cartao.numero ?? proximoTema(cartoes), cartoes);

  function patch(p: Patch) {
    if (p.numero !== undefined) {
      const dono = cartoes.find((c) => c.id !== cartao.id && c.numero?.toLowerCase() === p.numero!.toLowerCase());
      if (dono) { setAviso(`O número ${p.numero} já é do cartão “${dono.title || "sem título"}”.`); return; }
      setAviso(null);
    }
    onPatch(p);
  }

  // o roteiro (o passo a passo do cartão) fica à vista até a pessoa escondê-lo; a escolha vale neste aparelho
  const [roteiro, setRoteiro] = useState(true);
  useEffect(() => { try { setRoteiro(localStorage.getItem("fichario-roteiro") !== "0"); } catch {} }, []);
  function mostrarRoteiro(v: boolean) {
    setRoteiro(v);
    try { localStorage.setItem("fichario-roteiro", v ? "1" : "0"); } catch {}
  }

  /** o corpo do cartão já com as perguntas do roteiro; o cursor vai para a primeira resposta */
  function usarModelo() {
    const texto = `${MODELO}${cartao.content.trim() ? `\n${cartao.content.trim()}` : ""}`;
    onPatch({ content: texto });
    requestAnimationFrame(() => {
      const el = textoRef.current;
      const fim = MODELO.indexOf("\n");
      if (el) { el.focus(); el.setSelectionRange(fim, fim); }
    });
  }

  function ligar(c: Note) {
    const base = cartao.content.replace(/\s+$/, "");
    const texto = `${base}${base ? "\n" : ""}→ [[${c.title.trim()}]] — `;
    onPatch({ content: texto });
    setBusca("");
    requestAnimationFrame(() => {
      const el = textoRef.current;
      if (el) { el.focus(); el.setSelectionRange(texto.length, texto.length); }
    });
  }

  const loc = cartao.location ?? "";
  const pagEditavel = !loc.startsWith("p:") && !loc.startsWith("epubcfi");
  const fonte = origem ? (
    <>
      {origem.href ? <Link href={origem.href} className="truncate hover:underline">{origem.rotulo}</Link> : <span className="truncate">{origem.rotulo}</span>}
      {pagEditavel ? (
        <label className="shrink-0 flex items-center gap-1">p.
          <input className="cartao-pagina" value={loc.replace(/^p\.\s*/i, "")} placeholder="—" aria-label="Página"
            onChange={(e) => onPatch({ location: e.target.value.trim() ? `p. ${e.target.value.trim()}` : "" })} />
        </label>
      ) : <span className="shrink-0">{locationLabel(loc)}</span>}
    </>
  ) : undefined;

  return (
    <div className="space-y-3">
      <Cartao cartao={cartao} letra={letra} fonte={fonte} textoRef={textoRef} onEncheu={setCheio}
        onPatch={patch} onRenomear={onRenomear} focarTitulo={!cartao.title && !cartao.content} />

      {cheio && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm">
          <span className="text-muted flex-1 min-w-[12rem]">O cartão encheu. Uma ideia por cartão: o resto pode continuar no próximo.</span>
          <button className="btn" onClick={() => onContinuar(seguinte)}><CornerDownRight size={14} /> Continuar em {seguinte}</button>
        </div>
      )}
      {aviso && <p className="text-sm text-critical">{aviso}</p>}

      {roteiro ? (
        <Roteiro cartao={cartao} temFonte={!!origem} ligado={saem.some((x) => x.c)} haOutros={cartoes.length > 1}
          onModelo={usarModelo} onFechar={() => mostrarRoteiro(false)} />
      ) : null}

      {/* a barra do cartão: tinta · continuar · lugar · citação · apagar */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex items-center gap-1.5" role="group" aria-label="Tinta">
          {TINTAS.map((t) => (
            <button key={t.id} type="button" title={t.nome} aria-label={`Tinta ${t.nome}`} aria-pressed={(cartao.tinta ?? "grafite") === t.id}
              className="tinta-ponto" data-tinta={t.id} onClick={() => onPatch({ tinta: t.id })} />
          ))}
        </div>
        <span className="w-px h-5 bg-line hidden sm:block" />
        <button className="btn btn-ghost px-2 text-sm" onClick={() => onContinuar(seguinte)} title="Um cartão novo logo depois deste, que continua a ideia">
          <CornerDownRight size={14} /> Continuar em {seguinte}
        </button>
        <label className="flex items-center gap-1.5 text-sm text-muted">
          <ArrowDownRight size={14} />
          <select className="input py-1 text-sm w-auto max-w-[11rem]" value="" aria-label="Mudar de lugar na caixa"
            onChange={(e) => {
              const v = e.target.value;
              if (!v) return;
              patch({ numero: v === "tema" ? proximoTema(cartoes) : proximoFilho(v, cartoes.filter((c) => c.id !== cartao.id)) });
            }}>
            <option value="">Mudar de lugar…</option>
            <option value="tema">Um tema novo ({proximoTema(cartoes.filter((c) => c.id !== cartao.id))})</option>
            {lugares.filter((c) => c.numero).map((c) => (
              <option key={c.id} value={c.numero!}>depois de {c.numero} {c.title ? `· ${c.title.slice(0, 40)}` : ""}</option>
            ))}
          </select>
        </label>
        {!roteiro && (
          <button className="btn btn-ghost px-2 text-sm" title="Mostrar o roteiro do cartão" onClick={() => mostrarRoteiro(true)}><ListChecks size={14} /> Roteiro</button>
        )}
        {!cartao.quote && (
          <button className="btn btn-ghost px-2 text-sm" title="Copiar o trecho exato do livro no cartão" onClick={() => onPatch({ quote: " " })}>
            <Quote size={14} /> Citação
          </button>
        )}
        <span className="ml-auto flex items-center gap-1">
          <span className="text-xs text-faint">{salvando ? "salvando…" : "salvo"}</span>
          <button className="btn btn-ghost px-2 hover:text-critical" title="Apagar o cartão" aria-label="Apagar o cartão" onClick={onApagar}><Trash2 size={15} /></button>
        </span>
      </div>

      {/* ligações: Ahrens — o valor de um cartão está nas ligações; diga sempre por que liga */}
      <section className="card p-4 space-y-3">
        <div className="relative">
          <Link2 size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
          <input className="input pl-8 py-1.5 text-sm" placeholder="Ligar a outro cartão… (busque pelo título ou número)" value={busca}
            onChange={(e) => setBusca(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && sugestoes[0]) { e.preventDefault(); ligar(sugestoes[0]); } if (e.key === "Escape") setBusca(""); }} />
          {sugestoes.length > 0 && (
            <ul className="popover absolute z-20 left-0 right-0 mt-1 card p-1 max-h-64 overflow-y-auto">
              {sugestoes.map((c) => (
                <li key={c.id}>
                  <button type="button" className="w-full text-left px-2 py-1.5 rounded-md hover:bg-surface-2 text-sm flex gap-2" onClick={() => ligar(c)}>
                    <span className="font-mono text-xs text-faint shrink-0 pt-0.5">{c.numero}</span>
                    <span className="truncate">{c.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="grid sm:grid-cols-2 gap-4 text-sm">
          <div>
            <div className="label mb-1.5">Leva a</div>
            {saem.length === 0 ? (
              <p className="text-faint text-xs leading-relaxed">Nenhuma ligação ainda. Pergunte: com qual outro cartão isto conversa, contradiz ou completa? Diga o porquê depois do travessão.</p>
            ) : (
              <ul className="space-y-1">
                {saem.map(({ t, c }) => (
                  <li key={t}>
                    {c ? (
                      <button className="text-left hover:underline" onClick={() => onAbrir(c.id)}><span className="font-mono text-xs text-faint mr-1.5">{c.numero}</span>{c.title}</button>
                    ) : (
                      <button className="text-left text-faint hover:text-ink" title="Este cartão ainda não existe: criar" onClick={() => onCriarComTitulo(t)}>{t} <span className="text-xs">(criar)</span></button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <div className="label mb-1.5">Chegam aqui</div>
            {chegam.length === 0 ? (
              <p className="text-faint text-xs leading-relaxed">Nenhum cartão aponta para este ainda.</p>
            ) : (
              <ul className="space-y-1">
                {chegam.map((c) => (
                  <li key={c.id}><button className="text-left hover:underline" onClick={() => onAbrir(c.id)}><span className="font-mono text-xs text-faint mr-1.5">{c.numero}</span>{c.title || "sem título"}</button></li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

const MODELO = "Em poucas palavras: \nPor que importa: \n";

/** as linhas que não são do texto da pessoa: as perguntas do modelo e as ligações */
const textoProprio = (t: string) => t.split("\n").filter((l) => !/^\s*→/.test(l)).join("\n").replace(/^(Em poucas palavras|Por que importa):/gim, "");

/**
 * O roteiro do cartão (Ahrens): as cinco coisas que fazem uma nota permanente. Cada etapa se marca sozinha
 * quando o cartão já a cumpre; é um guia, não uma trava — o cartão se guarda do jeito que estiver.
 */
function Roteiro({ cartao, temFonte, ligado, haOutros, onModelo, onFechar }: {
  cartao: Note; temFonte: boolean; ligado: boolean; haOutros: boolean; onModelo: () => void; onFechar: () => void;
}) {
  const proprio = textoProprio(cartao.content);
  // com o modelo, conta a resposta da linha "Por que importa:"; sem ele, uma explicação do porquê no texto
  const linhaPorque = cartao.content.match(/^Por que importa:(.*)$/im);
  const passos: { feito: boolean; nome: string; dica: string; opcional?: boolean }[] = [
    { feito: cartao.title.trim().split(/\s+/).length >= 3, nome: "Um título que afirma",
      dica: "Uma frase com uma ideia, não um assunto. Não “Hábitos”, mas “Hábitos mudam pela identidade, não pela meta”." },
    { feito: countWords(proprio) >= 15, nome: "Com as suas palavras",
      dica: "Explique como explicaria a um amigo, sem copiar o autor. Se não consegue, ainda não entendeu — e é aí que se aprende." },
    { feito: linhaPorque ? linhaPorque[1].trim().length > 3 : /\b(porque|por que|importa|significa|serve para)\b/i.test(proprio), nome: "Por que importa",
      dica: "O que isso muda no que você pensa, faz ou vai escrever? Onde usaria esta ideia?" },
    { feito: ligado, nome: "Ligado, com o porquê", opcional: !haOutros,
      dica: haOutros ? "Com qual cartão isto conversa, contradiz ou completa? Use “Ligar a…” e escreva o porquê depois do travessão."
        : "Quando houver outros cartões, ligue este a eles. O primeiro cartão é o único que nasce sozinho." },
    { feito: temFonte || !!cartao.quote?.trim(), nome: "De onde veio", opcional: true,
      dica: "O livro e a página (no rodapé), para achar o trecho de novo. Uma ideia sua não precisa de fonte." },
  ];
  const feitos = passos.filter((p) => p.feito).length;
  return (
    <section className="rounded-lg border border-line bg-surface px-3 py-2.5" aria-label="Roteiro do cartão">
      <div className="flex items-center gap-2 mb-2">
        <span className="label flex-1">Roteiro do cartão · {feitos} de {passos.length}</span>
        {!textoProprio(cartao.content).trim() && !/^Em poucas palavras:/im.test(cartao.content) && (
          <button className="btn btn-ghost px-2 py-0.5 text-xs" onClick={onModelo} title="Preencher o corpo com as perguntas do roteiro">
            <LayoutTemplate size={13} /> Usar modelo
          </button>
        )}
        <button className="btn btn-ghost px-2 py-0.5 text-xs" onClick={onFechar} title="Esconder o roteiro (volta pelo botão Roteiro)">Esconder</button>
      </div>
      <ol className="grid gap-1.5 sm:grid-cols-2">
        {passos.map((p, i) => (
          <li key={p.nome} className="flex gap-2 text-sm leading-snug" title={p.dica}>
            <span className={`mt-0.5 grid place-items-center w-4 h-4 rounded-full shrink-0 text-[10px] tabular-nums ${p.feito ? "bg-[var(--good)] text-white" : "border border-line text-faint"}`}>
              {p.feito ? <Check size={11} strokeWidth={3} /> : i + 1}
            </span>
            <span className="min-w-0">
              <span className={p.feito ? "text-muted line-through decoration-faint" : ""}>{p.nome}</span>
              {p.opcional && !p.feito && <span className="text-faint text-xs"> · opcional</span>}
              {!p.feito && <span className="block text-xs text-faint">{p.dica}</span>}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
