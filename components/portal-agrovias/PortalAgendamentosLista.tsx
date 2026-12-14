"use client";

import { useEffect, useMemo, useState } from "react";
import { IconCalendar, IconClock, IconMapPin, IconSearch } from "@/components/ui/icons/OutlineIcons";
import { Modal } from "@/components/ui/Modal";
import {
  agruparAgendamentosListaPorData,
  filtrarAgendamentosListaPortal,
  horarioExibicaoAgendamento,
  localExibicaoAgendamento,
  periodoPadraoAgendamentosPortal,
  TIPOS_EXAME_OCUPACIONAL_PORTAL,
  type AbaAgendamentosPortal,
  type AgendamentoListaPortal,
  type FiltroAgendamentosPortal,
} from "@/lib/portal-agrovias-agendamentos-lista";
import { partesDataCalendarioIso, rotuloCabecalhoGrupoExame } from "@/lib/portal-agrovias-visao";

const MESES_CURTOS = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"] as const;

const INPUT =
  "h-10 w-full rounded-xl border border-[#E6EAF2] bg-white px-3 text-sm text-[#101D4A] outline-none focus:border-[#C4A15A]";

type DetalheAgendamento = {
  id: string;
  colaborador: string;
  colaboradorId: string | null;
  dataIso: string | null;
  dataLabel: string | null;
  horarioLabel: string | null;
  ordemChegada?: boolean;
  tipoExame: string;
  endereco: string | null;
  enderecoLinhas: { linha1: string | null; linha2: string | null };
  mapaUrl: string | null;
  localErro?: boolean;
  exames: { id: string; nome: string }[];
  preparos: { nome: string; preparo: string }[];
};

function quantidade(total: number, um: string, varios: string): string {
  return `${total} ${total === 1 ? um : varios}`;
}

