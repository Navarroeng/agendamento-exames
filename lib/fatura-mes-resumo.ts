import { isValidMonthYearBR, parseMonthYearBRToIsoRange } from "@/lib/agendamento-datetime";
import { getCurrentMonthReferenceBR } from "@/lib/month-reference-options";
import {
  EMPTY_FATURA_FILTERS,
  faturaMatchesMesReferencia,
  filterAgendamentosDaReferenciaFatura,
  filterAgendamentosFatura,
  formatPeriodoFatura,
  type FaturaFilters,
} from "@/lib/fatura-filters";
import {
  filterAgendamentosElegiveisFatura,
  isValorTotalFaturavel,
} from "@/lib/fatura-elegibilidade";
import { formatDateBR } from "@/lib/format";
import {
  normalizeNomeEmpresaFatura,
  resolveClienteFromCatalog,
  type ClienteCatalogItem,
} from "@/lib/fatura-empresa-match";
import {
  treinamentoContaNoResumoDaFatura,
  treinamentoElegivelParaFatura,
  type TreinamentoCompetenciaFatura,
} from "@/lib/treinamento-financeiro";
import {
  buildFaturaItensFromAgendamentos,
  calcTotalFaturaItens,
} from "@/lib/fatura-mappers";
import {
  FATURA_STATUS_INATIVOS,
  faturaStatusContaNoResumoEmitido,
  faturaStatusHistoricoInativo,
  mesReferenciaBRFromFatura,
} from "@/lib/fatura-reemissao";
import type { AgendamentoWithExames, FaturaRecord, FaturaTipo } from "@/lib/types";
import {
  dataIsoNoMes,
  dataOcupadaPorOutroFechamento,
  dataVencimentoFechamento,
  exameChave,
  fechamentoDoVencimento,
  mesFechamentoDaFatura,
  indexClinicasCiclo,
  normalizarNomeClinica,
  parseMesReferenciaBR,
  periodoFechamentoClinica,
  dataAgendamentoIso,
  dataNoPeriodo,
  diasNoMes,
  isoDataCivil,
  type ClinicaCicloConfig,
  type PeriodoRegistradoClinica,
} from "@/lib/clinica-fechamento";
import {
  filtrarAgendamentosFechamentoMensalClinica,
  pagamentoClinicaAvista,
} from "@/lib/clinica-condicao-pagamento";
import {
  custosClinicaConferido,
  custosClinicaEmAberto,
  deriveFaturaMesStatusClinica,
  faturaCustosCongelada,
} from "@/lib/custos-clinicas-conferencia";

export type FaturaMesStatus =
  | "aberta_emissao"
  | "rascunho"
  | "emitida"
  | "vencida"
  | "paga"
  | "cancelada"
  | "necessita_reemissao"
  | "substituida"
  | "reemitida";

/** @deprecated Use FaturaMesStatus */
export type FaturaClienteMesStatus = FaturaMesStatus;

export interface FaturaMesRow {
  referenciaNome: string;
  periodoLabel: string;
  periodoInicio?: string | null;
  periodoFim?: string | null;
  dataFechamento?: string | null;
  dataVencimento?: string | null;
  clinicaId?: string | null;
  /** Competência de fechamento (MM/AAAA). Independente da aba de vencimento. */
  mesFechamento?: string | null;
  qtdAgendamentos: number;
  qtdExames: number;
  /** Treinamentos elegíveis da competência, ou já vinculados a esta fatura. */
  qtdTreinamentos?: number;
  valorTotal: number;
  fatura: FaturaRecord | null;
  status: FaturaMesStatus;
  alteracaoPosEmissao?: boolean;
  /**
   * Clínica cujo cadastro atual é à vista. A linha usa o mês do exame,
   * o status exibido é “À vista - Pago” e o valor entra em Pago.
   * Não grava baixa nem altera o fechamento salvo.
   */
  pagamentoAvista?: boolean;
}

export type ItemResumoCustoClinica = {
  faturaId: string;
  agendamentoId: string | null;
  exameNome: string;
  valorTotal: number;
  data: string;
};

export type OpcoesResumoClinicas = {
  /** Usa o ciclo de cada clínica. Sem a opção, o mês civil permanece. */
  porFechamento?: boolean;
  /**
   * A aba é o mês de vencimento. O período e o fechamento continuam os do ciclo.
   * Não grava essa posição de volta na competência da fatura.
   */
  porVencimento?: boolean;
  /** Clínicas sem dia de vencimento, no ano de fechamento informado. */
  semVencimento?: boolean;
  anoFechamento?: number;
  clinicas?: ClinicaCicloConfig[];
  periodosRegistrados?: PeriodoRegistradoClinica[];
  itensPorFatura?: ReadonlyMap<string, ItemResumoCustoClinica[]>;
};

/** @deprecated Use FaturaMesRow */
export interface ClienteFaturaMesRow extends FaturaMesRow {
  clienteNome: string;
}

export interface FaturaMesResumoGeral {
  totalReferencias: number;
  totalAgendamentos: number;
  totalExames: number;
  totalTreinamentos: number;
  valorPrevisto: number;
  valorEmitido: number;
  valorPago: number;
  valorEmAberto: number;
}

export const FATURA_MES_STATUS_LABELS: Record<FaturaMesStatus, string> = {
  aberta_emissao: "Aberta para emissão",
  rascunho: "Rascunho",
  emitida: "Emitida",
  vencida: "Vencida",
  paga: "Paga",
  cancelada: "Cancelada",
  necessita_reemissao: "Necessita reemissão",
  substituida: "Substituída",
  reemitida: "Reemitida",
};

/** @deprecated Use FATURA_MES_STATUS_LABELS */
export const FATURA_CLIENTE_MES_STATUS_LABELS = FATURA_MES_STATUS_LABELS;

export { FATURA_MES_STATUS_LABELS_CLINICA } from "@/lib/custos-clinicas-conferencia";

export function getCurrentMonthYearBR(): string {
  return getCurrentMonthReferenceBR();
}

function normalizeReferencia(value: string): string {
  return value.trim().toLowerCase();
}

function matchesReferenciaFilter(nome: string, filter: string): boolean {
  const f = filter.trim().toLowerCase();
  if (!f) return true;
  return nome.toLowerCase().includes(f);
}

export function deriveFaturaMesStatus(
  fatura: FaturaRecord | null
): FaturaMesStatus {
  if (!fatura) return "aberta_emissao";
  if (fatura.status === "cancelada") return "cancelada";
  if (fatura.status === "substituida") return "substituida";
  if (fatura.status === "reemitida") return "reemitida";
  if (fatura.status === "necessita_reemissao") return "necessita_reemissao";
  // Rascunho = aberta para emissão (cancelar emissão reabre neste estado).
  if (fatura.status === "rascunho") return "aberta_emissao";
  if (fatura.status === "vencida") {
    return fatura.pago ? "paga" : "vencida";
  }
  if (fatura.status === "emitida") {
    return fatura.pago ? "paga" : "emitida";
  }
  return "emitida";
}

