"use client";
import { useCallback, useEffect, useState } from "react";
import { Check, ChevronLeft, ChevronRight, RotateCcw, Undo2 } from "lucide-react";
import { Page } from "@/components/page";
import { OracaoTabs } from "@/components/oracao-tabs";
import { addDays, dayKey, parseDay } from "@/lib/dates";
import {
  ATO_DE_CONTRICAO_NOVENA, AVE_MARIA, CREIO, GLORIA, MEDITACOES, MISTERIOS, O_MEU_JESUS, ORACAO_DESATADORA, PAI_NOSSO,
  SALVE_RAINHA, SALVE_RAINHA_VERSO, SINAL_DA_CRUZ, carregarNovena, desfazerDia, misteriosDoDia, novaNovena, rezarDia,
  salvarIntencao, type Misterios, type Novena,
} from "@/lib/novena";

/** As 5 partes de cada dia (o esquema da novena) e os passos de cada uma. */
const PARTES = ["Ato de Contrição", "Terço (1ª a 3ª)", "Meditação do dia", "Terço (4ª e 5ª)", "Oração final"];
type Passo = { parte: number; tipo: "contricao" | "abertura" | "dezena" | "meditacao" | "salve" | "oracao"; dezena?: number };
const PASSOS: Passo[] = [
  { parte: 0, tipo: "contricao" },
  { parte: 1, tipo: "abertura" },
  { parte: 1, tipo: "dezena", dezena: 0 },
  { parte: 1, tipo: "dezena", dezena: 1 },
  { parte: 1, tipo: "dezena", dezena: 2 },
  { parte: 2, tipo: "meditacao" },
  { parte: 3, tipo: "dezena", dezena: 3 },
  { parte: 3, tipo: "dezena", dezena: 4 },
  { parte: 3, tipo: "salve" },
  { parte: 4, tipo: "oracao" },
];
const ORDINAL = ["Primeiro", "Segundo", "Terceiro", "Quarto", "Quinto"];
const dataCurta = (k: string) => parseDay(k).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

/** Uma oração com o nome em versalete e o texto em serifa. */
function Reza({ nome, texto, vezes }: { nome: string; texto: string; vezes?: string }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wider text-muted mb-0.5">{nome}{vezes && <span className="normal-case tracking-normal"> · {vezes}</span>}</div>
      <p className="font-serif text-[15px] leading-[1.5]">{texto}</p>
    </div>
  );
}

/** As contas: um clique (ou a barra de espaço) conta uma Ave-Maria. */
function Contas({ total, feitas, onConta }: { total: number; feitas: number; onConta: (n: number) => void }) {
  return (
    <div className="flex items-center gap-2" role="group" aria-label={`${feitas} de ${total} Ave-Marias`}>
      {Array.from({ length: total }, (_, i) => (
        <button key={i} onClick={() => onConta(i + 1 === feitas ? i : i + 1)} title={`${i + 1}ª Ave-Maria`}
          className="w-5 h-5 rounded-full border-2 transition-colors"
          style={{ borderColor: "var(--area-oracao)", background: i < feitas ? "var(--area-oracao)" : "transparent" }} />
      ))}
      <span className="ml-2 text-sm tabular-nums text-muted">{feitas}/{total}</span>
    </div>
  );
}

