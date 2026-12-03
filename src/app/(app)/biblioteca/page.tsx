"use client";
/**
 * Plano de leitura: o que ler, em que ordem e como está indo — num lugar só.
 * As mesas SÃO a fila: a ordem das mesas e a ordem dos livros dentro delas dizem o que vem depois.
 * (Antes, fila e mesas guardavam a mesma ordem duas vezes.) O corpo (Agora, Mesas, Fora do plano) é o
 * PlanoDeLeitura, o mesmo da Biblioteca de cada idioma.
 */
import { useRef } from "react";
import { Upload } from "lucide-react";
import { ACCEPT } from "@/lib/books";
import { useBiblioteca } from "@/components/biblioteca/dados";
import { BibliotecaPagina, Painel } from "@/components/biblioteca/painel";
import { PlanoDeLeitura } from "@/components/biblioteca/plano";

export default function Plano() {
  const d = useBiblioteca();
  const fileRef = useRef<HTMLInputElement>(null);

  return (
    <BibliotecaPagina actions={
      <>
        <button className="btn btn-primary" onClick={() => fileRef.current?.click()} disabled={!!d.enviando}><Upload size={15} /> {d.enviando ? "Enviando…" : "Enviar livros"}</button>
        <input ref={fileRef} type="file" multiple accept={ACCEPT} hidden onChange={(e) => e.target.files && void d.enviar(e.target.files, null)} />
      </>
    }>
      {d.enviando && <p className="text-sm text-muted mb-3" aria-live="polite">{d.enviando}</p>}
      {!d.carregado ? <p className="text-sm text-muted">Carregando…</p> : (
        <>
          <Painel />
          <PlanoDeLeitura />
        </>
      )}
    </BibliotecaPagina>
  );
}