/** @deprecated Use deriveFaturaMesStatus */
export const deriveClienteMesStatus = deriveFaturaMesStatus;

export function findFaturaReferenciaMes(
  faturas: FaturaRecord[],
  tipo: FaturaTipo,
  referenciaNome: string,
  mesReferencia: string
): FaturaRecord | null {
  const matches = faturas.filter(
    (f) =>
      f.tipo === tipo &&
      normalizeReferencia(f.referencia_nome) ===
        normalizeReferencia(referenciaNome) &&
      faturaMatchesMesReferencia(f, mesReferencia)
  );

  if (matches.length === 0) return null;

  const active = matches.filter(
    (f) => !FATURA_STATUS_INATIVOS.includes(f.status)
  );
  const pool = active.length > 0 ? active : matches;

  const emitida = pool.find((f) => f.status === "emitida");
  if (emitida) return emitida;

  const vencida = pool.find((f) => f.status === "vencida");
  if (vencida) return vencida;

  const necessita = pool.find((f) => f.status === "necessita_reemissao");
  if (necessita) return necessita;

  const rascunho = pool.find((f) => f.status === "rascunho");
  if (rascunho) return rascunho;

  return pool[0] ?? null;
}

/** @deprecated Use findFaturaReferenciaMes */
export function findFaturaClienteMes(
  faturas: FaturaRecord[],
  clienteNome: string,
  mesReferencia: string
): FaturaRecord | null {
  return findFaturaReferenciaMes(
    faturas,
    "cliente",
    clienteNome,
    mesReferencia
  );
}

/** Ordem alfabética por referência (pt-BR, sem diferenciar maiúsculas). */
export function compareFaturaMesReferenciaAsc(
  a: Pick<FaturaMesRow, "referenciaNome">,
  b: Pick<FaturaMesRow, "referenciaNome">
): number {
  return a.referenciaNome.localeCompare(b.referenciaNome, "pt-BR", {
    sensitivity: "base",
  });
}

/** @deprecated Use compareFaturaMesReferenciaAsc */
export const compareClienteFaturaMesNomeAsc = compareFaturaMesReferenciaAsc;

function compareFaturaMesRows(a: FaturaMesRow, b: FaturaMesRow): number {
  const byReferencia = compareFaturaMesReferenciaAsc(a, b);
  if (byReferencia !== 0) return byReferencia;

  const numA = a.fatura?.numero ?? "";
  const numB = b.fatura?.numero ?? "";
  if (numA && numB) {
    const byNumero = numA.localeCompare(numB, "pt-BR", { sensitivity: "base" });
    if (byNumero !== 0) return byNumero;
  }

  return a.periodoLabel.localeCompare(b.periodoLabel, "pt-BR", {
    sensitivity: "base",
  });
}

/** Entra na listagem operacional somente com total faturável (>= R$ 1,00). */
export function isReferenciaFaturavelNoMes(valorTotal: number): boolean {
  return isValorTotalFaturavel(valorTotal);
}

/** Linha ativa exige ao menos um agendamento elegível no período. */
export function rowPossuiAgendamentosValidos(
  row: Pick<FaturaMesRow, "qtdAgendamentos">
): boolean {
  return row.qtdAgendamentos > 0;
}

function isRowAtivaNoResumo(row: FaturaMesRow): boolean {
  if (row.fatura?.tipo === "clinica" && faturaCustosCongelada(row.fatura)) {
    if (faturaStatusHistoricoInativo(row.fatura.status)) return false;
    return isReferenciaFaturavelNoMes(row.valorTotal);
  }
  if (!rowPossuiAgendamentosValidos(row) && (row.qtdTreinamentos ?? 0) <= 0) {
    return false;
  }
  if (row.fatura && faturaStatusHistoricoInativo(row.fatura.status)) {
    return false;
  }
  // Competência sem valor faturável atual não aparece na listagem operacional
  // (ex.: fatura reaberta cujo total ficou R$ 0,00). Histórico permanece no banco.
  if (!isReferenciaFaturavelNoMes(row.valorTotal)) {
    return false;
  }
  return true;
}

function filterRowsFaturaveis(rows: FaturaMesRow[]): FaturaMesRow[] {
  return rows.filter(isRowAtivaNoResumo);
}

export const PERIODO_COMPLETO_LABEL = "Todo o período";

/** @deprecated Use isReferenciaFaturavelNoMes */
export const isClienteFaturavelNoMes = isReferenciaFaturavelNoMes;

function buildMetricsFromAgendamentos(
  ags: AgendamentoWithExames[],
  tipo: FaturaTipo
): Pick<FaturaMesRow, "qtdAgendamentos" | "qtdExames" | "valorTotal"> {
  const itens = buildFaturaItensFromAgendamentos(ags, tipo);
  const agendamentosComExameFaturavel = new Set(
    itens.map((item) => item.agendamento_id).filter(Boolean)
  );
  return {
    qtdAgendamentos: agendamentosComExameFaturavel.size,
    qtdExames: itens.length,
    valorTotal: calcTotalFaturaItens(itens),
  };
}

function agendamentosReferenciaMes(
  agendamentos: AgendamentoWithExames[],
  mesReferencia: string,
  referenciaNome: string,
  referenciaField: "cliente" | "clinica",
  opts?: {
    referenciaId?: string | null;
    clientesCatalog?: ClienteCatalogItem[];
  }
): AgendamentoWithExames[] {
  return filterAgendamentosDaReferenciaFatura(agendamentos, {
    mesReferencia,
    tipo: referenciaField === "cliente" ? "cliente" : "clinica",
    referenciaNome,
    referenciaId: opts?.referenciaId,
    clientesCatalog: opts?.clientesCatalog,
  });
}

function metricasCustoCongelado(
  fatura: FaturaRecord,
  itens: ItemResumoCustoClinica[] | undefined
): Pick<FaturaMesRow, "qtdAgendamentos" | "qtdExames" | "valorTotal"> {
  if (itens && itens.length > 0) {
    const agendamentos = new Set(
      itens.map((item) => item.agendamentoId).filter((id): id is string => Boolean(id))
    );
    return {
      qtdAgendamentos: agendamentos.size,
      qtdExames: itens.length,
      valorTotal: Number(fatura.valor_total),
    };
  }
  return {
    qtdAgendamentos: fatura.total_agendamentos ?? 0,
    qtdExames: fatura.total_exames,
    valorTotal: Number(fatura.valor_total),
  };
}

function rotuloPeriodoIso(inicio: string | null, fim: string | null): string {
  if (inicio && fim) return `${formatDateBR(inicio)} a ${formatDateBR(fim)}`;
  return "—";
}

