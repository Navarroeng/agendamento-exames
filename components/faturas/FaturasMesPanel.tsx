"use client";

import { Field } from "@/components/ui/Field";
import { ListagemMesAnoTabs } from "@/components/ui/ListagemMesAnoTabs";
import { Panel } from "@/components/ui/Panel";
import {
  IconReceipt,
  IconSearch,
  IconWallet,
} from "@/components/ui/icons/OutlineIcons";
import type { ClienteFilterOption } from "@/lib/cliente-display";
import { todayIsoSaoPaulo } from "@/lib/agendamento-datetime";
import { rotuloMesFechamento } from "@/lib/clinica-fechamento";
import {
  CUSTOS_CLINICA_STATUS_A_VISTA_PAGO,
  custosClinicaEmAberto,
} from "@/lib/custos-clinicas-conferencia";
import { formatDateBR } from "@/lib/format";
import type { FaturaFilters } from "@/lib/fatura-filters";
import {
  FATURA_MES_STATUS_LABELS,
  FATURA_MES_STATUS_LABELS_CLINICA,
  type FaturaMesResumoGeral,
  type FaturaMesRow,
  type FaturaMesStatus,
} from "@/lib/fatura-mes-resumo";
import { FATURA_ALTERACAO_POS_EMISSAO_MSG } from "@/lib/fatura-alteracao-pos-emissao";
import { textoUltimoLembrete } from "@/lib/fatura-lembrete";
import {
  buildCustosClinicaVencimentoPorData,
  type CustosClinicaVencimentoView,
} from "@/lib/fatura-vencimento";
import {
  LISTAGEM_ANO_INICIO,
  listAnosAteSeguinte,
  type YearMonth,
} from "@/lib/listagem-meses";
import { formatCurrency } from "@/lib/money";
import type { FaturaTipo } from "@/lib/types";
import type { ReactNode } from "react";
import { FaturaEnvioEmailIndicator } from "./FaturaEnvioEmailIndicator";
import { FaturasMesRowActions } from "./FaturasMesRowActions";

const PANEL_CONFIG: Record<
  FaturaTipo,
  {
    filterField: "cliente" | "clinica";
    filterLabel: string;
    filterPlaceholder: string;
    datalistId: string;
    listTitle: string;
    entityColumn: string;
    emptyNone: string;
    emptyFiltered: string;
    invalidMonth: string;
    helpText: React.ReactNode;
    resumoEntidadeLabel: string;
    resumoPrevistoLabel: string;
    resumoEmitidoLabel: string;
    statusLabels: Record<FaturaMesStatus, string>;
    listIconTone: "blue" | "purple";
  }
> = {
  cliente: {
    filterField: "cliente",
    filterLabel: "Filtrar cliente (opcional)",
    filterPlaceholder: "Buscar cliente...",
    datalistId: "fatura-mes-clientes",
    listTitle: "Faturamento por cliente",
    entityColumn: "Cliente / Empresa",
    emptyNone: "Nenhum registro encontrado para este período.",
    emptyFiltered: " para o filtro informado",
    invalidMonth:
      "Informe um mês de referência válido para listar os clientes faturáveis.",
    helpText: (
      <>
        Entram no faturamento os agendamentos com status{" "}
        <strong className="font-semibold text-navy">agendado</strong> e os
        treinamentos com valor confirmado e situação Pendente de faturamento,
        na competência da data de realização (horário de São Paulo). Itens a
        revisar e sem cobrança ficam de fora. Treinamentos já faturados
        permanecem na fatura original. Ao emitir, o vencimento é definido
        automaticamente para o{" "}
        <strong className="font-semibold text-navy">
          5º dia útil do mês seguinte
        </strong>
        .
      </>
    ),
    resumoEntidadeLabel: "Clientes faturáveis",
    resumoPrevistoLabel: "Previsto no mês",
    resumoEmitidoLabel: "Já emitido",
    statusLabels: FATURA_MES_STATUS_LABELS,
    listIconTone: "blue",
  },
  clinica: {
    filterField: "clinica",
    filterLabel: "Filtrar clínica (opcional)",
    filterPlaceholder: "Buscar clínica...",
    datalistId: "fatura-mes-clinicas",
    listTitle: "Custos por clínica",
    entityColumn: "Clínica",
    emptyNone: "Nenhum registro encontrado para este período.",
    emptyFiltered: " para o filtro informado",
    invalidMonth:
      "Informe um mês de vencimento válido para listar as clínicas com custos.",
    helpText: (
      <>
        As faturas são agrupadas pelo mês de vencimento. O período dos exames e
        o fechamento seguem a configuração de cada clínica. Apenas agendamentos
        com status{" "}
        <strong className="font-semibold text-navy">agendado</strong> e
        condição de fechamento mensal entram nesse cálculo. Clínicas com
        pagamento à vista no cadastro entram pelo mês da data do exame, com
        status À vista - Pago e sem vencimento. Enquanto o fechamento mensal
        está aberto, os valores acompanham os agendamentos elegíveis; depois
        da conferência ou do pagamento, ficam os dados salvos.
      </>
    ),
    resumoEntidadeLabel: "Clínicas com custo",
    resumoPrevistoLabel: "Previsto no mês",
    resumoEmitidoLabel: "Já conferido",
    statusLabels: FATURA_MES_STATUS_LABELS_CLINICA,
    listIconTone: "purple",
  },
};

