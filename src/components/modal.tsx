"use client";
import { useEffect } from "react";
import { X } from "lucide-react";

/** Janela por cima da tela: fecha no X, no Esc e clicando fora. `largo` para formulários com mais colunas. */
export function Modal({ title, onClose, children, largo }: { title: string; onClose: () => void; children: React.ReactNode; largo?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="modal fixed inset-0 z-[62] grid place-items-center p-4" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className={`card w-full ${largo ? "max-w-2xl" : "max-w-md"} max-h-[90vh] overflow-y-auto p-5 space-y-3`}>
        <div className="flex justify-between items-center gap-3">
          <h2 className="modal-title">{title}</h2>
          <button type="button" className="p-1 -m-1 rounded-md text-muted hover:text-ink hover:bg-sel" onClick={onClose} aria-label="Fechar"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
