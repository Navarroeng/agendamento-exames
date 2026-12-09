"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  midiaDocumentoRh,
  zoomPreviaRh,
  type ResultadoUrlRh,
} from "@/lib/documentos-rh";

export type PedidoPreviaRh = {
  id: string;
  nome: string;
  categoria: string;
};

export function previaDocumentoRhAberta(): boolean {
  return typeof document !== "undefined" && document.querySelector("[data-previa-rh]") !== null;
}

export function baixarArquivoRh(url: string, nome: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  link.rel = "noopener";
  link.target = "_blank";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function PreviaDocumentoRh({
  pedido,
  solicitar,
  onFechar,
}: {
  pedido: PedidoPreviaRh | null;
  solicitar: (id: string, baixar: boolean) => Promise<ResultadoUrlRh>;
  onFechar: () => void;
}) {
  const tituloId = useId();
  const fecharRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const imagemRef = useRef<HTMLImageElement>(null);
  const ativoRef = useRef(true);
  const solicitarRef = useRef(solicitar);
  solicitarRef.current = solicitar;
  const [tentativa, setTentativa] = useState(0);
  const [fase, setFase] = useState<"carregando" | "pronta" | "erro">("carregando");
  const [src, setSrc] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [erroDownload, setErroDownload] = useState("");
  const [zoom, setZoom] = useState(1);
  const [montado, setMontado] = useState(false);

  useEffect(() => {
    ativoRef.current = true;
    setMontado(true);
    return () => {
      ativoRef.current = false;
    };
  }, []);

  useEffect(() => {
    setTentativa(0);
    setZoom(1);
    setErroDownload("");
  }, [pedido?.id]);

  useEffect(() => {
    if (!pedido) return;
    let ativo = true;
    const blobs: string[] = [];
    setFase("carregando");
    setErro("");
    setSrc(null);
    setZoom(1);
    void (async () => {
      const resultado = await solicitarRef.current(pedido.id, false);
      if (!ativo) return;
      if (resultado.url === null) {
        setFase("erro");
        setErro(resultado.erro);
        return;
      }
      try {
        const resposta = await fetch(resultado.url);
        if (!resposta.ok) throw new Error("arquivo");
        const blob = await resposta.blob();
        if (!ativo) return;
        const objeto = URL.createObjectURL(blob);
        blobs.push(objeto);
        setSrc(objeto);
      } catch {
        if (!ativo) return;
        setSrc(resultado.url);
      }
    })();
    return () => {
      ativo = false;
      for (const blob of blobs) URL.revokeObjectURL(blob);
    };
  }, [pedido, tentativa]);

  useEffect(() => {
    if (!pedido || !montado) return;
    const anterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    fecharRef.current?.focus();
    return () => {
      document.body.style.overflow = anterior;
    };
  }, [pedido, montado]);

  useEffect(() => {
    if (!src || midiaDocumentoRh(pedido?.nome || "") !== "imagem") return;
    const imagem = imagemRef.current;
    if (imagem?.complete && imagem.naturalWidth > 0) setFase("pronta");
  }, [src, pedido?.nome]);

  useEffect(() => {
    if (!pedido || !montado) return;
    function aoTeclar(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      onFechar();
    }
    function conter(event: KeyboardEvent) {
      if (event.key !== "Tab" || !dialogRef.current) return;
      const itens = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, [tabindex]:not([tabindex='-1'])")
      ).filter((item) => !item.hasAttribute("disabled"));
      if (itens.length === 0) return;
      const primeiro = itens[0];
      const ultimo = itens[itens.length - 1];
      if (event.shiftKey && document.activeElement === primeiro) {
        event.preventDefault();
        ultimo.focus();
      } else if (!event.shiftKey && document.activeElement === ultimo) {
        event.preventDefault();
        primeiro.focus();
      }
    }
    const dialogo = dialogRef.current;
    window.addEventListener("keydown", aoTeclar, true);
    dialogo?.addEventListener("keydown", conter);
    return () => {
      window.removeEventListener("keydown", aoTeclar, true);
      dialogo?.removeEventListener("keydown", conter);
    };
  }, [pedido, montado, onFechar]);

  if (!pedido || !montado) return null;
  const midia = midiaDocumentoRh(pedido.nome);

  async function baixar() {
    const atual = pedido;
    if (!atual) return;
    setErroDownload("");
    const resultado = await solicitarRef.current(atual.id, true);
    if (!ativoRef.current) return;
    if (resultado.url === null) {
      setErroDownload(resultado.erro);
      return;
    }
    baixarArquivoRh(resultado.url, atual.nome);
  }

  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-stretch justify-center bg-black/55 sm:items-center sm:p-4" data-previa-rh="">
      <button type="button" className="absolute inset-0" aria-label="Fechar prévia" onClick={onFechar} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        className="relative z-10 flex h-[100dvh] w-full min-w-0 flex-col bg-white shadow-xl sm:h-[min(92dvh,960px)] sm:max-w-5xl sm:rounded-2xl"
      >
        <header className="flex shrink-0 flex-wrap items-start justify-between gap-3 border-b border-[#E6EAF2] px-4 py-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{pedido.categoria}</p>
            <h2 id={tituloId} className="break-words text-base font-bold text-[#101D4A]">{pedido.nome}</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {src && fase !== "erro" ? (
              <button type="button" className="rounded-lg border border-[#DCE5F4] px-3 py-2 text-sm font-semibold text-[#101D4A]" onClick={() => setTentativa((valor) => valor + 1)}>
                Renovar acesso
              </button>
            ) : null}
            <button type="button" className="rounded-lg bg-[#101D4A] px-3 py-2 text-sm font-semibold text-white" onClick={() => void baixar()}>
              Baixar
            </button>
            <button
              ref={fecharRef}
              type="button"
              aria-label="Fechar prévia"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-2xl leading-none text-[#101D4A] hover:bg-[#F4F7FB]"
              onClick={onFechar}
            >
              ×
            </button>
          </div>
          {erroDownload ? <p className="w-full text-sm text-rose-700" role="alert">{erroDownload}</p> : null}
        </header>
        <div className="relative min-h-0 flex-1 overflow-auto bg-[#F4F7FB]">
          {fase === "carregando" ? (
            <p className="absolute inset-x-0 top-4 z-10 text-center text-sm text-slate-600" role="status">Carregando…</p>
          ) : null}
          {fase === "erro" ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center">
              <p className="text-sm text-rose-700" role="alert">{erro || "Não foi possível abrir o arquivo."}</p>
              <button type="button" className="rounded-lg bg-[#101D4A] px-4 py-2 text-sm font-semibold text-white" onClick={() => setTentativa((valor) => valor + 1)}>
                Tentar novamente
              </button>
            </div>
          ) : null}
          {src && fase !== "erro" && midia === "imagem" ? (
            <div className="flex h-full min-h-0 flex-col">
              <div className="flex flex-wrap gap-2 px-4 py-2">
                <button type="button" className="rounded-lg border border-[#DCE5F4] bg-white px-3 py-1 text-sm" onClick={() => setZoom((atual) => zoomPreviaRh(atual, "menos"))}>
                  Reduzir
                </button>
                <button type="button" className="rounded-lg border border-[#DCE5F4] bg-white px-3 py-1 text-sm" onClick={() => setZoom((atual) => zoomPreviaRh(atual, "mais"))}>
                  Ampliar
                </button>
                <button type="button" className="rounded-lg border border-[#DCE5F4] bg-white px-3 py-1 text-sm" onClick={() => setZoom(1)}>
                  Ajustar
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-auto p-3">
                <img
                  ref={imagemRef}
                  src={src}
                  alt={pedido.nome}
                  className="mx-auto h-full w-full object-contain"
                  style={zoom === 1 ? undefined : { width: `${zoom * 100}%`, maxWidth: "none", height: "auto" }}
                  onLoad={() => setFase("pronta")}
                  onError={() => {
                    setFase("erro");
                    setErro("Não foi possível abrir o arquivo.");
                  }}
                />
              </div>
            </div>
          ) : null}
          {src && fase !== "erro" && midia === "pdf" ? (
            <iframe
              title={pedido.nome}
              src={src}
              className="h-full w-full bg-white"
              onLoad={() => setFase("pronta")}
            />
          ) : null}
        </div>
      </div>
    </div>,
    document.body
  );
}
