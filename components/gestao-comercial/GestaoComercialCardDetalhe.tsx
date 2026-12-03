"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type ItemDetalheIndicador = {
  chave: string;
  cliente: string;
  numeroOrcamento: string | null;
  orcamentoId: string | null;
  info: string | null;
};

const VAZIO = "Nenhum registro no período";
const SEM_ORCAMENTO = "Sem orçamento vinculado";

export function hrefOrcamentoGestao(orcamentoId: string): string {
  return `/orcamentos?abrir=${encodeURIComponent(orcamentoId)}`;
}

function caixaPainel(ancora: DOMRect): {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
} {
  const width = Math.min(340, window.innerWidth - 16);
  let left = ancora.left;
  if (left + width > window.innerWidth - 8) {
    left = Math.max(8, window.innerWidth - 8 - width);
  }
  const abaixo = window.innerHeight - ancora.bottom - 12;
  const acima = ancora.top - 12;
  const abrirAbaixo = abaixo >= 160 || abaixo >= acima;
  const maxHeight = Math.max(120, Math.min(320, abrirAbaixo ? abaixo : acima));
  const top = abrirAbaixo
    ? ancora.bottom + 6
    : Math.max(8, ancora.top - 6 - maxHeight);
  return { left, top, width, maxHeight };
}

export function CardIndicador({
  label,
  value,
  hint,
  hintClassName,
  count = false,
  extra,
  rodape,
  itens,
  indisponivel,
  aberto,
  onHover,
  onLeave,
  onToggle,
  onFechar,
}: {
  label: string;
  value: string;
  hint?: string;
  hintClassName?: string;
  count?: boolean;
  extra?: ReactNode;
  rodape?: ReactNode;
  itens: ItemDetalheIndicador[];
  indisponivel: string | null;
  aberto: boolean;
  onHover: () => void;
  onLeave: () => void;
  onToggle: () => void;
  onFechar: () => void;
}) {
  const painelId = useId();
  const botaoRef = useRef<HTMLButtonElement>(null);
  const painelRef = useRef<HTMLDivElement>(null);
  const [caixa, setCaixa] = useState<ReturnType<typeof caixaPainel> | null>(
    null
  );

  useLayoutEffect(() => {
    if (!aberto) {
      setCaixa(null);
      return;
    }
    function posicionar() {
      const rect = botaoRef.current?.getBoundingClientRect();
      if (!rect) return;
      setCaixa(caixaPainel(rect));
    }
    posicionar();
    function aoRolar(event: Event) {
      const alvo = event.target;
      if (
        alvo instanceof Node &&
        painelRef.current?.contains(alvo)
      ) {
        return;
      }
      posicionar();
    }
    window.addEventListener("resize", posicionar);
    window.addEventListener("scroll", aoRolar, true);
    return () => {
      window.removeEventListener("resize", posicionar);
      window.removeEventListener("scroll", aoRolar, true);
    };
  }, [aberto, itens, indisponivel]);

  useEffect(() => {
    if (!aberto) return;
    function noTeclado(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onFechar();
        botaoRef.current?.focus();
      }
    }
    document.addEventListener("keydown", noTeclado);
    return () => document.removeEventListener("keydown", noTeclado);
  }, [aberto, onFechar]);

  const mensagem = indisponivel ?? (itens.length === 0 ? VAZIO : null);

  return (
    <div
      className="min-w-0"
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") onHover();
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") onLeave();
      }}
    >
      <button
        ref={botaoRef}
        type="button"
        className={`min-w-0 w-full rounded-2xl border border-[#e8edf5] bg-white text-left shadow-[0_4px_18px_rgba(15,23,42,0.04)] transition hover:border-[#c5d4ea] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1d4e89] ${
          count ? "px-3 py-2" : "px-3 py-2.5"
        }`}
        aria-expanded={aberto}
        aria-controls={painelId}
        aria-haspopup="dialog"
        onClick={onToggle}
      >
        <p className="text-xs font-semibold leading-snug text-[#64748b]">
          {label}
        </p>
        <p
          className={`mt-1 font-extrabold leading-tight tracking-tight text-navy [overflow-wrap:anywhere] ${
            count ? "text-xl" : "text-2xl"
          }`}
        >
          {value}
        </p>
        {extra}
        {hint ? (
          <p
            className={`mt-1 text-xs font-semibold leading-snug ${
              hintClassName ?? "text-[#5b6577]"
            }`}
          >
            {hint}
          </p>
        ) : null}
      </button>
      {aberto && caixa ? (
        <div
          ref={painelRef}
          id={painelId}
          role="dialog"
          aria-label={label}
          className="fixed z-40 overflow-y-auto overscroll-contain rounded-xl border border-[#e8edf5] bg-white p-2 shadow-[0_12px_32px_rgba(15,23,42,0.14)]"
          style={{
            left: caixa.left,
            top: caixa.top,
            width: caixa.width,
            maxHeight: caixa.maxHeight,
          }}
        >
          {mensagem ? (
            <p className="px-2 py-3 text-xs font-semibold leading-snug text-[#64748b]">
              {mensagem}
            </p>
          ) : (
            <ul className="space-y-1">
              {itens.map((item) => (
                <li key={item.chave} className="rounded-lg px-2 py-1.5">
                  <p className="text-xs font-semibold leading-snug text-navy">
                    {item.cliente}
                  </p>
                  {item.orcamentoId ? (
                    <a
                      className="text-xs font-bold text-[#4354e8] hover:underline"
                      href={hrefOrcamentoGestao(item.orcamentoId)}
                    >
                      {item.numeroOrcamento || "Abrir orçamento"}
                    </a>
                  ) : (
                    <p className="text-xs font-semibold leading-snug text-[#64748b]">
                      {item.numeroOrcamento
                        ? `${item.numeroOrcamento} · ${SEM_ORCAMENTO}`
                        : SEM_ORCAMENTO}
                    </p>
                  )}
                  {item.info ? (
                    <p className="text-[11px] font-medium leading-snug text-[#5b6577]">
                      {item.info}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {rodape}
        </div>
      ) : null}
    </div>
  );
}