function buildRowFromFatura(
  fatura: FaturaRecord,
  agendamentos: AgendamentoWithExames[],
  mesReferencia: string,
  periodoLabel: string,
  tipo: FaturaTipo,
  referenciaField: "cliente" | "clinica",
  clientesCatalog?: ClienteCatalogItem[]
): FaturaMesRow {
  const referenciaNome = fatura.referencia_nome.trim() || "—";
  if (tipo === "clinica" && faturaCustosCongelada(fatura)) {
    const metrics = metricasCustoCongelado(fatura, undefined);
    const inicio = fatura.periodo_inicio;
    const fim = fatura.periodo_fim;
    return {
      referenciaNome,
      periodoLabel:
        inicio && fim ? rotuloPeriodoIso(inicio, fim) : periodoLabel,
      periodoInicio: inicio,
      periodoFim: fim,
      dataFechamento: fatura.data_fechamento ?? fim,
      dataVencimento: fatura.data_vencimento,
      ...metrics,
      fatura,
      status: deriveFaturaMesStatusClinica(fatura),
    };
  }
  const mesAgendamentos =
    mesReferencia.trim() || mesReferenciaBRFromFatura(fatura) || "";
  const ags = mesAgendamentos
    ? agendamentosReferenciaMes(
        agendamentos,
        mesAgendamentos,
        referenciaNome,
        referenciaField,
        {
          referenciaId: fatura.referencia_id,
          clientesCatalog,
        }
      )
    : [];

  const metrics = buildMetricsFromAgendamentos(ags, tipo);

  return {
    referenciaNome,
    periodoLabel,
    qtdAgendamentos: metrics.qtdAgendamentos,
    qtdExames: metrics.qtdExames,
    valorTotal: metrics.valorTotal,
    fatura,
    status:
      tipo === "clinica"
        ? deriveFaturaMesStatusClinica(fatura)
        : deriveFaturaMesStatus(fatura),
  };
}

function computeResumo(
  rows: FaturaMesRow[],
  tipo: FaturaTipo = "cliente"
): FaturaMesResumoGeral {
  const referencias = new Set(
    rows.map((row) => normalizeReferencia(row.referenciaNome))
  );

  let valorEmitido = 0;
  let valorPago = 0;
  let valorEmAberto = 0;

  rows.forEach((row) => {
    const valor = Number(row.valorTotal);

    if (tipo === "clinica") {
      if (row.pagamentoAvista) {
        valorPago += valor;
        return;
      }
      if (row.fatura?.pago || custosClinicaConferido(row.fatura)) {
        valorPago += valor;
      } else if (custosClinicaEmAberto(row.fatura)) {
        valorEmAberto += valor;
      }
      return;
    }

    if (!row.fatura || !faturaStatusContaNoResumoEmitido(row.fatura.status)) {
      return;
    }
    // Emitido, pago e em aberto usam o valor gravado na fatura.
    // O previsto continua sendo o total atual dos agendamentos.
    const valorRegistrado = Number(row.fatura.valor_total);
    if (!Number.isFinite(valorRegistrado)) return;
    valorEmitido += valorRegistrado;
    if (row.fatura.pago) {
      valorPago += valorRegistrado;
    } else {
      valorEmAberto += valorRegistrado;
    }
  });

  const valorPrevisto = rows.reduce((sum, row) => {
    if (row.fatura && faturaStatusHistoricoInativo(row.fatura.status)) {
      return sum;
    }
    return sum + row.valorTotal;
  }, 0);

  return {
    totalReferencias: referencias.size,
    totalAgendamentos: rows.reduce((sum, row) => sum + row.qtdAgendamentos, 0),
    totalExames: rows.reduce((sum, row) => sum + row.qtdExames, 0),
    totalTreinamentos: rows.reduce((sum, row) => sum + (row.qtdTreinamentos ?? 0), 0),
    valorPrevisto,
    valorEmitido,
    valorPago,
    valorEmAberto,
  };
}

function buildResumoPeriodoCompleto(
  agendamentos: AgendamentoWithExames[],
  faturas: FaturaRecord[],
  tipo: FaturaTipo,
  referenciaFilter: string,
  referenciaField: "cliente" | "clinica",
  clientesCatalog?: ClienteCatalogItem[]
): { rows: FaturaMesRow[]; resumo: FaturaMesResumoGeral } {
  const faturasDoTipo = faturas.filter((f) => f.tipo === tipo);

  const rows = faturasDoTipo
    .filter((fatura) =>
      matchesReferenciaFilter(fatura.referencia_nome, referenciaFilter)
    )
    .map((fatura) => {
      const mesBR = mesReferenciaBRFromFatura(fatura) ?? "";
      const periodoLabel = mesBR
        ? formatPeriodoFatura(mesBR)
        : PERIODO_COMPLETO_LABEL;

      return buildRowFromFatura(
        fatura,
        agendamentos,
        mesBR,
        periodoLabel,
        tipo,
        referenciaField,
        clientesCatalog
      );
    });

  const rowsFaturaveis = filterRowsFaturaveis(rows);
  rowsFaturaveis.sort(compareFaturaMesRows);

  return { rows: rowsFaturaveis, resumo: computeResumo(rowsFaturaveis, tipo) };
}

function buildResumoMesInterno(
  agendamentos: AgendamentoWithExames[],
  faturas: FaturaRecord[],
  mesReferencia: string,
  tipo: FaturaTipo,
  referenciaFilter: string,
  referenciaField: "cliente" | "clinica",
  clientesCatalog?: ClienteCatalogItem[],
  treinamentos: TreinamentoCompetenciaFatura[] = []
): { rows: FaturaMesRow[]; resumo: FaturaMesResumoGeral } | null {
  if (!isValidMonthYearBR(mesReferencia)) return null;

  const filters: FaturaFilters = {
    ...EMPTY_FATURA_FILTERS,
    mesReferencia,
    ...(referenciaField === "cliente"
      ? { cliente: referenciaFilter }
      : { clinica: referenciaFilter }),
  };
  // Busca de UI permanece parcial; o pertencimento à fatura é exato em buildRowFromFatura.
  const agsDoMes = filterAgendamentosFatura(agendamentos, filters);
  const byReferencia = new Map<string, AgendamentoWithExames[]>();

  agsDoMes.forEach((ag) => {
    const nome =
      (referenciaField === "cliente"
        ? ag.cliente_nome
        : ag.clinica_nome)?.trim() || "—";
    const list = byReferencia.get(nome) ?? [];
    list.push(ag);
    byReferencia.set(nome, list);
  });

  const periodoLabel = formatPeriodoFatura(mesReferencia);
  const faturasDoTipo = faturas.filter((f) => f.tipo === tipo);

  const faturasMes = faturasDoTipo.filter(
    (fatura) =>
      faturaMatchesMesReferencia(fatura, mesReferencia) &&
      matchesReferenciaFilter(fatura.referencia_nome, referenciaFilter)
  );

  const rowsFromFaturas = faturasMes.map((fatura) =>
    buildRowFromFatura(
      fatura,
      agendamentos,
      mesReferencia,
      periodoLabel,
      tipo,
      referenciaField,
      clientesCatalog
    )
  );

  // Faturas inativas (ex.: cancelada antiga) não “ocupam” o cliente no mês —
  // senão a linha some da lista (filtrada) e também não gera “Aberta para emissão”.
  const clientesComFatura = new Set(
    faturasMes
      .filter((fatura) => !faturaStatusHistoricoInativo(fatura.status))
      .map((fatura) => normalizeReferencia(fatura.referencia_nome))
  );

  const rowsAbertas: FaturaMesRow[] = Array.from(byReferencia.entries())
    .filter(([referenciaNome]) => {
      return !clientesComFatura.has(normalizeReferencia(referenciaNome));
    })
    .map(([referenciaNome, ags]) => {
      const metrics = buildMetricsFromAgendamentos(ags, tipo);
      return {
        referenciaNome,
        periodoLabel,
        ...metrics,
        fatura: null,
        status: "aberta_emissao" as const,
      };
    });

  const periodoLabelAtual = formatPeriodoFatura(mesReferencia);
  const combinadas =
    tipo === "cliente"
      ? aplicarTreinamentosNoResumoCliente(
          [...rowsFromFaturas, ...rowsAbertas],
          treinamentos,
          mesReferencia,
          periodoLabelAtual,
          clientesCatalog,
          referenciaFilter
        )
      : [...rowsFromFaturas, ...rowsAbertas];
  const rows = filterRowsFaturaveis(combinadas);
  rows.sort(compareFaturaMesRows);

  return { rows, resumo: computeResumo(rows, tipo) };
}

