"use client";

import { useEffect, useState } from "react";
import { formatDateIsoToBR } from "@/lib/agendamento-datetime";
import { RiscosCampanhaLogoCard } from "@/components/riscos-psicossociais/RiscosCampanhaLogoCard";
import { RiscosConferirColaboradoresModal } from "@/components/riscos-psicossociais/RiscosConferirColaboradoresModal";
import type { RiscosCampanhaRecord } from "@/lib/riscos-campanha";
import type { RiscosPsicossociaisProcesso } from "@/lib/riscos-psicossociais";

interface RiscosPainelPreRequisitosProps {
  processo: RiscosPsicossociaisProcesso;
  campanha?: RiscosCampanhaRecord | null;
  savingLista: boolean;
  savingLogo?: boolean;
  onSalvarSolicitacaoLista: (input: {
    dataSolicitacaoIso: string;
  }) => Promise<void>;
  onSalvarRecebimentoLista: (file: File) => Promise<void>;
  onRemoverAnexoLista: () => Promise<void>;
  onVisualizarAnexoLista: () => Promise<void>;
  onUploadLogoCampanha?: (file: File) => Promise<void>;
  onRemoverLogoCampanha?: () => Promise<void>;
  onListaColaboradoresAlterada?: () => Promise<void> | void;
  /** Quando true, não renderiza o container externo (usa o PanelCard pai). */
  embedded?: boolean;
}

function StatusPill({
  ok,
  okLabel,
  pendingLabel,
}: {
  ok: boolean;
  okLabel: string;
  pendingLabel: string;
}) {
  return ok ? (
    <span className="inline-flex rounded-full bg-brand-green-soft px-2 py-0.5 text-[10px] font-extrabold text-brand-green">
      {okLabel}
    </span>
  ) : (
    <span className="inline-flex rounded-full bg-[#fef3c7] px-2 py-0.5 text-[10px] font-extrabold text-[#b45309]">
      {pendingLabel}
    </span>
  );
}

export function RiscosPainelPreRequisitos({
  processo,
  campanha = null,
  savingLogo = false,
  onVisualizarAnexoLista,
  onUploadLogoCampanha,
  onRemoverLogoCampanha,
  onListaColaboradoresAlterada,
  embedded = false,
}: RiscosPainelPreRequisitosProps) {
  const [conferirAberto, setConferirAberto] = useState(false);
  const [totalAtivos, setTotalAtivos] = useState<number | null>(null);
  const lista = processo.listaPresenca;
  const alvoOrcamento =
    processo.origem === "manual_cliente"
      ? ""
      : processo.implantacao.orcamento.id;
  const alvoCampanha =
    processo.origem === "manual_cliente"
      ? processo.campanha?.id ?? processo.processoKey
      : processo.campanha?.id ?? "";

  useEffect(() => {
    let vigente = true;
    void fetch(
      `/api/riscos/lista-colaboradores?visao=resumo&orcamentoId=${encodeURIComponent(
        alvoOrcamento
      )}&campanhaId=${encodeURIComponent(alvoCampanha)}`,
      { cache: "no-store" }
    )
      .then((res) => res.json())
      .then((json: { totalAtivos?: number }) => {
        if (vigente && typeof json.totalAtivos === "number") {
          setTotalAtivos(json.totalAtivos);
        }
      })
      .catch(() => {
        if (vigente) setTotalAtivos(null);
      });
    return () => {
      vigente = false;
    };
  }, [alvoOrcamento, alvoCampanha, processo.listaPresencaConcluida]);
  const laudosAtualizacao =
    processo.laudos.concluidoEm ?? processo.laudos.dataEntrada;

  const body = (
    <>
      <div
        className={`grid gap-2 ${
          processo.exigeLaudosSst ? "sm:grid-cols-2" : "sm:grid-cols-1"
        }`}
      >
        {processo.exigeLaudosSst ? (
          <div
            className={`rounded-xl border px-3 py-2.5 ${
              processo.laudosSstConcluido
                ? "border-[#bbf7d0] bg-[#f0fdf4]/50"
                : "border-[#fde68a] bg-[#fffbeb]/50"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-extrabold text-navy">Laudos SST</p>
              <StatusPill
                ok={processo.laudosSstConcluido}
                okLabel="Concluído"
                pendingLabel="Pendente"
              />
            </div>
            <p className="mt-1 text-[11px] text-[#64748b]">
              {laudosAtualizacao
                ? `Atualizado em ${formatDateIsoToBR(
                    laudosAtualizacao.slice(0, 10)
                  )}`
                : "Integração automática"}
            </p>
          </div>
        ) : null}

        <div className="rounded-xl border border-[#bbf7d0] bg-[#f0fdf4]/50 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-extrabold text-navy">
              Colaboradores da pesquisa
            </p>
            <StatusPill
              ok={processo.listaPresencaConcluida}
              okLabel="Concluída"
              pendingLabel="Pendente"
            />
          </div>
          <p className="mt-2 text-[11px] font-semibold text-navy">
            {totalAtivos == null
              ? "Carregando colaboradores ativos..."
              : totalAtivos === 1
                ? "1 ativo"
                : `${totalAtivos} ativos`}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="rounded-xl bg-[#082b63] px-3 py-1.5 text-[11px] font-bold text-white"
              onClick={() => setConferirAberto(true)}
            >
              Conferir lista
            </button>
            {lista.lista_anexo_path ? (
              <button
                type="button"
                className="rounded-xl border border-[#e2e8f0] bg-white/80 px-3 py-1.5 text-[11px] font-bold text-navy"
                onClick={() => void onVisualizarAnexoLista()}
              >
                Ver anexo
              </button>
            ) : null}
          </div>
          {lista.lista_anexo_path ? (
            <p className="mt-2 text-[11px] text-[#64748b]">
              Anexo histórico: {lista.lista_anexo_nome?.trim() || "Arquivo anexado"}
            </p>
          ) : null}
        </div>
      </div>

      <RiscosConferirColaboradoresModal
        open={conferirAberto}
        processo={processo}
        onClose={() => setConferirAberto(false)}
        onAlterada={onListaColaboradoresAlterada}
      />

      {onUploadLogoCampanha && onRemoverLogoCampanha ? (
        <RiscosCampanhaLogoCard
          campanha={campanha ?? processo.campanha ?? null}
          saving={savingLogo}
          somenteConsulta={
            processo.status === "cancelado" ||
            processo.etapaAtual === "cancelado" ||
            Boolean(processo.pausaSituacao)
          }
          onUpload={onUploadLogoCampanha}
          onRemove={onRemoverLogoCampanha}
        />
      ) : null}
    </>
  );

  if (embedded) return body;

  return (
    <section className="flex h-full flex-col rounded-2xl border border-[#e8edf5] bg-white p-4 shadow-sm sm:p-5">
      <h3 className="mb-3 text-sm font-extrabold text-navy">Pré-requisitos</h3>
      {body}
    </section>
  );
}