function statusBadge(
  status: FaturaMesStatus,
  labels: Record<FaturaMesStatus, string>
) {
  const styles: Record<FaturaMesStatus, string> = {
    aberta_emissao: "bg-brand-orange-soft text-[#c96d00]",
    rascunho: "bg-[#fef3c7] text-[#b45309]",
    emitida: "bg-brand-blue-soft text-brand-blue",
    vencida: "bg-brand-red-soft text-brand-red",
    paga: "bg-brand-green-soft text-brand-green",
    cancelada: "bg-brand-red-soft text-brand-red",
    necessita_reemissao: "bg-brand-orange-soft text-[#c96d00]",
    substituida: "bg-[#f1f5f9] text-[#64748b]",
    reemitida: "bg-[#f1f5f9] text-[#64748b]",
  };

  return (
    <span
      className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold ${styles[status]}`}
    >
      {labels[status]}
    </span>
  );
}

interface FaturasMesPanelProps {
  variant: FaturaTipo;
  filters: FaturaFilters;
  mesSelecionado: YearMonth;
  options: { clientes: ClienteFilterOption[]; clinicas: string[] };
  rows: FaturaMesRow[];
  resumo: FaturaMesResumoGeral | null;
  mesValido: boolean;
  loading: boolean;
  saving: boolean;
  hojeIso?: string;
  onChange: (field: keyof FaturaFilters, value: string) => void;
  onMesChange: (mes: YearMonth) => void;
  onYearChange: (year: number) => void;
  onVisualizarAgendamentos: (row: FaturaMesRow) => void;
  onEmitir: (row: FaturaMesRow) => void;
  onVisualizarFatura: (id: string) => void;
  onGerarPdf: (id: string) => void;
  onCancelar: (id: string) => void;
  onMarcarPago: (id: string) => void;
  onEditarPagamento: (id: string) => void;
  onMarcarPendente: (id: string) => void;
  onVerComprovante?: (id: string) => void;
  onVerFaturaClinica?: (id: string) => void;
  onReemitir?: (id: string) => void;
  onReabrirConferencia?: (id: string) => void;
  onEnviarEmail?: (id: string) => void;
  onEnviarLembrete?: (id: string) => void;
  onConsultarLembrete?: (id: string) => void;
  onAjustarPeriodo?: (row: FaturaMesRow) => void;
  semVencimento?: boolean;
  onSemVencimento?: () => void;
  lembretes?: ReactNode;
}

export function FaturasMesPanel({
  variant,
  filters,
  mesSelecionado,
  options,
  rows,
  resumo,
  mesValido,
  loading,
  saving,
  hojeIso,
  onChange,
  onMesChange,
  onYearChange,
  onVisualizarAgendamentos,
  onEmitir,
  onVisualizarFatura,
  onGerarPdf,
  onCancelar,
  onMarcarPago,
  onEditarPagamento,
  onMarcarPendente,
  onVerComprovante,
  onVerFaturaClinica,
  onReemitir,
  onReabrirConferencia,
  onEnviarEmail,
  onEnviarLembrete,
  onConsultarLembrete,
  onAjustarPeriodo,
  semVencimento = false,
  onSemVencimento,
  lembretes,
}: FaturasMesPanelProps) {
  const config = PANEL_CONFIG[variant];
  const disabled = loading || saving;
  const filterValue = filters[config.filterField];
  const statusFilterActive = variant === "cliente" && filters.status.trim() !== "";
  const ListIcon = variant === "clinica" ? IconWallet : IconReceipt;
  const showVencimento = variant === "clinica";
  const hoje = hojeIso ?? todayIsoSaoPaulo();

  function vencimentoDaLinha(row: FaturaMesRow): CustosClinicaVencimentoView {
    if (row.pagamentoAvista) {
      return {
        situacao: "sem_config",
        diaLabel: "—",
        dataIso: null,
        dataLabel: null,
        titulo: "—",
        detalhe: null,
        tone: "muted",
      };
    }
    const emAberto =
      row.status !== "cancelada" && custosClinicaEmAberto(row.fatura);
    return buildCustosClinicaVencimentoPorData({
      dataIso: row.dataVencimento,
      emAberto,
      hojeIso: hoje,
    });
  }

  function vencimentoToneClass(tone: CustosClinicaVencimentoView["tone"]): string {
    if (tone === "danger") return "text-brand-red";
    if (tone === "warning") return "text-[#c2410c]";
    if (tone === "ok") return "text-[#15803d]";
    if (tone === "muted") return "text-[#94a3b8]";
    return "text-[#64748b]";
  }

  const resumoCards: {
    key: keyof FaturaMesResumoGeral;
    label: string;
    tone: string;
    format?: (v: number) => string;
  }[] = [
    {
      key: "totalReferencias",
      label: config.resumoEntidadeLabel,
      tone: "border-[#e8edf5] bg-white text-navy",
    },
    {
      key: "totalAgendamentos",
      label: "Agendamentos",
      tone: "border-[#c7d7f5]/80 bg-[#f0f4ff] text-brand-blue",
    },
    {
      key: "totalExames",
      label: "Exames",
      tone: "border-[#c7d7f5]/80 bg-[#f0f4ff] text-brand-blue",
    },
    ...(variant === "cliente"
      ? [
          {
            key: "totalTreinamentos" as const,
            label: "Treinamentos",
            tone: "border-[#c7d7f5]/80 bg-[#f0f4ff] text-brand-blue",
          },
        ]
      : []),
    {
      key: "valorPrevisto",
      label: config.resumoPrevistoLabel,
      tone: "border-[#e8edf5] bg-white text-navy",
      format: formatCurrency,
    },
    ...(variant === "cliente"
      ? [
          {
            key: "valorEmitido" as const,
            label: config.resumoEmitidoLabel,
            tone: "border-[#bbf7d0]/80 bg-[#f0fdf4] text-brand-green",
            format: formatCurrency,
          },
        ]
      : []),
    {
      key: "valorPago",
      label: "Pago",
      tone: "border-[#bbf7d0]/80 bg-[#f0fdf4] text-brand-green",
      format: formatCurrency,
    },
    {
      key: "valorEmAberto",
      label: "Em aberto",
      tone: "border-[#fde68a]/80 bg-[#fffbeb] text-[#b45309]",
      format: formatCurrency,
    },
  ];

  return (
    <div className="space-y-5">
      <Panel
        title={variant === "clinica" ? "Mês de vencimento" : "Mês de referência"}
        icon={<IconSearch />}
      >
        <ListagemMesAnoTabs
          selected={mesSelecionado}
          onSelect={onMesChange}
          onYearChange={onYearChange}
          years={
            variant === "clinica"
              ? listAnosAteSeguinte(LISTAGEM_ANO_INICIO)
              : undefined
          }
          disableFutureMonths={variant !== "clinica"}
          ariaLabel={
            variant === "cliente"
              ? "Filtrar faturas pelo mês de referência"
              : "Filtrar custos pelo mês de vencimento"
          }
          monthTitlePrefix={
            variant === "cliente"
              ? "Faturas de"
              : "Vencimentos de"
          }
          showSemVencimentoTab={variant === "clinica"}
          semVencimentoAtivo={semVencimento}
          onSelectSemVencimento={onSemVencimento}
        />

        <div
          className={`mt-3 grid grid-cols-1 items-start gap-x-4 gap-y-3.5 sm:grid-cols-2 ${
            variant === "cliente" ? "lg:grid-cols-2" : ""
          }`}
        >
          <Field label={config.filterLabel}>
            {variant === "cliente" ? (
              <>
                <input
                  className="field-input"
                  list={config.datalistId}
                  placeholder={config.filterPlaceholder}
                  value={filterValue}
                  disabled={disabled}
                  onChange={(e) => onChange(config.filterField, e.target.value)}
                />
                <datalist id={config.datalistId}>
                  {options.clientes.map((c) => (
                    <option key={c.value} value={c.value} label={c.label} />
                  ))}
                </datalist>
              </>
            ) : (
              <>
                <input
                  className="field-input"
                  list={config.datalistId}
                  placeholder={config.filterPlaceholder}
                  value={filterValue}
                  disabled={disabled}
                  onChange={(e) => onChange(config.filterField, e.target.value)}
                />
                <datalist id={config.datalistId}>
                  {options.clinicas.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </>
            )}
          </Field>

          {variant === "cliente" && (
            <Field label="Filtrar status (opcional)">
              <select
                className="field-input"
                value={filters.status}
                disabled={disabled}
                onChange={(e) => onChange("status", e.target.value)}
              >
                <option value="">Todos os status</option>
                {(Object.keys(FATURA_MES_STATUS_LABELS) as FaturaMesStatus[])
                  .filter((status) => status !== "rascunho")
                  .map((status) => (
                    <option key={status} value={status}>
                      {FATURA_MES_STATUS_LABELS[status]}
                    </option>
                  ))}
              </select>
            </Field>
          )}
        </div>

        <p className="mt-3 text-[11px] leading-relaxed text-[#64748b]">
          {config.helpText}
        </p>
        {variant === "clinica" && semVencimento ? (
          <p className="mt-1 text-[11px] leading-relaxed text-[#64748b]">
            O ano selecionado é o ano do fechamento. O vencimento precisa ser
            configurado na clínica. Estes valores não entram nas abas mensais.
          </p>
        ) : null}
      </Panel>

      {lembretes}

      {mesValido && resumo && (
        <Panel
          title={
            variant === "clinica"
              ? semVencimento
                ? `Resumo dos vencimentos · Sem vencimento · ${mesSelecionado.year}`
                : `Resumo dos vencimentos · ${rotuloMesFechamento(filters.mesReferencia)}`
              : "Resumo do mês"
          }
          icon={<IconReceipt />}
          iconTone="green"
        >
          <div
            className={`grid grid-cols-2 gap-3 lg:grid-cols-4 ${
              variant === "cliente" ? "xl:grid-cols-8" : "xl:grid-cols-7"
            }`}
          >
            {resumoCards.map((card) => {
              const value = resumo[card.key];
              const display = card.format
                ? card.format(value)
                : String(value);

              return (
                <div
                  key={card.key}
                  className={`rounded-xl border px-3.5 py-3 shadow-[0_2px_12px_rgba(15,23,42,0.04)] ${card.tone}`}
                >
                  <p className="text-[10px] font-bold uppercase tracking-wide opacity-80">
                    {card.label}
                  </p>
                  <p className="mt-1 text-lg font-extrabold tabular-nums xl:text-xl">
                    {display}
                  </p>
                </div>
              );
            })}
          </div>
        </Panel>
      )}

      <Panel
        title={config.listTitle}
        icon={<ListIcon />}
        iconTone={config.listIconTone}
      >
        {loading && (
          <p className="py-6 text-center text-sm text-app-muted">
            Carregando agendamentos...
          </p>
        )}

        {!loading && !mesValido && (
          <p className="py-6 text-center text-sm text-app-muted">
            {config.invalidMonth}
          </p>
        )}

        {!loading && mesValido && rows.length === 0 && (
          <p className="py-6 text-center text-sm text-app-muted">
            {config.emptyNone}
            {filterValue.trim() || statusFilterActive ? config.emptyFiltered : ""}.
          </p>
        )}

        {!loading && mesValido && rows.length > 0 && (
          <div className="-mx-5 overflow-x-auto px-5">
            <table
              className={`w-full border-collapse ${
                variant === "clinica" ? "min-w-[1080px]" : "min-w-[1020px]"
              }`}
            >
              <thead>
                <tr className="border-b border-[#e2e8f0] bg-gradient-to-b from-[#f8fafc] to-[#f1f5f9]">
                  {(variant === "clinica"
                    ? [
                        "Clínica",
                        "Período dos exames",
                        "Fechamento",
                        "Vencimento",
                        "Agendamentos",
                        "Exames",
                        "Valor total",
                        "Status",
                        "Ações",
                      ]
                    : [
                        config.entityColumn,
                        "Período",
                        "Agendamentos",
                        "Exames",
                        "Treinamentos",
                        "Valor total",
                        "Status",
                        "Ações",
                      ]
                  ).map((h) => (
                    <th
                      key={h}
                      className="px-2.5 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-[#64748b]"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const venc = showVencimento ? vencimentoDaLinha(row) : null;
                  return (
                  <tr
                    key={
                      row.fatura?.id ??
                      `aberta-${row.referenciaNome}-${row.periodoLabel}`
                    }
                    className="border-b border-[#eef2f7]/80 transition-colors hover:bg-[#f0f4ff]/40"
                  >
                    <td
                      className="max-w-[180px] truncate px-2.5 py-2 text-xs font-semibold text-navy"
                      title={row.referenciaNome}
                    >
                      {row.referenciaNome}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2 text-xs text-[#64748b]">
                      {variant === "clinica" && row.periodoInicio && row.periodoFim
                        ? `${formatDateBR(row.periodoInicio)} a ${formatDateBR(row.periodoFim)}`
                        : row.periodoLabel}
                    </td>
                    {variant === "clinica" ? (
                      <td className="whitespace-nowrap px-2.5 py-2 text-xs text-[#64748b]">
                        {formatDateBR(row.dataFechamento)}
                      </td>
                    ) : null}
                    {venc ? (
                      <td className="whitespace-nowrap px-2.5 py-2 text-xs">
                        <span
                          className={`font-semibold ${vencimentoToneClass(venc.tone)}`}
                          title={venc.detalhe ?? undefined}
                        >
                          {venc.titulo}
                        </span>
                      </td>
                    ) : null}
                    <td className="px-2.5 py-2 text-xs tabular-nums text-[#64748b]">
                      {row.qtdAgendamentos}
                    </td>
                    <td className="px-2.5 py-2 text-xs tabular-nums text-[#64748b]">
                      {row.qtdExames}
                    </td>
                    {variant === "cliente" ? (
                      <td className="px-2.5 py-2 text-xs tabular-nums text-[#64748b]">
                        {row.qtdTreinamentos ?? 0}
                      </td>
                    ) : null}
                    <td className="whitespace-nowrap px-2.5 py-2 text-xs font-semibold tabular-nums text-navy">
                      {formatCurrency(row.valorTotal)}
                    </td>
                    <td className="px-2.5 py-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {row.pagamentoAvista ? (
                            <span className="inline-block rounded-md bg-brand-green-soft px-2 py-0.5 text-[10px] font-bold text-brand-green">
                              {CUSTOS_CLINICA_STATUS_A_VISTA_PAGO}
                            </span>
                          ) : (
                            statusBadge(row.status, config.statusLabels)
                          )}
                          {variant === "cliente" && row.fatura ? (
                            <FaturaEnvioEmailIndicator fatura={row.fatura} />
                          ) : null}
                        </div>
                        {row.status === "necessita_reemissao" && (
                          <p className="max-w-[180px] text-[10px] font-medium leading-snug text-[#b45309]">
                            {FATURA_ALTERACAO_POS_EMISSAO_MSG}
                          </p>
                        )}
                        {variant === "cliente" &&
                        row.fatura?.fatura_lembrete_ultimo_em ? (
                          <button
                            type="button"
                            className="max-w-[220px] text-left text-[10px] font-medium leading-snug text-brand-blue hover:underline"
                            onClick={() =>
                              onConsultarLembrete?.(row.fatura!.id)
                            }
                          >
                            {textoUltimoLembrete(
                              row.fatura.fatura_lembrete_ultimo_em
                            )}
                          </button>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-2.5 py-2">
                      <FaturasMesRowActions
                        variant={variant}
                        row={row}
                        saving={saving}
                        onVisualizarAgendamentos={onVisualizarAgendamentos}
                        onEmitir={onEmitir}
                        onVisualizarFatura={onVisualizarFatura}
                        onGerarPdf={onGerarPdf}
                        onCancelar={onCancelar}
                        onMarcarPago={onMarcarPago}
                        onEditarPagamento={onEditarPagamento}
                        onMarcarPendente={onMarcarPendente}
                        onVerComprovante={onVerComprovante}
                        onVerFaturaClinica={onVerFaturaClinica}
                        onReemitir={onReemitir}
                        onReabrirConferencia={onReabrirConferencia}
                        onEnviarEmail={onEnviarEmail}
                        onEnviarLembrete={onEnviarLembrete}
                        onAjustarPeriodo={onAjustarPeriodo}
                      />
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
