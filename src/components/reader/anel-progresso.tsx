/** Quanto do livro/aula já foi lido: um anel fino na cor da área e a porcentagem ao lado. */
export function AnelProgresso({ valor, className = "", title }: { valor: number; className?: string; title?: string }) {
  const r = 6.5;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, valor));
  return (
    <span className={`leitor-anel ${className}`} title={title}>
      <svg width="17" height="17" viewBox="0 0 17 17" aria-hidden>
        <circle cx="8.5" cy="8.5" r={r} />
        <circle cx="8.5" cy="8.5" r={r} strokeDasharray={c} strokeDashoffset={c * (1 - p)} />
      </svg>
      {Math.round(p * 100)}%
    </span>
  );
}
