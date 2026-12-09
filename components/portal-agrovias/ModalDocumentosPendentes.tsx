"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ACCEPT_ANEXO_RH, LIMITE_ANEXO_RH_TEXTO, validarAnexoDocumentoRh } from "@/lib/documentos-rh";
import { CATEGORIAS_DOCUMENTO_RH } from "@/lib/documentos-rh";
import { ehGrupoObra, type GrupoPendenciaDocumental } from "@/lib/portal-documentos-pendentes";
import { caixaFichaNoConteudo } from "@/lib/portal-agrovias-ficha";

type FiltrosOpcoes = {
  obras: { id: string; nome: string; plataformaId: string | null }[];
  plataformas: { id: string; nome: string }[];
};

type Payload = {
  totais: { documentos: number; colaboradores: number };
  totaisGerais: { documentos: number; colaboradores: number };
  grupos: GrupoPendenciaDocumental[];
  temMais: boolean;
  pagina: number;
  filtros: FiltrosOpcoes;
  error?: string;
};

const BOTAO =
  "rounded-lg border border-[#DCE5F4] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#101D4A] disabled:opacity-60";
const BOTAO_PRIMARIO =
  "rounded-lg bg-[#4945FF] px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-60";

function larguraMenuLateral(): number {
  if (typeof document === "undefined") return 0;
  const menu = document.querySelector("[data-sidebar-navarro]") as HTMLElement | null;
  return menu?.getBoundingClientRect().width ?? 0;
}

