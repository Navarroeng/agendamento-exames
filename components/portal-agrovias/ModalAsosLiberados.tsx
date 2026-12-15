"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IconDownload, IconEye, IconFileText, IconSearch } from "@/components/ui/icons/OutlineIcons";
import {
  PERIODOS_LIBERACAO_ASO,
  type PeriodoLiberacaoAso,
} from "@/lib/portal-asos-liberados";

type Item = {
  id: string;
  colaborador: string;
  tipoExame: string;
  liberadoEmLabel: string;
  nomeDownload: string;
};

type Payload = {
  totalGeral: number;
  totalFiltrado: number;
  pagina: number;
  temMais: boolean;
  itens: Item[];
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

async function abrirUrlAso(id: string, baixar: boolean, nomeDownload: string) {
  const resposta = await fetch(
    `/api/portal-agrovias/aso?id=${encodeURIComponent(id)}`,
    { cache: "no-store" }
  );
  const json = (await resposta.json()) as { url?: string; error?: string };
  if (!resposta.ok || !json.url) {
    throw new Error(json.error || "Não foi possível abrir o ASO.");
  }
  if (!baixar) {
    window.open(json.url, "_blank", "noopener");
    return;
  }
  const arquivo = await fetch(json.url);
  const blob = await arquivo.blob();
  const objeto = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objeto;
  link.download = nomeDownload || "ASO.pdf";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objeto);
}

export function ModalAsosLiberados({
  aberto,
  onFechar,
}: {
  aberto: boolean;
  onFechar: () => void;
}) {
  const tituloId = useId();
  const [montado, setMontado] = useState(false);
  const [busca, setBusca] = useState("");
  const [buscaAplicada, setBuscaAplicada] = useState("");
  const [periodo, setPeriodo] = useState<PeriodoLiberacaoAso>("todas");
  const [pagina, setPagina] = useState(1);
  const [estado, setEstado] = useState<"carregando" | "ok" | "falha">("carregando");
  const [erro, setErro] = useState("");
  const [payload, setPayload] = useState<Payload | null>(null);
  const [itens, setItens] = useState<Item[]>([]);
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
      document.getElementById("modal-asos-liberados-busca")?.focus();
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
    query.set("periodo", periodo);
    query.set("pagina", String(paginaAlvo));
    query.set("porPagina", "20");
    try {
      const resposta = await fetch(`/api/portal-agrovias/asos-liberados?${query}`, {
        cache: "no-store",
      });
      const json = (await resposta.json()) as Payload;
      if (id !== pedido.current) return;
      if (!resposta.ok) {
        setEstado("falha");
        setErro(json.error || "Não foi possível carregar os ASOs liberados.");
        setPayload(null);
        return;
      }
      setPayload(json);
      setPagina(json.pagina);
      setItens((atual) => (params?.acumular ? [...atual, ...json.itens] : json.itens));
      setEstado("ok");
    } catch (falha: unknown) {
      if (id !== pedido.current) return;
      setEstado("falha");
      setErro(
        falha instanceof Error
          ? falha.message
          : "Não foi possível carregar os ASOs liberados."
      );
      setPayload(null);
    }
  }

  useEffect(() => {
    if (!aberto) return;
    void carregar({ pagina: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, buscaAplicada, periodo]);

  async function acionar(item: Item, baixar: boolean) {
    setAcao(`${item.id}:${baixar ? "baixar" : "ver"}`);
    setErro("");
    try {
      await abrirUrlAso(item.id, baixar, item.nomeDownload);
    } catch (falha: unknown) {
      setErro(
        falha instanceof Error ? falha.message : "Não foi possível abrir o ASO."
      );
    } finally {
      setAcao(null);
    }
  }

  if (!montado || !aberto) return null;

  const totalGeral = payload?.totalGeral ?? 0;
  const totalFiltrado = payload?.totalFiltrado ?? 0;
  const deslocamento = larguraMenuLateral();

  return createPortal(
    <div className="fixed inset-0 z-[80]" role="presentation">
      <button
        type="button"
        className="absolute inset-0 bg-[#0B1F4D]/45"
        aria-label="Fechar ASOs liberados"
        onClick={onFechar}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        className="absolute inset-y-0 right-0 flex w-full justify-center overflow-y-auto p-3 sm:p-6"
        style={{ left: deslocamento || undefined }}
      >
        <div className="my-auto flex w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#E6EAF2] bg-white shadow-[0_24px_64px_rgba(15,23,42,0.22)]">
          <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E6EAF2] px-4 py-3 sm:px-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <IconFileText size={20} className="text-[#C4A15A]" />
                <h2 id={tituloId} className="text-lg font-bold text-[#101D4A]">
                  ASOs liberados
                </h2>
                {estado === "ok" ? (
                  <span className="rounded-full bg-[#F3EBD8] px-2.5 py-0.5 text-xs font-semibold text-[#8A6B2E]">
                    {totalGeral === 1
                      ? "1 documento disponível"
                      : `${totalGeral} documentos disponíveis`}
                  </span>
                ) : null}
              </div>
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

          <div className="grid gap-2 border-b border-[#E6EAF2] px-4 py-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] sm:px-5">
            <label className="relative block min-w-0">
              <span className="sr-only">Buscar colaborador</span>
              <IconSearch
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                id="modal-asos-liberados-busca"
                className="h-10 w-full rounded-xl border border-[#E6EAF2] bg-white pl-9 pr-3 text-sm text-[#101D4A] outline-none focus:border-[#C4A15A]"
                placeholder="Buscar colaborador"
                value={busca}
                onChange={(event) => setBusca(event.target.value)}
              />
            </label>
            <label className="block min-w-0">
              <span className="mb-1 block text-xs font-medium text-slate-500">
                Período de liberação
              </span>
              <select
                className="h-10 w-full rounded-xl border border-[#E6EAF2] bg-white px-3 text-sm text-[#101D4A] outline-none focus:border-[#C4A15A]"
                value={periodo}
                onChange={(event) =>
                  setPeriodo(event.target.value as PeriodoLiberacaoAso)
                }
                aria-label="Período de liberação"
              >
                {PERIODOS_LIBERACAO_ASO.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="min-h-[12rem] flex-1 overflow-x-auto px-2 py-2 sm:px-4">
            {estado === "carregando" && itens.length === 0 ? (
              <p className="px-2 py-6 text-sm text-slate-500">Carregando ASOs…</p>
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
                Nenhum ASO disponível para consulta.
              </p>
            ) : null}
            {itens.length > 0 ? (
              <table className="min-w-full text-left text-sm">
                <thead className="text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-2 py-2 font-medium">Colaborador</th>
                    <th className="px-2 py-2 font-medium">Exame</th>
                    <th className="px-2 py-2 font-medium">Liberado em</th>
                    <th className="px-2 py-2 font-medium">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6EAF2]">
                  {itens.map((item) => (
                    <tr key={item.id}>
                      <td className="px-2 py-2.5 font-medium text-[#101D4A]">
                        {item.colaborador}
                      </td>
                      <td className="px-2 py-2.5 text-slate-600">{item.tipoExame}</td>
                      <td className="px-2 py-2.5 text-slate-600">
                        {item.liberadoEmLabel}
                      </td>
                      <td className="px-2 py-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            className={BOTAO}
                            disabled={acao !== null}
                            onClick={() => void acionar(item, false)}
                          >
                            <IconEye size={14} />
                            Visualizar
                          </button>
                          <button
                            type="button"
                            className={BOTAO_OURO}
                            disabled={acao !== null}
                            onClick={() => void acionar(item, true)}
                          >
                            <IconDownload size={14} />
                            Baixar
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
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
