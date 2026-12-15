"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IconDownload, IconEye, IconFileText, IconSearch } from "@/components/ui/icons/OutlineIcons";
import {
  AVISO_CONFERENCIA_DOCUMENTAL,
  VAZIO_NAO_CONFERIDOS,
  rotuloInvalidacao,
  type AbaDocsClienteRecebidos,
  type DocsClienteRecebidoLinha,
} from "@/lib/gestao-docs-cliente-recebidos";

type Payload = {
  totalPendente: number;
  totalFiltrado: number;
  pagina: number;
  temMais: boolean;
  itens: DocsClienteRecebidoLinha[];
  error?: string;
};

const BOTAO =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#C4A15A] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#101D4A] transition hover:bg-[#F8F4EA] disabled:opacity-60";
const BOTAO_OURO =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#C4A15A] bg-[#C4A15A] px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#B8893D] disabled:opacity-60";

function larguraMenuLateral(): number {
  if (typeof document === "undefined") return 0;
  const menu = document.querySelector("[data-sidebar-navarro]") as HTMLElement | null;
  return menu?.getBoundingClientRect().width ?? 0;
}

export function ModalDocsClienteRecebidos({
  aberto,
  onFechar,
  onContagem,
}: {
  aberto: boolean;
  onFechar: () => void;
  onContagem?: (total: number) => void;
}) {
  const tituloId = useId();
  const [montado, setMontado] = useState(false);
  const [busca, setBusca] = useState("");
  const [buscaAplicada, setBuscaAplicada] = useState("");
  const [aba, setAba] = useState<AbaDocsClienteRecebidos>("nao_conferidos");
  const [pagina, setPagina] = useState(1);
  const [estado, setEstado] = useState<"carregando" | "ok" | "falha">("carregando");
  const [erro, setErro] = useState("");
  const [payload, setPayload] = useState<Payload | null>(null);
  const [itens, setItens] = useState<DocsClienteRecebidoLinha[]>([]);
  const [acao, setAcao] = useState<string | null>(null);
  const pedido = useRef(0);
  const focoAntes = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setMontado(true);
  }, []);

  useEffect(() => {
    if (!aberto) return;
    focoAntes.current = document.activeElement as HTMLElement | null;
    const t = window.setTimeout(() => {
      document.getElementById("modal-docs-cliente-busca")?.focus();
    }, 0);
    return () => {
      window.clearTimeout(t);
      focoAntes.current?.focus?.();
    };
  }, [aberto]);

  useEffect(() => {
    if (!aberto) return;
    function aoTeclar(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      onFechar();
    }
    window.addEventListener("keydown", aoTeclar, true);
    return () => window.removeEventListener("keydown", aoTeclar, true);
  }, [aberto, onFechar]);

  useEffect(() => {
    if (!aberto) return;
    const timer = window.setTimeout(() => {
      setBuscaAplicada(busca.trim());
    }, 320);
    return () => window.clearTimeout(timer);
  }, [aberto, busca]);

  async function carregar(params?: { pagina?: number; acumular?: boolean }) {
    const id = ++pedido.current;
    setEstado("carregando");
    setErro("");
    const paginaAlvo = params?.pagina ?? 1;
    const query = new URLSearchParams();
    if (buscaAplicada) query.set("busca", buscaAplicada);
    query.set("aba", aba);
    query.set("pagina", String(paginaAlvo));
    query.set("porPagina", "20");
    try {
      const resposta = await fetch(
        `/api/gestao-plataformas/docs-cliente-recebidos?${query}`,
        { cache: "no-store" }
      );
      const json = (await resposta.json()) as Payload;
      if (id !== pedido.current) return;
      if (!resposta.ok) {
        setEstado("falha");
        setErro(json.error || "Não foi possível carregar os documentos recebidos.");
        setPayload(null);
        return;
      }
      setPayload(json);
      setPagina(json.pagina);
      setItens((atual) => (params?.acumular ? [...atual, ...json.itens] : json.itens));
      onContagem?.(json.totalPendente);
      setEstado("ok");
    } catch (falha: unknown) {
      if (id !== pedido.current) return;
      setEstado("falha");
      setErro(
        falha instanceof Error
          ? falha.message
          : "Não foi possível carregar os documentos recebidos."
      );
      setPayload(null);
    }
  }

  useEffect(() => {
    if (!aberto) return;
    void carregar({ pagina: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, buscaAplicada, aba]);

  async function visualizar(item: DocsClienteRecebidoLinha) {
    setAcao(`${item.id}:ver`);
    setErro("");
    try {
      const resposta = await fetch(
        `/api/gestao-plataformas/docs-cliente-recebidos/url?id=${encodeURIComponent(item.id)}`,
        { cache: "no-store" }
      );
      const json = (await resposta.json()) as { url?: string; error?: string };
      if (!resposta.ok || !json.url) {
        throw new Error(json.error || "Arquivo indisponível para esta versão do documento.");
      }
      window.open(json.url, "_blank", "noopener");
    } catch (falha: unknown) {
      setErro(
        falha instanceof Error
          ? falha.message
          : "Arquivo indisponível para esta versão do documento."
      );
    } finally {
      setAcao(null);
    }
  }

  async function conferir(item: DocsClienteRecebidoLinha) {
    if (acao) return;
    setAcao(`${item.id}:conferir`);
    setErro("");
    try {
      const resposta = await fetch("/api/gestao-plataformas/docs-cliente-recebidos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "conferir", id: item.id }),
      });
      const json = (await resposta.json()) as {
        ok?: boolean;
        totalPendente?: number;
        item?: DocsClienteRecebidoLinha;
        error?: string;
      };
      if (!resposta.ok || !json.item) {
        throw new Error(json.error || "Não foi possível marcar como conferido.");
      }
      if (typeof json.totalPendente === "number") onContagem?.(json.totalPendente);
      if (aba === "nao_conferidos") {
        setItens((atual) => atual.filter((linha) => linha.id !== item.id));
        setPayload((atual) =>
          atual
            ? {
                ...atual,
                totalPendente: json.totalPendente ?? Math.max(0, atual.totalPendente - 1),
                totalFiltrado: Math.max(0, atual.totalFiltrado - 1),
              }
            : atual
        );
      } else {
        setItens((atual) =>
          atual.map((linha) => (linha.id === item.id ? json.item! : linha))
        );
      }
    } catch (falha: unknown) {
      setErro(
        falha instanceof Error ? falha.message : "Não foi possível marcar como conferido."
      );
    } finally {
      setAcao(null);
    }
  }

  if (!montado || !aberto) return null;

  const totalPendente = payload?.totalPendente ?? 0;
  const totalFiltrado = payload?.totalFiltrado ?? 0;
  const deslocamento = larguraMenuLateral();

  return createPortal(
    <div className="fixed inset-0 z-[80]" role="presentation">
      <button
        type="button"
        className="absolute inset-0 bg-[#0B1F4D]/45"
        aria-label="Fechar documentos recebidos"
        onClick={onFechar}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        className="absolute inset-y-0 right-0 flex w-full justify-center overflow-y-auto p-3 sm:p-6"
        style={{ left: deslocamento || undefined }}
      >
        <div className="my-auto flex w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#E6EAF2] bg-white shadow-[0_24px_64px_rgba(15,23,42,0.22)]">
          <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E6EAF2] px-4 py-3 sm:px-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <IconDownload size={20} className="text-amber-700/80" />
                <h2 id={tituloId} className="text-lg font-bold text-[#101D4A]">
                  Documentos recebidos do cliente
                </h2>
                {estado === "ok" ? (
                  <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                    {totalPendente === 1
                      ? "1 pendente de conferência"
                      : `${totalPendente} pendentes de conferência`}
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-sm text-slate-500">
                Arquivos enviados pelo Portal AgroVias
              </p>
            </div>
            <button
              type="button"
              className="rounded-lg border border-[#E6EAF2] px-2.5 py-1.5 text-sm font-semibold text-[#101D4A] hover:bg-[#F8F7F4]"
              aria-label="Fechar"
              onClick={onFechar}
            >
              ✕
            </button>
          </header>

          <div className="border-b border-[#E6EAF2] px-4 py-3 sm:px-5">
            <label className="relative block min-w-0">
              <span className="sr-only">Buscar colaborador ou documento</span>
              <IconSearch
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                id="modal-docs-cliente-busca"
                className="h-10 w-full rounded-xl border border-[#E6EAF2] bg-white pl-9 pr-3 text-sm text-[#101D4A] outline-none focus:border-[#C4A15A]"
                placeholder="Buscar colaborador ou documento"
                value={busca}
                onChange={(event) => setBusca(event.target.value)}
              />
            </label>
            <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="Situação">
              {(
                [
                  { id: "nao_conferidos", label: "Não conferidos" },
                  { id: "conferidos", label: "Conferidos" },
                ] as const
              ).map((item) => {
                const ativo = aba === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={ativo}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      ativo
                        ? "bg-amber-100 text-amber-950"
                        : "border border-[#E6EAF2] text-[#101D4A] hover:bg-[#F8F7F4]"
                    }`}
                    onClick={() => setAba(item.id)}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-xs text-slate-500">{AVISO_CONFERENCIA_DOCUMENTAL}</p>
          </div>

          <div className="min-h-[12rem] flex-1 overflow-x-auto px-2 py-2 sm:px-4">
            {estado === "carregando" && itens.length === 0 ? (
              <p className="px-2 py-6 text-sm text-slate-500">Carregando documentos…</p>
            ) : null}
            {estado === "falha" ? (
              <div className="space-y-2 px-2 py-6">
                <p className="text-sm text-rose-700">{erro}</p>
                <button
                  type="button"
                  className="text-sm font-semibold text-[#C4A15A] underline-offset-2 hover:underline"
                  onClick={() => void carregar({ pagina: 1 })}
                >
                  Tentar novamente
                </button>
              </div>
            ) : null}
            {estado === "ok" && itens.length === 0 ? (
              <p className="px-2 py-6 text-sm text-slate-500">
                {aba === "nao_conferidos"
                  ? VAZIO_NAO_CONFERIDOS
                  : "Nenhum documento conferido neste filtro."}
              </p>
            ) : null}
            {itens.length > 0 ? (
              <table className="min-w-full text-left text-sm">
                <thead className="text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-2 py-2 font-medium">Colaborador</th>
                    <th className="px-2 py-2 font-medium">Documento</th>
                    <th className="px-2 py-2 font-medium">Recebido em</th>
                    <th className="px-2 py-2 font-medium">Enviado por</th>
                    <th className="px-2 py-2 font-medium">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6EAF2]">
                  {itens.map((item) => {
                    const invalidacao = rotuloInvalidacao(item.invalidadoMotivo);
                    return (
                      <tr key={item.id}>
                        <td className="px-2 py-2.5 font-medium text-[#101D4A]">
                          {item.colaborador}
                        </td>
                        <td className="px-2 py-2.5 text-slate-600">
                          <span className="block">{item.documento}</span>
                          {invalidacao ? (
                            <span className="mt-0.5 block text-[11px] text-amber-800">
                              {invalidacao}
                            </span>
                          ) : null}
                          {item.situacao === "conferido" && item.conferidoEmLabel ? (
                            <span className="mt-0.5 block text-[11px] text-slate-400">
                              Conferido em {item.conferidoEmLabel}
                              {item.conferidoPor ? ` · ${item.conferidoPor}` : ""}
                            </span>
                          ) : null}
                        </td>
                        <td className="px-2 py-2.5 text-slate-600">{item.recebidoEmLabel}</td>
                        <td className="px-2 py-2.5 text-slate-600">{item.enviadoPor}</td>
                        <td className="px-2 py-2.5">
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              className={BOTAO}
                              disabled={acao !== null || !item.arquivoDisponivel}
                              onClick={() => void visualizar(item)}
                            >
                              <IconEye size={14} />
                              Visualizar
                            </button>
                            {item.situacao === "pendente" ? (
                              <button
                                type="button"
                                className={BOTAO_OURO}
                                disabled={acao !== null || !item.acionavel}
                                onClick={() => void conferir(item)}
                              >
                                <IconFileText size={14} />
                                Marcar como conferido
                              </button>
                            ) : null}
                          </div>
                          {!item.arquivoDisponivel ? (
                            <p className="mt-1 text-[11px] text-rose-700">
                              Arquivo indisponível nesta versão.
                            </p>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : null}
            {erro && estado === "ok" ? (
              <p className="px-2 py-2 text-sm text-rose-700">{erro}</p>
            ) : null}
            {payload?.temMais ? (
              <div className="px-2 py-3">
                <button
                  type="button"
                  className="text-sm font-semibold text-[#C4A15A] underline-offset-2 hover:underline"
                  disabled={estado === "carregando"}
                  onClick={() => void carregar({ pagina: pagina + 1, acumular: true })}
                >
                  {estado === "carregando" ? "Carregando…" : "Carregar mais"}
                </button>
              </div>
            ) : null}
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E6EAF2] px-4 py-3 sm:px-5">
            <p className="text-sm text-slate-500">
              {estado === "ok"
                ? `Exibindo ${itens.length} de ${totalFiltrado} documento${
                    totalFiltrado === 1 ? "" : "s"
                  }.`
                : null}
            </p>
            <button
              type="button"
              className="rounded-full border border-[#E6EAF2] px-4 py-2 text-sm font-semibold text-[#101D4A] hover:bg-[#F8F7F4]"
              onClick={onFechar}
            >
              Fechar
            </button>
          </footer>
        </div>
      </div>
    </div>,
    document.body
  );
}
