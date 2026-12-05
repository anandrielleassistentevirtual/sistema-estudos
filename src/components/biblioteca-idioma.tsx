"use client";
/**
 * Biblioteca de um idioma (em Idiomas): os livros que você lê para aprender a língua e minerar palavras.
 * É a mesma Biblioteca do resto do sistema — o Plano de leitura (Agora, Mesas, Fora do plano), as linhas de livro,
 * a ficha, o leitor —, só com os livros e as mesas deste idioma. Os livros enviados aqui não aparecem na Biblioteca
 * principal, e os de lá não aparecem aqui.
 */
import { useEffect, useRef } from "react";
import { BookPlus, Upload } from "lucide-react";
import { ACCEPT } from "@/lib/books";
import { BibliotecaDados, useBiblioteca } from "@/components/biblioteca/dados";
import { JanelasDaBiblioteca } from "@/components/biblioteca/janelas";
import { PlanoDeLeitura } from "@/components/biblioteca/plano";

export function BibliotecaDoIdioma({ idioma }: { idioma: string }) {
  return (
    <BibliotecaDados idioma={idioma}>
      <Conteudo idioma={idioma} />
      <JanelasDaBiblioteca />
    </BibliotecaDados>
  );
}

function Conteudo({ idioma }: { idioma: string }) {
  const d = useBiblioteca();
  const fileRef = useRef<HTMLInputElement>(null);
  const raiz = useRef<HTMLElement>(null);
  // vindo do leitor ("voltar"): /idiomas#biblioteca rola até aqui quando os livros carregam
  useEffect(() => {
    if (d.carregado && typeof location !== "undefined" && location.hash === "#biblioteca") raiz.current?.scrollIntoView({ block: "start" });
  }, [d.carregado]);

  return (
    <section ref={raiz} id="biblioteca" className="mt-8 md:mt-10 pt-6 md:pt-8 border-t border-line scroll-mt-4">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4 md:mb-5">
        <div className="min-w-0">
          <h2 className="text-lg md:text-xl font-semibold tracking-[-0.015em]">Biblioteca · {idioma}</h2>
          <p className="text-sm text-muted mt-1">Os livros em {idioma.toLowerCase()} que você lê para aprender a língua e minerar palavras.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-ghost" onClick={() => d.abrir({ tipo: "fisico", pasta: null })} title="Livro de papel: a leitura vai pelo Timer">
            <BookPlus size={15} /> Livro físico
          </button>
          <button className="btn btn-primary" onClick={() => fileRef.current?.click()} disabled={!!d.enviando}>
            <Upload size={15} /> {d.enviando ? "Enviando…" : "Enviar livros"}
          </button>
          <input ref={fileRef} type="file" multiple accept={ACCEPT} hidden onChange={(e) => { if (e.target.files) void d.enviar(e.target.files, null); e.target.value = ""; }} />
        </div>
      </div>
      {d.enviando && <p className="text-sm text-muted mb-3" aria-live="polite">{d.enviando}</p>}
      {!d.carregado ? <p className="text-sm text-muted">Carregando…</p> : <PlanoDeLeitura />}
    </section>
  );
}