export function ModalDocumentosPendentes({
  aberto,
  fichaAberta,
  onFechar,
  onAbrirFicha,
  onAtualizarIndicador,
}: {
  aberto: boolean;
  fichaAberta: boolean;
  onFechar: () => void;
  onAbrirFicha: (colaboradorId: string) => void;
  onAtualizarIndicador: () => void;
}) {
  const tituloId = useId();
  const [montado, setMontado] = useState(false);
  const [busca, setBusca] = useState("");
  const [buscaAplicada, setBuscaAplicada] = useState("");
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [categorias, setCategorias] = useState<string[]>([]);
  const [obras, setObras] = useState<string[]>([]);
  const [plataformas, setPlataformas] = useState<string[]>([]);
  const [demitidos, setDemitidos] = useState(false);
  const [pagina, setPagina] = useState(1);
  const [estado, setEstado] = useState<"carregando" | "ok" | "falha">("carregando");
  const [erro, setErro] = useState("");
  const [payload, setPayload] = useState<Payload | null>(null);
  const [grupos, setGrupos] = useState<GrupoPendenciaDocumental[]>([]);
  const [enviando, setEnviando] = useState<string | null>(null);
  const [errosEnvio, setErrosEnvio] = useState<Record<string, string>>({});
  const [confirmacao, setConfirmacao] = useState("");
  const listaRef = useRef<HTMLDivElement>(null);
  const rolagemRef = useRef(0);
  const pedido = useRef(0);
  const focoAntes = useRef<HTMLElement | null>(null);

  const filtrosAtivos =
    categorias.length + obras.length + plataformas.length + (demitidos ? 1 : 0) + (buscaAplicada ? 1 : 0);

  useEffect(() => {
    setMontado(true);
  }, []);

  useEffect(() => {
    if (!aberto) return;
    focoAntes.current = document.activeElement as HTMLElement | null;
    const t = window.setTimeout(() => {
      document.getElementById("modal-docs-pendentes-busca")?.focus();
    }, 0);
    return () => window.clearTimeout(t);
  }, [aberto]);

  useEffect(() => {
    if (!aberto || fichaAberta) return;
    function aoTeclar(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      onFechar();
    }
    window.addEventListener("keydown", aoTeclar, true);
    return () => window.removeEventListener("keydown", aoTeclar, true);
  }, [aberto, fichaAberta, onFechar]);

  async function carregar(params?: { pagina?: number; acumular?: boolean }) {
    const id = ++pedido.current;
    setEstado("carregando");
    setErro("");
    const paginaAlvo = params?.pagina ?? 1;
    const query = new URLSearchParams();
    if (buscaAplicada) query.set("busca", buscaAplicada);
    for (const item of categorias) query.append("categoria", item);
    for (const item of obras) query.append("obra", item);
    for (const item of plataformas) query.append("plataforma", item);
    if (demitidos) query.set("demitidos", "1");
    query.set("pagina", String(paginaAlvo));
    query.set("porPagina", "20");
    try {
      const resposta = await fetch(`/api/portal-agrovias/documentos-pendentes?${query}`, {
        cache: "no-store",
      });
      const json = (await resposta.json()) as Payload;
      if (id !== pedido.current) return;
      if (!resposta.ok) {
        setEstado("falha");
        setErro(json.error || "Não foi possível carregar os documentos pendentes.");
        setPayload(null);
        return;
      }
      setPayload(json);
      setPagina(json.pagina);
      setGrupos((atual) => (params?.acumular ? [...atual, ...json.grupos] : json.grupos));
      setEstado("ok");
    } catch (falha: unknown) {
      if (id !== pedido.current) return;
      setEstado("falha");
      setErro(falha instanceof Error ? falha.message : "Não foi possível carregar os documentos pendentes.");
      setPayload(null);
    }
  }

  useEffect(() => {
    if (!aberto) return;
    void carregar({ pagina: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, buscaAplicada, categorias, obras, plataformas, demitidos]);

  useLayoutEffect(() => {
    if (!listaRef.current || rolagemRef.current <= 0) return;
    listaRef.current.scrollTop = rolagemRef.current;
    rolagemRef.current = 0;
  }, [grupos, confirmacao]);

  async function anexar(itemId: string, colaboradorId: string, categoria: string, arquivo: File) {
    const erroLocal = validarAnexoDocumentoRh({
      nome: arquivo.name,
      tipo: arquivo.type,
      tamanho: arquivo.size,
    });
    if (erroLocal) {
      setErrosEnvio((atual) => ({ ...atual, [itemId]: erroLocal }));
      return;
    }
    rolagemRef.current = listaRef.current?.scrollTop ?? 0;
    setEnviando(itemId);
    setErrosEnvio((atual) => {
      const proximo = { ...atual };
      delete proximo[itemId];
      return proximo;
    });
    const dados = new FormData();
    dados.set("colaboradorId", colaboradorId);
    dados.set("arquivo", arquivo);
    dados.set("categoria", categoria);
    try {
      const resposta = await fetch("/api/portal-agrovias/documento", { method: "POST", body: dados });
      const json = (await resposta.json().catch(() => ({}))) as { error?: string };
      if (!resposta.ok) {
        setErrosEnvio((atual) => ({
          ...atual,
          [itemId]: json.error || "Não foi possível enviar o arquivo.",
        }));
        return;
      }
      setGrupos((atual) =>
        atual
          .map((grupo) => {
            if (grupo.colaboradorId !== colaboradorId) return grupo;
            const itens = grupo.itens.filter((item) => item.id !== itemId);
            return { ...grupo, itens, quantidade: itens.length };
          })
          .filter((grupo) => grupo.quantidade > 0)
      );
      setPayload((atual) =>
        atual
          ? {
              ...atual,
              totais: {
                documentos: Math.max(0, atual.totais.documentos - 1),
                colaboradores: Math.max(
                  0,
                  atual.totais.colaboradores -
                    (grupos.find((g) => g.colaboradorId === colaboradorId)?.quantidade === 1 ? 1 : 0)
                ),
              },
              totaisGerais: {
                documentos: Math.max(0, atual.totaisGerais.documentos - 1),
                colaboradores: Math.max(0, atual.totaisGerais.colaboradores),
              },
            }
          : atual
      );
      setConfirmacao("Documento anexado.");
      window.setTimeout(() => setConfirmacao(""), 2500);
      onAtualizarIndicador();
    } catch (falha: unknown) {
      setErrosEnvio((atual) => ({
        ...atual,
        [itemId]: falha instanceof Error ? falha.message : "Não foi possível enviar o arquivo.",
      }));
    } finally {
      setEnviando(null);
    }
  }

  if (!montado || !aberto) return null;

  const caixa = caixaFichaNoConteudo({
    larguraJanela: typeof window !== "undefined" ? window.innerWidth : 1400,
    larguraMenu: larguraMenuLateral(),
  });
  const filtrado = filtrosAtivos > 0;
  const totais = payload?.totais ?? { documentos: 0, colaboradores: 0 };

  return createPortal(
    <div className={`fixed inset-0 z-[80] flex items-center ${fichaAberta ? "pointer-events-none opacity-0" : ""}`}>
      <button type="button" className="absolute inset-0 bg-black/45" aria-label="Fechar documentos pendentes" onClick={onFechar} />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        className="relative mx-auto flex h-[90dvh] w-[min(1400px,calc(100vw-1.5rem))] max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-2xl border border-[#E6EAF2] bg-white shadow-xl sidebar:ml-[max(0.75rem,var(--sidebar-offset,0px))]"
        style={
          caixa
            ? {
                marginLeft: caixa.esquerda,
                width: Math.min(1400, caixa.largura),
                maxWidth: caixa.largura,
              }
            : undefined
        }
      >
        <header className="shrink-0 border-b border-[#E6EAF2] px-4 py-3 sm:px-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id={tituloId} className="text-lg font-bold text-[#101D4A]">
                Documentos pendentes
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {filtrado ? "Resultado filtrado: " : ""}
                {totais.documentos} {totais.documentos === 1 ? "documento faltante" : "documentos faltantes"}
                {" · "}
                {totais.colaboradores} {totais.colaboradores === 1 ? "colaborador afetado" : "colaboradores afetados"}
              </p>
            </div>
            <button
              type="button"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-2xl text-[#101D4A] hover:bg-[#f8f6f1]"
              aria-label="Fechar"
              onClick={onFechar}
            >
              ×
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              id="modal-docs-pendentes-busca"
              className="h-10 min-w-0 flex-1 rounded-xl border border-[#DCE5F4] px-3 text-sm text-[#101D4A] outline-none focus:border-[#4945FF]"
              placeholder="Buscar por nome, CPF, cargo, obra ou plataforma"
              value={busca}
              onChange={(event) => setBusca(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") setBuscaAplicada(busca.trim());
              }}
            />
            <button type="button" className={BOTAO} onClick={() => setBuscaAplicada(busca.trim())}>
              Buscar
            </button>
            <button
              type="button"
              className={BOTAO}
              aria-expanded={filtrosAbertos}
              onClick={() => setFiltrosAbertos((atual) => !atual)}
            >
              Filtros{filtrosAtivos ? ` (${filtrosAtivos})` : ""}
            </button>
            {filtrosAtivos ? (
              <button
                type="button"
                className={BOTAO}
                onClick={() => {
                  setBusca("");
                  setBuscaAplicada("");
                  setCategorias([]);
                  setObras([]);
                  setPlataformas([]);
                  setDemitidos(false);
                }}
              >
                Limpar filtros
              </button>
            ) : null}
          </div>
          {filtrosAbertos ? (
            <div className="mt-3 grid gap-3 rounded-xl border border-[#E6EAF2] bg-[#FCFCFE] p-3 sm:grid-cols-3">
              <label className="block text-xs font-semibold text-[#101D4A]">
                Categoria
                <select
                  multiple
                  className="mt-1 h-24 w-full rounded-lg border border-[#DCE5F4] bg-white px-2 text-sm"
                  value={categorias}
                  onChange={(event) =>
                    setCategorias(Array.from(event.target.selectedOptions).map((option) => option.value))
                  }
                >
                  {CATEGORIAS_DOCUMENTO_RH.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.nome}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold text-[#101D4A]">
                Obra
                <select
                  multiple
                  className="mt-1 h-24 w-full rounded-lg border border-[#DCE5F4] bg-white px-2 text-sm"
                  value={obras}
                  onChange={(event) =>
                    setObras(Array.from(event.target.selectedOptions).map((option) => option.value))
                  }
                >
                  {(payload?.filtros.obras ?? []).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.nome}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold text-[#101D4A]">
                Plataforma
                <select
                  multiple
                  className="mt-1 h-24 w-full rounded-lg border border-[#DCE5F4] bg-white px-2 text-sm"
                  value={plataformas}
                  onChange={(event) =>
                    setPlataformas(Array.from(event.target.selectedOptions).map((option) => option.value))
                  }
                >
                  {(payload?.filtros.plataformas ?? []).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.nome}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2 text-sm text-[#101D4A] sm:col-span-3">
                <input
                  type="checkbox"
                  checked={demitidos}
                  onChange={(event) => setDemitidos(event.target.checked)}
                />
                Incluir desligados
              </label>
            </div>
          ) : null}
          <p className="mt-2 text-xs text-slate-500">{LIMITE_ANEXO_RH_TEXTO}</p>
          {confirmacao ? <p className="mt-1 text-xs font-semibold text-emerald-700">{confirmacao}</p> : null}
        </header>

        <div ref={listaRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-3 sm:px-5">
          {estado === "carregando" && grupos.length === 0 ? (
            <p className="text-sm text-slate-500">Carregando pendências…</p>
          ) : null}
          {estado === "falha" ? (
            <div className="space-y-2">
              <p className="text-sm text-rose-700">{erro}</p>
              <button type="button" className={BOTAO_PRIMARIO} onClick={() => void carregar({ pagina: 1 })}>
                Tentar novamente
              </button>
            </div>
          ) : null}
          {estado === "ok" && grupos.length === 0 ? (
            <p className="text-sm text-slate-500">Nenhum documento pendente neste filtro.</p>
          ) : null}
          <ul className="space-y-3">
            {grupos.map((grupo) => (
              <li key={grupo.colaboradorId} className="rounded-xl border border-[#E6EAF2]">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E6EAF2] bg-[#FCFCFE] px-3 py-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#101D4A]">{grupo.nome}</p>
                    <p className="text-xs text-slate-500">
                      {[grupo.cargo, grupo.obraAtual, grupo.plataformaAtual].filter(Boolean).join(" · ") || "Sem obra atual"}
                    </p>
                    <p className="text-xs font-semibold text-[#8A6A1F]">
                      {grupo.quantidade} {grupo.quantidade === 1 ? "documento pendente" : "documentos pendentes"}
                    </p>
                  </div>
                  {!ehGrupoObra(grupo.colaboradorId) ? (
                    <button type="button" className={BOTAO} onClick={() => onAbrirFicha(grupo.colaboradorId)}>
                      Abrir ficha
                    </button>
                  ) : null}
                </div>
                <ul className="divide-y divide-[#E6EAF2]">
                  {grupo.itens.map((item) => (
                    <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#101D4A]">{item.titulo}</p>
                        <p className="text-xs text-slate-500">
                          {item.situacao}
                          {item.origemLabel ? ` · ${item.origemLabel}` : ""}
                        </p>
                        {errosEnvio[item.id] ? (
                          <p className="text-xs text-rose-700" role="alert">
                            {errosEnvio[item.id]}
                          </p>
                        ) : null}
                      </div>
                      {item.anexavel && item.categoria ? (
                        <label className={`${BOTAO_PRIMARIO} cursor-pointer`}>
                          {enviando === item.id ? "Enviando…" : "Anexar"}
                          <input
                            type="file"
                            accept={ACCEPT_ANEXO_RH}
                            className="sr-only"
                            disabled={enviando !== null}
                            onChange={(event) => {
                              const arquivo = event.target.files?.[0];
                              event.target.value = "";
                              if (!arquivo || !item.categoria) return;
                              void anexar(item.id, grupo.colaboradorId, item.categoria, arquivo);
                            }}
                          />
                        </label>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
          {payload?.temMais ? (
            <div className="mt-3 flex justify-center">
              <button
                type="button"
                className={BOTAO}
                disabled={estado === "carregando"}
                onClick={() => void carregar({ pagina: pagina + 1, acumular: true })}
              >
                {estado === "carregando" ? "Carregando…" : "Carregar mais"}
              </button>
            </div>
          ) : null}
        </div>
      </section>
    </div>,
    document.body
  );
}