export function PortalAgendamentosLista({
  carregando,
  erro,
  linhas,
  hoje,
  onTentarNovamente,
  onAbrirColaborador,
}: {
  carregando: boolean;
  erro: string;
  linhas: AgendamentoListaPortal[] | null;
  hoje: string;
  onTentarNovamente: () => void;
  onAbrirColaborador: (id: string) => void;
}) {
  const [aba, setAba] = useState<AbaAgendamentosPortal>("proximos");
  const [filtro, setFiltro] = useState<FiltroAgendamentosPortal>(() => ({
    ...periodoPadraoAgendamentosPortal("proximos", hoje),
    colaboradorId: "",
    buscaColaborador: "",
    tipoExame: "",
  }));
  const [rascunho, setRascunho] = useState(filtro);
  const [diasVisiveis, setDiasVisiveis] = useState(0);
  const [detalheId, setDetalheId] = useState<string | null>(null);
  const [detalhe, setDetalhe] = useState<DetalheAgendamento | null>(null);
  const [detalheEstado, setDetalheEstado] = useState<"idle" | "carregando" | "ok" | "falha">("idle");
  const [detalheErro, setDetalheErro] = useState("");

  useEffect(() => {
    const padrao = periodoPadraoAgendamentosPortal(aba, hoje);
    const proximo = {
      ...padrao,
      colaboradorId: "",
      buscaColaborador: "",
      tipoExame: "",
    };
    setFiltro(proximo);
    setRascunho(proximo);
    setDiasVisiveis(0);
  }, [aba, hoje]);

  const filtradas = useMemo(() => {
    if (!linhas) return [];
    return filtrarAgendamentosListaPortal({ linhas, aba, hoje, filtro });
  }, [linhas, aba, hoje, filtro]);

  const grupos = useMemo(() => agruparAgendamentosListaPorData(filtradas, aba), [filtradas, aba]);
  const diasMostrados = diasVisiveis > 0 ? diasVisiveis : 5;
  const pagina = useMemo(() => {
    const visiveis = grupos.slice(0, diasMostrados);
    return {
      grupos: visiveis,
      temMais: visiveis.length < grupos.length,
      totalItens: visiveis.reduce((n, g) => n + g.itens.length, 0),
    };
  }, [grupos, diasMostrados]);

  useEffect(() => {
    if (!detalheId) {
      setDetalhe(null);
      setDetalheEstado("idle");
      setDetalheErro("");
      return;
    }
    let ativo = true;
    setDetalheEstado("carregando");
    setDetalheErro("");
    void fetch(`/api/portal-agrovias/agendamento?id=${encodeURIComponent(detalheId)}`, { cache: "no-store" })
      .then(async (resposta) => {
        const json = (await resposta.json()) as { detalhe?: DetalheAgendamento; error?: string };
        if (!ativo) return;
        if (!resposta.ok || !json.detalhe) throw new Error(json.error || "Não foi possível abrir o agendamento.");
        setDetalhe(json.detalhe);
        setDetalheEstado("ok");
      })
      .catch((falha: unknown) => {
        if (!ativo) return;
        setDetalheEstado("falha");
        setDetalheErro(falha instanceof Error ? falha.message : "Não foi possível abrir o agendamento.");
      });
    return () => {
      ativo = false;
    };
  }, [detalheId]);

  const colaboradores = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const linha of linhas ?? []) {
      if (linha.colaboradorId) mapa.set(linha.colaboradorId, linha.colaborador);
    }
    return Array.from(mapa.entries())
      .map(([id, nome]) => ({ id, nome }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [linhas]);

  function aplicarFiltro(event: React.FormEvent) {
    event.preventDefault();
    setFiltro(rascunho);
    setDiasVisiveis(0);
  }

  function limparFiltro() {
    const padrao = {
      ...periodoPadraoAgendamentosPortal(aba, hoje),
      colaboradorId: "",
      buscaColaborador: "",
      tipoExame: "",
    };
    setRascunho(padrao);
    setFiltro(padrao);
    setDiasVisiveis(0);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#101D4A]">Agendamentos</h1>
          <p className="mt-1 text-sm text-slate-600">Consulte os próximos exames e o histórico da sua equipe.</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: "proximos", label: "Próximos" },
            { id: "historico", label: "Histórico" },
          ] as const
        ).map((item) => {
          const ativa = aba === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`rounded-xl border px-4 py-2 text-sm font-semibold ${
                ativa
                  ? "border-[#101D4A] bg-[#101D4A] text-white"
                  : "border-[#E6EAF2] bg-white text-[#101D4A]"
              }`}
              onClick={() => setAba(item.id)}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <form
        className="rounded-2xl border border-[#E6EAF2] bg-white p-3 shadow-[0_4px_16px_rgba(15,23,42,0.04)]"
        onSubmit={aplicarFiltro}
      >
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <label className="min-w-0 text-xs font-semibold text-slate-500">
            Período — início
            <input
              type="date"
              className={`${INPUT} mt-1`}
              value={rascunho.dataInicio}
              onChange={(event) => setRascunho((atual) => ({ ...atual, dataInicio: event.target.value }))}
            />
          </label>
          <label className="min-w-0 text-xs font-semibold text-slate-500">
            Período — fim
            <input
              type="date"
              className={`${INPUT} mt-1`}
              value={rascunho.dataFim}
              onChange={(event) => setRascunho((atual) => ({ ...atual, dataFim: event.target.value }))}
            />
          </label>
          <label className="min-w-0 text-xs font-semibold text-slate-500">
            Colaborador
            <input
              className={`${INPUT} mt-1`}
              placeholder="Buscar pelo nome"
              value={rascunho.buscaColaborador}
              list="portal-agendamentos-colaboradores"
              onChange={(event) =>
                setRascunho((atual) => ({
                  ...atual,
                  buscaColaborador: event.target.value,
                  colaboradorId: "",
                }))
              }
            />
            <datalist id="portal-agendamentos-colaboradores">
              {colaboradores.map((item) => (
                <option key={item.id} value={item.nome} />
              ))}
            </datalist>
          </label>
          <label className="min-w-0 text-xs font-semibold text-slate-500">
            Tipo de exame
            <select
              className={`${INPUT} mt-1`}
              value={rascunho.tipoExame}
              onChange={(event) => setRascunho((atual) => ({ ...atual, tipoExame: event.target.value }))}
            >
              <option value="">Todos</option>
              {TIPOS_EXAME_OCUPACIONAL_PORTAL.map((tipo) => (
                <option key={tipo} value={tipo}>
                  {tipo}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="submit"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#101D4A] px-4 text-sm font-semibold text-white"
          >
            <IconSearch size={16} />
            Filtrar
          </button>
          <button type="button" className="text-sm font-semibold text-[#384393] underline" onClick={limparFiltro}>
            Limpar
          </button>
        </div>
      </form>

      {carregando && linhas === null ? <p className="text-sm text-slate-500">Carregando agendamentos…</p> : null}
      {erro ? (
        <div className="space-y-2">
          <p className="text-sm text-rose-700">{erro}</p>
          <button type="button" className="text-sm font-semibold text-[#C4A15A] underline" onClick={onTentarNovamente}>
            Tentar novamente
          </button>
        </div>
      ) : null}
      {!carregando && !erro && linhas && filtradas.length === 0 ? (
        <p className="text-sm text-slate-500">
          {aba === "proximos"
            ? "Nenhum próximo agendamento encontrado."
            : "Nenhum agendamento encontrado no período."}
        </p>
      ) : null}

      {pagina.grupos.length > 0 ? (
        <div className="space-y-4">
          {pagina.grupos.map((grupo) => {
            const rotulo = rotuloCabecalhoGrupoExame(grupo.data);
            return (
              <section
                key={grupo.data}
                className="overflow-hidden rounded-2xl border border-[#E6EAF2] bg-white shadow-[0_4px_16px_rgba(15,23,42,0.04)]"
              >
                <header className="flex flex-wrap items-center gap-3 border-b border-[#E6EAF2] bg-[#F7F4EC] px-4 py-3">
                  <span className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-white leading-none shadow-sm">
                    <span className="text-2xl font-bold text-[#101D4A]">
                      {String(partesDataCalendarioIso(grupo.data)?.dia ?? "—").padStart(2, "0")}
                    </span>
                    <span className="mt-0.5 text-[10px] font-bold uppercase tracking-wide text-[#C4A15A]">
                      {(() => {
                        const partes = partesDataCalendarioIso(grupo.data);
                        if (!partes) return "—";
                        return `${MESES_CURTOS[partes.mes - 1]} ${partes.ano}`;
                      })()}
                    </span>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-[#101D4A]">
                      {rotulo
                        ? `${rotulo.diaSemana}, ${String(rotulo.dia).padStart(2, "0")} de ${rotulo.mesAno.replace(" ", " de ")}`
                        : grupo.data}
                    </p>
                    <span className="mt-1 inline-flex rounded-full bg-[#C4A15A]/15 px-2.5 py-0.5 text-xs font-semibold text-[#8A6B2E]">
                      {quantidade(grupo.itens.length, "agendamento", "agendamentos")}
                    </span>
                  </div>
                </header>

                <div className="hidden overflow-x-auto lg:block">
                  <table className="min-w-full text-left text-sm">
                    <thead className="bg-[#F4F7FB] text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-2">Horário</th>
                        <th className="px-4 py-2">Colaborador</th>
                        <th className="px-4 py-2">Exame</th>
                        <th className="px-4 py-2">Local</th>
                        <th className="px-4 py-2">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6EAF2]">
                      {grupo.itens.map((item) => (
                        <tr key={item.id}>
                          <td className="px-4 py-3 font-medium tabular-nums text-[#101D4A]">
                            <span className="block">{horarioExibicaoAgendamento(item.horario)}</span>
                            {item.ordemChegada ? (
                              <span className="mt-0.5 block text-xs font-normal text-slate-500">
                                Ordem de chegada
                              </span>
                            ) : null}
                          </td>
                          <td className="px-4 py-3 font-semibold uppercase text-[#101D4A]">{item.colaborador}</td>
                          <td className="px-4 py-3 text-[#101D4A]">{item.tipoExame}</td>
                          <td className="px-4 py-3 text-slate-600">
                            {localExibicaoAgendamento(item.local, item.localErro)}
                          </td>
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              className="rounded-xl border border-[#E6EAF2] bg-white px-3 py-1.5 text-sm font-semibold text-[#101D4A] hover:bg-[#F7F4EC]"
                              onClick={() => setDetalheId(item.id)}
                            >
                              Ver detalhes
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <ul className="divide-y divide-[#E6EAF2] lg:hidden">
                  {grupo.itens.map((item) => (
                    <li key={item.id} className="space-y-2 px-4 py-3">
                      <p className="text-sm font-bold uppercase text-[#101D4A]">{item.colaborador}</p>
                      <p className="text-sm text-[#101D4A]">
                        {horarioExibicaoAgendamento(item.horario)} · {item.tipoExame}
                      </p>
                      {item.ordemChegada ? (
                        <p className="text-xs text-slate-500">Ordem de chegada</p>
                      ) : null}
                      <p className="text-sm text-slate-600">
                        {localExibicaoAgendamento(item.local, item.localErro)}
                      </p>
                      <button
                        type="button"
                        className="rounded-xl border border-[#E6EAF2] bg-white px-3 py-1.5 text-sm font-semibold text-[#101D4A]"
                        onClick={() => setDetalheId(item.id)}
                      >
                        Ver detalhes
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">
              Exibindo {quantidade(pagina.totalItens, "agendamento", "agendamentos")} em{" "}
              {quantidade(pagina.grupos.length, "data", "datas")}.
            </p>
            {pagina.temMais ? (
              <button
                type="button"
                className="text-sm font-semibold text-[#C4A15A] underline"
                onClick={() => setDiasVisiveis(diasMostrados + 5)}
              >
                Carregar mais
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {detalheId ? (
        <Modal open title="Detalhes do agendamento" size="wide" onClose={() => setDetalheId(null)}>
          {detalheEstado === "carregando" ? <p className="text-sm text-slate-500">Carregando…</p> : null}
          {detalheEstado === "falha" ? <p className="text-sm text-rose-700">{detalheErro}</p> : null}
          {detalheEstado === "ok" && detalhe ? (
            <DetalheAgendamentoPortal
              detalhe={detalhe}
              onAbrirColaborador={(id) => {
                setDetalheId(null);
                onAbrirColaborador(id);
              }}
            />
          ) : null}
        </Modal>
      ) : null}
    </div>
  );
}

function DetalheAgendamentoPortal({
  detalhe,
  onAbrirColaborador,
}: {
  detalhe: DetalheAgendamento;
  onAbrirColaborador: (id: string) => void;
}) {
  const [copia, setCopia] = useState<"ok" | "erro" | null>(null);
  const quantidadeExames = detalhe.exames.length;

  async function copiarEndereco() {
    if (!detalhe.endereco) return;
    try {
      await navigator.clipboard.writeText(detalhe.endereco);
      setCopia("ok");
    } catch {
      setCopia("erro");
    }
    window.setTimeout(() => setCopia(null), 1800);
  }

  return (
    <article className="rounded-2xl border border-[#E6EAF2] bg-white p-3 shadow-[0_4px_16px_rgba(15,23,42,0.04)] sm:p-4">
      <header className="border-b border-[#EEF2F8] pb-3">
        {detalhe.colaboradorId ? (
          <button
            type="button"
            className="min-w-0 text-left text-base font-bold leading-6 text-[#101D4A] hover:underline"
            onClick={() => onAbrirColaborador(detalhe.colaboradorId!)}
          >
            {detalhe.colaborador}
          </button>
        ) : (
          <p className="min-w-0 text-base font-bold leading-6 text-[#101D4A]">{detalhe.colaborador}</p>
        )}
        <p className="mt-1 text-sm font-medium text-slate-500">{detalhe.tipoExame}</p>
      </header>

      <div className="mt-3 grid items-start gap-3 sidebar:grid-cols-[minmax(0,11rem)_minmax(0,1fr)]">
        <div className="space-y-1.5 rounded-xl bg-[#101D4A] px-3 py-2.5 text-white">
          <p className="flex items-start gap-2 text-sm font-semibold leading-5">
            <IconCalendar size={15} className="mt-0.5 shrink-0 text-[#C4A15A]" />
            <span className="min-w-0 break-words">{detalhe.dataLabel || "Data não informada"}</span>
          </p>
          <p className="flex items-start gap-2 text-[13px] leading-4 text-white/90">
            <IconClock size={15} className="mt-0.5 shrink-0 text-[#C4A15A]" />
            <span className="min-w-0 break-words">
              {detalhe.horarioLabel
                ? detalhe.horarioLabel.replace(":", "h")
                : "Horário não informado"}
            </span>
          </p>
          {detalhe.ordemChegada ? (
            <p className="pl-[23px] text-[12px] leading-4 text-white/75">Ordem de chegada</p>
          ) : null}
        </div>

        <div className="min-w-0 space-y-3">
          <section className="rounded-xl bg-[#F4F7FB] px-3 py-2.5">
            <div className="flex items-start gap-2">
              <IconMapPin size={15} className="mt-0.5 shrink-0 text-[#C4A15A]" />
              <div className="min-w-0 flex-1">
                <h4 className="text-[13px] font-semibold text-[#101D4A]">Local de atendimento</h4>
                {detalhe.endereco ? (
                  <>
                    {detalhe.enderecoLinhas.linha1 ? (
                      <p className="mt-1 break-words text-[13px] leading-5 text-[#101D4A]">
                        {detalhe.enderecoLinhas.linha1}
                      </p>
                    ) : null}
                    {detalhe.enderecoLinhas.linha2 ? (
                      <p className="break-words text-[13px] leading-5 text-slate-600">
                        {detalhe.enderecoLinhas.linha2}
                      </p>
                    ) : null}
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="rounded-lg border border-[#DCE5F4] bg-white px-2.5 py-1 text-xs font-semibold text-[#101D4A] hover:bg-[#F8F6F1]"
                        onClick={() => void copiarEndereco()}
                      >
                        {copia === "ok"
                          ? "Endereço copiado"
                          : copia === "erro"
                            ? "Não foi possível copiar"
                            : "Copiar endereço"}
                      </button>
                      {detalhe.mapaUrl ? (
                        <a
                          href={detalhe.mapaUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-lg border border-[#DCE5F4] bg-white px-2.5 py-1 text-xs font-semibold text-[#101D4A] hover:bg-[#F8F6F1]"
                        >
                          Ver no mapa
                        </a>
                      ) : null}
                    </div>
                  </>
                ) : (
                  <p className="mt-1 text-[13px] text-slate-500">
                    {detalhe.localErro
                      ? "Não foi possível carregar o local de atendimento"
                      : "Local de atendimento ainda não informado"}
                  </p>
                )}
              </div>
            </div>
          </section>

          <section className="rounded-xl bg-[#F4F7FB] px-3 py-2.5">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h4 className="text-[13px] font-semibold text-[#101D4A]">Exames previstos</h4>
              <span className="text-[12px] text-slate-500">
                {quantidadeExames === 1 ? "1 exame" : `${quantidadeExames} exames`}
              </span>
            </div>
            {quantidadeExames > 0 ? (
              <ul className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
                {detalhe.exames.map((exame) => (
                  <li key={exame.id} className="flex items-start gap-2 text-[13px] leading-4 text-[#101D4A]">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#C4A15A]" aria-hidden />
                    <span className="min-w-0 break-words">{exame.nome}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-[13px] text-slate-500">Exames ainda não informados</p>
            )}
          </section>

          {detalhe.preparos.length > 0 ? (
            <section className="space-y-2">
              <h4 className="text-[13px] font-semibold text-[#101D4A]">Orientações e preparo</h4>
              <ul className="space-y-2">
                {detalhe.preparos.map((item) => (
                  <li
                    key={`${item.nome}:${item.preparo}`}
                    className="rounded-xl border border-[#E6EAF2] bg-white px-3 py-2.5"
                  >
                    <p className="text-[13px] font-semibold text-[#101D4A]">{item.nome}</p>
                    <p className="mt-1.5 whitespace-pre-line text-[13px] leading-5 text-slate-600">{item.preparo}</p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
    </article>
  );
}
