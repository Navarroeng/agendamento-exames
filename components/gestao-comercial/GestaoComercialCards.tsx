"use client";

import { useState } from "react";
import { GestaoComercialMensalidadesModal } from "@/components/gestao-comercial/GestaoComercialMensalidadesModal";
import { formatCurrency } from "@/lib/money";
import {
  formatComparacaoDiferenca,
  formatMensalidadesContratosFechados,
  GESTAO_COMERCIAL_DISCLAIMER,
  labelOrigemGestaoComercial,
  MESES_PT,
  type GestaoComercialDashboard,
} from "@/lib/gestao-comercial";
import type { ResumoMensalidadesPrevistas } from "@/lib/gestao-comercial-mensalidades";

function Card({
  label,
  value,
  hint,
  tone,
  count = false,
  mensalidades,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "up" | "down" | "neutral" | "muted";
  count?: boolean;
  mensalidades?: string | null;
}) {
  const hintClass =
    tone === "up"
      ? "text-emerald-700"
      : tone === "down"
        ? "text-rose-700"
        : tone === "muted"
          ? "text-app-muted"
          : "text-[#5b6577]";

  return (
    <div
      className={`min-w-0 rounded-2xl border border-[#e8edf5] bg-white shadow-[0_4px_18px_rgba(15,23,42,0.04)] ${
        count ? "px-3 py-2" : "px-3 py-2.5"
      }`}
    >
      <p className="text-xs font-semibold leading-snug text-[#64748b]">{label}</p>
      <p
        className={`mt-1 font-extrabold leading-tight tracking-tight text-navy [overflow-wrap:anywhere] ${
          count ? "text-xl" : "text-2xl"
        }`}
      >
        {value}
      </p>
      {mensalidades != null ? (
        <p className="mt-1 text-xs font-semibold leading-snug text-[#5b6577]">
          Mensalidades dos contratos fechados
          <span className="mt-0.5 block font-extrabold text-navy">{mensalidades}</span>
        </p>
      ) : null}
      {hint ? (
        <p className={`mt-1 text-xs font-semibold leading-snug ${hintClass}`}>{hint}</p>
      ) : null}
    </div>
  );
}

function CardMensalidades({
  resumo,
  onOpen,
}: {
  resumo: ResumoMensalidadesPrevistas;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="min-w-0 w-full rounded-2xl border border-[#e8edf5] bg-white px-3 py-2.5 text-left shadow-[0_4px_18px_rgba(15,23,42,0.04)] transition hover:border-[#c5d4ea] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1d4e89]"
      aria-haspopup="dialog"
    >
      <p className="text-xs font-semibold leading-snug text-[#64748b]">
        Mensalidades previstas — {resumo.periodoLabel}
      </p>
      <p className="mt-1 text-2xl font-extrabold leading-tight tracking-tight text-navy [overflow-wrap:anywhere]">
        {resumo.disponivel ? formatCurrency(resumo.valor) : "Sem dados"}
      </p>
      <p className="mt-1 text-xs font-semibold leading-snug text-[#5b6577]">
        {resumo.disponivel
          ? resumo.contratosLabel
          : resumo.mensagemIndisponivel}
      </p>
      <p className="mt-1 text-[11px] font-medium leading-snug text-app-muted">
        Por vencimento da mensalidade · inclui pagas e em aberto
      </p>
      {resumo.disponivel && resumo.pendencias > 0 ? (
        <p className="mt-1 text-[11px] font-semibold text-[#92400e]">
          {resumo.pendencias === 1
            ? "1 contratação sem dados para calcular as parcelas"
            : `${resumo.pendencias} contratações sem dados para calcular as parcelas`}
        </p>
      ) : null}
    </button>
  );
}

