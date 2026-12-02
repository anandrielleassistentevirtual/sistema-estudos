"use client";
/**
 * O cartão do Fichário, na proporção de uma ficha 4x6 (3:2): título na primeira linha, acima da linha vermelha;
 * número no canto, como o Greene numera os dele; o corpo escrito sobre as pautas; a fonte no rodapé.
 * O espaço é de propósito pequeno: cabe uma ideia. Quando enche, o cartão avisa e oferece continuar no próximo (1a).
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Note } from "@/lib/types";
import type { Letra } from "@/lib/fichario";

export function Cartao({ cartao, letra, fonte, onPatch, onRenomear, textoRef, onEncheu, focarTitulo }: {
  cartao: Note;
  letra: Letra;
  /** a linha do rodapé (livro e página) */
  fonte?: React.ReactNode;
  onPatch: (p: Partial<Pick<Note, "title" | "content" | "quote" | "numero">>) => void;
  /** ao sair do título, se ele mudou (para as ligações dos outros cartões acompanharem) */
  onRenomear?: (antigo: string, novo: string) => void;
  textoRef?: React.RefObject<HTMLTextAreaElement | null>;
  /** avisa quando o texto passa do tamanho do cartão (e quando volta a caber) */
  onEncheu?: (cheio: boolean) => void;
  focarTitulo?: boolean;
}) {
  const corpo = useRef<HTMLDivElement>(null);
  const titulo = useRef<HTMLTextAreaElement>(null);
  const citacao = useRef<HTMLTextAreaElement>(null);
  const tituloAoEntrar = useRef(cartao.title);
  const [numero, setNumero] = useState(cartao.numero ?? "");
  useEffect(() => setNumero(cartao.numero ?? ""), [cartao.numero]);

  // cartão novo, ainda em branco: começa pelo título
  useEffect(() => { if (focarTitulo) titulo.current?.focus(); }, [cartao.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // a citação acabou de ser posta (vem com um espaço só): o cursor já vai para ela
  const citacaoNova = cartao.quote === " ";
  useEffect(() => { if (citacaoNova) citacao.current?.select(); }, [citacaoNova]);

  // encheu? (o texto passou da última pauta do cartão)
  useLayoutEffect(() => {
    const el = corpo.current;
    if (!el || !onEncheu) return;
    onEncheu(el.scrollHeight > el.clientHeight + 2);
  }, [cartao.content, cartao.quote, letra, onEncheu]);

  return (
    <div className="cartao" data-tinta={cartao.tinta ?? "grafite"} data-letra={letra}>
      <div className="cartao-topo">
        <textarea ref={titulo} rows={1} className="cartao-titulo" value={cartao.title} spellCheck lang="pt-BR"
          placeholder="A ideia numa frase"
          aria-label="Título do cartão"
          onFocus={() => { tituloAoEntrar.current = cartao.title; }}
          onBlur={() => { if (tituloAoEntrar.current !== cartao.title) onRenomear?.(tituloAoEntrar.current, cartao.title); }}
          onChange={(e) => onPatch({ title: e.target.value.replace(/\n/g, " ") })}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); textoRef?.current?.focus(); } }} />
        <input className="cartao-numero" value={numero} aria-label="Número do cartão" title="Número na caixa (1, 1a, 1b…)"
          onChange={(e) => setNumero(e.target.value.replace(/[^0-9a-zA-Z]/g, "").toLowerCase())}
          onBlur={() => { if (numero && numero !== cartao.numero) onPatch({ numero }); else setNumero(cartao.numero ?? ""); }}
          onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
      </div>
      <div ref={corpo} className="cartao-corpo" onClick={(e) => { if (e.target === e.currentTarget) textoRef?.current?.focus(); }}>
        {cartao.quote ? (
          <textarea ref={citacao} className="cartao-citacao" placeholder="O trecho exato do livro" value={cartao.quote} aria-label="Citação" spellCheck={false}
            onChange={(e) => onPatch({ quote: e.target.value })} />
        ) : null}
        <textarea ref={textoRef} className="cartao-texto" value={cartao.content} spellCheck lang="pt-BR"
          aria-label="Texto do cartão"
          placeholder={"Com as suas palavras: o que você entendeu, por que importa.\nEscreva para você daqui a cinco anos, sem o livro na mão."}
          onChange={(e) => onPatch({ content: e.target.value })} />
      </div>
      {fonte && <div className="cartao-rodape">{fonte}</div>}
    </div>
  );
}

/** O cartão em miniatura (a caixa vista de cima): só leitura, um clique abre. */
export function CartaoMini({ cartao, letra, onClick, ativo }: { cartao: Note; letra: Letra; onClick?: () => void; ativo?: boolean }) {
  return (
    <button type="button" onClick={onClick} className="cartao cartao-mini text-left" data-tinta={cartao.tinta ?? "grafite"} data-letra={letra}
      data-ativo={ativo ? "1" : undefined}>
      <span className="cartao-topo">
        <span className="cartao-titulo truncate">{cartao.title || <span className="opacity-40">sem título</span>}</span>
        <span className="cartao-numero">{cartao.numero}</span>
      </span>
      <span className="cartao-corpo">
        {cartao.quote && <span className="cartao-citacao">“{cartao.quote}”</span>}
        <span className="cartao-texto">{cartao.content}</span>
      </span>
    </button>
  );
}
