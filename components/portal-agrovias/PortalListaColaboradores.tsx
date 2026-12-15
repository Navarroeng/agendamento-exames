"use client";

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type RefObject,
} from "react";
import { IconSearch } from "@/components/ui/icons/OutlineIcons";
import { iniciaisNome } from "@/lib/auth-labels";
import { estadoListaColaboradores } from "@/lib/gestao-plataformas";
import {
  FILTRO_COLABORADOR_VAZIO,
  FILTRO_SEM_OBRA_ATUAL,
  FILTRO_SEM_PLATAFORMA,
  SITUACAO_ALOCACAO_OPCOES,
  SITUACAO_COLABORADOR_OPCOES,
  TAMANHO_PAGINA_COLABORADORES,
  contarFiltrosColaboradorPortal,
  exibirSituacaoColaboradorPortal,
  filtrarColaboradoresPortal,
  obrasDoFiltroPortal,
  paginarColaboradoresPortal,
  resumoObrasAtuaisPortal,
  rotuloSemObraAtualPortal,
  textoHistoricoObrasPortal,
  type ColaboradorFiltradoPortal,
  type ColaboradorListaPortal,
  type FiltroColaboradorPortal,
  type OpcoesFiltroColaboradorPortal,
  type SituacaoAlocacaoPortal,
  type SituacaoColaboradorPortal,
  type VinculoColaboradorPortal,
} from "@/lib/portal-agrovias-colaboradores";

const ALTURA = "h-11 md:h-10 grid:h-[34px]";
const CONTROLE =
  `${ALTURA} rounded-xl border border-[#e8edf5] bg-white px-3 text-base text-[#101D4A] outline-none focus:border-[#c9972b] md:text-[13px]`;
const CAMPO = `${CONTROLE} w-full`;

type ResumoLinha = {
  documentacao: "liberado" | "pendente" | null;
  fotoUrl: string | null;
};

type EstadoResumo = "idle" | "carregando" | "ok" | "erro";

