/** Um campo de formulário: o rótulo em cinza em cima, o controle e, embaixo, uma dica opcional. */
export function Campo({ rotulo, dica, children }: { rotulo: string; dica?: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="label">{rotulo}</span>
      <div className="mt-1">{children}</div>
      {dica && <span className="block text-xs text-faint mt-1">{dica}</span>}
    </label>
  );
}