function nomeEmpresaTreinamento(
  treinamento: TreinamentoCompetenciaFatura,
  catalog?: ClienteCatalogItem[]
): string {
  const porId = catalog?.find((cliente) => cliente.id === treinamento.clienteId);
  return (porId?.nome || treinamento.clienteNome || "—").trim() || "—";
}

function treinamentoPertenceALinha(
  treinamento: TreinamentoCompetenciaFatura,
  row: FaturaMesRow,
  catalog?: ClienteCatalogItem[]
): boolean {
  const nomeLinha = normalizeNomeEmpresaFatura(row.referenciaNome);
  const nomeCatalogo = normalizeNomeEmpresaFatura(
    nomeEmpresaTreinamento(treinamento, catalog)
  );
  const nomeRegistro = normalizeNomeEmpresaFatura(treinamento.clienteNome);
  if (nomeLinha && (nomeLinha === nomeCatalogo || nomeLinha === nomeRegistro)) return true;
  const idLinha = resolveClienteFromCatalog(catalog, row.referenciaNome)?.id ?? "";
  return Boolean(treinamento.clienteId) && idLinha === treinamento.clienteId;
}

function somarCentavosNoTotal(valorReais: number, centavos: number): number {
  return (Math.round(Number(valorReais) * 100) + centavos) / 100;
}

/**
 * Soma ao cliente os treinamentos da mesma competência.
 * Pendente sem fatura entra na prévia. O que já está nesta fatura permanece nela.
 * A revisar e sem cobrança não alteram o total.
 */
function aplicarTreinamentosNoResumoCliente(
  rows: FaturaMesRow[],
  treinamentos: TreinamentoCompetenciaFatura[],
  mesReferencia: string,
  periodoLabel: string,
  catalog: ClienteCatalogItem[] | undefined,
  referenciaFilter: string
): FaturaMesRow[] {
  const range = parseMonthYearBRToIsoRange(mesReferencia);
  if (!range) return rows;
  const periodo = { inicio: range.inicio, fim: range.fim };
  const usados = new Set<string>();
  const saida = rows.map((row) => {
    const daLinha = treinamentos.filter((treinamento) => {
      if (usados.has(treinamento.id)) return false;
      if (!treinamentoPertenceALinha(treinamento, row, catalog)) return false;
      if (
        treinamento.faturaAtivaId &&
        row.fatura?.id === treinamento.faturaAtivaId
      ) {
        return treinamentoContaNoResumoDaFatura(
          treinamento,
          periodo,
          row.fatura.id
        );
      }
      if (treinamento.faturaAtivaId) return false;
      if (row.fatura && faturaStatusHistoricoInativo(row.fatura.status)) return false;
      return treinamentoElegivelParaFatura(treinamento, periodo);
    });
    for (const treinamento of daLinha) usados.add(treinamento.id);
    const centavos = daLinha.reduce(
      (soma, treinamento) => soma + (treinamento.valorCentavos ?? 0),
      0
    );
    return {
      ...row,
      qtdTreinamentos: daLinha.length,
      valorTotal: somarCentavosNoTotal(row.valorTotal, centavos),
    };
  });

  const grupos = new Map<string, TreinamentoCompetenciaFatura[]>();
  for (const treinamento of treinamentos) {
    if (usados.has(treinamento.id)) continue;
    if (!treinamentoElegivelParaFatura(treinamento, periodo)) continue;
    const nome = nomeEmpresaTreinamento(treinamento, catalog);
    if (!matchesReferenciaFilter(nome, referenciaFilter)) continue;
    const chave = treinamento.clienteId || normalizeNomeEmpresaFatura(nome);
    const lista = grupos.get(chave) ?? [];
    lista.push(treinamento);
    grupos.set(chave, lista);
  }

  for (const grupo of Array.from(grupos.values())) {
    const centavos = grupo.reduce(
      (soma, treinamento) => soma + (treinamento.valorCentavos ?? 0),
      0
    );
    saida.push({
      referenciaNome: nomeEmpresaTreinamento(grupo[0], catalog),
      periodoLabel,
      qtdAgendamentos: 0,
      qtdExames: 0,
      qtdTreinamentos: grupo.length,
      valorTotal: centavos / 100,
      fatura: null,
      status: "aberta_emissao",
    });
  }

  return saida;
}

export function buildResumoClientesMes(
  agendamentos: AgendamentoWithExames[],
  faturas: FaturaRecord[],
  mesReferencia: string,
  clienteFilter = "",
  clientesCatalog?: ClienteCatalogItem[],
  treinamentos: TreinamentoCompetenciaFatura[] = []
): { rows: ClienteFaturaMesRow[]; resumo: FaturaMesResumoGeral } | null {
  if (!mesReferencia.trim()) {
    const result = buildResumoPeriodoCompleto(
      agendamentos,
      faturas,
      "cliente",
      clienteFilter,
      "cliente",
      clientesCatalog
    );
    return {
      resumo: result.resumo,
      rows: result.rows.map((row) => ({
        ...row,
        clienteNome: row.referenciaNome,
      })),
    };
  }

  const result = buildResumoMesInterno(
    agendamentos,
    faturas,
    mesReferencia,
    "cliente",
    clienteFilter,
    "cliente",
    clientesCatalog,
    treinamentos
  );
  if (!result) return null;
  return {
    resumo: result.resumo,
    rows: result.rows.map((row) => ({
      ...row,
      clienteNome: row.referenciaNome,
    })),
  };
}

