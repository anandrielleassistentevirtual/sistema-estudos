"use client";
/**
 * Saúde › Alimentos e receitas: o cadastro que o diário usa. Os valores são sempre POR 100 g.
 * Fontes: Tabela TACO (alimentos básicos) e a tabela nutricional da embalagem (produtos de marca).
 * Receita: ingredientes crus + o peso da panela pronta → valores por 100 g do prato pronto.
 */
import { useEffect, useMemo, useState } from "react";
import { Apple, ArchiveRestore, CookingPot, Plus, Search, Trash2 } from "lucide-react";
import { Empty, Page } from "@/components/page";
import { Combobox } from "@/components/combobox";
import { Modal } from "@/components/modal";
import { SaudeTabs } from "@/components/saude/saude-tabs";
import { Campo } from "@/components/saude/campo";
import { semAcento } from "@/lib/text";
import {
  apagarAlimento, carregarAlimentos, desarquivarAlimento, fmtG, fmtKcal, fmtNum, kcalPelosMacros, lerNumero, macrosDe,
  nomeCompleto, porCemDaReceita, salvarAlimento, somar, type Alimento, type Ingrediente, type NovoAlimento,
} from "@/lib/dieta";

type Filtro = "todos" | "receitas" | "arquivados";
type Janela = null | { tipo: "alimento" | "receita"; alimento?: Alimento };

