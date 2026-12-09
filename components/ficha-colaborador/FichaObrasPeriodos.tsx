"use client";

import type { ReactNode } from "react";
import { formatDateIsoToBR } from "@/lib/agendamento-datetime";

export type PeriodoFichaVisao = {
  id: string;
  obraNome: string;
  plataformaNome: string;
  inicioAtividades: string | null;
  fimAtividades: string | null;
  situacaoLabel: string;
  /** Só exibe selo Liberado/Pendente quando não for null e a alocação não estiver encerrada. */
  liberado: boolean | null;
};

function dataAtividade(iso: string | null): string {
  return iso ? formatDateIsoToBR(iso) : "Não informado";
}

function IconeObra() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M4 20h16M6 20V9l6-4 6 4v11" strokeLinejoin="round" />
      <path d="M10 20v-5h4v5" />
    </svg>
  );
}

function IconeOk() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8">
      <circle cx="8" cy="8" r="6" />
      <path d="M5.2 8.1 7.1 10l3.7-4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconeRelogio() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8">
      <circle cx="8" cy="8" r="6" />
      <path d="M8 4.8V8l2.2 1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function FichaListaPeriodosObras({
  titulo,
  periodos,
  vazio,
  onAjustarDatas,
  onEncerrarAlocacao,
}: {
  titulo: string;
  periodos: PeriodoFichaVisao[];
  vazio: string;
  onAjustarDatas?: (periodoId: string) => void;
  onEncerrarAlocacao?: (periodoId: string) => void;
}) {
  return (
    <div className="mt-4">
      <h4 className="text-sm font-semibold text-[#101D4A]">{titulo}</h4>
      <ul className="mt-2 divide-y divide-[#DCE5F4]">
        {periodos.map((periodo) => {
          const encerrada = periodo.liberado === null;
          return (
            <li key={periodo.id} className="py-3">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F3F6FD] text-[#101D4A]">
                  <IconeObra />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-bold text-[#101D4A]">{periodo.obraNome}</span>
                  <span className="block break-words text-sm text-slate-500">{periodo.plataformaNome}</span>
                  <span className="mt-1 block text-xs text-slate-600">
                    Início das atividades: {dataAtividade(periodo.inicioAtividades)} · Fim das atividades:{" "}
                    {dataAtividade(periodo.fimAtividades)} · {periodo.situacaoLabel}
                  </span>
                </span>
                {!encerrada ? (
                  periodo.liberado ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                      <IconeOk />
                      Liberado
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">
                      <IconeRelogio />
                      Pendente
                    </span>
                  )
                ) : null}
              </div>
              {onAjustarDatas || onEncerrarAlocacao ? (
                <div className="mt-2 flex flex-wrap gap-2 pl-[3.25rem]">
                  {onAjustarDatas ? (
                    <button type="button" className="btn" onClick={() => onAjustarDatas(periodo.id)}>
                      Ajustar datas
                    </button>
                  ) : null}
                  {onEncerrarAlocacao && !encerrada ? (
                    <button type="button" className="btn" onClick={() => onEncerrarAlocacao(periodo.id)}>
                      Encerrar alocação
                    </button>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
        {periodos.length === 0 ? <li className="py-4 text-sm text-slate-500">{vazio}</li> : null}
      </ul>
    </div>
  );
}

export function FichaSecaoObrasVinculadas({
  acaoPrincipal,
  formularioVinculo,
  filhos,
}: {
  acaoPrincipal?: ReactNode;
  formularioVinculo?: ReactNode;
  filhos: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-[#DCE5F4] border-t-[3px] border-t-[#C89219] bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-[#101D4A]">Obras vinculadas</h3>
        {acaoPrincipal}
      </div>
      {formularioVinculo}
      {filhos}
    </section>
  );
}