function semExamesJaVinculados(
  ag: AgendamentoWithExames,
  bloqueados: Set<string>
): AgendamentoWithExames | null {
  const exames = (ag.agendamento_exames ?? []).filter(
    (exame) => !bloqueados.has(exameChave(ag.id, exame.tipo_exame))
  );
  if (exames.length === 0) return null;
  if (exames.length === (ag.agendamento_exames ?? []).length) return ag;
  return { ...ag, agendamento_exames: exames };
}

function buildResumoPorFechamento(
  agendamentos: AgendamentoWithExames[],
  faturas: FaturaRecord[],
  mesReferencia: string,
  clinicaFilter: string,
  opcoes: OpcoesResumoClinicas
): { rows: FaturaMesRow[]; resumo: FaturaMesResumoGeral } | null {
  const alvo = parseMesReferenciaBR(mesReferencia);
  if (!alvo) return null;

  const configs = indexClinicasCiclo(opcoes.clinicas ?? []);
  const periodos = opcoes.periodosRegistrados ?? [];
  const itensPorFatura = opcoes.itensPorFatura;
  const elegiveis = filterAgendamentosElegiveisFatura(agendamentos);
  const faturasMes = faturas.filter(
    (fatura) =>
      fatura.tipo === "clinica" &&
      faturaMatchesMesReferencia(fatura, mesReferencia) &&
      matchesReferenciaFilter(fatura.referencia_nome, clinicaFilter)
  );

  const nomes = new Map<string, string>();
  for (const fatura of faturasMes) {
    const key = normalizarNomeClinica(fatura.referencia_nome);
    if (key) nomes.set(key, fatura.referencia_nome.trim());
  }

  function faturaDoNome(key: string): FaturaRecord | null {
    return findFaturaReferenciaMes(
      faturasMes,
      "clinica",
      nomes.get(key) ?? key,
      mesReferencia
    );
  }

  for (const ag of elegiveis) {
    const nome = ag.clinica_nome?.trim() || "";
    if (!nome || !matchesReferenciaFilter(nome, clinicaFilter)) continue;
    const key = normalizarNomeClinica(nome);
    const config = configs.get(key) ?? null;
    const fatura = faturaDoNome(key);
    if (fatura && faturaCustosCongelada(fatura)) {
      nomes.set(key, fatura.referencia_nome.trim());
      continue;
    }
    const salvo =
      fatura?.periodo_inicio && fatura.periodo_fim
        ? {
            inicio: fatura.periodo_inicio,
            fim: fatura.periodo_fim,
            dataFechamento: fatura.data_fechamento ?? fatura.periodo_fim,
          }
        : null;
    const canonico = periodoFechamentoClinica({
      ano: alvo.ano,
      mes: alvo.mes,
      fechamentoApuracao: config?.fechamentoApuracao,
      diaFechamento: config?.diaFechamento,
    });
    const periodo = salvo ?? canonico;
    const data = dataAgendamentoIso(ag.data_agendamento);
    if (!dataNoPeriodo(data, periodo.inicio, periodo.fim)) continue;
    if (
      dataOcupadaPorOutroFechamento({
        dataIso: data,
        nomeClinica: nome,
        clinicaId: config?.id,
        mesFechamentoIso: alvo.iso,
        faturaIdAtual: fatura?.id,
        periodoSalvoNestaCompetencia: Boolean(salvo),
        periodos,
        config,
      })
    ) {
      continue;
    }
    nomes.set(key, nome);
  }

  const rows: FaturaMesRow[] = [];
  for (const [key, nome] of Array.from(nomes.entries())) {
    const config = configs.get(key) ?? null;
    const fatura = findFaturaReferenciaMes(
      faturasMes,
      "clinica",
      nome,
      mesReferencia
    );
    const salvo =
      fatura?.periodo_inicio && fatura.periodo_fim
        ? {
            inicio: fatura.periodo_inicio,
            fim: fatura.periodo_fim,
            dataFechamento: fatura.data_fechamento ?? fatura.periodo_fim,
          }
        : null;
    const canonico = periodoFechamentoClinica({
      ano: alvo.ano,
      mes: alvo.mes,
      fechamentoApuracao: config?.fechamentoApuracao,
      diaFechamento: config?.diaFechamento,
    });
    const periodo = salvo ?? canonico;
    const vencimentoCalculado = dataVencimentoFechamento({
      diaVencimento: config?.diaVencimento,
      anoFechamento: alvo.ano,
      mesFechamento: alvo.mes,
      vencimentoMes: config?.vencimentoMes,
    });
    const dataVencimento =
      fatura?.data_vencimento && (faturaCustosCongelada(fatura) || salvo)
        ? fatura.data_vencimento
        : (vencimentoCalculado?.iso ?? null);

    if (fatura && faturaCustosCongelada(fatura)) {
      const metrics = metricasCustoCongelado(
        fatura,
        itensPorFatura?.get(fatura.id)
      );
      rows.push({
        referenciaNome: fatura.referencia_nome.trim() || nome,
        periodoLabel: rotuloPeriodoIso(periodo.inicio, periodo.fim),
        periodoInicio: periodo.inicio,
        periodoFim: periodo.fim,
        dataFechamento: periodo.dataFechamento,
        dataVencimento: fatura.data_vencimento,
        clinicaId: fatura.referencia_id ?? config?.id ?? null,
        ...metrics,
        fatura,
        status: deriveFaturaMesStatusClinica(fatura),
      });
      continue;
    }

    const bloqueados = new Set<string>();
    if (itensPorFatura) {
      for (const [faturaId, itens] of Array.from(itensPorFatura.entries())) {
        if (fatura && faturaId === fatura.id) continue;
        for (const item of itens) {
          bloqueados.add(exameChave(item.agendamentoId, item.exameNome));
        }
      }
    }

    const ags: AgendamentoWithExames[] = [];
    for (const ag of elegiveis) {
      if (normalizarNomeClinica(ag.clinica_nome) !== key) continue;
      const data = dataAgendamentoIso(ag.data_agendamento);
      if (!dataNoPeriodo(data, periodo.inicio, periodo.fim)) continue;
      if (
        dataOcupadaPorOutroFechamento({
          dataIso: data,
          nomeClinica: nome,
          clinicaId: config?.id,
          mesFechamentoIso: alvo.iso,
          faturaIdAtual: fatura?.id,
          periodoSalvoNestaCompetencia: Boolean(salvo),
          periodos,
          config,
        })
      ) {
        continue;
      }
      const livre = semExamesJaVinculados(ag, bloqueados);
      if (livre) ags.push(livre);
    }

    const metrics = buildMetricsFromAgendamentos(ags, "clinica");
    rows.push({
      referenciaNome: nome,
      periodoLabel: rotuloPeriodoIso(periodo.inicio, periodo.fim),
      periodoInicio: periodo.inicio,
      periodoFim: periodo.fim,
      dataFechamento: periodo.dataFechamento,
      dataVencimento,
      clinicaId: fatura?.referencia_id ?? config?.id ?? null,
      ...metrics,
      fatura,
      status: deriveFaturaMesStatusClinica(fatura),
    });
  }

  const rowsFaturaveis = filterRowsFaturaveis(rows);
  rowsFaturaveis.sort(compareFaturaMesRows);
  return { rows: rowsFaturaveis, resumo: computeResumo(rowsFaturaveis, "clinica") };
}

