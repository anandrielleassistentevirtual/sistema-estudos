"use client";
import { useEffect, useRef } from "react";
import { Check, MapPin, X } from "lucide-react";
import type { TocItem } from "./types";

/**
 * Qual item do sumário é "onde você está". `ordem` de cada item: página (MD/TXT) ou capítulo do EPUB.
 * Vários itens na mesma página/capítulo: no MD vale o último título que já passou; no EPUB, o primeiro do capítulo.
 */
export function itemAtual(toc: TocItem[], atual: number | null, escolha: "primeiro" | "ultimo"): number {
  if (atual == null || atual < 0) return -1;
  let melhor = -1, ordemMelhor = -Infinity;
  toc.forEach((t, i) => {
    if (t.ordem == null || t.ordem > atual) return;
    if (t.ordem > ordemMelhor || (t.ordem === ordemMelhor && escolha === "ultimo")) { melhor = i; ordemMelhor = t.ordem; }
  });
  return melhor;
}

/** Sumário lateral (livros e aulas): marca onde você está, esmaece o que já passou e mostra o que falta. */
export function Sumario({ toc, atual, escolha, onIr, onFechar, faltaTexto }: {
  toc: TocItem[];
  /** posição atual: página (MD/TXT) ou capítulo (EPUB) */
  atual: number | null;
  escolha: "primeiro" | "ultimo";
  onIr: (location: string) => void;
  onFechar: () => void;
  /** ex.: "≈ 2 h 10 de leitura pela frente" */
  faltaTexto?: string | null;
}) {
  const aqui = itemAtual(toc, atual, escolha);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { ref.current?.scrollIntoView({ block: "center" }); }, []);
  const pelaFrente = aqui >= 0 ? toc.length - aqui - 1 : toc.length;

  return (
    <aside className="leitor-painel absolute left-0 top-0 bottom-0 z-30 w-full sm:w-[22rem] flex flex-col" data-lado="esquerda">
      <div className="leitor-painel-topo">
        <span className="leitor-painel-titulo">Sumário</span>
        <button onClick={onFechar} aria-label="Fechar o sumário" className="leitor-btn leitor-redondo"><X size={17} /></button>
      </div>
      {aqui >= 0 && (
        <div className="mx-3 mt-3 rounded-2xl px-4 py-3 shrink-0" style={{ background: "var(--l-acento-suave)" }}>
          <div className="leitor-rotulo flex items-center gap-1.5" style={{ color: "var(--l-acento)" }}><MapPin size={11} className="shrink-0" /> Você está em</div>
          <div className="font-serif text-[15px] font-semibold leading-snug mt-1 truncate">{toc[aqui].label}</div>
          <div className="text-xs mt-1" style={{ color: "var(--l-suave)" }}>
            {pelaFrente > 0 ? `${pelaFrente} ${pelaFrente === 1 ? "seção" : "seções"} pela frente` : "Última seção"}
            {faltaTexto && !/≈ 0 min/.test(faltaTexto) ? ` · ${faltaTexto}` : ""}
          </div>
        </div>
      )}
      <nav className="overflow-y-auto flex-1 p-2.5">
        {toc.map((item, i) => {
          const passou = aqui >= 0 && i < aqui;
          const eAqui = i === aqui;
          return (
            <button key={i} ref={eAqui ? ref : undefined} onClick={() => { onIr(item.location); onFechar(); }}
              aria-current={eAqui ? "location" : undefined} data-passou={passou ? "" : undefined} data-nivel={item.level}
              className="leitor-sumario-item"
              style={{ paddingLeft: 12 + (item.level - 1) * 16 }}>
              <span className="w-3.5 shrink-0 mt-[3px] grid place-items-center" style={{ color: eAqui ? "var(--l-acento)" : undefined }}>
                {passou ? <Check size={12} /> : eAqui ? <MapPin size={12} /> : null}
              </span>
              <span className="min-w-0">
                {item.label}
                {eAqui && <span className="block font-sans text-[10.5px] font-semibold tracking-[.08em] uppercase mt-0.5" style={{ color: "var(--l-acento)" }}>você está aqui</span>}
              </span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