export default function NovenaDesatadora() {
  const [novena, setNovena] = useState<Novena | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [dia, setDia] = useState(1);           // o dia da novena que está na tela (1–9)
  const [passo, setPasso] = useState(0);
  const [contas, setContas] = useState<number[]>(() => Array(6).fill(0)); // 0 = as 3 do início; 1–5 = as dezenas
  const [misterios, setMisterios] = useState<Misterios>(() => misteriosDoDia());
  const [intencao, setIntencao] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    void carregarNovena().then((n) => {
      // uma novena concluída fica para consulta, mas a tela abre pronta para a próxima só quando o usuário pedir
      setNovena(n);
      setIntencao(n?.intencao ?? "");
      const feitos = n?.dias.length ?? 0;
      const hoje = n?.dias[feitos - 1] === dayKey();
      setDia(n?.concluida_em || hoje ? Math.max(1, feitos) : Math.min(9, feitos + 1));
      setCarregando(false);
    });
  }, []);

  const feitos = novena?.dias.length ?? 0;
  const concluida = !!novena?.concluida_em;
  const proximo = concluida ? null : feitos + 1;
  const ultimo = novena?.dias[feitos - 1];
  const parada = !concluida && !!ultimo && ultimo < dayKey(addDays(new Date(), -1));
  const jaHoje = ultimo === dayKey();
  const atual = PASSOS[passo];
  const fim = passo === PASSOS.length - 1;

  const contar = useCallback((i: number, n: number) => setContas((c) => c.map((x, j) => (j === i ? n : x))), []);
  const irPara = useCallback((p: number) => { setPasso(Math.max(0, Math.min(PASSOS.length - 1, p))); }, []);

  // teclado: ← → mudam de passo; espaço conta uma Ave-Maria nas dezenas
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input,textarea,select")) return;
      if (e.key === "ArrowRight") irPara(passo + 1);
      else if (e.key === "ArrowLeft") irPara(passo - 1);
      else if (e.key === " " && (atual.tipo === "dezena" || atual.tipo === "abertura")) {
        e.preventDefault();
        const i = atual.tipo === "abertura" ? 0 : atual.dezena! + 1;
        const total = i === 0 ? 3 : 10;
        if (contas[i] < total) contar(i, contas[i] + 1);
        else irPara(passo + 1);
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [passo, atual, contas, contar, irPara]);

  function escolherDia(d: number) { setDia(d); setPasso(0); setContas(Array(6).fill(0)); }

  async function concluirDia() {
    if (salvando || dia !== proximo) return;
    setSalvando(true);
    const n = novena ?? (await novaNovena(intencao.trim() || null));
    if (n) setNovena(await rezarDia(n));
    setSalvando(false);
  }
  async function desfazer() {
    if (!novena || !feitos) return;
    const n = await desfazerDia(novena);
    setNovena(n);
    setDia(n.dias.length + 1);
  }
  async function recomecar() {
    if (!confirm(concluida ? "Começar uma nova novena?" : "Recomeçar a novena do 1º dia? O que já foi rezado fica guardado na novena anterior.")) return;
    const n = await novaNovena(intencao.trim() || null);
    if (n) { setNovena(n); escolherDia(1); }
  }
  async function guardarIntencao() {
    if (novena && (novena.intencao ?? "") !== intencao.trim()) {
      await salvarIntencao(novena.id, intencao);
      setNovena({ ...novena, intencao: intencao.trim() || null });
    }
  }

  const m = MISTERIOS[misterios];
  const med = MEDITACOES[dia - 1];
  const rezado = dia <= feitos;

  return (
    <Page largura="texto" tabs={<OracaoTabs />} title="Oração"
      subtitle={carregando ? "\u00a0" : (
        <>Novena de Nossa Senhora Desatadora dos Nós · <span className="font-medium text-ink">{dia}º dia</span>
          {rezado && novena && <> · rezado em {dataCurta(novena.dias[dia - 1])}</>}
          {concluida && <> · novena concluída em {dataCurta(novena!.dias[8])}</>}
          {parada && <> · parou no {feitos}º dia ({dataCurta(ultimo!)})</>}
          {(parada || concluida) && (
            <button className="ml-2 inline-flex items-center gap-1 text-xs underline underline-offset-2 hover:text-ink" onClick={recomecar}>
              <RotateCcw size={11} /> {concluida ? "nova novena" : "recomeçar do 1º dia"}
            </button>
          )}</>
      )}
      actions={
        <div className="flex items-center gap-1" role="group" aria-label="Dia da novena">
          {Array.from({ length: 9 }, (_, i) => {
            const d = i + 1;
            const feito = d <= feitos;
            return (
              <button key={d} onClick={() => escolherDia(d)} aria-current={d === dia ? "true" : undefined}
                title={feito ? `${d}º dia — rezado em ${dataCurta(novena!.dias[i])}` : d === proximo ? `${d}º dia — o próximo` : `${d}º dia`}
                className={`w-8 h-8 rounded-full text-sm tabular-nums border transition-colors ${d === dia ? "font-semibold" : "text-muted hover:text-ink"}`}
                style={{
                  borderColor: d === dia || d === proximo ? "var(--area-oracao)" : "var(--line)",
                  background: feito ? "color-mix(in srgb, var(--area-oracao) 22%, transparent)" : undefined,
                }}>
                {feito && d !== dia ? <Check size={13} className="mx-auto" /> : d}
              </button>
            );
          })}
        </div>
      }>
      {/* as 5 partes do dia */}
      <section className="card px-4 py-3">
        <div className="grid grid-cols-5 gap-3">
          {PARTES.map((nome, i) => {
            const dosPassos = PASSOS.map((p, j) => [p, j] as const).filter(([p]) => p.parte === i);
            const primeiro = dosPassos[0][1];
            const feitosNaParte = dosPassos.filter(([, j]) => j < passo).length;
            const cheio = i < atual.parte ? 1 : i > atual.parte ? 0 : (feitosNaParte + 1) / dosPassos.length;
            return (
              <button key={nome} onClick={() => irPara(primeiro)} aria-current={i === atual.parte ? "step" : undefined}
                className={`min-w-0 text-left py-1 ${i === atual.parte ? "text-ink font-medium" : i < atual.parte ? "text-muted" : "text-faint hover:text-ink"}`}>
                <span className="block h-1 rounded-full bg-surface-2 overflow-hidden">
                  <span className="block h-full rounded-full" style={{ width: `${cheio * 100}%`, background: "var(--area-oracao)", transition: "width .2s" }} />
                </span>
                <span className="mt-1.5 flex items-center gap-1 text-[11px] sm:text-xs">
                  {i < atual.parte && <Check size={11} className="shrink-0" />}<span className="truncate">{i + 1}. {nome}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="card px-6 py-5 mt-3">
        {/* 1. ATO DE CONTRIÇÃO */}
        {atual.tipo === "contricao" && (
          <div className="space-y-5">
            <Reza nome="Sinal da cruz" texto={SINAL_DA_CRUZ} />
            <div>
              <h2 className="card-title mb-2">Ato de Contrição</h2>
              <p className="font-serif text-[17px] leading-relaxed">{ATO_DE_CONTRICAO_NOVENA}</p>
            </div>
            <label className="block pt-4 border-t border-line">
              <span className="text-[11px] uppercase tracking-wider text-muted">A graça que peço nesta novena (opcional, só você vê)</span>
              <textarea className="input mt-1 w-full font-serif text-[15px]" rows={2} value={intencao}
                onChange={(e) => setIntencao(e.target.value)} onBlur={() => void guardarIntencao()}
                placeholder="Os nós que coloco nas mãos de Maria…" />
            </label>
          </div>
        )}

        {/* 2. INÍCIO DO TERÇO */}
        {atual.tipo === "abertura" && (
          <div className="space-y-3">
            <CabecaTerco titulo="Início do terço" m={m} misterios={misterios} setMisterios={setMisterios} />
            <Reza nome="Creio" texto={CREIO} />
            <Reza nome="Pai-Nosso" texto={PAI_NOSSO} />
            <div className="space-y-2">
              <Reza nome="Ave-Maria" vezes="3 vezes (pela fé, pela esperança e pela caridade)" texto={AVE_MARIA} />
              <Contas total={3} feitas={contas[0]} onConta={(n) => contar(0, n)} />
            </div>
            <Reza nome="Glória" texto={GLORIA} />
          </div>
        )}

        {/* 2 e 4. AS DEZENAS */}
        {atual.tipo === "dezena" && (
          <div className="space-y-3">
            <CabecaTerco titulo={`${ORDINAL[atual.dezena!]} Mistério · ${atual.dezena! + 1}ª dezena`} m={m} misterios={misterios} setMisterios={setMisterios} />
            <p className="font-serif text-[20px] leading-snug">{m.itens[atual.dezena!]}</p>
            <Reza nome="Pai-Nosso" texto={PAI_NOSSO} />
            <div className="space-y-2">
              <Reza nome="Ave-Maria" vezes="10 vezes" texto={AVE_MARIA} />
              <Contas total={10} feitas={contas[atual.dezena! + 1]} onConta={(n) => contar(atual.dezena! + 1, n)} />
            </div>
            <Reza nome="Glória" texto={GLORIA} />
            <Reza nome="Jaculatória" texto={O_MEU_JESUS} />
          </div>
        )}

        {/* 3. MEDITAÇÃO DO DIA */}
        {atual.tipo === "meditacao" && (
          <div>
            <h2 className="card-title mb-3">Meditação do {dia}º dia</h2>
            <p className="font-serif text-[16px] leading-relaxed text-justify" style={{ hyphens: "auto" }}>{med.texto}</p>
            <p className="font-serif text-[17px] mt-4 font-medium" style={{ color: "var(--area-oracao)" }}>{med.invocacao}</p>
            <p className="font-serif text-[15px] mt-2 italic text-muted">{med.fecho}</p>
            {med.nota && <p className="text-[11.5px] leading-snug text-faint mt-4 pt-3 border-t border-line">{med.nota}</p>}
          </div>
        )}

        {/* 4. CONCLUSÃO DO TERÇO */}
        {atual.tipo === "salve" && (
          <div className="space-y-4">
            <h2 className="card-title">Conclusão do terço</h2>
            <div>
              <div className="text-[11px] uppercase tracking-wider text-muted mb-0.5">Salve-Rainha</div>
              <p className="font-serif text-[17px] leading-relaxed">{SALVE_RAINHA}</p>
              <p className="font-serif text-[16px] leading-relaxed mt-3 grid grid-cols-[1.6em_1fr]"><span className="text-rubrica">℣.</span><span>{SALVE_RAINHA_VERSO[0]}</span></p>
              <p className="font-serif text-[16px] leading-relaxed grid grid-cols-[1.6em_1fr]"><span className="text-rubrica">℟.</span><span>{SALVE_RAINHA_VERSO[1]}</span></p>
            </div>
          </div>
        )}

        {/* 5. ORAÇÃO A NOSSA SENHORA DESATADORA DOS NÓS */}
        {atual.tipo === "oracao" && (
          <div>
            <h2 className="card-title mb-3">Oração a Nossa Senhora Desatadora dos Nós</h2>
            <p className="font-serif text-[17px] leading-relaxed text-justify" style={{ hyphens: "auto" }}>{ORACAO_DESATADORA}</p>
            <div className="mt-6 pt-4 border-t border-line flex flex-wrap items-center gap-3">
              {rezado ? (
                <span className="flex items-center gap-2 text-sm"><Check size={18} style={{ color: "var(--area-oracao)" }} />
                  {dia}º dia rezado em {dataCurta(novena!.dias[dia - 1])}.
                  {dia === feitos && <button className="btn btn-ghost text-xs py-1" onClick={desfazer} title="Marquei sem querer"><Undo2 size={13} /> desfazer</button>}
                </span>
              ) : dia === proximo ? (
                <>
                  <button className="btn btn-primary" onClick={concluirDia} disabled={salvando}><Check size={15} /> Concluir o {dia}º dia</button>
                  {jaHoje && <span className="text-xs text-muted">Hoje você já rezou o {feitos}º dia; a novena pede um dia de cada vez.</span>}
                </>
              ) : (
                <span className="text-sm text-muted">{concluida ? "Esta novena já foi concluída." : `O próximo dia a rezar é o ${proximo}º.`}</span>
              )}
            </div>
          </div>
        )}
      </section>

      <div className="mt-3 flex items-center justify-between">
        <button className="btn btn-ghost" onClick={() => irPara(passo - 1)} disabled={passo === 0}><ChevronLeft size={16} /> Voltar</button>
        <span className="text-xs text-faint">← → mudam de passo · espaço conta as Ave-Marias</span>
        <button className="btn" onClick={() => irPara(passo + 1)} disabled={fim}>Próximo <ChevronRight size={16} /></button>
      </div>
    </Page>
  );
}

/** O título do passo do terço, com os mistérios do dia (dá para trocar). */
function CabecaTerco({ titulo, m, misterios, setMisterios }: {
  titulo: string; m: { nome: string; dias: string }; misterios: Misterios; setMisterios: (x: Misterios) => void;
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="card-title">{titulo}</h2>
      <label className="text-xs text-muted flex items-center gap-1.5">
        <select className="bg-transparent border border-line rounded-md px-1.5 py-0.5 text-xs text-ink" value={misterios}
          onChange={(e) => setMisterios(e.target.value as Misterios)} title={`${m.nome}: ${m.dias}`}>
          {(Object.keys(MISTERIOS) as Misterios[]).map((k) => <option key={k} value={k}>{MISTERIOS[k].nome} ({MISTERIOS[k].dias})</option>)}
        </select>
      </label>
    </div>
  );
}