function periodoSalvoDaFatura(fatura: FaturaRecord | null): {
  inicio: string;
  fim: string;
  dataFechamento: string;
} | null {
  if (!fatura?.periodo_inicio || !fatura.periodo_fim) return null;
  return {
    inicio: fatura.periodo_inicio.split("T")[0],
    fim: fatura.periodo_fim.split("T")[0],
    dataFechamento: (fatura.data_fechamento ?? fatura.periodo_fim).split("T")[0],
  };
}

function periodoRegistradoNoFechamento(
  periodos: PeriodoRegistradoClinica[],
  nome: string,
  clinicaId: string | null | undefined,
  mesFechamentoIso: string
): boolean {
  const nomeKey = normalizarNomeClinica(nome);
  return periodos.some((periodo) => {
    if (periodo.mesReferencia !== mesFechamentoIso) return false;
    if (clinicaId && periodo.referenciaId && periodo.referenciaId === clinicaId) {
      return true;
    }
    return normalizarNomeClinica(periodo.referenciaNome) === nomeKey;
  });
}

function buildResumoPorVencimento(
  agendamentos: AgendamentoWithExames[],
  faturas: FaturaRecord[],
  mesReferencia: string,
  clinicaFilter: string,
  opcoes: OpcoesResumoClinicas
): { rows: FaturaMesRow[]; resumo: FaturaMesResumoGeral } | null {
  const alvo = opcoes.semVencimento ? null : parseMesReferenciaBR(mesReferencia);
  if (!opcoes.semVencimento && !alvo) return null;
  const anoSem = opcoes.anoFechamento;
  if (opcoes.semVencimento && (!anoSem || anoSem < 2000)) return null;

  const configs = indexClinicasCiclo(opcoes.clinicas ?? []);
  const periodos = opcoes.periodosRegistrados ?? [];
  const itensPorFatura = opcoes.itensPorFatura;
  const elegiveis = filterAgendamentosElegiveisFatura(agendamentos);
  const vistosConfig = new Set<string>();
  const configsUnicas: ClinicaCicloConfig[] = [];
  for (const config of Array.from(configs.values())) {
    if (vistosConfig.has(config.id)) continue;
    vistosConfig.add(config.id);
    configsUnicas.push(config);
  }

  type CicloLista = {
    nome: string;
    config: ClinicaCicloConfig | null;
    fatura: FaturaRecord | null;
    periodo: { inicio: string; fim: string; dataFechamento: string };
    dataVencimento: string | null;
    mesFechamentoIso: string;
    mesFechamentoBR: string;
    clinicaId: string | null;
  };
  const ciclos: CicloLista[] = [];
  const ocupados = new Set<string>();

  function ocupar(nome: string, iso: string) {
    ocupados.add(`${normalizarNomeClinica(nome)}|${iso}`);
  }
  function ocupado(nome: string, iso: string) {
    return ocupados.has(`${normalizarNomeClinica(nome)}|${iso}`);
  }

  if (alvo) {
    for (const fatura of faturas) {
      if (fatura.tipo !== "clinica") continue;
      if (!matchesReferenciaFilter(fatura.referencia_nome, clinicaFilter)) continue;
      if (!dataIsoNoMes(fatura.data_vencimento, alvo.ano, alvo.mes)) continue;
      const fechamento = mesFechamentoDaFatura(fatura);
      if (!fechamento) continue;
      const nome = fatura.referencia_nome.trim();
      if (!nome || ocupado(nome, fechamento.iso)) continue;
      const config = configs.get(normalizarNomeClinica(nome)) ?? null;
      const salvo = periodoSalvoDaFatura(fatura);
      const canonico = periodoFechamentoClinica({
        ano: fechamento.ano,
        mes: fechamento.mes,
        fechamentoApuracao: config?.fechamentoApuracao,
        diaFechamento: config?.diaFechamento,
      });
      ocupar(nome, fechamento.iso);
      ciclos.push({
        nome,
        config,
        fatura,
        periodo: salvo ?? canonico,
        dataVencimento: fatura.data_vencimento.split("T")[0],
        mesFechamentoIso: fechamento.iso,
        mesFechamentoBR: fechamento.mesBR,
        clinicaId: fatura.referencia_id ?? config?.id ?? null,
      });
    }

    for (const config of configsUnicas) {
      const nome = config.nomes.find((item) => item.trim())?.trim() ?? "";
      if (!nome || !matchesReferenciaFilter(nome, clinicaFilter)) continue;
      const fecha = fechamentoDoVencimento({
        anoVencimento: alvo.ano,
        mesVencimento: alvo.mes,
        diaVencimento: config.diaVencimento,
        vencimentoMes: config.vencimentoMes,
        fechamentoApuracao: config.fechamentoApuracao,
        diaFechamento: config.diaFechamento,
      });
      if (!fecha || ocupado(nome, fecha.iso)) continue;
      if (periodoRegistradoNoFechamento(periodos, nome, config.id, fecha.iso)) {
        continue;
      }
      ocupar(nome, fecha.iso);
      ciclos.push({
        nome,
        config,
        fatura: null,
        periodo: fecha.periodo,
        dataVencimento: fecha.vencimento,
        mesFechamentoIso: fecha.iso,
        mesFechamentoBR: fecha.mesBR,
        clinicaId: config.id,
      });
    }
  } else if (anoSem) {
    for (const fatura of faturas) {
      if (fatura.tipo !== "clinica") continue;
      if ((fatura.data_vencimento ?? "").trim()) continue;
      if (!matchesReferenciaFilter(fatura.referencia_nome, clinicaFilter)) continue;
      const fechamento = mesFechamentoDaFatura(fatura);
      if (!fechamento || fechamento.ano !== anoSem) continue;
      const nome = fatura.referencia_nome.trim();
      if (!nome || ocupado(nome, fechamento.iso)) continue;
      const config = configs.get(normalizarNomeClinica(nome)) ?? null;
      const salvo = periodoSalvoDaFatura(fatura);
      const canonico = periodoFechamentoClinica({
        ano: fechamento.ano,
        mes: fechamento.mes,
        fechamentoApuracao: config?.fechamentoApuracao,
        diaFechamento: config?.diaFechamento,
      });
      ocupar(nome, fechamento.iso);
      ciclos.push({
        nome,
        config,
        fatura,
        periodo: salvo ?? canonico,
        dataVencimento: null,
        mesFechamentoIso: fechamento.iso,
        mesFechamentoBR: fechamento.mesBR,
        clinicaId: fatura.referencia_id ?? config?.id ?? null,
      });
    }

    for (const config of configsUnicas) {
      if (config.diaVencimento != null) continue;
      const nome = config.nomes.find((item) => item.trim())?.trim() ?? "";
      if (!nome || !matchesReferenciaFilter(nome, clinicaFilter)) continue;
      for (let mes = 1; mes <= 12; mes += 1) {
        const iso = `${anoSem}-${String(mes).padStart(2, "0")}`;
        if (ocupado(nome, iso)) continue;
        if (periodoRegistradoNoFechamento(periodos, nome, config.id, iso)) continue;
        ocupar(nome, iso);
        const periodo = periodoFechamentoClinica({
          ano: anoSem,
          mes,
          fechamentoApuracao: config.fechamentoApuracao,
          diaFechamento: config.diaFechamento,
        });
        ciclos.push({
          nome,
          config,
          fatura: null,
          periodo,
          dataVencimento: null,
          mesFechamentoIso: iso,
          mesFechamentoBR: `${String(mes).padStart(2, "0")}/${anoSem}`,
          clinicaId: config.id,
        });
      }
    }
  }

  const rows: FaturaMesRow[] = [];
  for (const ciclo of ciclos) {
    const { fatura, periodo } = ciclo;
    if (fatura && faturaCustosCongelada(fatura)) {
      rows.push({
        referenciaNome: fatura.referencia_nome.trim() || ciclo.nome,
        periodoLabel: rotuloPeriodoIso(periodo.inicio, periodo.fim),
        periodoInicio: periodo.inicio,
        periodoFim: periodo.fim,
        dataFechamento: periodo.dataFechamento,
        dataVencimento: ciclo.dataVencimento,
        clinicaId: ciclo.clinicaId,
        mesFechamento: ciclo.mesFechamentoBR,
        ...metricasCustoCongelado(fatura, itensPorFatura?.get(fatura.id)),
        fatura,
        status: deriveFaturaMesStatusClinica(fatura),
      });
      continue;
    }

    const bloqueados = new Set<string>();
    if (itensPorFatura) {
      for (const [faturaId, itens] of Array.from(itensPorFatura.entries())) {
        if (fatura && faturaId === fatura.id) continue;
        for (const item of itens) {
          bloqueados.add(exameChave(item.agendamentoId, item.exameNome));
        }
      }
    }
    const ags: AgendamentoWithExames[] = [];
    for (const ag of elegiveis) {
      if (normalizarNomeClinica(ag.clinica_nome) !== normalizarNomeClinica(ciclo.nome)) {
        continue;
      }
      const data = dataAgendamentoIso(ag.data_agendamento);
      if (!dataNoPeriodo(data, periodo.inicio, periodo.fim)) continue;
      if (
        dataOcupadaPorOutroFechamento({
          dataIso: data,
          nomeClinica: ciclo.nome,
          clinicaId: ciclo.clinicaId,
          mesFechamentoIso: ciclo.mesFechamentoIso,
          faturaIdAtual: fatura?.id,
          periodoSalvoNestaCompetencia: Boolean(fatura?.periodo_inicio && fatura.periodo_fim),
          periodos,
          config: ciclo.config,
        })
      ) {
        continue;
      }
      const livre = semExamesJaVinculados(ag, bloqueados);
      if (livre) ags.push(livre);
    }
    const metrics = buildMetricsFromAgendamentos(ags, "clinica");
    rows.push({
      referenciaNome: ciclo.nome,
      periodoLabel: rotuloPeriodoIso(periodo.inicio, periodo.fim),
      periodoInicio: periodo.inicio,
      periodoFim: periodo.fim,
      dataFechamento: periodo.dataFechamento,
      dataVencimento: ciclo.dataVencimento,
      clinicaId: ciclo.clinicaId,
      mesFechamento: ciclo.mesFechamentoBR,
      ...metrics,
      fatura,
      status: deriveFaturaMesStatusClinica(fatura),
    });
  }

  const rowsFaturaveis = filterRowsFaturaveis(rows);
  rowsFaturaveis.sort(compareFaturaMesRows);
  return { rows: rowsFaturaveis, resumo: computeResumo(rowsFaturaveis, "clinica") };
}

