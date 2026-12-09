"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { IconCalendar, IconDownload, IconEye, IconFileText } from "@/components/ui/icons/OutlineIcons";

export const BOTAO_SEC =
  "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-[#DCE5F4] bg-white px-2.5 text-[12px] font-semibold text-[#101D4A] disabled:opacity-60";
export const BOTAO_PRI =
  "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-[#101D4A] px-2.5 text-[12px] font-semibold text-white disabled:opacity-60";
export const BOTAO_MENU_ITEM =
  "flex w-full items-center gap-2 px-3 py-2 text-left text-[12px] font-semibold text-[#101D4A] hover:bg-[#F5F7FB] disabled:opacity-60";
export const BOTAO_MENU_PERIGO =
  "flex w-full items-center gap-2 px-3 py-2 text-left text-[12px] font-semibold text-[#9f1239] hover:bg-[#FFF1F2] disabled:opacity-60";

export function IconUploadMini({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 16V4M12 4l-4 4M12 4l4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function IconMore({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <circle cx="5" cy="12" r="1.6" />
      <circle cx="12" cy="12" r="1.6" />
      <circle cx="19" cy="12" r="1.6" />
    </svg>
  );
}

export function IconeDocumentoSuave() {
  return (
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#F4EBD7] text-[#8A6A1F]">
      <IconFileText size={16} />
    </span>
  );
}

export function Etiqueta({
  tom,
  children,
}: {
  tom: "ambar" | "verde" | "neutro" | "azul";
  children: ReactNode;
}) {
  const classes =
    tom === "ambar"
      ? "bg-[#F8EFD6] text-[#8A6A1F]"
      : tom === "verde"
        ? "bg-[#E7F6EE] text-[#176B3A]"
        : tom === "azul"
          ? "bg-[#E8EEF8] text-[#101D4A]"
          : "bg-[#EEF1F6] text-slate-600";
  return (
    <span className={`inline-flex shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${classes}`}>
      {children}
    </span>
  );
}

export function BotaoVisualizar({
  onClick,
  disabled,
  label = "Visualizar",
}: {
  onClick: (gatilho: HTMLElement) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      className={BOTAO_PRI}
      disabled={disabled}
      onClick={(event) => onClick(event.currentTarget)}
    >
      <IconEye size={14} />
      {label}
    </button>
  );
}

export function BotaoBaixar({
  onClick,
  disabled,
  label = "Baixar",
}: {
  onClick: () => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button type="button" className={BOTAO_SEC} disabled={disabled} onClick={onClick}>
      <IconDownload size={14} />
      {label}
    </button>
  );
}

export function DataComIcone({ texto }: { texto: string }) {
  return (
    <p className="mt-0.5 inline-flex items-center gap-1.5 text-[12px] text-slate-500">
      <IconCalendar size={13} className="shrink-0 text-[#C4A15A]" />
      <span>{texto}</span>
    </p>
  );
}

export function MenuAcoes({
  disabled,
  itens,
}: {
  disabled?: boolean;
  itens: Array<{
    id: string;
    rotulo: string;
    perigo?: boolean;
    disabled?: boolean;
    onClick: () => void;
    arquivo?: boolean;
    accept?: string;
    onArquivo?: (arquivo: File) => void;
  }>;
}) {
  const [aberto, setAberto] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const botaoRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const tituloId = useId();

  useEffect(() => {
    if (!aberto) return;
    function fechar() {
      setAberto(false);
    }
    function aoTeclar(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setAberto(false);
      botaoRef.current?.focus();
    }
    function aoClique(event: MouseEvent) {
      const alvo = event.target as Node;
      if (menuRef.current?.contains(alvo) || botaoRef.current?.contains(alvo)) return;
      fechar();
    }
    window.addEventListener("keydown", aoTeclar, true);
    window.addEventListener("mousedown", aoClique);
    window.addEventListener("resize", fechar);
    window.addEventListener("scroll", fechar, true);
    return () => {
      window.removeEventListener("keydown", aoTeclar, true);
      window.removeEventListener("mousedown", aoClique);
      window.removeEventListener("resize", fechar);
      window.removeEventListener("scroll", fechar, true);
    };
  }, [aberto]);

  function abrir() {
    const rect = botaoRef.current?.getBoundingClientRect();
    if (!rect) return;
    const largura = 180;
    const left = Math.min(window.innerWidth - largura - 8, Math.max(8, rect.right - largura));
    const top = Math.min(window.innerHeight - 8, rect.bottom + 6);
    setPos({ top, left });
    setAberto(true);
  }

  return (
    <>
      <button
        ref={botaoRef}
        type="button"
        className={`${BOTAO_SEC} px-2`}
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-controls={aberto ? tituloId : undefined}
        disabled={disabled}
        onClick={() => (aberto ? setAberto(false) : abrir())}
      >
        <IconMore />
        <span className="sr-only">Mais ações</span>
      </button>
      {aberto && pos
        ? createPortal(
            <div
              ref={menuRef}
              id={tituloId}
              role="menu"
              className="fixed z-[140] min-w-[180px] overflow-hidden rounded-xl border border-[#E6EAF2] bg-white py-1 shadow-lg"
              style={{ top: pos.top, left: pos.left }}
            >
              {itens.map((item) =>
                item.arquivo && item.onArquivo ? (
                  <label
                    key={item.id}
                    role="menuitem"
                    className={`${item.perigo ? BOTAO_MENU_PERIGO : BOTAO_MENU_ITEM} cursor-pointer ${
                      item.disabled ? "pointer-events-none opacity-60" : ""
                    }`}
                  >
                    {item.rotulo}
                    <input
                      type="file"
                      accept={item.accept}
                      className="sr-only"
                      disabled={item.disabled}
                      onChange={(event) => {
                        const arquivo = event.target.files?.[0];
                        event.target.value = "";
                        setAberto(false);
                        if (arquivo) item.onArquivo?.(arquivo);
                      }}
                    />
                  </label>
                ) : (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    className={item.perigo ? BOTAO_MENU_PERIGO : BOTAO_MENU_ITEM}
                    disabled={item.disabled}
                    onClick={() => {
                      setAberto(false);
                      item.onClick();
                    }}
                  >
                    {item.rotulo}
                  </button>
                )
              )}
            </div>,
            document.body
          )
        : null}
    </>
  );
}
