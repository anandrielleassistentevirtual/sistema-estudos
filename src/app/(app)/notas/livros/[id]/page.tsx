"use client";
import { useParams } from "next/navigation";
import { Mesa } from "@/components/fichario/mesa";

/** A mesa de processar um livro: as marcas, as sínteses e o processo de criação dos cartões. */
export default function MesaDaLivro() {
  const { id } = useParams<{ id: string }>();
  return <Mesa tipo="livro" id={id} />;
}
