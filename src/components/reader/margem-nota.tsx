"use client";
/**
 * A célula da margem ao lado de um parágrafo: escreve-se direto nela (como numa célula da escaleta) e a nota se
 * grava sozinha um instante depois de parar de digitar (e ao sair da célula). Vazia, não aparece nada além de um
 * convite discreto ao passar o mouse pela linha.
 */
import { memo, useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { salvarMargem, type AlvoMargem } from "@/lib/margens";

export const MargemNota = memo(function MargemNota({ alvo, chave, paragrafo, pagina, inicial, aoMudar }: {
  alvo: AlvoMargem; chave: string; paragrafo: string; pagina: number; inicial: string;
  /** o texto de agora, para o leitor lembrar ao voltar a esta página */
  aoMudar?: (texto: string) => void;
}) {
  const [texto, setTexto] = useState(inicial);
  const [estado, setEstado] = useState<"" | "salvando" | "salvo" | "erro">("");
  const ultimo = useRef(inicial);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const atual = useRef(texto);
  atual.current = texto;

  const gravar = async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const t = atual.current;
    if (t === ultimo.current) return;
    setEstado("salvando");
    try {
      await salvarMargem(alvo, chave, t, paragrafo, pagina);
      ultimo.current = t;
      setEstado("salvo");
      setTimeout(() => setEstado((e) => (e === "salvo" ? "" : e)), 1400);
    } catch { setEstado("erro"); }
  };
  // ao trocar de página ou fechar o leitor, o que foi escrito não se perde
  useEffect(() => () => { void gravar(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="margem-nota" data-cheia={texto.trim() ? "1" : undefined}>
      <textarea
        value={texto}
        rows={1}
        spellCheck lang="pt-BR"
        placeholder="✎  Anotar: síntese, pergunta, ligação…"
        aria-label="Nota de margem deste parágrafo"
        onChange={(e) => {
          setTexto(e.target.value);
          aoMudar?.(e.target.value);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => void gravar(), 900);
        }}
        onBlur={() => void gravar()}
        onKeyDown={(e) => { if (e.key === "Escape") (e.target as HTMLTextAreaElement).blur(); e.stopPropagation(); }}
        onKeyUp={(e) => e.stopPropagation()}
        style={{ fieldSizing: "content" } as React.CSSProperties}
      />
      {estado && (
        <span className="margem-estado" data-erro={estado === "erro" ? "1" : undefined} role="status">
          {estado === "salvando" ? "salvando…" : estado === "salvo" ? <><Check size={11} strokeWidth={2.5} /> salvo</> : "não salvou — tente de novo"}
        </span>
      )}
    </div>
  );
});
