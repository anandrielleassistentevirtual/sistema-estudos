"use client";
import { BookMarked, GalleryVerticalEnd, GraduationCap, NotebookText } from "lucide-react";
import { TabNav } from "./tab-nav";

/**
 * Abas das Notas: Fichário (os cartões) · Livros (as marcas de cada livro, para processar) · Aulas (anotações dos Estudos) · Diário (Lectio).
 * As margens são sempre as do TabNav (as abas ficam no mesmo pixel em todas): o className fica no tipo
 * só para não quebrar quem ainda o passa, e é ignorado.
 */
export function NotasTabs(_: { className?: string }) {
  return (
    <TabNav rotulo="Notas" abas={[
      { href: "/notas", label: "Fichário", icon: GalleryVerticalEnd, exata: true },
      { href: "/notas/livros", label: "Livros", icon: BookMarked },
      { href: "/notas/aulas", label: "Aulas", icon: GraduationCap },
      { href: "/notas/diario", label: "Diário", icon: NotebookText },
    ]} />
  );
}