function separarClinicasPorCondicao(
  clinicas: ClinicaCicloConfig[] | undefined
): {
  ids: Set<string>;
  nomes: Set<string>;
  avista: ClinicaCicloConfig[];
  restantes: ClinicaCicloConfig[];
} {
  const ids = new Set<string>();
  const nomes = new Set<string>();
  const avista: ClinicaCicloConfig[] = [];
  const restantes: ClinicaCicloConfig[] = [];
  for (const clinica of clinicas ?? []) {
    if (!pagamentoClinicaAvista(clinica.condicaoPagamento)) {
      restantes.push(clinica);
      continue;
    }
    avista.push(clinica);
    if (clinica.id) ids.add(clinica.id);
    for (const nome of clinica.nomes) {
      const key = normalizarNomeClinica(nome);
      if (key) nomes.add(key);
    }
  }
  return { ids, nomes, avista, restantes };
}

function referenciaDeClinicaAvista(
  ids: Set<string>,
  nomes: Set<string>,
  referenciaId: string | null | undefined,
  referenciaNome: string | null | undefined
): boolean {
  if (referenciaId && ids.has(referenciaId)) return true;
  const key = normalizarNomeClinica(referenciaNome);
  return Boolean(key && nomes.has(key));
}

function nomeExibidoCustosAvista(
  clinica: ClinicaCicloConfig,
  agendamentos: AgendamentoWithExames[]
): string {
  const contagem: { nome: string; qtd: number }[] = [];
  for (const ag of agendamentos) {
    const nome = ag.clinica_nome?.trim();
    if (!nome) continue;
    const key = normalizarNomeClinica(nome);
    const atual = contagem.find((item) => normalizarNomeClinica(item.nome) === key);
    if (atual) atual.qtd += 1;
    else contagem.push({ nome, qtd: 1 });
  }
  let escolhido = "";
  let maior = 0;
  for (const item of contagem) {
    if (item.qtd > maior) {
      escolhido = item.nome;
      maior = item.qtd;
    }
  }
  return escolhido || clinica.nomes.find((nome) => nome.trim())?.trim() || "—";
}