export default function AlimentosPage() {
  const [alimentos, setAlimentos] = useState<Alimento[] | null>(null);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [janela, setJanela] = useState<Janela>(null);

  const carregar = () => void carregarAlimentos().then(setAlimentos).catch((e) => { setAlimentos([]); setErro((e as Error).message); });
  useEffect(carregar, []);

  const porId = useMemo(() => new Map((alimentos ?? []).map((a) => [a.id, a])), [alimentos]);
  const visiveis = useMemo(() => {
    const termos = semAcento(busca).split(/\s+/).filter(Boolean);
    return (alimentos ?? []).filter((a) => {
      if (filtro === "arquivados" ? !a.arquivado : a.arquivado) return false;
      if (filtro === "receitas" && !a.receita) return false;
      const t = semAcento(`${a.nome} ${a.marca ?? ""} ${a.fonte ?? ""}`);
      return termos.every((w) => t.includes(w));
    });
  }, [alimentos, busca, filtro]);
  const ativos = (alimentos ?? []).filter((a) => !a.arquivado);
  const nReceitas = ativos.filter((a) => a.receita).length;
  const nArquivados = (alimentos ?? []).length - ativos.length;
  const semTabelas = /dieta_alimentos/.test(erro) && /(does not exist|schema cache|not find)/i.test(erro);

  /** Salva e, se o alimento é ingrediente de receitas, recalcula essas receitas (o prato acompanha o rótulo corrigido). */
  const salvar = async (dados: NovoAlimento, id?: string) => {
    const salvo = await salvarAlimento(dados, id);
    const mapa = new Map(porId);
    mapa.set(salvo.id, salvo);
    const afetadas = id ? (alimentos ?? []).filter((a) => a.receita?.some((i) => i.alimento_id === id) && a.peso_pronto_g) : [];
    const recalculadas: Alimento[] = [];
    for (const r of afetadas) {
      const v = porCemDaReceita(r.receita!, mapa, r.peso_pronto_g!);
      const { id: rid, arquivado: _, ...resto } = r;
      recalculadas.push(await salvarAlimento({ ...resto, ...v }, rid));
    }
    setAlimentos((as) => {
      const novos = new Map((as ?? []).map((a) => [a.id, a]));
      for (const a of [salvo, ...recalculadas]) novos.set(a.id, a);
      return [...novos.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    });
    setJanela(null);
  };
  const apagar = async (a: Alimento) => {
    if (!confirm(`Apagar "${nomeCompleto(a)}"? Se já está no diário ou em alguma receita, ele só é arquivado (some da busca, mas o histórico continua certo).`)) return;
    try {
      const feito = await apagarAlimento(a.id, alimentos ?? []);
      setAlimentos((as) => feito === "apagado" ? (as ?? []).filter((x) => x.id !== a.id) : (as ?? []).map((x) => (x.id === a.id ? { ...x, arquivado: true } : x)));
      setJanela(null);
    } catch (e) { setErro((e as Error).message); }
  };
  const desarquivar = async (a: Alimento) => {
    try { await desarquivarAlimento(a.id); setAlimentos((as) => (as ?? []).map((x) => (x.id === a.id ? { ...x, arquivado: false } : x))); }
    catch (e) { setErro((e as Error).message); }
  };

  return (
    <Page
      tabs={<SaudeTabs />}
      title="Alimentos e receitas"
      ajuda={<>
        Tudo por 100 g. Para alimentos básicos (arroz, feijão, frango, ovo, frutas), a <b>Tabela TACO</b>; para produtos de marca,
        a <b>tabela nutricional da embalagem</b> que você comprou. Receita: os ingredientes crus e o peso da panela pronta.
      </>}
      subtitle={alimentos === null ? " " : `${ativos.length - nReceitas} ${ativos.length - nReceitas === 1 ? "alimento" : "alimentos"} · ${nReceitas} ${nReceitas === 1 ? "receita" : "receitas"}`}
      actions={!semTabelas && (
        <>
          <button className="btn" onClick={() => setJanela({ tipo: "receita" })} disabled={!ativos.length}
            title={ativos.length ? "Nova receita" : "Cadastre os ingredientes primeiro"}><CookingPot size={15} /> Receita</button>
          <button className="btn btn-primary" onClick={() => setJanela({ tipo: "alimento" })}><Plus size={15} /> Alimento</button>
        </>
      )}
    >
      {semTabelas ? (
        <Empty icone={Apple}>Falta criar as tabelas da Alimentação no banco (migração <code>0060_dieta.sql</code>).</Empty>
      ) : (
        <div className="flex flex-col gap-3">
          {erro && <p className="text-sm rounded-lg px-3 py-2 bg-surface-2" style={{ color: "var(--critical)" }}>{erro} <button className="underline ml-1 text-muted" onClick={() => setErro("")}>fechar</button></p>}
          {alimentos !== null && alimentos.length === 0 ? (
            <Empty icone={Apple}>
              Cadastre os alimentos que você mais come. Pegue os valores <b>por 100 g</b>: da Tabela TACO para os básicos e da tabela
              nutricional da embalagem para os de marca. Depois, monte as receitas com eles.
            </Empty>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <label className="input flex items-center gap-1.5 py-0 flex-1 min-w-[12rem] max-w-md">
                  <Search size={14} className="text-faint shrink-0" />
                  <input className="flex-1 min-w-0 bg-transparent outline-none py-2 text-sm" placeholder="Buscar…" value={busca} onChange={(e) => setBusca(e.target.value)} />
                </label>
                <div className="seg seg-md">
                  <button aria-pressed={filtro === "todos"} onClick={() => setFiltro("todos")}>Todos</button>
                  <button aria-pressed={filtro === "receitas"} onClick={() => setFiltro("receitas")}>Receitas</button>
                  {nArquivados > 0 && <button aria-pressed={filtro === "arquivados"} onClick={() => setFiltro("arquivados")}>Arquivados</button>}
                </div>
              </div>
              <div className="card overflow-hidden">
                <div className="hidden sm:grid grid-cols-[minmax(0,1fr)_4.5rem_3.5rem_3.5rem_3.5rem_3.5rem_6rem] gap-3 px-4 py-2 text-xs text-faint border-b border-line">
                  <span>por 100 g</span><span className="text-right">kcal</span><span className="text-right">prot.</span><span className="text-right">carb.</span>
                  <span className="text-right">gord.</span><span className="text-right">fibra</span><span>fonte</span>
                </div>
                {visiveis.length === 0 && <p className="px-4 py-6 text-sm text-muted text-center">{alimentos === null ? "Carregando…" : "Nada encontrado."}</p>}
                <ul className="divide-y divide-line">
                  {visiveis.map((a) => (
                    <li key={a.id}>
                      <button className="w-full text-left grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_4.5rem_3.5rem_3.5rem_3.5rem_3.5rem_6rem] gap-x-3 gap-y-0.5 px-4 py-2 text-sm hover:bg-sel items-center"
                        onClick={() => (a.arquivado ? desarquivar(a) : setJanela({ tipo: a.receita ? "receita" : "alimento", alimento: a }))}
                        title={a.arquivado ? "Desarquivar" : "Editar"}>
                        <span className="min-w-0">
                          <span className="truncate block">{a.receita && <CookingPot size={13} className="inline mr-1 -mt-0.5 text-faint" />}{a.nome}</span>
                          <span className="text-xs text-faint truncate block">
                            {[a.marca, a.medida && a.medida_g ? `${a.medida} = ${fmtNum(a.medida_g)} g` : null, a.processado ? "industrializado" : null].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                        <span className="sm:hidden text-xs text-muted tabular-nums text-right">
                          {a.arquivado ? <ArchiveRestore size={14} className="inline" /> : <>{fmtKcal(a.kcal)} kcal<br />P {fmtG(a.proteina)} · C {fmtG(a.carbo)} · G {fmtG(a.gordura)}</>}
                        </span>
                        <span className="max-sm:hidden tabular-nums text-right">{fmtKcal(a.kcal)}</span>
                        <span className="max-sm:hidden tabular-nums text-right">{fmtG(a.proteina)}</span>
                        <span className="max-sm:hidden tabular-nums text-right">{fmtG(a.carbo)}</span>
                        <span className="max-sm:hidden tabular-nums text-right">{fmtG(a.gordura)}</span>
                        <span className="max-sm:hidden tabular-nums text-right text-muted">{a.fibra == null ? "—" : fmtG(a.fibra)}</span>
                        <span className="max-sm:hidden text-xs text-muted truncate">{a.arquivado ? <span className="inline-flex items-center gap-1"><ArchiveRestore size={13} /> desarquivar</span> : a.fonte ?? "—"}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </div>
      )}

      {janela?.tipo === "alimento" && (
        <FormAlimento inicial={janela.alimento} onFechar={() => setJanela(null)} onSalvar={(d) => salvar(d, janela.alimento?.id)}
          onApagar={janela.alimento ? () => apagar(janela.alimento!) : undefined} />
      )}
      {janela?.tipo === "receita" && (
        <FormReceita inicial={janela.alimento} alimentos={alimentos ?? []} onFechar={() => setJanela(null)} onSalvar={(d) => salvar(d, janela.alimento?.id)}
          onApagar={janela.alimento ? () => apagar(janela.alimento!) : undefined} />
      )}
    </Page>
  );
}

/* ---------------- alimento ---------------- */

const FONTES = ["TACO", "Rótulo", "Outra"] as const;

function FormAlimento({ inicial, onFechar, onSalvar, onApagar }: {
  inicial?: Alimento; onFechar: () => void; onSalvar: (d: NovoAlimento) => Promise<void>; onApagar?: () => void;
}) {
  const v = (n: number | null | undefined) => (n == null ? "" : fmtNum(n));
  const [txt, setTxt] = useState({
    nome: inicial?.nome ?? "", marca: inicial?.marca ?? "",
    kcal: v(inicial?.kcal), proteina: v(inicial?.proteina), carbo: v(inicial?.carbo), gordura: v(inicial?.gordura), fibra: v(inicial?.fibra),
    porcao: "", medida: inicial?.medida ?? "", medida_g: v(inicial?.medida_g),
  });
  const fonteInicial = inicial?.fonte && !FONTES.includes(inicial.fonte as (typeof FONTES)[number]) ? "Outra" : inicial?.fonte ?? "Rótulo";
  const [fonte, setFonte] = useState<string>(fonteInicial);
  const [fonteOutra, setFonteOutra] = useState(inicial?.fonte && fonteInicial === "Outra" ? inicial.fonte : "");
  const [porPorcao, setPorPorcao] = useState(false);
  const [processado, setProcessado] = useState(inicial?.processado ?? false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const campo = (k: keyof typeof txt) => ({ value: txt[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setTxt((t) => ({ ...t, [k]: e.target.value })) });

  // valores como digitados (por 100 g ou por porção) → por 100 g
  const porcao = lerNumero(txt.porcao);
  const fator = porPorcao ? (porcao && porcao > 0 ? 100 / porcao : null) : 1;
  const em100 = (k: "kcal" | "proteina" | "carbo" | "gordura" | "fibra") => {
    const n = lerNumero(txt[k]);
    return n == null || fator == null ? null : Math.round(n * fator * 10) / 10;
  };
  const kcal = em100("kcal"), p = em100("proteina"), c = em100("carbo"), g = em100("gordura"), f = em100("fibra");
  const pelosMacros = p != null && c != null && g != null ? kcalPelosMacros({ proteina: p, carbo: c, gordura: g }) : null;
  // confere a digitação: a energia do rótulo e a dos macros (4·4·9) costumam bater; fibra e arredondamento explicam diferenças pequenas
  const destoa = kcal != null && pelosMacros != null && Math.abs(kcal - pelosMacros) > Math.max(15, kcal * 0.12);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    const medidaG = lerNumero(txt.medida_g);
    if (!txt.nome.trim()) return setErro("Dê um nome.");
    if (fator == null) return setErro("Informe o tamanho da porção (g).");
    if (kcal == null || p == null || c == null || g == null) return setErro("Preencha energia, proteína, carboidrato e gordura.");
    if (kcal > 900 || p > 100 || c > 100 || g > 100) return setErro("Algum valor passou do possível para 100 g: confira se não é da embalagem inteira.");
    if (txt.medida.trim() && !(medidaG && medidaG > 0)) return setErro("Diga quantos gramas tem a medida caseira.");
    setSalvando(true); setErro("");
    try {
      await onSalvar({
        nome: txt.nome.trim(), marca: txt.marca.trim() || null, kcal, proteina: p, carbo: c, gordura: g, fibra: f,
        medida: txt.medida.trim() || null, medida_g: txt.medida.trim() ? medidaG : null,
        fonte: fonte === "Outra" ? fonteOutra.trim() || "Outra" : fonte, processado, receita: null, peso_pronto_g: null,
      });
    } catch (er) { setErro((er as Error).message); } finally { setSalvando(false); }
  };

  return (
    <Modal title={inicial ? "Editar alimento" : "Novo alimento"} onClose={onFechar} largo>
      <form className="space-y-4" onSubmit={salvar}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Campo rotulo="Nome"><input className="input" autoFocus={!inicial} placeholder="Arroz branco cozido" {...campo("nome")} /></Campo>
          <Campo rotulo="Marca (opcional)"><input className="input" placeholder="—" {...campo("marca")} /></Campo>
        </div>

        <div>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="label">Valores</span>
            <div className="seg">
              <button type="button" aria-pressed={!porPorcao} onClick={() => setPorPorcao(false)}>por 100 g</button>
              <button type="button" aria-pressed={porPorcao} onClick={() => setPorPorcao(true)}>por porção</button>
            </div>
            {porPorcao && (
              <label className="flex items-center gap-1.5 text-sm">porção de
                <input className="input !w-20 !py-1 text-right" inputMode="decimal" {...campo("porcao")} /> g
              </label>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <Campo rotulo="Energia (kcal)"><input className="input text-right" inputMode="decimal" {...campo("kcal")} /></Campo>
            <Campo rotulo="Proteína (g)"><input className="input text-right" inputMode="decimal" {...campo("proteina")} /></Campo>
            <Campo rotulo="Carboidrato (g)"><input className="input text-right" inputMode="decimal" {...campo("carbo")} /></Campo>
            <Campo rotulo="Gordura total (g)"><input className="input text-right" inputMode="decimal" {...campo("gordura")} /></Campo>
            <Campo rotulo="Fibra (g)"><input className="input text-right" inputMode="decimal" placeholder="—" {...campo("fibra")} /></Campo>
          </div>
          {porPorcao && fator != null && kcal != null && (
            <p className="text-xs text-muted mt-1.5 tabular-nums">Por 100 g: {fmtKcal(kcal)} kcal · P {fmtG(p ?? 0)} · C {fmtG(c ?? 0)} · G {fmtG(g ?? 0)}{f != null ? ` · fibra ${fmtG(f)}` : ""}</p>
          )}
          {destoa && (
            <p className="text-xs mt-1.5" style={{ color: "var(--warn)" }}>
              Confira: pelos macros (4·4·9) daria {fmtKcal(pelosMacros!)} kcal, e a energia está {fmtKcal(kcal!)} kcal. Pode ser só arredondamento do rótulo — ou um número trocado.
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Campo rotulo="Medida caseira (opcional)" dica="para registrar em unidades: 1 ovo, 1 fatia, 1 colher de sopa">
            <div className="flex items-center gap-2">
              <input className="input" placeholder="1 ovo" {...campo("medida")} />
              <span className="text-sm text-muted">=</span>
              <input className="input !w-20 text-right" inputMode="decimal" placeholder="g" {...campo("medida_g")} />
              <span className="text-sm text-muted">g</span>
            </div>
          </Campo>
          <div className="text-sm">
            <span className="label">Fonte</span>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <div className="seg seg-md">
                {FONTES.map((x) => <button key={x} type="button" aria-pressed={fonte === x} onClick={() => setFonte(x)}>{x === "Rótulo" ? "Embalagem" : x}</button>)}
              </div>
              {fonte === "Outra" && <input className="input !w-40" placeholder="site do fabricante…" value={fonteOutra} onChange={(e) => setFonteOutra(e.target.value)} />}
            </div>
          </div>
        </div>

        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={processado} onChange={(e) => setProcessado(e.target.checked)} />
          <span>Industrializado / processado <span className="text-faint">— entra nos 20% livres da regra 80/20 (aula 2)</span></span>
        </label>

        {erro && <p className="text-sm" style={{ color: "var(--critical)" }}>{erro}</p>}
        <Botoes onFechar={onFechar} onApagar={onApagar} salvando={salvando} />
      </form>
    </Modal>
  );
}

/* ---------------- receita ---------------- */

function FormReceita({ inicial, alimentos, onFechar, onSalvar, onApagar }: {
  inicial?: Alimento; alimentos: Alimento[]; onFechar: () => void; onSalvar: (d: NovoAlimento) => Promise<void>; onApagar?: () => void;
}) {
  const [nome, setNome] = useState(inicial?.nome ?? "");
  const [itens, setItens] = useState<{ alimento_id: string; gramas: string }[]>(
    inicial?.receita?.map((i) => ({ alimento_id: i.alimento_id, gramas: fmtNum(i.gramas) })) ?? [],
  );
  const [novo, setNovo] = useState("");
  const [pronto, setPronto] = useState(inicial?.peso_pronto_g ? fmtNum(inicial.peso_pronto_g) : "");
  const [medida, setMedida] = useState(inicial?.medida ?? "");
  const [medidaG, setMedidaG] = useState(inicial?.medida_g ? fmtNum(inicial.medida_g) : "");
  const [processado, setProcessado] = useState(inicial?.processado ?? false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  const porId = useMemo(() => new Map(alimentos.map((a) => [a.id, a])), [alimentos]);
  // ingrediente é alimento simples (receita dentro de receita, não), ativo e ainda fora da lista
  const opcoes = useMemo(() => alimentos.filter((a) => !a.receita && !a.arquivado && !itens.some((i) => i.alimento_id === a.id))
    .map((a) => ({ value: a.id, label: nomeCompleto(a), hint: `${fmtKcal(a.kcal)} kcal por 100 g` })), [alimentos, itens]);
  const validos: Ingrediente[] = itens.map((i) => ({ alimento_id: i.alimento_id, gramas: lerNumero(i.gramas) ?? 0 })).filter((i) => i.gramas > 0);
  const totalPanela = somar(validos.map((i) => { const a = porId.get(i.alimento_id); return a ? macrosDe(a, i.gramas) : { kcal: 0, proteina: 0, carbo: 0, gordura: 0, fibra: 0 }; }));
  const pesoCru = validos.reduce((s, i) => s + i.gramas, 0);
  const pesoPronto = lerNumero(pronto);
  const por100 = pesoPronto && pesoPronto > 0 ? porCemDaReceita(validos, porId, pesoPronto) : null;

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    const mg = lerNumero(medidaG);
    if (!nome.trim()) return setErro("Dê um nome à receita.");
    if (!validos.length) return setErro("Adicione os ingredientes com os gramas.");
    if (!por100 || !pesoPronto) return setErro("Informe o peso da panela pronta (sem a panela).");
    if (por100.kcal > 900) return setErro("O peso pronto parece pequeno demais: confira se descontou a panela.");
    if (medida.trim() && !(mg && mg > 0)) return setErro("Diga quantos gramas tem a medida caseira.");
    setSalvando(true); setErro("");
    try {
      await onSalvar({
        nome: nome.trim(), marca: null, ...por100, medida: medida.trim() || null, medida_g: medida.trim() ? mg : null,
        fonte: "Receita", processado, receita: validos, peso_pronto_g: pesoPronto,
      });
    } catch (er) { setErro((er as Error).message); } finally { setSalvando(false); }
  };

  return (
    <Modal title={inicial ? "Editar receita" : "Nova receita"} onClose={onFechar} largo>
      <form className="space-y-4" onSubmit={salvar}>
        <Campo rotulo="Nome"><input className="input" autoFocus={!inicial} placeholder="Frango desfiado" value={nome} onChange={(e) => setNome(e.target.value)} /></Campo>

        <div>
          <div className="label mb-1">Ingredientes, pesados crus <span className="text-faint">— use o alimento cru (na TACO: “arroz, tipo 1, cru”)</span></div>
          {itens.length > 0 && (
            <ul className="divide-y divide-line mb-2">
              {itens.map((it, i) => {
                const a = porId.get(it.alimento_id);
                const g = lerNumero(it.gramas);
                const m = a && g ? macrosDe(a, g) : null;
                return (
                  <li key={it.alimento_id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] sm:grid-cols-[minmax(0,1fr)_auto_7rem_auto] items-center gap-2 py-1.5 text-sm">
                    <span className="truncate">{a ? nomeCompleto(a) : "alimento apagado"}</span>
                    <label className="flex items-center gap-1">
                      <input className="input !w-20 !py-1 text-right" inputMode="decimal" value={it.gramas} aria-label="gramas"
                        onChange={(e) => setItens((xs) => xs.map((x, j) => (j === i ? { ...x, gramas: e.target.value } : x)))} />
                      <span className="text-xs text-faint">g</span>
                    </label>
                    <span className="max-sm:hidden text-xs text-muted tabular-nums text-right">{m ? `${fmtKcal(m.kcal)} kcal` : ""}</span>
                    <button type="button" className="p-1.5 rounded-md text-faint hover:text-ink hover:bg-sel" aria-label="Tirar ingrediente"
                      onClick={() => setItens((xs) => xs.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
                  </li>
                );
              })}
            </ul>
          )}
          <Combobox options={opcoes} value={novo} placeholder="Adicionar ingrediente…" emptyText="Cadastre o ingrediente como alimento primeiro"
            onChange={(v) => { if (v) setItens((xs) => [...xs, { alimento_id: v, gramas: "" }]); setNovo(""); }} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Campo rotulo="Peso da panela pronta (g)" dica="pese a panela vazia antes; pronta, pese cheia e desconte a panela">
            <input className="input" inputMode="decimal" value={pronto} onChange={(e) => setPronto(e.target.value)} placeholder={pesoCru ? `cru: ${fmtNum(pesoCru)} g` : ""} />
          </Campo>
          <Campo rotulo="Medida caseira (opcional)" dica="ex.: 1 concha = 120 g; 1 pedaço = 90 g">
            <div className="flex items-center gap-2">
              <input className="input" placeholder="1 concha" value={medida} onChange={(e) => setMedida(e.target.value)} />
              <span className="text-sm text-muted">=</span>
              <input className="input !w-20 text-right" inputMode="decimal" placeholder="g" value={medidaG} onChange={(e) => setMedidaG(e.target.value)} />
              <span className="text-sm text-muted">g</span>
            </div>
          </Campo>
        </div>

        {validos.length > 0 && (
          <div className="rounded-lg bg-surface-2 px-3 py-2.5 text-sm tabular-nums space-y-1">
            <p><span className="text-muted">A panela inteira: </span>{fmtKcal(totalPanela.kcal)} kcal · P {fmtG(totalPanela.proteina)} · C {fmtG(totalPanela.carbo)} · G {fmtG(totalPanela.gordura)} g</p>
            {por100 ? (
              <p><span className="text-muted">Por 100 g do prato pronto: </span><b className="font-semibold">{fmtKcal(por100.kcal)} kcal</b> · P {fmtG(por100.proteina)} · C {fmtG(por100.carbo)} · G {fmtG(por100.gordura)}{por100.fibra ? ` · fibra ${fmtG(por100.fibra)}` : ""}</p>
            ) : <p className="text-muted">Com o peso da panela pronta, aparece o valor por 100 g.</p>}
          </div>
        )}

        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={processado} onChange={(e) => setProcessado(e.target.checked)} />
          <span>Conta como industrializado / processado <span className="text-faint">(regra 80/20)</span></span>
        </label>

        {erro && <p className="text-sm" style={{ color: "var(--critical)" }}>{erro}</p>}
        <Botoes onFechar={onFechar} onApagar={onApagar} salvando={salvando} />
      </form>
    </Modal>
  );
}

/* ---------------- comuns ---------------- */

function Botoes({ onFechar, onApagar, salvando }: { onFechar: () => void; onApagar?: () => void; salvando: boolean }) {
  return (
    <div className="flex items-center gap-2 pt-1">
      {onApagar && <button type="button" className="btn btn-ghost" onClick={onApagar}><Trash2 size={14} /> Apagar</button>}
      <div className="flex-1" />
      <button type="button" className="btn btn-ghost" onClick={onFechar}>Cancelar</button>
      <button className="btn btn-primary" disabled={salvando}>Salvar</button>
    </div>
  );
}
