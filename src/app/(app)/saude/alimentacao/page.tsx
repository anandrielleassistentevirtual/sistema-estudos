"use client";
/**
 * Saúde › Alimentação: o diário do dia, na ordem de prioridade da aula 2 —
 * 1) calorias, 2) proteína, 3) carboidrato e gordura (+ fibra); embaixo, proteína em 4+ refeições e a regra 80/20.
 * Cada refeição recebe alimentos em gramas (ou na medida caseira); ao lado, o peso da manhã e a conta da meta.
 */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, Repeat, Settings2, Trash2, Utensils } from "lucide-react";
import { CardHead, Empty, Faixa, Indicador, Page } from "@/components/page";
import { Combobox } from "@/components/combobox";
import { Modal } from "@/components/modal";
import { SaudeTabs } from "@/components/saude/saude-tabs";
import { Campo } from "@/components/saude/campo";
import { addDays, dayKey, parseDay } from "@/lib/dates";
import {
  apagarRegistro, calcularMeta, carregarAlimentos, carregarPesos, carregarRegistros, fmtG, fmtKcal, fmtMedida, fmtNum, gorduraPadrao,
  lerMeta, lerNumero, macrosDe, metaPadrao, mudarGramas, nomeCompleto, PROTEINA_PADRAO, REFEICOES, registrar, salvarMeta,
  salvarPeso, somar, ZERO, type Alimento, type MetaDieta, type Objetivo, type Peso, type Registro,
} from "@/lib/dieta";

const COR = "var(--area-alimentacao)";
/** uma refeição "com proteína" (aula 2: dividir a proteína em pelo menos 4 vezes no dia) */
const PROTEINA_POR_REFEICAO = 20;

const fmtDia = (k: string) => {
  const hoje = dayKey();
  if (k === hoje) return "Hoje";
  if (k === dayKey(addDays(new Date(), -1))) return "Ontem";
  return parseDay(k).toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "short" });
};

