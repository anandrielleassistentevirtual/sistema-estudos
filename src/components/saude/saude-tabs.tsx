"use client";
import { Activity, Apple, Utensils } from "lucide-react";
import { TabNav } from "../tab-nav";

/** Abas da Saúde: passos e sono (iPhone) · o diário da alimentação · os alimentos e receitas. */
export function SaudeTabs() {
  return (
    <TabNav rotulo="Saúde" abas={[
      { href: "/saude", label: "Passos e sono", icon: Activity, exata: true },
      { href: "/saude/alimentacao", label: "Alimentação", icon: Utensils },
      { href: "/saude/alimentos", label: "Alimentos e receitas", icon: Apple },
    ]} />
  );
}