export function GestaoComercialCards({
  dashboard,
  statusFiltro,
  mensalidades,
}: {
  dashboard: GestaoComercialDashboard;
  statusFiltro: "ativos" | "encerrados" | "todos";
  mensalidades: ResumoMensalidadesPrevistas;
}) {
  const [mensalidadesAbertas, setMensalidadesAbertas] = useState(false);
  const { comparacao, indicadoresDetalhadosDisponiveis } = dashboard;
  const tone =
    comparacao.tendencia === "alta"
      ? "up"
      : comparacao.tendencia === "baixa"
        ? "down"
        : comparacao.tendencia === "sem_base"
          ? "muted"
          : "neutral";

  const mesLabel = MESES_PT[dashboard.filtrosEfetivos.mesRef - 1] ?? "";
  const filtersStatus = statusFiltro;
  const origemLabel = labelOrigemGestaoComercial(dashboard.origemValorPeriodo);
  const semDados = "Sem dados";

  return (
    <section className="space-y-2">
      <p className="text-xs font-medium leading-snug text-app-muted">
        {GESTAO_COMERCIAL_DISCLAIMER} · Referência: {mesLabel}/
        {dashboard.filtrosEfetivos.anoRef}
        {dashboard.origemValorPeriodo
          ? ` · Origem: ${origemLabel}`
          : ""}
      </p>
      {!indicadoresDetalhadosDisponiveis && dashboard.mensagemDetalhesIndisponiveis ? (
        <p className="rounded-xl border border-[#fde68a] bg-[#fffbeb] px-3 py-2 text-xs font-semibold text-[#92400e]">
          {dashboard.mensagemDetalhesIndisponiveis}
        </p>
      ) : null}
      <div className="grid grid-cols-1 items-start gap-2 min-[480px]:grid-cols-2 min-[1400px]:grid-cols-[repeat(24,minmax(0,1fr))] min-[1400px]:gap-2.5">
        <div className="min-w-0 min-[1400px]:col-span-7">
          <Card
            label="Valor fechado no mês"
            value={formatCurrency(dashboard.valorFechado)}
            hint={`${comparacao.label}${
              comparacao.tendencia !== "sem_base"
                ? ` · ${formatComparacaoDiferenca(comparacao)}`
                : ""
            }`}
            mensalidades={
              dashboard.mensalidadesContratosFechados == null
                ? "Sem dados"
                : formatMensalidadesContratosFechados(
                    dashboard.mensalidadesContratosFechados
                  )
            }
            tone={tone}
          />
        </div>
        <div className="min-w-0 min-[1400px]:col-span-8">
          <CardMensalidades
            resumo={mensalidades}
            onOpen={() => setMensalidadesAbertas(true)}
          />
        </div>
        <div className="min-w-0 min-[1400px]:col-span-5">
          <Card
            label="Contratos fechados"
            value={
              indicadoresDetalhadosDisponiveis
                ? String(dashboard.contratosFechados)
                : semDados
            }
            hint={
              !indicadoresDetalhadosDisponiveis
                ? dashboard.mensagemDetalhesIndisponiveis ?? undefined
                : filtersStatus === "ativos"
                  ? `Contabilizados (ativos). Encerrados/cancelados no período: ${dashboard.contratosEncerrados}`
                  : filtersStatus === "encerrados"
                    ? "Somente encerrados/cancelados (fora dos totais ativos)."
                    : `Ativos: ${dashboard.contratosAtivos} · Encerrados/cancelados: ${dashboard.contratosEncerrados}`
            }
            tone={!indicadoresDetalhadosDisponiveis ? "muted" : undefined}
          />
        </div>
        <div className="min-w-0 min-[1400px]:col-span-4">
          <Card
            label="Ticket médio"
            value={
              indicadoresDetalhadosDisponiveis
                ? formatCurrency(dashboard.ticketMedio)
                : semDados
            }
            tone={!indicadoresDetalhadosDisponiveis ? "muted" : undefined}
          />
        </div>
        <div className="min-w-0 min-[1400px]:col-span-8">
          <Card
            count
            label="Novos clientes"
            value={
              indicadoresDetalhadosDisponiveis
                ? String(dashboard.novosClientes)
                : semDados
            }
            tone={!indicadoresDetalhadosDisponiveis ? "muted" : undefined}
          />
        </div>
        <div className="min-w-0 min-[1400px]:col-span-8">
          <Card
            count
            label="Renovações"
            value={
              indicadoresDetalhadosDisponiveis
                ? String(dashboard.renovacoes)
                : semDados
            }
            tone={!indicadoresDetalhadosDisponiveis ? "muted" : undefined}
          />
        </div>
        <div className="min-w-0 min-[1400px]:col-span-8">
          <Card
            count
            label="Contratos encerrados"
            value={
              indicadoresDetalhadosDisponiveis
                ? String(dashboard.contratosEncerrados)
                : semDados
            }
            hint={
              indicadoresDetalhadosDisponiveis
                ? "Indicador separado — não compõe valor fechado, ticket nem rankings no filtro Ativos."
                : dashboard.mensagemDetalhesIndisponiveis ?? undefined
            }
            tone="muted"
          />
        </div>
      </div>
      <GestaoComercialMensalidadesModal
        open={mensalidadesAbertas}
        onClose={() => setMensalidadesAbertas(false)}
        resumo={mensalidades}
      />
    </section>
  );
}