export default function AlimentacaoPage() {
  const [dia, setDia] = useState(dayKey());
  const [alimentos, setAlimentos] = useState<Alimento[] | null>(null);
  const [registros, setRegistros] = useState<Registro[] | null>(null);
  const [meta, setMeta] = useState<MetaDieta | null | undefined>(undefined);
  const [pesos, setPesos] = useState<Peso[]>([]);
  const [erro, setErro] = useState("");
  const [semTabelas, setSemTabelas] = useState(false);
  const [abrirMeta, setAbrirMeta] = useState(false);

  const falhou = useCallback((e: unknown) => {
    const msg = (e as Error).message ?? String(e);
    // a migração 0060 ainda não rodou no Supabase
    if (/dieta_(alimentos|registros|pesos)/.test(msg) && /(does not exist|schema cache|not find)/i.test(msg)) setSemTabelas(true);
    else setErro(msg);
  }, []);

  useEffect(() => {
    void carregarAlimentos().then(setAlimentos).catch((e) => { setAlimentos([]); falhou(e); });
    void lerMeta().then(setMeta).catch(() => setMeta(null));
    void carregarPesos(dayKey(addDays(new Date(), -120))).then(setPesos).catch(() => {});
  }, [falhou]);
  useEffect(() => {
    setRegistros(null);
    void carregarRegistros(dia, dia).then(setRegistros).catch((e) => { setRegistros([]); falhou(e); });
  }, [dia, falhou]);

  const porId = useMemo(() => new Map((alimentos ?? []).map((a) => [a.id, a])), [alimentos]);
  const linhas = useMemo(() => (registros ?? []).map((r) => {
    const a = porId.get(r.alimento_id);
    return { r, a, m: a ? macrosDe(a, r.gramas) : { ...ZERO } };
  }), [registros, porId]);
  const total = useMemo(() => somar(linhas.map((l) => l.m)), [linhas]);
  const conta = meta ? calcularMeta(meta) : null;

  // aula 2, regra 5: proteína em pelo menos 4 refeições; regra 6: 80% das calorias de alimentos inteiros
  const proteinaPorRefeicao = REFEICOES.map((_, i) => somar(linhas.filter((l) => l.r.refeicao === i + 1).map((l) => l.m)).proteina);
  const refeicoesComProteina = proteinaPorRefeicao.filter((p) => p >= PROTEINA_POR_REFEICAO).length;
  const kcalInteiros = somar(linhas.filter((l) => l.a && !l.a.processado).map((l) => l.m)).kcal;
  const pctInteiros = total.kcal > 0 ? Math.round((kcalInteiros / total.kcal) * 100) : null;

  const mudarDia = (n: number) => setDia((d) => dayKey(addDays(parseDay(d), n)));
  const ehHoje = dia === dayKey();

  const adicionar = async (refeicao: number, alimento_id: string, gramas: number) => {
    try {
      const novos = await registrar([{ dia, refeicao, alimento_id, gramas }]);
      setRegistros((rs) => [...(rs ?? []), ...novos]);
    } catch (e) { falhou(e); }
  };
  const alterar = async (id: string, gramas: number) => {
    setRegistros((rs) => (rs ?? []).map((r) => (r.id === id ? { ...r, gramas } : r)));
    try { await mudarGramas(id, gramas); } catch (e) { falhou(e); }
  };
  const remover = async (id: string) => {
    setRegistros((rs) => (rs ?? []).filter((r) => r.id !== id));
    try { await apagarRegistro(id); } catch (e) { falhou(e); }
  };
  const repetirAnterior = async () => {
    try {
      const ontem = dayKey(addDays(parseDay(dia), -1));
      const antes = await carregarRegistros(ontem, ontem);
      if (!antes.length) { setErro("O dia anterior está vazio."); return; }
      const novos = await registrar(antes.map((r) => ({ dia, refeicao: r.refeicao, alimento_id: r.alimento_id, gramas: r.gramas })));
      setRegistros(novos);
    } catch (e) { falhou(e); }
  };

  const pesoDoDia = pesos.find((p) => p.dia === dia)?.kg ?? null;
  const gravarPeso = async (kg: number | null) => {
    setPesos((ps) => {
      const sem = ps.filter((p) => p.dia !== dia);
      return kg == null ? sem : [...sem, { dia, kg }].sort((a, b) => a.dia.localeCompare(b.dia));
    });
    try { await salvarPeso(dia, kg); } catch (e) { falhou(e); }
  };

  const subtitulo = registros === null || meta === undefined ? " "
    : conta ? <>{fmtKcal(total.kcal)} de {fmtKcal(conta.kcal)} kcal · proteína {fmtG(total.proteina)} de {conta.proteina} g</>
      : <>{fmtKcal(total.kcal)} kcal · proteína {fmtG(total.proteina)} g · <button className="underline underline-offset-2 hover:text-ink" onClick={() => setAbrirMeta(true)}>definir a meta</button></>;

  return (
    <Page
      tabs={<SaudeTabs />}
      title="Alimentação"
      ajuda={<>
        Dieta flexível: o que decide perder ou ganhar peso é o <b>balanço energético</b> (calorias que entram × calorias que você gasta);
        a <b>proteína</b> decide se o que sai é gordura ou músculo. Cada grama de proteína e de carboidrato tem 4 kcal; de gordura, 9 kcal.
        Pese os alimentos na balança de cozinha: os valores dos alimentos são por 100 g.
      </>}
      subtitle={subtitulo}
      actions={
        <>
          <button className="btn btn-ghost max-sm:px-2.5" onClick={() => setAbrirMeta(true)} title="Meta de calorias e macros" aria-label="Meta">
            <Settings2 size={15} /><span className="hidden sm:inline">Meta</span>
          </button>
          <div className="seg seg-md items-center">
            <button onClick={() => mudarDia(-1)} aria-label="Dia anterior"><ChevronLeft size={15} /></button>
            <button aria-pressed onClick={() => setDia(dayKey())} title="Voltar para hoje" className="min-w-[6.5rem]">{fmtDia(dia)}</button>
            <button onClick={() => mudarDia(1)} aria-label="Dia seguinte" disabled={ehHoje} className="disabled:opacity-30"><ChevronRight size={15} /></button>
          </div>
        </>
      }
    >
      {semTabelas ? (
        <Empty icone={Utensils}>
          Falta criar as tabelas da Alimentação no banco (migração <code>0060_dieta.sql</code>). Depois disso, esta tela começa a funcionar.
        </Empty>
      ) : (
        <div className="flex flex-col gap-3 md:gap-4">
          {erro && (
            <p className="text-sm rounded-lg px-3 py-2 bg-surface-2" style={{ color: "var(--critical)" }}>
              {erro} <button className="underline ml-1 text-muted" onClick={() => setErro("")}>fechar</button>
            </p>
          )}

          <Faixa colunas={5}>
            <Indicador label="Calorias" cor={COR} value={<Valor v={fmtKcal(total.kcal)} de={conta ? fmtKcal(conta.kcal) : null} />}
              detalhe={conta ? falta(total.kcal, conta.kcal, "kcal") : "kcal"}
              explica="1º: bater as calorias do dia. É o balanço energético que decide se o peso desce ou sobe.">
              {conta && <Barra v={total.kcal} meta={conta.kcal} excesso={meta?.objetivo === "perder"} />}
            </Indicador>
            <Indicador label="Proteína" cor={COR} value={<Valor v={fmtG(total.proteina)} de={conta ? String(conta.proteina) : null} g />}
              detalhe={conta ? falta(total.proteina, conta.proteina, "g") : `${fmtKcal(total.proteina * 4)} kcal`}
              explica="2º: bater a proteína. É ela que preserva (e constrói) o músculo.">
              {conta && <Barra v={total.proteina} meta={conta.proteina} />}
            </Indicador>
            <Indicador label="Carboidrato" cor={COR} value={<Valor v={fmtG(total.carbo)} de={conta ? String(conta.carbo) : null} g />}
              detalhe={conta ? falta(total.carbo, conta.carbo, "g") : `${fmtKcal(total.carbo * 4)} kcal`}
              explica="3º: carboidrato e gordura. O carboidrato é o combustível do treino.">
              {conta && <Barra v={total.carbo} meta={conta.carbo} />}
            </Indicador>
            <Indicador label="Gordura" cor={COR} value={<Valor v={fmtG(total.gordura)} de={conta ? String(conta.gordura) : null} g />}
              detalhe={conta ? falta(total.gordura, conta.gordura, "g") : `${fmtKcal(total.gordura * 9)} kcal`}
              explica="3º: carboidrato e gordura. A gordura cuida dos hormônios e da absorção de vitaminas.">
              {conta && <Barra v={total.gordura} meta={conta.gordura} />}
            </Indicador>
            <Indicador label="Fibra" cor={COR} value={<Valor v={fmtG(total.fibra)} de={conta ? `${conta.fibraMin}–${conta.fibraMax}` : null} g />}
              detalhe={conta ? (total.fibra >= conta.fibraMin ? "dentro da faixa" : `faltam ${fmtG(conta.fibraMin - total.fibra)} g`) : "10–15 g a cada 1.000 kcal"}
              explica="10 a 15 g de fibra a cada 1.000 kcal.">
              {conta && <Barra v={total.fibra} meta={conta.fibraMin} />}
            </Indicador>
          </Faixa>

          {linhas.length > 0 && (
            <p className="text-xs text-faint -mt-1 flex flex-wrap gap-x-3 gap-y-1">
              <span title={`Refeições com ${PROTEINA_POR_REFEICAO} g de proteína ou mais. Aula 2: dividir a proteína em pelo menos 4 refeições.`}>
                <Ok ok={refeicoesComProteina >= 4} /> proteína em {refeicoesComProteina} {refeicoesComProteina === 1 ? "refeição" : "refeições"} <span className="max-sm:hidden">(4 ou mais)</span>
              </span>
              {pctInteiros != null && (
                <span title="Regra 80/20: pelo menos 80% das calorias de alimentos inteiros (não processados). Marque os industrializados no cadastro do alimento.">
                  <Ok ok={pctInteiros >= 80} /> {pctInteiros}% de alimentos inteiros <span className="max-sm:hidden">(80% ou mais)</span>
                </span>
              )}
            </p>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_20rem] gap-3 md:gap-4 items-start">
            <div className="flex flex-col gap-3 md:gap-4 min-w-0">
              {alimentos !== null && alimentos.length === 0 && (
                <Empty icone={Utensils}>
                  Ainda não há alimentos cadastrados. Comece pelos que você come todo dia em{" "}
                  <Link href="/saude/alimentos" className="underline underline-offset-2 hover:text-ink">Alimentos e receitas</Link>.
                </Empty>
              )}
              {registros !== null && registros.length === 0 && !!alimentos?.length && (
                <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
                  Nada registrado {ehHoje ? "hoje" : "neste dia"}.
                  <button className="btn btn-ghost text-sm" onClick={repetirAnterior}><Repeat size={14} /> Repetir o dia anterior</button>
                </div>
              )}
              {REFEICOES.map((nome, i) => (
                <Refeicao key={nome} nome={nome} itens={linhas.filter((l) => l.r.refeicao === i + 1)} alimentos={alimentos ?? []}
                  onAdicionar={(id, g) => adicionar(i + 1, id, g)} onAlterar={alterar} onRemover={remover} carregando={registros === null} />
              ))}
            </div>
            <aside className="flex flex-col gap-3 md:gap-4 min-w-0">
              <CartaoPeso dia={dia} kg={pesoDoDia} pesos={pesos} meta={meta ?? null} onSalvar={gravarPeso} />
              <CartaoMeta meta={meta} onAbrir={() => setAbrirMeta(true)} />
            </aside>
          </div>
        </div>
      )}

      {abrirMeta && meta !== undefined && (
        <FormMeta inicial={meta} pesoRecente={mediaPeso(pesos, dayKey(), 7)} onFechar={() => setAbrirMeta(false)}
          onSalvar={async (m) => { await salvarMeta(m); setMeta(m); setAbrirMeta(false); }} />
      )}
    </Page>
  );
}

/* ---------------- pedaços ---------------- */

function Valor({ v, de, g }: { v: string; de: string | null; g?: boolean }) {
  return <>{v}{g && !de && <span className="text-sm font-normal text-muted"> g</span>}{de && <span className="text-sm font-normal text-muted leading-none"> / {de}{g ? " g" : ""}</span>}</>;
}

function falta(v: number, meta: number, un: string) {
  const d = meta - v;
  const f = un === "kcal" ? fmtKcal : fmtG;
  if (Math.abs(d) < (un === "kcal" ? 10 : 1)) return "na meta";
  return d > 0 ? `faltam ${f(d)} ${un}` : `passou ${f(-d)} ${un}`;
}

/** A barra da meta: cheia na meta; passar fica em âmbar só nas calorias de quem quer perder. */
function Barra({ v, meta, excesso }: { v: number; meta: number; excesso?: boolean }) {
  if (!(meta > 0)) return null;
  const pct = Math.min(100, (v / meta) * 100);
  const passou = excesso && v > meta * 1.05;
  return (
    <div className="mt-2 h-1.5 rounded-full bg-surface-2 overflow-hidden" aria-hidden>
      <div className="h-full rounded-full transition-[width]" style={{ width: `${pct}%`, background: passou ? "var(--warn)" : COR }} />
    </div>
  );
}

const Ok = ({ ok }: { ok: boolean }) => <span className="dot !w-1.5 !h-1.5 mr-1 align-[0.1em]" style={{ background: ok ? "var(--good)" : "var(--faint)" }} aria-hidden />;

type Linha = { r: Registro; a: Alimento | undefined; m: ReturnType<typeof macrosDe> };

function Refeicao({ nome, itens, alimentos, onAdicionar, onAlterar, onRemover, carregando }: {
  nome: string; itens: Linha[]; alimentos: Alimento[]; carregando: boolean;
  onAdicionar: (alimentoId: string, gramas: number) => Promise<void>;
  onAlterar: (id: string, gramas: number) => void;
  onRemover: (id: string) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const sub = somar(itens.map((l) => l.m));
  return (
    <section className="card p-4 min-w-0">
      <CardHead nivel="h3" titulo={nome}
        meta={itens.length ? `${fmtKcal(sub.kcal)} kcal · P ${fmtG(sub.proteina)} · C ${fmtG(sub.carbo)} · G ${fmtG(sub.gordura)}` : carregando ? " " : "nada ainda"}
        acao={!aberto && alimentos.length > 0 && <button className="btn btn-ghost text-sm py-1" onClick={() => setAberto(true)}><Plus size={14} /> Adicionar</button>} />
      {itens.length > 0 && (
        <ul className="divide-y divide-line -mx-1">
          {itens.map(({ r, a, m }) => (
            <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] sm:grid-cols-[minmax(0,1fr)_auto_4.5rem_9rem_auto] items-center gap-x-3 gap-y-0.5 px-1 py-1.5 text-sm">
              <div className="min-w-0">
                <div className="truncate">{a ? a.nome : "alimento apagado"}</div>
                {/* no celular os números vêm primeiro (a marca e a medida cabem depois, se couberem) */}
                <div className="text-xs text-faint truncate">
                  <span className="sm:hidden">{fmtKcal(m.kcal)} kcal · P {fmtG(m.proteina)} · C {fmtG(m.carbo)} · G {fmtG(m.gordura)}</span>
                  {[a?.marca, a?.medida && a.medida_g ? fmtMedida(r.gramas, a.medida, a.medida_g) : null].filter(Boolean).map((t, i) => (
                    <span key={i} className={i === 0 ? "max-sm:before:content-['_·_']" : "before:content-['_·_']"}>{t}</span>
                  ))}
                </div>
              </div>
              <Gramas valor={r.gramas} onMudar={(g) => onAlterar(r.id, g)} />
              <span className="max-sm:hidden tabular-nums text-right">{fmtKcal(m.kcal)} <span className="text-faint text-xs">kcal</span></span>
              <span className="max-sm:hidden tabular-nums text-xs text-muted text-right whitespace-nowrap">P {fmtG(m.proteina)} · C {fmtG(m.carbo)} · G {fmtG(m.gordura)}</span>
              <button className="p-1.5 rounded-md text-faint hover:text-ink hover:bg-sel" onClick={() => onRemover(r.id)} aria-label={`Tirar ${a?.nome ?? "item"}`}><Trash2 size={14} /></button>
            </li>
          ))}
        </ul>
      )}
      {aberto && <Adicionar alimentos={alimentos} onFechar={() => setAberto(false)} onAdicionar={onAdicionar} />}
    </section>
  );
}

/** Os gramas de um item: editáveis ali mesmo (Enter ou sair do campo grava). */
function Gramas({ valor, onMudar }: { valor: number; onMudar: (g: number) => void }) {
  const [txt, setTxt] = useState(fmtNum(valor));
  useEffect(() => setTxt(fmtNum(valor)), [valor]);
  const gravar = () => {
    const g = lerNumero(txt);
    if (g != null && g > 0 && g <= 5000 && g !== valor) onMudar(g);
    else setTxt(fmtNum(valor));
  };
  return (
    <label className="flex items-center gap-1 text-sm tabular-nums">
      <input className="input !w-[4.25rem] !py-1 !px-2 text-right" inputMode="decimal" value={txt} aria-label="gramas"
        onChange={(e) => setTxt(e.target.value)} onBlur={gravar} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
      <span className="text-faint text-xs">g</span>
    </label>
  );
}

function Adicionar({ alimentos, onFechar, onAdicionar }: {
  alimentos: Alimento[]; onFechar: () => void; onAdicionar: (alimentoId: string, gramas: number) => Promise<void>;
}) {
  const [id, setId] = useState("");
  const [qtd, setQtd] = useState("");
  const [emMedida, setEmMedida] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const a = alimentos.find((x) => x.id === id);
  const opcoes = useMemo(() => alimentos.filter((x) => !x.arquivado).map((x) => ({
    value: x.id, label: nomeCompleto(x), hint: `${fmtKcal(x.kcal)} kcal · P ${fmtG(x.proteina)} · C ${fmtG(x.carbo)} · G ${fmtG(x.gordura)} por 100 g${x.receita ? " · receita" : ""}`,
  })), [alimentos]);
  const n = lerNumero(qtd);
  const gramas = n == null ? null : emMedida && a?.medida_g ? n * a.medida_g : n;
  const previa = a && gramas ? macrosDe(a, gramas) : null;

  const escolher = (v: string) => {
    setId(v);
    const x = alimentos.find((y) => y.id === v);
    // com medida caseira, começa em "1 unidade"; sem, em gramas
    if (x?.medida && x.medida_g) { setEmMedida(true); setQtd("1"); } else { setEmMedida(false); setQtd(""); }
  };
  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!a || !gramas || gramas <= 0 || gramas > 5000) return;
    setSalvando(true);
    try { await onAdicionar(a.id, Math.round(gramas * 10) / 10); setId(""); setQtd(""); } finally { setSalvando(false); }
  };
  return (
    <form onSubmit={salvar} className="mt-2 rounded-lg bg-surface-2 p-2.5 space-y-2">
      <Combobox options={opcoes} value={id} onChange={escolher} placeholder="Buscar alimento ou receita…" emptyText="Não achei — cadastre em Alimentos e receitas" />
      {a && (
        <div className="flex flex-wrap items-center gap-2">
          <input className="input !w-24 text-right" inputMode="decimal" autoFocus value={qtd} onChange={(e) => setQtd(e.target.value)} aria-label="quantidade" placeholder={emMedida ? "1" : "gramas"} />
          {a.medida && a.medida_g ? (
            <div className="seg">
              <button type="button" aria-pressed={!emMedida} onClick={() => { if (emMedida && n) setQtd(fmtNum(n * a.medida_g!)); setEmMedida(false); }}>g</button>
              <button type="button" aria-pressed={emMedida} onClick={() => { if (!emMedida && n) setQtd(fmtNum(n / a.medida_g!)); setEmMedida(true); }}>{a.medida} ({fmtNum(a.medida_g)} g)</button>
            </div>
          ) : <span className="text-sm text-muted">g</span>}
          {previa && <span className="text-xs text-muted tabular-nums">{emMedida && gramas ? `${fmtNum(gramas)} g · ` : ""}{fmtKcal(previa.kcal)} kcal · P {fmtG(previa.proteina)} · C {fmtG(previa.carbo)} · G {fmtG(previa.gordura)}</span>}
        </div>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn btn-ghost text-sm py-1" onClick={onFechar}>Fechar</button>
        <button className="btn btn-primary text-sm py-1" disabled={!a || !gramas || salvando}>Adicionar</button>
      </div>
    </form>
  );
}

/* ---------------- peso ---------------- */

/** A média dos pesos dos `n` dias que terminam em `ate` (null sem nenhum). */
function mediaPeso(pesos: Peso[], ate: string, n: number): number | null {
  const de = dayKey(addDays(parseDay(ate), -(n - 1)));
  const xs = pesos.filter((p) => p.dia >= de && p.dia <= ate).map((p) => p.kg);
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

function CartaoPeso({ dia, kg, pesos, meta, onSalvar }: { dia: string; kg: number | null; pesos: Peso[]; meta: MetaDieta | null; onSalvar: (kg: number | null) => void }) {
  const [txt, setTxt] = useState(kg == null ? "" : fmtNum(kg));
  useEffect(() => setTxt(kg == null ? "" : fmtNum(kg)), [kg, dia]);
  const gravar = () => {
    const n = lerNumero(txt);
    if (n == null) { if (kg != null) onSalvar(null); return; }
    if (n > 20 && n < 400 && n !== kg) onSalvar(Math.round(n * 10) / 10);
    else if (!(n > 20 && n < 400)) setTxt(kg == null ? "" : fmtNum(kg));
  };
  // a balança oscila com água e intestino: compara a média de 7 dias com a dos 7 anteriores
  const semana = mediaPeso(pesos, dia, 7);
  const anterior = mediaPeso(pesos, dayKey(addDays(parseDay(dia), -7)), 7);
  const variacao = semana != null && anterior != null ? semana - anterior : null;
  const conta = meta ? calcularMeta(meta) : null;
  const ultimos = pesos.filter((p) => p.dia <= dia && p.dia >= dayKey(addDays(parseDay(dia), -29)));
  return (
    <section className="card p-4 min-w-0">
      <CardHead nivel="h3" titulo="Peso" meta="de manhã, sem roupa, depois do banheiro" />
      <label className="flex items-center gap-2 text-sm">
        <span className="text-muted">{dia === dayKey() ? "Hoje" : fmtDia(dia)}</span>
        <input className="input !w-24 text-right tabular-nums" inputMode="decimal" placeholder="kg" value={txt} aria-label="peso em kg"
          onChange={(e) => setTxt(e.target.value)} onBlur={gravar} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
        <span className="text-faint text-xs">kg</span>
      </label>
      {ultimos.length >= 2 && <Linha pesos={ultimos} />}
      <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm tabular-nums">
        <dt className="text-muted">Média 7 dias</dt><dd className="text-right">{semana != null ? `${fmtNum(semana)} kg` : "—"}</dd>
        <dt className="text-muted">Na semana</dt>
        <dd className="text-right">{variacao != null ? `${variacao > 0 ? "+" : variacao < 0 ? "−" : ""}${fmtNum(Math.abs(Math.round(variacao * 100) / 100))} kg` : <span className="text-faint text-xs">2 semanas de pesagens</span>}</dd>
        {conta && meta && meta.objetivo !== "manter" && (
          <>
            <dt className="text-muted">Esperado</dt>
            <dd className="text-right">{meta.objetivo === "perder"
              ? `−${fmtNum(Math.round(-conta.ritmoMin * 100) / 100)} kg`
              : `+${fmtNum(Math.round(conta.ritmoMin * 100) / 100)} a ${fmtNum(Math.round(conta.ritmoMax * 100) / 100)} kg`}
            </dd>
          </>
        )}
      </dl>
      {conta && meta && meta.objetivo !== "manter" && (
        <p className="text-xs text-faint mt-2">
          {meta.objetivo === "perder" ? "Aula 2: uns 0,7% do peso por semana. Bem mais rápido que isso arrisca perder músculo." : "Aula 3: 1 a 2 kg por mês. Mais rápido que isso vira gordura."}
        </p>
      )}
    </section>
  );
}

/** O peso dos últimos 30 dias: uma linha (a escala é a do próprio período, para a variação aparecer). */
function Linha({ pesos }: { pesos: Peso[] }) {
  const w = 280, h = 44;
  const min = Math.min(...pesos.map((p) => p.kg)), max = Math.max(...pesos.map((p) => p.kg));
  const faixa = Math.max(0.5, max - min);
  const t0 = parseDay(pesos[0].dia).getTime(), t1 = parseDay(pesos[pesos.length - 1].dia).getTime();
  const x = (d: string) => (t1 === t0 ? w : ((parseDay(d).getTime() - t0) / (t1 - t0)) * w);
  const y = (kg: number) => h - 3 - ((kg - min) / faixa) * (h - 6);
  const pts = pesos.map((p) => `${x(p.dia).toFixed(1)},${y(p.kg).toFixed(1)}`).join(" ");
  const ult = pesos[pesos.length - 1];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full mt-3 overflow-visible" height={h} preserveAspectRatio="none" role="img"
      aria-label={`Peso nos últimos 30 dias: de ${fmtNum(pesos[0].kg)} a ${fmtNum(ult.kg)} kg`}>
      <polyline points={pts} fill="none" stroke={COR} strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={x(ult.dia)} cy={y(ult.kg)} r={2.5} fill={COR} />
    </svg>
  );
}

/* ---------------- meta ---------------- */

function CartaoMeta({ meta, onAbrir }: { meta: MetaDieta | null | undefined; onAbrir: () => void }) {
  if (meta === undefined) return null;
  if (!meta) {
    return (
      <section className="card p-4 min-w-0">
        <CardHead nivel="h3" titulo="Meta" />
        <p className="text-sm text-muted">Sem meta ainda: o diário já soma as calorias e os macros. A meta precisa do seu peso e da sua manutenção (quanto você gasta por dia).</p>
        <button className="btn mt-3" onClick={onAbrir}>Definir a meta</button>
      </section>
    );
  }
  return (
    <section className="card p-4 min-w-0">
      <CardHead nivel="h3" titulo="A conta da meta" meta={meta.objetivo === "perder" ? "perder gordura" : meta.objetivo === "ganhar" ? "ganhar massa" : "manter o peso"}
        acao={<button className="link-ir text-sm" onClick={onAbrir}>Ajustar</button>} />
      <Conta meta={meta} />
    </section>
  );
}

/** A conta por extenso, como na aula: calorias → proteína → gordura → carboidrato (o resto ÷ 4) → fibra. */
function Conta({ meta }: { meta: MetaDieta }) {
  const c = calcularMeta(meta);
  const pb = fmtNum(Math.round(c.pesoBase * 10) / 10);
  return (
    <div className="space-y-1.5 text-sm tabular-nums">
      <p>
        <span className="text-muted">Calorias: </span>
        {meta.objetivo === "perder" ? <>{fmtKcal(meta.manutencao)} − {fmtNum(meta.deficitPct)}% = </>
          : meta.objetivo === "ganhar" ? <>{fmtKcal(meta.manutencao)} + {fmtKcal(meta.superavit)} = </> : null}
        <b className="font-semibold">{fmtKcal(c.kcal)} kcal</b>
      </p>
      <p><span className="text-muted">Proteína: </span>{fmtNum(meta.proteinaGkg)} g × {pb} kg = <b className="font-semibold">{c.proteina} g</b> <span className="text-faint">· {fmtKcal(c.proteina * 4)} kcal</span></p>
      <p><span className="text-muted">Gordura: </span>{fmtNum(meta.gorduraGkg)} g × {pb} kg = <b className="font-semibold">{c.gordura} g</b> <span className="text-faint">· {fmtKcal(c.gordura * 9)} kcal</span></p>
      <p><span className="text-muted">Carboidrato: </span>({fmtKcal(c.kcal)} − {fmtKcal(c.proteina * 4)} − {fmtKcal(c.gordura * 9)}) ÷ 4 = <b className="font-semibold">{c.carbo} g</b></p>
      <p><span className="text-muted">Fibra: </span>{c.fibraMin} a {c.fibraMax} g</p>
      {c.usaPesoMagro && <p className="text-xs text-faint">Proteína e gordura pelo peso magro ({pb} kg), porque a gordura está em {fmtNum(meta.gorduraPct ?? 0)}%.</p>}
      {c.semEspacoCarbo && <p className="text-xs" style={{ color: "var(--warn)" }}>Proteína e gordura já passam das calorias: baixe um dos dois.</p>}
    </div>
  );
}

function FormMeta({ inicial, pesoRecente, onFechar, onSalvar }: {
  inicial: MetaDieta | null; pesoRecente: number | null; onFechar: () => void; onSalvar: (m: MetaDieta) => Promise<void>;
}) {
  const base = inicial ?? metaPadrao();
  const [m, setM] = useState<MetaDieta>(base);
  const [txt, setTxt] = useState({
    peso: base.peso ? fmtNum(base.peso) : pesoRecente ? fmtNum(Math.round(pesoRecente * 10) / 10) : "",
    manutencao: base.manutencao ? String(base.manutencao) : "",
    gorduraPct: base.gorduraPct != null ? fmtNum(base.gorduraPct) : "",
    deficitPct: fmtNum(base.deficitPct), superavit: String(base.superavit),
    proteinaGkg: fmtNum(base.proteinaGkg), gorduraGkg: fmtNum(base.gorduraGkg),
  });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const campo = (k: keyof typeof txt) => ({
    value: txt[k], inputMode: "decimal" as const,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setTxt((t) => ({ ...t, [k]: e.target.value })),
  });
  const n = (k: keyof typeof txt) => lerNumero(txt[k]);
  const atual: MetaDieta = {
    ...m,
    peso: n("peso") ?? 0, manutencao: Math.round(n("manutencao") ?? 0), gorduraPct: n("gorduraPct"),
    deficitPct: n("deficitPct") ?? 20, superavit: Math.round(n("superavit") ?? 400),
    proteinaGkg: n("proteinaGkg") ?? PROTEINA_PADRAO[m.objetivo], gorduraGkg: n("gorduraGkg") ?? gorduraPadrao(m.sexo),
  };
  const pronta = atual.peso > 20 && atual.manutencao >= 800;
  const setObjetivo = (o: Objetivo) => { setM((x) => ({ ...x, objetivo: o })); setTxt((t) => ({ ...t, proteinaGkg: fmtNum(PROTEINA_PADRAO[o]) })); };
  const setSexo = (s: "f" | "m") => { setM((x) => ({ ...x, sexo: s })); setTxt((t) => ({ ...t, gorduraGkg: fmtNum(gorduraPadrao(s)) })); };

  return (
    <Modal title="Meta de calorias e macros" onClose={onFechar} largo>
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault();
        if (!pronta) { setErro("Preencha o peso e a manutenção."); return; }
        setSalvando(true); setErro("");
        try { await onSalvar(atual); } catch (er) { setErro((er as Error).message); } finally { setSalvando(false); }
      }}>
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          <div className="text-sm"><div className="label mb-1">Objetivo</div>
            <div className="seg seg-md">
              <button type="button" aria-pressed={m.objetivo === "perder"} onClick={() => setObjetivo("perder")}>Perder gordura</button>
              <button type="button" aria-pressed={m.objetivo === "manter"} onClick={() => setObjetivo("manter")}>Manter</button>
              <button type="button" aria-pressed={m.objetivo === "ganhar"} onClick={() => setObjetivo("ganhar")}>Ganhar massa</button>
            </div>
          </div>
          <div className="text-sm"><div className="label mb-1">Sexo</div>
            <div className="seg seg-md">
              <button type="button" aria-pressed={m.sexo === "f"} onClick={() => setSexo("f")}>Feminino</button>
              <button type="button" aria-pressed={m.sexo === "m"} onClick={() => setSexo("m")}>Masculino</button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Campo rotulo="Peso (kg)" dica={pesoRecente ? `média dos últimos 7 dias: ${fmtNum(Math.round(pesoRecente * 10) / 10)} kg` : "o da balança, de manhã"}>
            <input className="input" {...campo("peso")} />
          </Campo>
          <Campo rotulo="Manutenção (kcal por dia)" dica="quanto você gasta para manter o peso — a próxima aula ensina a calcular">
            <input className="input" {...campo("manutencao")} />
          </Campo>
          {m.objetivo === "perder" && (
            <Campo rotulo="Déficit (%)" dica="aula 2: cerca de 20% abaixo da manutenção"><input className="input" {...campo("deficitPct")} /></Campo>
          )}
          {m.objetivo === "ganhar" && (
            <Campo rotulo="Superávit (kcal)" dica="aula 3: iniciante +400, avançado +200"><input className="input" {...campo("superavit")} /></Campo>
          )}
          <Campo rotulo="% de gordura (opcional)" dica={`da avaliação física; ≥ ${m.sexo === "f" ? 25 : 30}%: proteína e gordura pelo peso magro`}>
            <input className="input" {...campo("gorduraPct")} placeholder="—" />
          </Campo>
          <Campo rotulo="Proteína (g por kg)" dica={m.objetivo === "perder" ? "aula 2: 2,3 a 3,1 (ele usa 2,5 a 3)" : "aula 3: ~2,2 (ele usa 2,5)"}>
            <input className="input" {...campo("proteinaGkg")} />
          </Campo>
          <Campo rotulo="Gordura (g por kg)" dica={m.sexo === "f" ? "0,6 a 1 — mulheres se dão melhor perto de 1" : "0,6 a 1 (ele usa 0,8)"}>
            <input className="input" {...campo("gorduraGkg")} />
          </Campo>
        </div>

        <div className="rounded-lg bg-surface-2 px-3 py-2.5">
          {pronta ? <Conta meta={atual} /> : <p className="text-sm text-muted">Com o peso e a manutenção, a conta aparece aqui.</p>}
        </div>
        {erro && <p className="text-sm" style={{ color: "var(--critical)" }}>{erro}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" onClick={onFechar}>Cancelar</button>
          <button className="btn btn-primary" disabled={salvando || !pronta}>Salvar</button>
        </div>
      </form>
    </Modal>
  );
}
