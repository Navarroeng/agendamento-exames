"use client";

import { useMemo, useState } from "react";
import { formatDateIsoToBR } from "@/lib/agendamento-datetime";
import {
  csvControlesAgrovias,
  TIPOS_DOCUMENTO_SST_PORTAL,
  TIPO_DOCUMENTO_SST_LABEL,
  type TipoDocumentoSstPortal,
} from "@/lib/portal-agrovias-consulta";
import type {
  ObraRegistro,
  PlataformaRegistro,
  RequisitoRegistro,
} from "@/lib/gestao-plataformas";

type Documento = {
  id: string;
  tipo: string;
  tipoLabel: string;
  arquivoNome: string;
  publicadoEm: string;
  vigente: boolean;
  publicadoPorNome?: string | null;
};

type Aso = {
  id: string;
  agendamentoId: string;
  arquivoNome: string;
  publicadoEm: string;
  publicadoPorNome?: string | null;
};

type Agendamento = {
  id: string;
  colaborador: string;
  data: string;
  aso: string;
};

type Colaborador = { id: string; nome: string };

function dataVersao(valor: string): string {
  const dia = valor.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(dia) ? formatDateIsoToBR(dia) : "Data não informada";
}

export function GestaoEntregaControles(props: {
  podePublicar: boolean;
  hoje: string;
  plataformas: PlataformaRegistro[];
  obras: ObraRegistro[];
  requisitos: RequisitoRegistro[];
  colaboradores: Colaborador[];
  agendamentos: Agendamento[];
  documentosSst: Documento[];
  asosPublicados: Aso[];
  carregando?: boolean;
  erroCarregamento?: string;
  onPainel: (painel: unknown) => void;
  onErro: (mensagem: string) => void;
}) {
  const [enviando, setEnviando] = useState(false);
  const [agendamentoId, setAgendamentoId] = useState("");
  const [buscaAso, setBuscaAso] = useState("");
  const [historicoAberto, setHistoricoAberto] = useState<TipoDocumentoSstPortal | null>(
    null
  );

  const agendamentosFiltrados = useMemo(() => {
    const termo = buscaAso.trim().toLocaleLowerCase("pt-BR");
    if (!termo) return props.agendamentos;
    return props.agendamentos.filter((item) =>
      `${item.colaborador} ${item.aso} ${item.data}`.toLocaleLowerCase("pt-BR").includes(termo)
    );
  }, [props.agendamentos, buscaAso]);

  async function publicar(url: string, dados: FormData) {
    setEnviando(true);
    props.onErro("");
    try {
      const resposta = await fetch(url, { method: "POST", body: dados });
      const json = (await resposta.json()) as { error?: string; escopo?: unknown };
      if (!resposta.ok) {
        props.onErro(json.error || "Não foi possível publicar.");
        return;
      }
      if (json.escopo) props.onPainel(json);
    } catch {
      props.onErro("Não foi possível publicar.");
    } finally {
      setEnviando(false);
    }
  }

  async function abrir(id: string, origem: "sst" | "aso") {
    const resposta = await fetch(
      `/api/gestao-plataformas/publicacao?id=${encodeURIComponent(id)}&origem=${origem}`
    );
    const json = (await resposta.json()) as { url?: string; error?: string };
    if (!resposta.ok || !json.url) {
      props.onErro(json.error || "Não foi possível abrir o arquivo.");
      return;
    }
    window.open(json.url, "_blank", "noopener");
  }

  function exportar() {
    const nomes = new Map(props.colaboradores.map((item) => [item.id, item.nome]));
    const extraidoEm = new Date().toISOString();
    const csv = csvControlesAgrovias({
      extraidoEm,
      plataformas: props.plataformas,
      obras: props.obras,
      requisitos: props.requisitos,
      nomeColaborador: (id) => nomes.get(id) ?? "",
    });
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `controles-agrovias-${props.hoje || extraidoEm.slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#0b1f4d]">Documentos e publicações</h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Publique os documentos finais que ficarão disponíveis para o cliente.
          </p>
        </div>
        <button
          type="button"
          className="rounded-full border border-[#c5cedd] bg-white px-4 py-2 text-sm font-semibold text-[#0b1f4d]"
          onClick={exportar}
        >
          Exportar controles
        </button>
      </div>

      {props.carregando ? (
        <p className="rounded-xl border border-[#e8edf5] bg-white px-4 py-3 text-sm text-slate-500">
          Carregando publicações…
        </p>
      ) : null}
      {props.erroCarregamento ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {props.erroCarregamento}
        </p>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-[#e8edf5] bg-white">
        <header className="border-b border-[#e8edf5] px-4 py-3">
          <h3 className="text-sm font-semibold text-[#0b1f4d]">Documentos SST</h3>
        </header>
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-[#f8fafc] text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">Documento</th>
                <th className="px-4 py-2.5 font-medium">Situação</th>
                <th className="px-4 py-2.5 font-medium">Última publicação</th>
                <th className="px-4 py-2.5 font-medium">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e8edf5]">
              {TIPOS_DOCUMENTO_SST_PORTAL.map((tipo) => {
                const versoes = props.documentosSst.filter((item) => item.tipo === tipo);
                const vigente = versoes.find((item) => item.vigente);
                const historico = versoes.filter((item) => !item.vigente);
                const aberto = historicoAberto === tipo;
                return (
                  <tr key={tipo} className="align-top">
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#0b1f4d]">
                        {TIPO_DOCUMENTO_SST_LABEL[tipo]}
                      </p>
                      {vigente ? (
                        <p className="mt-0.5 text-xs text-slate-500">
                          {vigente.arquivoNome}
                          {vigente.publicadoPorNome
                            ? ` · ${vigente.publicadoPorNome}`
                            : ""}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      {vigente ? (
                        <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800 ring-1 ring-inset ring-emerald-200">
                          Publicado
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-inset ring-slate-200">
                          Não publicado
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {vigente ? dataVersao(vigente.publicadoEm) : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {vigente ? (
                          <button
                            type="button"
                            className="text-xs font-semibold text-[#0b1f4d] underline-offset-2 hover:underline"
                            onClick={() => void abrir(vigente.id, "sst")}
                          >
                            Visualizar
                          </button>
                        ) : null}
                        {props.podePublicar ? (
                          <label className="inline-flex cursor-pointer items-center rounded-lg border border-[#e8edf5] px-2.5 py-1 text-xs font-semibold text-[#0b1f4d]">
                            {vigente ? "Substituir PDF" : "Publicar PDF"}
                            <input
                              type="file"
                              accept="application/pdf,.pdf"
                              className="sr-only"
                              disabled={enviando}
                              aria-label={`${vigente ? "Substituir" : "Publicar"} ${TIPO_DOCUMENTO_SST_LABEL[tipo]}`}
                              onChange={(event) => {
                                const arquivo = event.currentTarget.files?.[0];
                                if (!arquivo) return;
                                const dados = new FormData();
                                dados.set("tipo", tipo satisfies TipoDocumentoSstPortal);
                                dados.set("arquivo", arquivo);
                                void publicar("/api/gestao-plataformas/sst", dados);
                                event.currentTarget.value = "";
                              }}
                            />
                          </label>
                        ) : null}
                        {historico.length > 0 ? (
                          <button
                            type="button"
                            className="text-xs font-semibold text-slate-600 underline-offset-2 hover:underline"
                            onClick={() =>
                              setHistoricoAberto(aberto ? null : tipo)
                            }
                          >
                            {aberto ? "Ocultar versões" : `Versões (${historico.length})`}
                          </button>
                        ) : null}
                      </div>
                      {aberto && historico.length > 0 ? (
                        <ul className="mt-2 space-y-1 rounded-lg bg-[#f8fafc] px-3 py-2 text-xs text-slate-600">
                          {historico.map((item) => (
                            <li
                              key={item.id}
                              className="flex flex-wrap items-center justify-between gap-2"
                            >
                              <span>
                                {dataVersao(item.publicadoEm)} · {item.arquivoNome}
                                {item.publicadoPorNome
                                  ? ` · ${item.publicadoPorNome}`
                                  : ""}
                                <span className="ml-1 text-slate-400">(substituído)</span>
                              </span>
                              <button
                                type="button"
                                className="font-semibold text-[#0b1f4d] underline-offset-2 hover:underline"
                                onClick={() => void abrir(item.id, "sst")}
                              >
                                Abrir
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-[#e8edf5] bg-white p-4">
        <div>
          <h3 className="text-sm font-semibold text-[#0b1f4d]">ASOs para o cliente</h3>
          <p className="mt-1 text-xs text-slate-500">
            O ASO publicado fica ligado ao agendamento. Prontuário e resultado clínico não
            entram no portal.
          </p>
        </div>

        {props.podePublicar ? (
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto]">
            <input
              className="h-10 rounded-xl border border-[#e8edf5] px-3 text-sm text-[#0b1f4d] outline-none focus:border-[#c9972b]"
              placeholder="Buscar colaborador"
              value={buscaAso}
              onChange={(event) => setBuscaAso(event.target.value)}
              aria-label="Buscar colaborador para publicar ASO"
            />
            <select
              className="h-10 min-w-0 rounded-xl border border-[#e8edf5] px-3 text-sm"
              value={agendamentoId}
              onChange={(event) => setAgendamentoId(event.target.value)}
              aria-label="Agendamento do ASO"
            >
              <option value="">Selecione o agendamento</option>
              {agendamentosFiltrados.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.colaborador} ·{" "}
                  {item.data ? formatDateIsoToBR(item.data) : "sem data"} ·{" "}
                  {item.aso || "Exame"}
                </option>
              ))}
            </select>
            <label className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl border border-[#e8edf5] px-3 text-xs font-semibold text-[#0b1f4d]">
              Publicar ASO
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="sr-only"
                disabled={enviando || !agendamentoId}
                aria-label="Publicar ASO"
                onChange={(event) => {
                  const arquivo = event.currentTarget.files?.[0];
                  if (!arquivo || !agendamentoId) return;
                  const dados = new FormData();
                  dados.set("agendamentoId", agendamentoId);
                  dados.set("arquivo", arquivo);
                  void publicar("/api/gestao-plataformas/aso", dados);
                  event.currentTarget.value = "";
                }}
              />
            </label>
          </div>
        ) : null}

        <ul className="divide-y divide-[#e8edf5] rounded-xl border border-[#e8edf5]">
          {props.asosPublicados.map((item) => {
            const agendamento = props.agendamentos.find(
              (linha) => linha.id === item.agendamentoId
            );
            return (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm text-[#0b1f4d]"
              >
                <span>
                  <span className="font-medium">
                    {agendamento?.colaborador ?? "Colaborador"}
                  </span>
                  <span className="text-slate-500">
                    {" "}
                    · {dataVersao(item.publicadoEm)} · {item.arquivoNome}
                    {item.publicadoPorNome ? ` · ${item.publicadoPorNome}` : ""}
                  </span>
                </span>
                <button
                  type="button"
                  className="text-xs font-semibold text-[#0b1f4d] underline-offset-2 hover:underline"
                  onClick={() => void abrir(item.id, "aso")}
                >
                  Consultar
                </button>
              </li>
            );
          })}
          {props.asosPublicados.length === 0 && !props.carregando ? (
            <li className="px-3 py-3 text-sm text-slate-500">
              Nenhum ASO publicado para o cliente.
            </li>
          ) : null}
        </ul>
      </div>
    </section>
  );
}
