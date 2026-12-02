"use client";
import { AlignJustify, AlignLeft, RotateCcw } from "lucide-react";
import { MODOS_FOCO } from "./foco-trecho";
import { DEFAULT_PREFS, FONTS, THEMES, type ReaderFont, type ReaderPrefs } from "./types";

const TAM_MIN = 9, TAM_MAX = 30;

/** Painel "Aa" do leitor (livros e aulas): tema, fonte, tamanho, entrelinha e alinhamento — nas cores do próprio leitor. */
export function PrefsPanel({ prefs, setPrefs }: { prefs: ReaderPrefs; setPrefs: (p: ReaderPrefs) => void }) {
  const foco = prefs.foco ?? "off";
  const pct = ((prefs.sizePt - TAM_MIN) / (TAM_MAX - TAM_MIN)) * 100;
  return (
    <div className="leitor-cartao absolute right-3 top-3 z-30 w-[min(20rem,calc(100%-1.5rem))] max-h-[calc(100%-1.5rem)] overflow-y-auto p-5 space-y-5">
      <section>
        <div className="leitor-rotulo mb-3">Tema</div>
        <div className="grid grid-cols-4 gap-1">
          <button className="leitor-amostra" aria-pressed={prefs.theme === "auto"} title="Acompanha o tema do sistema (claro ou escuro)"
            onClick={() => setPrefs({ ...prefs, theme: "auto" })}>
            {/* metade claro, metade escuro: o "Aa" em diferença fica escuro no claro e claro no escuro */}
            <span style={{ background: `linear-gradient(135deg, ${THEMES.claro.bg} 50%, ${THEMES.escuro.bg} 50%)`, isolation: "isolate" }}>
              <span style={{ color: "#fff", mixBlendMode: "difference" }}>Aa</span>
            </span>
            <span>Sistema</span>
          </button>
          {(Object.keys(THEMES) as (keyof typeof THEMES)[]).map((k) => (
            <button key={k} className="leitor-amostra" aria-pressed={prefs.theme === k} onClick={() => setPrefs({ ...prefs, theme: k })}>
              <span style={{ background: THEMES[k].bg, color: THEMES[k].fg }}>Aa</span>
              <span>{THEMES[k].label}</span>
            </button>
          ))}
        </div>
      </section>
      <section>
        <div className="leitor-rotulo mb-2">Fonte</div>
        <div className="leitor-seg">
          {(Object.keys(FONTS) as ReaderFont[]).map((f) => (
            <button key={f} aria-pressed={prefs.font === f} onClick={() => setPrefs({ ...prefs, font: f })}
              className="!text-[13.5px]" style={{ fontFamily: FONTS[f].css }}>
              {f === "times" ? "Times" : FONTS[f].label}
            </button>
          ))}
        </div>
      </section>
      <section>
        <div className="leitor-rotulo mb-2 flex justify-between items-baseline">
          <span>Tamanho</span>
          <span className="normal-case tracking-normal tabular-nums text-[12px]" style={{ color: "var(--l-fg)" }}>{String(prefs.sizePt).replace(".", ",")} pt</span>
        </div>
        <div className="flex items-center gap-3">
          <button className="leitor-btn leitor-redondo !h-8 !min-w-8 font-serif !text-[12px]" aria-label="Diminuir a letra"
            onClick={() => setPrefs({ ...prefs, sizePt: Math.max(TAM_MIN, prefs.sizePt - 1) })}>A</button>
          <input type="range" min={TAM_MIN} max={TAM_MAX} step={0.5} value={prefs.sizePt} aria-label="Tamanho da letra"
            className="leitor-regua flex-1" style={{ "--p": `${pct}%` } as React.CSSProperties}
            onChange={(e) => setPrefs({ ...prefs, sizePt: Number(e.target.value) })} />
          <button className="leitor-btn leitor-redondo !h-8 !min-w-8 font-serif !text-[17px]" aria-label="Aumentar a letra"
            onClick={() => setPrefs({ ...prefs, sizePt: Math.min(TAM_MAX, prefs.sizePt + 1) })}>A</button>
        </div>
      </section>
      <section>
        <div className="leitor-rotulo mb-2">Espaço entre linhas</div>
        <div className="leitor-seg">
          {[1, 1.15, 1.5, 2].map((lh) => (
            <button key={lh} aria-pressed={prefs.lineHeight === lh} onClick={() => setPrefs({ ...prefs, lineHeight: lh })} className="tabular-nums">
              {String(lh).replace(".", ",")}
            </button>
          ))}
        </div>
      </section>
      <section>
        <div className="leitor-rotulo mb-2">Alinhamento</div>
        <div className="leitor-seg">
          <button aria-pressed={prefs.justify} onClick={() => setPrefs({ ...prefs, justify: true })}><AlignJustify size={14} /> Justificado</button>
          <button aria-pressed={!prefs.justify} onClick={() => setPrefs({ ...prefs, justify: false })}><AlignLeft size={14} /> À esquerda</button>
        </div>
      </section>
      <section>
        <div className="leitor-rotulo mb-2">Foco no trecho</div>
        <div className="leitor-seg">
          {MODOS_FOCO.map((m) => (
            <button key={m.id} aria-pressed={foco === m.id} onClick={() => setPrefs({ ...prefs, foco: m.id })}>{m.nome}</button>
          ))}
        </div>
        <p className="text-[12px] mt-2 leading-snug" style={{ color: "var(--l-suave)" }}>
          {foco === "off"
            ? "O texto fica nublado e o trecho sob o mouse, nítido e em relevo."
            : foco === "frase"
              ? "Todo o texto nublado; só a frase sob o mouse fica nítida."
              : "O parágrafo sob o mouse fica nítido e em relevo; o resto, nublado."}
        </p>
      </section>
      <div className="pt-4 space-y-2" style={{ borderTop: "1px solid var(--l-linha)" }}>
        <button className="inline-flex items-center gap-1.5 text-[12.5px] font-medium hover:underline underline-offset-2" style={{ color: "var(--l-acento)" }}
          onClick={() => setPrefs({ ...DEFAULT_PREFS, theme: prefs.theme, foco: prefs.foco })}>
          <RotateCcw size={13} /> Voltar ao padrão (Times 12, justificado, 1,5)
        </button>
        <p className="text-[11.5px] leading-snug" style={{ color: "var(--l-fraco)" }}>Use ← e → do teclado ou toque nas bordas para virar a página.</p>
      </div>
    </div>
  );
}
