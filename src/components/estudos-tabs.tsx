"use client";
import { GraduationCap, ListChecks, NotebookPen } from "lucide-react";
import { TabNav } from "./tab-nav";

/** Abas dos Estudos: as aulas (transcrições), as anotações de todas as aulas e as tarefas. */
export function EstudosTabs() {
  return (
    <TabNav rotulo="Estudos" abas={[
      { href: "/estudos", label: "Aulas", icon: GraduationCap, exata: true },
      { href: "/estudos/anotacoes", label: "Anotações", icon: NotebookPen },
      { href: "/estudos/tarefas", label: "Tarefas", icon: ListChecks },
    ]} />
  );
}