function faturaAvistaConsultavel(
  faturas: FaturaRecord[],
  clinica: ClinicaCicloConfig,
  inicio: string,
  fim: string,
  mesIso: string
): FaturaRecord | null {
  const ids = new Set(clinica.id ? [clinica.id] : []);
  const nomes = new Set(
    clinica.nomes
      .map((nome) => normalizarNomeClinica(nome))
      .filter(Boolean)
  );
  for (const fatura of faturas) {
    if (fatura.tipo !== "clinica") continue;
    if (faturaStatusHistoricoInativo(fatura.status)) continue;
    if (
      !referenciaDeClinicaAvista(
        ids,
        nomes,
        fatura.referencia_id,
        fatura.referencia_nome
      )
    ) {
      continue;
    }
    const mes = (fatura.mes_referencia ?? "").slice(0, 7);
    const cruzaPeriodo = Boolean(
      fatura.periodo_inicio &&
        fatura.periodo_fim &&
        fatura.periodo_inicio <= fim &&
        fatura.periodo_fim >= inicio
    );
    if (mes === mesIso || cruzaPeriodo) return fatura;
  }
  return null;
}

/**
 * Clínicas com cadastro atual à vista entram pelo mês da data do exame.
 * Agendamento antigo com outra condição, ou sem condição, continua contando.
 * Um fechamento salvo no mesmo período não gera segunda linha nem soma de novo.
 */
function buildLinhasCustosPagamentoAvista(
  agendamentos: AgendamentoWithExames[],
  faturas: FaturaRecord[],
  mesReferencia: string,
  clinicaFilter: string,
  clinicas: ClinicaCicloConfig[]
): FaturaMesRow[] {
  const parsed = parseMesReferenciaBR(mesReferencia);
  if (!parsed || clinicas.length === 0) return [];
  const inicio = isoDataCivil(parsed.ano, parsed.mes, 1);
  const fim = isoDataCivil(parsed.ano, parsed.mes, diasNoMes(parsed.ano, parsed.mes));
  const porClinica = new Map<string, AgendamentoWithExames[]>();

  for (const ag of agendamentos) {
    const clinica = clinicas.find((item) =>
      item.nomes.some(
        (nome) =>
          normalizarNomeClinica(nome) === normalizarNomeClinica(ag.clinica_nome)
      )
    );
    if (!clinica) continue;
    const data = dataAgendamentoIso(ag.data_agendamento);
    if (!dataNoPeriodo(data, inicio, fim)) continue;
    const lista = porClinica.get(clinica.id) ?? [];
    lista.push(ag);
    porClinica.set(clinica.id, lista);
  }

  const rows: FaturaMesRow[] = [];
  for (const clinica of clinicas) {
    const doMes = porClinica.get(clinica.id) ?? [];
    if (doMes.length === 0) continue;
    const referenciaNome = nomeExibidoCustosAvista(clinica, doMes);
    if (!matchesReferenciaFilter(referenciaNome, clinicaFilter)) continue;
    const metrics = buildMetricsFromAgendamentos(doMes, "clinica");
    if (!isReferenciaFaturavelNoMes(metrics.valorTotal)) continue;
    rows.push({
      referenciaNome,
      periodoLabel: rotuloPeriodoIso(inicio, fim),
      periodoInicio: inicio,
      periodoFim: fim,
      dataFechamento: null,
      dataVencimento: null,
      clinicaId: clinica.id,
      mesFechamento: null,
      ...metrics,
      fatura: faturaAvistaConsultavel(faturas, clinica, inicio, fim, parsed.iso),
      status: "paga",
      pagamentoAvista: true,
    });
  }
  return rows;
}

export function buildResumoClinicasMes(
  agendamentos: AgendamentoWithExames[],
  faturas: FaturaRecord[],
  mesReferencia: string,
  clinicaFilter = "",
  opcoes?: OpcoesResumoClinicas
): { rows: FaturaMesRow[]; resumo: FaturaMesResumoGeral } | null {
  // O cadastro atual define quem é à vista, mesmo com agendamento mensal,
  // vazio ou fechamento já salvo. Essas clínicas saem do vencimento mensal
  // e voltam na aba do mês do exame. O banco não é alterado.
  const separadas = separarClinicasPorCondicao(opcoes?.clinicas);
  const agendamentosDaPagina = agendamentos.filter(
    (ag) =>
      !referenciaDeClinicaAvista(
        separadas.ids,
        separadas.nomes,
        null,
        ag.clinica_nome
      )
  );
  const faturasDaPagina = faturas.filter(
    (fatura) =>
      fatura.tipo !== "clinica" ||
      !referenciaDeClinicaAvista(
        separadas.ids,
        separadas.nomes,
        fatura.referencia_id,
        fatura.referencia_nome
      )
  );
  const opcoesDaPagina = opcoes
    ? { ...opcoes, clinicas: separadas.restantes }
    : opcoes;
  const agendamentosFechamento =
    filtrarAgendamentosFechamentoMensalClinica(agendamentosDaPagina);

  const incluirAvistaNoMes =
    Boolean(opcoes?.porVencimento) && !opcoes?.semVencimento;

  function comPagamentoAvista(
    base: { rows: FaturaMesRow[]; resumo: FaturaMesResumoGeral } | null
  ) {
    if (!base || !incluirAvistaNoMes) return base;
    const extras = buildLinhasCustosPagamentoAvista(
      agendamentos,
      faturas,
      mesReferencia,
      clinicaFilter,
      separadas.avista
    );
    if (extras.length === 0) return base;
    const rows = [...base.rows, ...extras].sort(compareFaturaMesRows);
    return { rows, resumo: computeResumo(rows, "clinica") };
  }

  if (!mesReferencia.trim()) {
    return buildResumoPeriodoCompleto(
      agendamentosFechamento,
      faturasDaPagina,
      "clinica",
      clinicaFilter,
      "clinica"
    );
  }

  if (opcoesDaPagina?.porVencimento) {
    return comPagamentoAvista(
      buildResumoPorVencimento(
        agendamentosFechamento,
        faturasDaPagina,
        mesReferencia,
        clinicaFilter,
        opcoesDaPagina
      )
    );
  }

  if (opcoesDaPagina?.porFechamento) {
    return buildResumoPorFechamento(
      agendamentosFechamento,
      faturasDaPagina,
      mesReferencia,
      clinicaFilter,
      opcoesDaPagina
    );
  }

  return buildResumoMesInterno(
    agendamentosFechamento,
    faturasDaPagina,
    mesReferencia,
    "clinica",
    clinicaFilter,
    "clinica"
  );
}

export function filterFaturaMesRowsByStatus(
  rows: FaturaMesRow[],
  status: string
): FaturaMesRow[] {
  const trimmed = status.trim();
  if (!trimmed) return rows;
  return rows.filter((row) => row.status === trimmed);
}

export function computeFaturaMesResumo(
  rows: FaturaMesRow[],
  tipo: FaturaTipo = "cliente"
): FaturaMesResumoGeral {
  return computeResumo(rows, tipo);
}
