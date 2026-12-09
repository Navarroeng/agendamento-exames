"use client";

import { useEffect, useState, type RefObject } from "react";
import { IconSearch } from "@/components/ui/icons/OutlineIcons";
import { estadoListaColaboradores } from "@/lib/gestao-plataformas";
import {
  FILTRO_COLABORADOR_VAZIO,
  FILTRO_SEM_OBRA_ATUAL,
  FILTRO_SEM_PLATAFORMA,
  SITUACAO_ALOCACAO_OPCOES,
  SITUACAO_COLABORADOR_OPCOES,
  TAMANHO_PAGINA_COLABORADORES,
  contarFiltrosColaboradorPortal,
  etiquetaObraPortal,
  filtrarColaboradoresPortal,
  obrasDoFiltroPortal,
  paginarColaboradoresPortal,
  textoSemObraAtual,
  type ColaboradorListaPortal,
  type FiltroColaboradorPortal,
  type OpcoesFiltroColaboradorPortal,
  type SituacaoAlocacaoPortal,
  type SituacaoColaboradorPortal,
} from "@/lib/portal-agrovias-colaboradores";

const ALTURA = "h-11 md:h-10 grid:h-[34px]";
const CONTROLE =
  `${ALTURA} rounded-xl border border-[#e8edf5] bg-white px-3 text-base text-[#0b1f4d] outline-none focus:border-[#c9972b] md:text-[13px]`;
const CAMPO = `${CONTROLE} w-full`;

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

  useEffect(() => {
    const valor = new URLSearchParams(window.location.search).get("situacao");
    if (valor === "ativo" || valor === "demitido") {
      setFiltro((atual) => ({ ...atual, situacaoColaborador: valor }));
      setAberto(true);
    }
  }, []);
  const [pagina, setPagina] = useState(1);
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

  return (
    <div className="space-y-2">
      <div className="rounded-2xl border border-[#e6eaf2] bg-white p-3 shadow-[0_4px_16px_rgba(15,23,42,0.04)]">
        <div className="flex flex-wrap items-center gap-2">
          <label
            className={`${ALTURA} flex min-w-0 flex-1 basis-64 items-center gap-2 rounded-xl border border-[#e8edf5] bg-white px-3 text-slate-400 focus-within:border-[#c9972b]`}
          >
            <IconSearch size={16} />
            <input
              className="w-full min-w-0 bg-transparent text-base text-[#0b1f4d] outline-none placeholder:text-slate-400 md:text-[13px]"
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
            <label className="col-span-full flex items-center gap-2 py-1 text-[13px] leading-4 text-[#0b1f4d]">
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

      {estado === "lista" || estado === "sem_resultado" ? (
        <p className="text-sm text-slate-600">
          {filtrados.length === 1 ? "1 colaborador encontrado" : `${filtrados.length} colaboradores encontrados`}
        </p>
      ) : null}

      <section className="overflow-hidden rounded-2xl border border-[#e8edf5] bg-white">
        <h1 className="border-b border-[#e8edf5] px-4 py-2 text-base font-bold text-[#0b1f4d]">Colaboradores</h1>
        <div ref={listaRef} className="max-h-[calc(100vh-280px)] overflow-y-auto">
          <ul className="divide-y divide-[#e8edf5]">
            {estado === "carregando" ? <li className="px-4 py-4 text-sm text-slate-500">Carregando colaboradores…</li> : null}
            {estado === "falha" ? (
              <li className="px-4 py-4 text-sm text-rose-700">Não foi possível carregar os colaboradores.</li>
            ) : null}
            {estado === "vazio" ? (
              <li className="px-4 py-4 text-sm text-slate-500">Nenhum colaborador cadastrado para a AGROVIAS.</li>
            ) : null}
            {estado === "sem_resultado" ? (
              <li className="px-4 py-4 text-sm text-slate-500">Nenhum colaborador neste filtro.</li>
            ) : null}
            {estado === "lista"
              ? visiveis.map((pessoa) => {
                  const selecionado = pessoa.id === fichaId;
                  return (
                    <li key={pessoa.id}>
                      <button
                        type="button"
                        data-ficha-colaborador={pessoa.id}
                        className={
                          selecionado
                            ? "w-full cursor-pointer border-l-4 border-[#C4A15A] bg-[#FBF6E8] px-4 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#c9972b]"
                            : "w-full cursor-pointer border-l-4 border-transparent px-4 py-2.5 text-left hover:bg-[#f8f6f1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#c9972b]"
                        }
                        onClick={() => onAbrir(pessoa.id)}
                      >
                        <span className="block break-words text-sm font-semibold leading-5 text-[#0b1f4d]">{pessoa.nome}</span>
                        <span className="mt-0.5 block break-words text-xs leading-4 text-slate-500">
                          {pessoa.cargo || "Cargo não informado"} · {pessoa.situacaoLabel}
                        </span>
                        <span className="mt-0.5 flex flex-wrap gap-1">
                          {pessoa.atuais.length === 0 ? (
                            <Etiqueta className="bg-amber-50 text-amber-800 ring-amber-200">
                              {textoSemObraAtual(pessoa.anteriores)}
                            </Etiqueta>
                          ) : (
                            pessoa.atuais.map((vinculo) => (
                              <Etiqueta key={vinculo.id} className="bg-[#f8f6f1] text-[#0b1f4d] ring-[#e6d7b0]">
                                {etiquetaObraPortal(vinculo.obra, vinculo.plataforma)}
                              </Etiqueta>
                            ))
                          )}
                          {pessoa.historicoEncontrado.map((vinculo) => (
                            <Etiqueta key={`historico-${vinculo.obraId}`} className="bg-slate-50 text-slate-600 ring-slate-200">
                              {`Histórico · ${etiquetaObraPortal(vinculo.obra, vinculo.plataforma)}`}
                            </Etiqueta>
                          ))}
                        </span>
                      </button>
                    </li>
                  );
                })
              : null}
          </ul>
        </div>
        {estado === "lista" && totalPaginas > 1 ? (
          <div className="flex items-center justify-between gap-3 border-t border-[#e8edf5] px-4 py-3 text-sm">
            <button
              type="button"
              className="font-semibold text-[#384393] disabled:text-slate-300"
              disabled={paginaAtual <= 1}
              onClick={() => {
                setPagina(paginaAtual - 1);
                if (listaRef.current) listaRef.current.scrollTop = 0;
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
                if (listaRef.current) listaRef.current.scrollTop = 0;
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

function Etiqueta({ children, className }: { children: string; className: string }) {
  return (
    <span
      className={`inline-flex max-w-full whitespace-normal break-words rounded-full px-2 py-0.5 text-xs font-medium leading-4 ring-1 ring-inset ${className}`}
    >
      {children}
    </span>
  );
}
