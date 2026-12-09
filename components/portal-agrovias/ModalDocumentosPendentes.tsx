"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ACCEPT_ANEXO_RH, LIMITE_ANEXO_RH_TEXTO, validarAnexoDocumentoRh } from "@/lib/documentos-rh";
import { CATEGORIAS_DOCUMENTO_RH } from "@/lib/documentos-rh";
import { iniciaisNome } from "@/lib/auth-labels";
import { ehGrupoObra, type GrupoPendenciaDocumental, type PendenciaDocumentalItem } from "@/lib/portal-documentos-pendentes";
import { caixaFichaNoConteudo } from "@/lib/portal-agrovias-ficha";
import { IconExternal, IconFileText, IconSearch } from "@/components/ui/icons/OutlineIcons";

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
  totalGrupos?: number;
  filtros: FiltrosOpcoes;
  error?: string;
};

const BOTAO =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#DCE5F4] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#101D4A] disabled:opacity-60";
const BOTAO_ANEXAR =
  "inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#101D4A] px-2.5 text-[12px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60";

function IconUpload({ size = 14 }: { size?: number }) {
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

function IconFilter({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4 5h16l-6 7.5V19l-4 2v-8.5L4 5z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function larguraMenuLateral(): number {
  if (typeof document === "undefined") return 0;
  const menu = document.querySelector("[data-sidebar-navarro]") as HTMLElement | null;
  return menu?.getBoundingClientRect().width ?? 0;
}

function rotuloOrigemCompacta(item: PendenciaDocumentalItem): string | null {
  if (item.origem === "categoria_rh" || item.origemLabel === "Documentos de RH") return null;
  return item.origemLabel || null;
}

function metaColaborador(grupo: GrupoPendenciaDocumental): string {
  return [grupo.cargo, grupo.obraAtual, grupo.plataformaAtual].filter(Boolean).join(" · ") || "Sem obra atual";
}

export function ModalDocumentosPendentes({
  aberto,
  fichaAberta,
  recargaExterna = 0,
  onFechar,
  onAbrirFicha,
  onAtualizarIndicador,
  onDocumentoAlterado,
}: {
  aberto: boolean;
  fichaAberta: boolean;
  recargaExterna?: number;
  onFechar: () => void;
  onAbrirFicha: (colaboradorId: string) => void;
  onAtualizarIndicador: () => void;
  onDocumentoAlterado?: (colaboradorId: string, categoria?: string | null) => void;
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

  const filtrosPainel = categorias.length + obras.length + plataformas.length + (demitidos ? 1 : 0);
  const filtrosAtivos = filtrosPainel + (buscaAplicada ? 1 : 0);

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
  }, [aberto, buscaAplicada, categorias, obras, plataformas, demitidos, recargaExterna]);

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
      const grupoAntes = grupos.find((g) => g.colaboradorId === colaboradorId);
      const removeGrupo = (grupoAntes?.quantidade ?? 0) <= 1;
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
                colaboradores: Math.max(0, atual.totais.colaboradores - (removeGrupo ? 1 : 0)),
              },
              totaisGerais: {
                documentos: Math.max(0, atual.totaisGerais.documentos - 1),
                colaboradores: Math.max(0, atual.totaisGerais.colaboradores - (removeGrupo ? 1 : 0)),
              },
              totalGrupos: Math.max(0, (atual.totalGrupos ?? atual.totais.colaboradores) - (removeGrupo ? 1 : 0)),
            }
          : atual
      );
      setConfirmacao("Documento anexado.");
      window.setTimeout(() => setConfirmacao(""), 2500);
      if (onDocumentoAlterado) onDocumentoAlterado(colaboradorId, categoria);
      else onAtualizarIndicador();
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
    larguraMaxima: 1400,
  });
  const filtrado = filtrosAtivos > 0;
  const totais = payload?.totais ?? { documentos: 0, colaboradores: 0 };
  const totaisGerais = payload?.totaisGerais ?? totais;
  const totalEncontrado = payload?.totalGrupos ?? totais.colaboradores;
  const exibidos = grupos.length;
  const escopo = demitidos ? "Inclui desligados" : "Colaboradores ativos";

  return createPortal(
    <div className={`fixed inset-0 z-[80] flex items-center ${fichaAberta ? "pointer-events-none opacity-0" : ""}`}>
      <button type="button" className="absolute inset-0 bg-black/45" aria-label="Fechar documentos pendentes" onClick={onFechar} />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        className="relative mx-auto flex h-[90dvh] w-[min(1400px,calc(100vw-1.5rem))] max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-2xl border border-[#E6EAF2] bg-white shadow-xl"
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
        <header className="shrink-0 px-4 pt-4 sm:px-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#F4EBD7] text-[#8A6A1F]">
                <IconFileText size={20} />
              </span>
              <div className="min-w-0">
                <h2 id={tituloId} className="text-[20px] font-bold leading-tight text-[#101D4A]">
                  Documentos pendentes
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {filtrado ? "Resultado filtrado: " : ""}
                  {totais.documentos} {totais.documentos === 1 ? "documento pendente" : "documentos pendentes"}
                  {" · "}
                  {totais.colaboradores} {totais.colaboradores === 1 ? "colaborador" : "colaboradores"}
                  {filtrado ? ` (de ${totaisGerais.documentos})` : ""}
                </p>
              </div>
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
          <div className="mt-3 h-[3px] w-11 rounded-full bg-[#C4A15A]" aria-hidden />

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <label className="relative min-w-0 flex-1">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                <IconSearch size={16} />
              </span>
              <input
                id="modal-docs-pendentes-busca"
                className="h-10 w-full rounded-xl border border-[#DCE5F4] bg-white py-2 pl-10 pr-3 text-sm text-[#101D4A] outline-none placeholder:text-slate-400 focus:border-[#C4A15A]"
                placeholder="Buscar por nome, CPF, cargo, obra ou plataforma"
                value={busca}
                onChange={(event) => setBusca(event.target.value)}
              />
            </label>
            <button
              type="button"
              className={`${BOTAO} h-10 px-3`}
              aria-expanded={filtrosAbertos}
              onClick={() => setFiltrosAbertos((atual) => !atual)}
            >
              <IconFilter size={14} />
              Filtros{filtrosPainel ? ` (${filtrosPainel})` : ""}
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
            <div className="mt-3 grid gap-3 rounded-xl border border-[#E6EAF2] bg-[#F8FAFC] p-3 sm:grid-cols-3">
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

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pb-3">
            <p className="text-[12px] font-semibold text-[#101D4A]">{escopo}</p>
            <p className="text-[12px] text-slate-500">
              {totalEncontrado} {totalEncontrado === 1 ? "colaborador encontrado" : "colaboradores encontrados"}
            </p>
          </div>
          {confirmacao ? <p className="pb-2 text-xs font-semibold text-emerald-700">{confirmacao}</p> : null}
          <p className="sr-only">{LIMITE_ANEXO_RH_TEXTO}</p>
        </header>

        <div ref={listaRef} className="min-h-0 flex-1 overflow-y-auto border-t border-[#E6EAF2] bg-[#FAFBFD] px-4 py-4 sm:px-5">
          {estado === "carregando" && grupos.length === 0 ? (
            <p className="text-sm text-slate-500">Carregando pendências…</p>
          ) : null}
          {estado === "falha" ? (
            <div className="space-y-2">
              <p className="text-sm text-rose-700">{erro}</p>
              <button
                type="button"
                className="rounded-lg bg-[#101D4A] px-3 py-1.5 text-xs font-semibold text-white"
                onClick={() => void carregar({ pagina: 1 })}
              >
                Tentar novamente
              </button>
            </div>
          ) : null}
          {estado === "ok" && grupos.length === 0 ? (
            <p className="text-sm text-slate-500">Nenhum documento pendente neste filtro.</p>
          ) : null}

          <ul className="space-y-4 sm:space-y-5">
            {grupos.map((grupo) => (
              <li key={grupo.colaboradorId} className="overflow-hidden rounded-xl border border-[#E6EAF2] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                <div className="flex flex-wrap items-center gap-3 bg-[#EEF1F6] px-3 py-2.5 sm:flex-nowrap">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#F4EBD7] text-[12px] font-semibold text-[#8A6A1F]">
                    {iniciaisNome(grupo.nome)}
                  </span>
                  <div className="min-w-0 flex-1 basis-[min(100%,12rem)]">
                    <p className="text-[14px] font-semibold leading-snug text-[#101D4A]">{grupo.nome}</p>
                    <p className="break-words text-[12px] leading-snug text-slate-500">{metaColaborador(grupo)}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-[#F4EBD7] px-2.5 py-1 text-[11px] font-semibold text-[#8A6A1F]">
                    {grupo.quantidade} {grupo.quantidade === 1 ? "pendente" : "pendentes"}
                  </span>
                  {!ehGrupoObra(grupo.colaboradorId) ? (
                    <button type="button" className={`${BOTAO} ml-auto`} onClick={() => onAbrirFicha(grupo.colaboradorId)}>
                      Abrir ficha
                      <IconExternal size={13} />
                    </button>
                  ) : null}
                </div>

                <ul className="divide-y divide-[#E8ECF3]">
                  {grupo.itens.map((item) => {
                    const origem = rotuloOrigemCompacta(item);
                    return (
                      <li key={item.id} className="px-3">
                        <div className="grid min-h-[40px] grid-cols-1 items-center gap-2 py-1.5 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:gap-3">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="shrink-0 text-[#C4A15A]">
                              <IconFileText size={15} />
                            </span>
                            <div className="min-w-0">
                              <p className="break-words text-[13px] font-medium leading-snug text-[#101D4A]">
                                {item.titulo}
                                {origem ? (
                                  <span className="ml-1.5 text-[11px] font-normal text-slate-400">· {origem}</span>
                                ) : null}
                              </p>
                              {errosEnvio[item.id] ? (
                                <p className="mt-0.5 text-[11px] text-rose-700" role="alert">
                                  {errosEnvio[item.id]}
                                </p>
                              ) : null}
                            </div>
                          </div>
                          <p className="inline-flex items-center gap-1.5 pl-7 text-[12px] text-slate-500 sm:pl-0 sm:justify-self-end">
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#D4A017]" aria-hidden />
                            {item.situacao}
                          </p>
                          {item.anexavel && item.categoria ? (
                            <label className={`${BOTAO_ANEXAR} w-fit justify-self-start sm:justify-self-end`}>
                              <IconUpload size={13} />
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
                          ) : (
                            <span className="hidden sm:block" />
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>

          {payload?.temMais ? (
            <div className="mt-4 flex justify-center">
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

        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#E6EAF2] bg-white px-4 py-2.5 text-[12px] text-slate-500 sm:px-5">
          <p className="text-[11px] text-slate-400">{LIMITE_ANEXO_RH_TEXTO}</p>
          <p>
            Exibindo {exibidos} de {totalEncontrado}{" "}
            {totalEncontrado === 1 ? "colaborador" : "colaboradores"}
          </p>
        </footer>
      </section>
    </div>,
    document.body
  );
}