export function PortalListaColaboradores({
  carregando,
  colaboradores,
  opcoes,
  fichaId,
  listaRef,
  onAbrir,
}: {
  carregando: boolean;
  colaboradores: ColaboradorListaPortal[] | null;
  opcoes: OpcoesFiltroColaboradorPortal | null;
  fichaId: string | null;
  listaRef: RefObject<HTMLDivElement>;
  onAbrir: (id: string) => void;
}) {
  const [filtro, setFiltro] = useState<FiltroColaboradorPortal>(FILTRO_COLABORADOR_VAZIO);
  const [aberto, setAberto] = useState(false);
  const [pagina, setPagina] = useState(1);
  const [resumoPorId, setResumoPorId] = useState<Record<string, ResumoLinha>>({});
  const [estadoResumo, setEstadoResumo] = useState<EstadoResumo>("idle");
  const pedidoResumo = useRef(0);
  const cacheResumo = useRef<Record<string, ResumoLinha>>({});
  const fichaAnterior = useRef<string | null>(null);

  useEffect(() => {
    const valor = new URLSearchParams(window.location.search).get("situacao");
    if (valor === "ativo" || valor === "demitido") {
      setFiltro((atual) => ({ ...atual, situacaoColaborador: valor }));
      setAberto(true);
    }
  }, []);

  useEffect(() => {
    const anterior = fichaAnterior.current;
    if (anterior && !fichaId) {
      delete cacheResumo.current[anterior];
      setResumoPorId((atual) => {
        if (!(anterior in atual)) return atual;
        const proximo = { ...atual };
        delete proximo[anterior];
        return proximo;
      });
    }
    fichaAnterior.current = fichaId;
  }, [fichaId]);

  const falha = !carregando && colaboradores === null;
  const cadastro = colaboradores ?? [];
  const filtrados = filtrarColaboradoresPortal(cadastro, filtro);
  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / TAMANHO_PAGINA_COLABORADORES));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const visiveis = paginarColaboradoresPortal(filtrados, paginaAtual, TAMANHO_PAGINA_COLABORADORES);
  const quantidade = contarFiltrosColaboradorPortal(filtro);
  const estado = estadoListaColaboradores({
    carregando,
    falha,
    totalCadastro: cadastro.length,
    totalFiltrado: filtrados.length,
  });
  const obras = obrasDoFiltroPortal(opcoes?.obras ?? [], filtro.plataformaId);
  const mostrarSituacao = exibirSituacaoColaboradorPortal(filtro.situacaoColaborador);
  const idsVisiveis = visiveis.map((pessoa) => pessoa.id).join(",");

  useEffect(() => {
    if (estado !== "lista" || !idsVisiveis) {
      setEstadoResumo("idle");
      return;
    }
    const ids = idsVisiveis.split(",").filter(Boolean);
    const faltando = ids.filter((id) => !cacheResumo.current[id]);
    if (faltando.length === 0) {
      setResumoPorId((atual) => {
        const proximo = { ...atual };
        for (const id of ids) {
          const item = cacheResumo.current[id];
          if (item) proximo[id] = item;
        }
        return proximo;
      });
      setEstadoResumo("ok");
      return;
    }

    const pedido = ++pedidoResumo.current;
    setEstadoResumo("carregando");
    const params = new URLSearchParams();
    for (const id of faltando) params.append("id", id);

    void fetch(`/api/portal-agrovias/colaboradores-resumo?${params.toString()}`, {
      cache: "no-store",
    })
      .then(async (resposta) => {
        const json = (await resposta.json()) as {
          itens?: Array<ResumoLinha & { id: string }>;
          error?: string;
        };
        if (!resposta.ok) throw new Error(json.error || "Falha no resumo");
        if (pedido !== pedidoResumo.current) return;
        const itens = Array.isArray(json.itens) ? json.itens : [];
        for (const item of itens) {
          cacheResumo.current[item.id] = {
            documentacao: item.documentacao,
            fotoUrl: item.fotoUrl,
          };
        }
        for (const id of faltando) {
          if (!cacheResumo.current[id]) {
            cacheResumo.current[id] = { documentacao: null, fotoUrl: null };
          }
        }
        setResumoPorId({ ...cacheResumo.current });
        setEstadoResumo("ok");
      })
      .catch(() => {
        if (pedido !== pedidoResumo.current) return;
        for (const id of faltando) {
          if (!cacheResumo.current[id]) {
            cacheResumo.current[id] = { documentacao: null, fotoUrl: null };
          }
        }
        setResumoPorId({ ...cacheResumo.current });
        setEstadoResumo("erro");
      });
  }, [estado, idsVisiveis]);

  function alterar(parcial: Partial<FiltroColaboradorPortal>) {
    setPagina(1);
    setFiltro((atual) => {
      const proximo = { ...atual, ...parcial };
      if (
        proximo.obraId &&
        proximo.obraId !== FILTRO_SEM_OBRA_ATUAL &&
        !obrasDoFiltroPortal(opcoes?.obras ?? [], proximo.plataformaId).some((obra) => obra.id === proximo.obraId)
      ) {
        proximo.obraId = "";
      }
      return proximo;
    });
  }

  function abrirLinha(id: string) {
    onAbrir(id);
  }

  function teclaLinha(event: KeyboardEvent<HTMLElement>, id: string) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      abrirLinha(id);
    }
  }

  const tituloContagem =
    estado === "lista" || estado === "sem_resultado"
      ? filtrados.length === 1
        ? "1 resultado"
        : `${filtrados.length} resultados`
      : null;

  return (
    <div className="space-y-3">
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="text-xl font-bold tracking-tight text-[#101D4A]">Colaboradores</h1>
        {tituloContagem ? <p className="text-sm text-slate-500">{tituloContagem}</p> : null}
      </header>

      <div className="rounded-2xl border border-[#e6eaf2] bg-white p-3 shadow-[0_4px_16px_rgba(15,23,42,0.04)]">
        <div className="flex flex-wrap items-center gap-2">
          <label
            className={`${ALTURA} flex min-w-0 flex-1 basis-64 items-center gap-2 rounded-xl border border-[#e8edf5] bg-white px-3 text-slate-400 focus-within:border-[#c9972b]`}
          >
            <IconSearch size={16} />
            <input
              className="w-full min-w-0 bg-transparent text-base text-[#101D4A] outline-none placeholder:text-slate-400 md:text-[13px]"
              placeholder="Buscar por nome, CPF, cargo, obra ou plataforma"
              aria-label="Buscar por nome, CPF, cargo, obra ou plataforma"
              value={filtro.busca}
              onChange={(event) => alterar({ busca: event.target.value })}
            />
          </label>
          <button
            type="button"
            className={`${CONTROLE} shrink-0 font-semibold`}
            aria-expanded={aberto}
            onClick={() => setAberto((atual) => !atual)}
          >
            Filtros{quantidade > 0 ? ` · ${quantidade}` : ""}
          </button>
          {quantidade > 0 ? (
            <button
              type="button"
              className="shrink-0 text-xs font-semibold text-[#384393] underline"
              onClick={() => {
                setPagina(1);
                setFiltro(FILTRO_COLABORADOR_VAZIO);
              }}
            >
              Limpar filtros
            </button>
          ) : null}
        </div>
        {aberto ? (
          <div className="mt-2 grid grid-cols-1 gap-2 border-t border-[#e8edf5] pt-2 md:grid-cols-2 grid:grid-cols-4">
            <select
              className={CAMPO}
              aria-label="Plataforma"
              value={filtro.plataformaId}
              onChange={(event) => alterar({ plataformaId: event.target.value })}
            >
              <option value="">Todas as plataformas</option>
              <option value={FILTRO_SEM_PLATAFORMA}>Sem plataforma</option>
              {(opcoes?.plataformas ?? []).map((plataforma) => (
                <option key={plataforma.id} value={plataforma.id}>
                  {plataforma.nome}
                </option>
              ))}
            </select>
            <select
              className={CAMPO}
              aria-label="Obra"
              value={filtro.obraId}
              onChange={(event) => alterar({ obraId: event.target.value })}
            >
              <option value="">Todas as obras</option>
              <option value={FILTRO_SEM_OBRA_ATUAL}>Sem obra atual</option>
              {obras.map((obra) => (
                <option key={obra.id} value={obra.id}>
                  {obra.nome}
                </option>
              ))}
            </select>
            <select
              className={CAMPO}
              aria-label="Situação do colaborador"
              value={filtro.situacaoColaborador}
              onChange={(event) =>
                alterar({ situacaoColaborador: event.target.value as "" | SituacaoColaboradorPortal })
              }
            >
              <option value="">Situação do colaborador</option>
              {SITUACAO_COLABORADOR_OPCOES.map((opcao) => (
                <option key={opcao.id} value={opcao.id}>
                  {opcao.label}
                </option>
              ))}
            </select>
            <select
              className={CAMPO}
              aria-label="Situação da alocação"
              value={filtro.situacaoAlocacao}
              onChange={(event) => alterar({ situacaoAlocacao: event.target.value as SituacaoAlocacaoPortal })}
            >
              <option value="">Situação da alocação</option>
              {SITUACAO_ALOCACAO_OPCOES.map((opcao) => (
                <option key={opcao.id} value={opcao.id}>
                  {opcao.label}
                </option>
              ))}
            </select>
            <label className="col-span-full flex items-center gap-2 py-1 text-[13px] leading-4 text-[#101D4A]">
              <input
                type="checkbox"
                checked={filtro.incluirHistorico}
                onChange={(event) => alterar({ incluirHistorico: event.target.checked })}
              />
              Incluir histórico
            </label>
          </div>
        ) : null}
      </div>

      <section
        ref={listaRef}
        className="overflow-hidden rounded-2xl border border-[#e6eaf2] bg-white shadow-[0_4px_16px_rgba(15,23,42,0.04)]"
      >
        {estado === "carregando" ? (
          <p className="px-4 py-6 text-sm text-slate-500">Carregando colaboradores…</p>
        ) : null}
        {estado === "falha" ? (
          <p className="px-4 py-6 text-sm text-rose-700">Não foi possível carregar os colaboradores.</p>
        ) : null}
        {estado === "vazio" ? (
          <p className="px-4 py-6 text-sm text-slate-500">Nenhum colaborador cadastrado para a AGROVIAS.</p>
        ) : null}
        {estado === "sem_resultado" ? (
          <p className="px-4 py-6 text-sm text-slate-500">Nenhum colaborador neste filtro.</p>
        ) : null}

        {estado === "lista" ? (
          <>
            <div className="hidden md:block">
              <table className="w-full table-fixed border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#e6eaf2] bg-[#F4F7FB] text-[11px] font-semibold uppercase tracking-[0.04em] text-slate-500">
                    <th className="w-[32%] px-4 py-3">Colaborador</th>
                    <th className="w-[18%] px-3 py-3">Cargo</th>
                    <th className="w-[28%] px-3 py-3">Obra atual</th>
                    <th className="w-[12%] px-3 py-3">Documentação</th>
                    <th className="w-[10%] px-3 py-3 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {visiveis.map((pessoa) => (
                    <LinhaDesktop
                      key={pessoa.id}
                      pessoa={pessoa}
                      selecionado={pessoa.id === fichaId}
                      mostrarSituacao={mostrarSituacao}
                      resumo={resumoPorId[pessoa.id]}
                      resumoPendente={estadoResumo === "carregando" && !resumoPorId[pessoa.id]}
                      onAbrir={abrirLinha}
                      onTecla={teclaLinha}
                    />
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-[#eef2f7] md:hidden">
              {visiveis.map((pessoa) => (
                <li key={pessoa.id}>
                  <CardMobile
                    pessoa={pessoa}
                    selecionado={pessoa.id === fichaId}
                    mostrarSituacao={mostrarSituacao}
                    resumo={resumoPorId[pessoa.id]}
                    resumoPendente={estadoResumo === "carregando" && !resumoPorId[pessoa.id]}
                    onAbrir={abrirLinha}
                    onTecla={teclaLinha}
                  />
                </li>
              ))}
            </ul>
          </>
        ) : null}

        {estado === "lista" && totalPaginas > 1 ? (
          <div className="flex items-center justify-between gap-3 border-t border-[#e6eaf2] px-4 py-3 text-sm">
            <button
              type="button"
              className="font-semibold text-[#384393] disabled:text-slate-300"
              disabled={paginaAtual <= 1}
              onClick={() => {
                setPagina(paginaAtual - 1);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            >
              Anterior
            </button>
            <span className="text-slate-500">
              Página {paginaAtual} de {totalPaginas}
            </span>
            <button
              type="button"
              className="font-semibold text-[#384393] disabled:text-slate-300"
              disabled={paginaAtual >= totalPaginas}
              onClick={() => {
                setPagina(paginaAtual + 1);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            >
              Próxima
            </button>
          </div>
        ) : null}
      </section>
    </div>
  );
}

function LinhaDesktop({
  pessoa,
  selecionado,
  mostrarSituacao,
  resumo,
  resumoPendente,
  onAbrir,
  onTecla,
}: {
  pessoa: ColaboradorFiltradoPortal;
  selecionado: boolean;
  mostrarSituacao: boolean;
  resumo?: ResumoLinha;
  resumoPendente: boolean;
  onAbrir: (id: string) => void;
  onTecla: (event: KeyboardEvent<HTMLElement>, id: string) => void;
}) {
  return (
    <tr
      data-ficha-colaborador={pessoa.id}
      tabIndex={0}
      className={
        selecionado
          ? "cursor-pointer border-b border-[#eef2f7] bg-[#FBF6E8] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#c9972b]"
          : "cursor-pointer border-b border-[#eef2f7] outline-none transition-colors hover:bg-[#F8FAFD] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#c9972b]"
      }
      onClick={() => onAbrir(pessoa.id)}
      onKeyDown={(event) => onTecla(event, pessoa.id)}
    >
      <td className="px-4 py-3 align-middle">
        <div className="flex min-h-[40px] items-start gap-3">
          <AvatarLista nome={pessoa.nome} fotoUrl={resumo?.fotoUrl ?? null} />
          <div className="min-w-0">
            <p className="break-words text-sm font-semibold leading-5 text-[#101D4A]">{pessoa.nome}</p>
            {mostrarSituacao ? (
              <p className="mt-0.5 text-[11px] leading-4 text-slate-500">{pessoa.situacaoLabel}</p>
            ) : null}
          </div>
        </div>
      </td>
      <td className="px-3 py-3 align-middle">
        <p className="break-words text-sm leading-5 text-slate-600">{pessoa.cargo || "Cargo não informado"}</p>
      </td>
      <td className="px-3 py-3 align-middle">
        <CelulaObra pessoa={pessoa} />
      </td>
      <td className="px-3 py-3 align-middle">
        <SeloDocumentacao valor={resumo?.documentacao} pendente={resumoPendente} />
      </td>
      <td className="px-3 py-3 align-middle text-right">
        <button
          type="button"
          className="text-sm font-semibold text-[#384393] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c9972b]"
          onClick={(event) => {
            event.stopPropagation();
            onAbrir(pessoa.id);
          }}
        >
          Ver ficha →
        </button>
      </td>
    </tr>
  );
}

function CardMobile({
  pessoa,
  selecionado,
  mostrarSituacao,
  resumo,
  resumoPendente,
  onAbrir,
  onTecla,
}: {
  pessoa: ColaboradorFiltradoPortal;
  selecionado: boolean;
  mostrarSituacao: boolean;
  resumo?: ResumoLinha;
  resumoPendente: boolean;
  onAbrir: (id: string) => void;
  onTecla: (event: KeyboardEvent<HTMLElement>, id: string) => void;
}) {
  return (
    <div
      data-ficha-colaborador={pessoa.id}
      role="button"
      tabIndex={0}
      className={
        selecionado
          ? "cursor-pointer bg-[#FBF6E8] px-4 py-3.5 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#c9972b]"
          : "cursor-pointer px-4 py-3.5 outline-none hover:bg-[#F8FAFD] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#c9972b]"
      }
      onClick={() => onAbrir(pessoa.id)}
      onKeyDown={(event) => onTecla(event, pessoa.id)}
    >
      <div className="flex items-start gap-3">
        <AvatarLista nome={pessoa.nome} fotoUrl={resumo?.fotoUrl ?? null} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="break-words text-sm font-semibold leading-5 text-[#101D4A]">{pessoa.nome}</p>
              <p className="mt-0.5 break-words text-sm leading-5 text-slate-600">
                {pessoa.cargo || "Cargo não informado"}
              </p>
              {mostrarSituacao ? (
                <p className="mt-0.5 text-[11px] leading-4 text-slate-500">{pessoa.situacaoLabel}</p>
              ) : null}
            </div>
            <SeloDocumentacao valor={resumo?.documentacao} pendente={resumoPendente} />
          </div>
          <div className="mt-2">
            <CelulaObra pessoa={pessoa} />
          </div>
          <button
            type="button"
            className="mt-2 text-sm font-semibold text-[#384393] hover:underline"
            onClick={(event) => {
              event.stopPropagation();
              onAbrir(pessoa.id);
            }}
          >
            Ver ficha →
          </button>
        </div>
      </div>
    </div>
  );
}

function CelulaObra({ pessoa }: { pessoa: ColaboradorFiltradoPortal }) {
  const [aberto, setAberto] = useState(false);
  const resumo = resumoObrasAtuaisPortal(pessoa.atuais);
  const historico = textoHistoricoObrasPortal(pessoa.anteriores);

  if (!resumo.principal) {
    return (
      <div className="min-w-0">
        <p className="text-sm font-medium leading-5 text-[#101D4A]">{rotuloSemObraAtualPortal()}</p>
        {historico ? <p className="mt-0.5 text-xs leading-4 text-slate-500">{historico}</p> : null}
      </div>
    );
  }

  return (
    <div className="min-w-0">
      <ObraPrincipal vinculo={resumo.principal} />
      {resumo.extrasLabel ? (
        <div className="mt-1">
          <button
            type="button"
            className="text-xs font-semibold text-[#384393] hover:underline"
            aria-expanded={aberto}
            onClick={(event: MouseEvent<HTMLButtonElement>) => {
              event.stopPropagation();
              setAberto((atual) => !atual);
            }}
          >
            {resumo.extrasLabel}
          </button>
          {aberto ? (
            <ul className="mt-1 space-y-1">
              {resumo.extras.map((vinculo) => (
                <li key={vinculo.id}>
                  <ObraPrincipal vinculo={vinculo} />
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function ObraPrincipal({ vinculo }: { vinculo: VinculoColaboradorPortal }) {
  return (
    <div className="min-w-0">
      <p className="break-words text-sm font-medium leading-5 text-[#101D4A]">{vinculo.obra}</p>
      {vinculo.plataforma ? (
        <p className="mt-0.5 break-words text-xs leading-4 text-slate-500">{vinculo.plataforma}</p>
      ) : null}
    </div>
  );
}

function SeloDocumentacao({
  valor,
  pendente,
}: {
  valor: "liberado" | "pendente" | null | undefined;
  pendente: boolean;
}) {
  if (pendente || valor === undefined) {
    return <span className="text-xs text-slate-400">…</span>;
  }
  if (valor === null) {
    return <span className="text-xs text-slate-400">—</span>;
  }
  if (valor === "liberado") {
    return (
      <span className="inline-flex rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-100">
        Liberado
      </span>
    );
  }
  return (
    <span className="inline-flex rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-100">
      Pendente
    </span>
  );
}

function AvatarLista({ nome, fotoUrl }: { nome: string; fotoUrl: string | null }) {
  const [urlComFalha, setUrlComFalha] = useState<string | null>(null);
  const exibir = Boolean(fotoUrl) && urlComFalha !== fotoUrl;

  return (
    <span className="relative inline-flex h-10 w-10 shrink-0 overflow-hidden rounded-full bg-[#E7EEFF] text-[11px] font-semibold text-[#101D4A]">
      {exibir && fotoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={fotoUrl}
          src={fotoUrl}
          alt=""
          className="h-full w-full object-cover object-center"
          onError={() => setUrlComFalha(fotoUrl)}
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center">{iniciaisNome(nome)}</span>
      )}
    </span>
  );
}
