"use client";
import { useParams } from "next/navigation";
import { Mesa } from "@/components/fichario/mesa";

/** A mesa de processar uma aula: as marcas, as sínteses e o processo de criação dos cartões. */
export default function MesaDaAula() {
  const { id } = useParams<{ id: string }>();
  return <Mesa tipo="aula" id={id} />;
}
