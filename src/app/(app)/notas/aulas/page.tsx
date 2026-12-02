"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { Empty, Page } from "@/components/page";
import { NotasTabs } from "@/components/notas-tabs";
import { supabase } from "@/lib/supabase/client";
import { todas } from "@/lib/supabase/todas";
import { porOrdem } from "@/lib/estudos";
import { semAcento } from "@/lib/text";

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
type Aula = { id: string; title: string; course: string; folder: string; professor: string; ordem: number | null };
type Conta = { pendentes: number; marcas: number; sinteses: number; cartoes: number; anotacoes: boolean };
const ZERO: Conta = { pendentes: 0, marcas: 0, sinteses: 0, cartoes: 0, anotacoes: false };

/**
 * Aulas: o mesmo sistema de notas dos livros, para as transcrições dos Estudos. Cada aula mostra quantas marcas
 * (trechos marcados na aula) esperam ser processadas e quantos cartões já saíram dela; as sínteses de parágrafo e
 * as anotações livres aparecem à parte. Um clique abre a mesa de processar a aula.
 */
export default function AulasDasNotas() {
  const [aulas, setAulas] = useState<Aula[]>([]);
  const [contas, setContas] = useState<Map<string, Conta>>(new Map());
  const [pronto, setPronto] = useState(false);
  const [q, setQ] = useState("");

  useEffect(() => {
    void (async () => {
      const sb = supabase();
      const [lit, mar, car, ano] = await Promise.all([
        todas<{ aula_id: string; status: string | null }>((de, ate) => sb.from("notes").select("aula_id,status").eq("kind", "literaria").not("aula_id", "is", null).order("id").range(de, ate)).catch(() => []),
        todas<{ note_id: string }>((de, ate) => sb.from("margens").select("note_id").not("note_id", "is", null).order("id").range(de, ate)).catch(() => []),
        todas<{ aula_id: string }>((de, ate) => sb.from("notes").select("aula_id").eq("kind", "atomica").not("aula_id", "is", null).order("id").range(de, ate)).catch(() => []),
        todas<{ id: string }>((de, ate) => sb.from("notes").select("id").eq("kind", "estudo").neq("anotacoes", "").order("id").range(de, ate)).catch(() => []),
      ]);
      const m = new Map<string, Conta>();
      const de = (id: string) => { let c = m.get(id); if (!c) m.set(id, (c = { ...ZERO })); return c; };
      for (const n of lit) { const c = de(n.aula_id); c.marcas++; if (n.status !== "concluida") c.pendentes++; }
      for (const n of mar) de(n.note_id).sinteses++;
      for (const n of car) de(n.aula_id).cartoes++;
      for (const n of ano) de(n.id).anotacoes = true;
      // os dados das aulas que têm alguma coisa (em lotes, para o endereço da consulta não ficar enorme)
      const ids = [...m.keys()];
      const lista: Aula[] = [];
      for (let i = 0; i < ids.length; i += 150) {
        const { data } = await sb.from("notes").select("id,title,course,folder,professor,ordem").eq("kind", "estudo").in("id", ids.slice(i, i + 150));
        lista.push(...((data as Aula[]) ?? []));
      }
      setAulas(lista);
      setContas(m);
      setPronto(true);
    })();
  }, []);

  const grupos = useMemo(() => {
    const termos = semAcento(q).split(/\s+/).filter(Boolean);
    const g = new Map<string, Aula[]>();
    for (const a of aulas) {
      if (termos.length && !termos.every((t) => semAcento(`${a.title} ${a.course} ${a.folder} ${a.professor}`).includes(t))) continue;
      const k = [a.course || "Sem curso", a.folder].filter(Boolean).join(" › ");
      g.set(k, [...(g.get(k) ?? []), a]);
    }
    return [...g.entries()].sort(([a], [b]) => a.localeCompare(b, "pt-BR", { numeric: true })).map(([k, l]) => [k, l.sort(porOrdem)] as const);
  }, [aulas, q]);
  const total = useMemo(() => [...contas.values()].reduce((a, c) => ({ pendentes: a.pendentes + c.pendentes, cartoes: a.cartoes + c.cartoes }), { pendentes: 0, cartoes: 0 }), [contas]);

  return (
    <Page tabs={<NotasTabs />} title="Aulas"
      subtitle={pronto && aulas.length ? `${plural(total.pendentes, "marca", "marcas")} por processar · ${plural(total.cartoes, "cartão", "cartões")} no fichário` : undefined}
      ajuda={<>
        <p>O mesmo sistema dos livros, para as aulas. Na aula (Estudos), selecione um trecho e toque em <b>Marcar</b>: a marca aparece aqui.</p>
        <p className="mt-2">Depois, abra a aula e processe as marcas: cada uma vira um cartão (passo a passo, uma pergunta por vez), ou fica de lado.</p>
        <p className="mt-2">As sínteses de parágrafo (a margem) e as suas anotações livres da aula ficam à parte, como matéria-prima para quando uma ideia amadurecer.</p>
      </>}>
      {!pronto ? null : aulas.length === 0 ? (
        <Empty>
          Nenhuma aula com marcas ainda. Em <Link className="text-accent" href="/estudos">Estudos</Link>, abra uma aula, selecione um trecho e toque em <b>Marcar</b>.
          As aulas com sínteses ou anotações também aparecem aqui.
        </Empty>
      ) : (
        <>
          <label className="input flex items-center gap-2 mb-4 max-w-md">
            <Search size={15} className="text-faint shrink-0" />
            <input className="flex-1 bg-transparent outline-none" placeholder="Buscar aula, curso ou professor" value={q} onChange={(e) => setQ(e.target.value)} />
            {q && <button onClick={() => setQ("")} className="text-faint hover:text-ink" aria-label="Limpar a busca"><X size={14} /></button>}
          </label>
          {grupos.length === 0 ? <Empty>Nenhuma aula com “{q}”.</Empty> : (
            <div className="space-y-6">
              {grupos.map(([grupo, lista]) => (
                <section key={grupo} aria-label={grupo}>
                  <h2 className="label mb-2">{grupo}</h2>
                  <div className="card divide-y divide-line">
                    {lista.map((a) => {
                      const c = contas.get(a.id) ?? ZERO;
                      const extras = [c.sinteses ? plural(c.sinteses, "síntese", "sínteses") : "", c.anotacoes ? "anotações" : ""].filter(Boolean).join(" · ");
                      return (
                        <Link key={a.id} href={`/notas/aulas/${a.id}`} className="flex items-center gap-3 px-3 py-2.5 hover:bg-sel/50 transition-colors">
                          <span className="min-w-0 flex-1">
                            <span className="font-medium leading-snug line-clamp-2 sm:line-clamp-1">{a.title}</span>
                            <span className="mt-0.5 block text-xs text-muted truncate">{[a.professor, extras].filter(Boolean).join(" · ") || " "}</span>
                          </span>
                          {c.pendentes > 0 && (
                            <span className="inline-flex items-center gap-1.5 text-xs text-ink tabular-nums shrink-0" title="marcas esperando virar cartão">
                              <span className="w-1.5 h-1.5 rounded-full bg-[var(--area-estudos)]" />{c.pendentes} por processar
                            </span>
                          )}
                          <span className="text-xs text-muted shrink-0 sm:min-w-[5.5rem] text-right">{c.cartoes ? plural(c.cartoes, "cartão", "cartões") : ""}</span>
                        </Link>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </Page>
  );
}
