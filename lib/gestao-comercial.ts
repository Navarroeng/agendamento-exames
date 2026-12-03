/**
 * Gestão Comercial — camada única de cálculo (cards = gráfico = tabela).
 * Valores = contratados/fechados (aprovação), não recebimento/faturamento.
 */
import {
  labelClienteContratoStatusExibicao,
  labelPagamentoContrato,
} from "@/lib/cliente-contrato-mappers";
import {
  labelPagamentoFechamento,
  mesesRegistradosContratacao,
  resolverContratacaoComercial,
  type FormaContratacaoComercial,
} from "@/lib/contratacao-comercial";
import {
  isOrcamentoMensalidade,
  ORCAMENTO_MODALIDADE_PONTUAL,
} from "@/lib/orcamento-modalidade";
import { formatCurrency } from "@/lib/money";
import {
  formatOrcamentoOrigemCliente,
  type OrcamentoOrigemCliente,
} from "@/lib/orcamento-origem";
import type { ClienteContratoStatus, ClienteContratoTipo } from "@/lib/types";

export const GESTAO_COMERCIAL_DISCLAIMER =
  "Valores comerciais fechados de contratos ativos (contabilizáveis), independentemente do recebimento. Encerrados e cancelados ficam fora dos totais principais.";

export type GestaoComercialFormaPagamento = "avista" | "parcelado" | "indefinido";

export type GestaoComercialTipoContratoFiltro = "novo" | "renovacao" | "";

/** Filtro de status comercial (padrão: ativos/contabilizáveis). */
export type GestaoComercialStatusFiltro = "ativos" | "encerrados" | "todos";

export interface GestaoComercialFilters {
  ano: number;
  mes: number | null; // 1-12
  periodoInicio: string; // YYYY-MM-DD personalizado (opcional)
  periodoFim: string;
  responsavel: string;
  origem: "" | OrcamentoOrigemCliente;
  tipo: GestaoComercialTipoContratoFiltro;
  statusContrato: GestaoComercialStatusFiltro;
  usarPeriodoPersonalizado: boolean;
}

export interface GestaoComercialFechamentoRow {
  aprovacaoId: string;
  orcamentoId: string;
  contratoId: string | null;
  aprovadoEm: string;
  numeroOrcamento: string;
  numeroContrato: string | null;
  clienteNome: string;
  clienteCnpj: string;
  origem: OrcamentoOrigemCliente | null;
  responsavelNoFechamento: string;
  responsavelAproximado: boolean;
  quantidadeColaboradores: number;
  valorOriginalOrcamento: number;
  valorFinalAprovado: number | null;
  /** Valor usado nos totais (final ou fallback). */
  valorFechado: number;
  /**
   * Mensalidade efetivamente contratada. Null em pontual ou sem mensalidade.
   * Não é o total da vigência dividido por 12.
   */
  valorMensalContratado: number | null;
  usouValorOriginalFallback: boolean;
  formaPagamento: GestaoComercialFormaPagamento;
  /** Condição exibida. Mensal não é abreviado para “À vista” nem “Parcelado”. */
  pagamentoLabel: string;
  condicaoPagamento: string | null;
  statusContrato: ClienteContratoStatus | null;
  /** Status operacional legível. A parcela em aberto não substitui este rótulo. */
  statusExibicao: string;
  /** Pendência ou quitação, separada do status operacional. */
  statusFinanceiro: string | null;
  orcamentoStatus: string | null;
}

export interface GestaoComercialComparacao {
  valorAtual: number;
  valorAnterior: number;
  diferenca: number;
  percentual: number | null;
  tendencia: "alta" | "baixa" | "igual" | "sem_base";
  label: string;
  origemAtual?: GestaoComercialOrigemDado | null;
  origemAnterior?: GestaoComercialOrigemDado | null;
}

export type GestaoComercialOrigemDado = "sistema" | "historico_manual";

export interface GestaoComercialHistoricoMensal {
  ano: number;
  mes: number;
  valorFechado: number;
  origemDado: "historico_manual";
  observacao?: string | null;
}

export interface GestaoComercialSerieMes {
  mes: number; // 1-12
  label: string;
  /** null = mês sem valor (não exibir como zero real). */
  valorFechado: number | null;
  quantidade: number | null;
  ticketMedio: number | null;
  origem: GestaoComercialOrigemDado | null;
}

export interface GestaoComercialSerieAnualMes {
  mes: number;
  label: string;
  valorAnoA: number | null;
  valorAnoB: number | null;
  origemAnoA: GestaoComercialOrigemDado | null;
  origemAnoB: GestaoComercialOrigemDado | null;
}

export type GestaoComercialOrigemAno = GestaoComercialOrigemDado | "mista";

export interface GestaoComercialAnoPonto {
  ano: number;
  valorTotal: number;
  parcial: boolean;
  mesAte: number;
  periodoLabel: string;
  origem: GestaoComercialOrigemAno | null;
  variacaoPercentual: number | null;
  variacaoAbsoluta: number | null;
  valorComparavelAnterior: number | null;
  anoComparavelAnterior: number | null;
}

export interface GestaoComercialAcumuladoMes {
  mes: number;
  label: string;
  /** Acumulado jan→mês por ano; null = mês futuro / sem dado ainda. */
  porAno: Record<number, number | null>;
}

export interface GestaoComercialEvolucaoAnual {
  pontosAnuais: GestaoComercialAnoPonto[];
  acumuladoMensal: GestaoComercialAcumuladoMes[];
  anosDisponiveis: number[];
  melhorAnoCompleto: { ano: number; valor: number } | null;
  crescimentoUltimosCompletos: {
    anoAnterior: number;
    anoRecente: number;
    diferenca: number;
    percentual: number | null;
  } | null;
  anoAtualVsMesmoPeriodo: {
    anoAtual: number;
    anoAnterior: number;
    mesAte: number;
    periodoLabel: string;
    valorAtual: number;
    valorAnterior: number;
    diferenca: number;
    percentual: number | null;
    tendencia: "alta" | "baixa" | "igual" | "sem_base";
  } | null;
  historicoFiltrado: boolean;
}

export interface GestaoComercialGrupoResumo {
  chave: string;
  label: string;
  quantidade: number;
  valorFechado: number;
  ticketMedio: number;
  percentualValor: number;
}

export interface GestaoComercialDetalhesIndicadores {
  valorFechado: GestaoComercialFechamentoRow[];
  ticket: GestaoComercialFechamentoRow[];
  novos: GestaoComercialFechamentoRow[];
  renovacoes: GestaoComercialFechamentoRow[];
  aprovados: GestaoComercialFechamentoRow[];
  encerrados: GestaoComercialFechamentoRow[];
}

export interface GestaoComercialPagamentoResumo {
  avistaQtd: number;
  parceladoQtd: number;
  avistaValor: number;
  parceladoValor: number;
}

export interface GestaoComercialDashboard {
  filtrosEfetivos: { inicio: string; fim: string; mesRef: number; anoRef: number };
  rows: GestaoComercialFechamentoRow[];
  valorFechado: number;
  /** false quando o valor do período vem só do histórico consolidado. */
  indicadoresDetalhadosDisponiveis: boolean;
  origemValorPeriodo: GestaoComercialOrigemDado | null;
  contratosFechados: number;
  ticketMedio: number;
  novosClientes: number;
  renovacoes: number;
  contratosEncerrados: number;
  contratosAtivos: number;
  /** Soma das mensalidades dos contratos do card. Null sem detalhe do período. */
  mensalidadesContratosFechados: number | null;
  /** Mesmos registros que geram cada indicador, já filtrados. */
  detalhesIndicadores: GestaoComercialDetalhesIndicadores;
  comparacao: GestaoComercialComparacao;
  serieMensalAno: GestaoComercialSerieMes[];
  serieComparacaoAnual: GestaoComercialSerieAnualMes[];
  anoComparacaoA: number;
  anoComparacaoB: number;
  evolucaoAnual: GestaoComercialEvolucaoAnual;
  totalAnualValor: number;
  porOrigem: GestaoComercialGrupoResumo[];
  porResponsavel: GestaoComercialGrupoResumo[];
  novosVsRenovacao: {
    novos: GestaoComercialGrupoResumo;
    renovacoes: GestaoComercialGrupoResumo;
  };
  pagamento: GestaoComercialPagamentoResumo;
  mensagemDetalhesIndisponiveis: string | null;
}

export const MESES_PT = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
] as const;

export function defaultGestaoComercialFilters(
  now = new Date()
): GestaoComercialFilters {
  return {
    ano: now.getFullYear(),
    mes: now.getMonth() + 1,
    periodoInicio: "",
    periodoFim: "",
    responsavel: "",
    origem: "",
    tipo: "",
    statusContrato: "ativos",
    usarPeriodoPersonalizado: false,
  };
}

export function formaPagamentoGestao(
  forma: FormaContratacaoComercial
): GestaoComercialFormaPagamento {
  if (forma === "avista") return "avista";
  if (forma === "mensal" || forma === "parcelado") return "parcelado";
  return "indefinido";
}

export type FechamentoGestaoComercialFonte = {
  aprovacaoId: string;
  orcamentoId: string;
  aprovadoEm: string;
  numeroOrcamento: string;
  clienteNome: string;
  clienteCnpj: string;
  origem: OrcamentoOrigemCliente | null;
  responsavelNoFechamento: string;
  responsavelAproximado: boolean;
  quantidadeColaboradores: number;
  orcamentoStatus: string | null;
  modalidade?: string | null;
  mensalidadePagamento?: string | null;
  valorMensal?: number | null;
  valorMensalOriginal?: number | null;
  meses?: number | null;
  condicaoPagamento?: string | null;
  valorBruto?: number | null;
  valorPontual?: number | null;
  descontoValor?: number | null;
  valorAvista?: number | null;
  valorFinal?: number | null;
  valorTotalOrcamento?: number | null;
  quantidadeParcelas?: number | null;
  valorParcela?: number | null;
  contrato?: {
    id: string;
    numero: string | null;
    status: ClienteContratoStatus | null;
    dataInicio?: string | null;
    dataFim?: string | null;
    encerradoEm?: string | null;
    tipoContrato?: ClienteContratoTipo | null;
    condicaoPagamento?: string | null;
    contratoAssinadoEm?: string | null;
    boletoPago?: boolean | null;
  } | null;
};

/**
 * Uma aprovação vira uma linha. O total da vigência entra uma vez;
 * parcelas pagas não são somadas de novo.
 */
export function montarFechamentoGestaoComercial(
  fonte: FechamentoGestaoComercialFonte,
  hojeIso?: string
): GestaoComercialFechamentoRow {
  const resolvido = resolverContratacaoComercial({
    modalidade: fonte.modalidade,
    mensalidadePagamento: fonte.mensalidadePagamento,
    valorMensal: fonte.valorMensal,
    valorMensalOriginal: fonte.valorMensalOriginal,
    meses: fonte.meses,
    condicaoPagamento: fonte.condicaoPagamento,
    valorBruto: fonte.valorBruto,
    valorPontual: fonte.valorPontual,
    descontoValor: fonte.descontoValor,
    valorAvista: fonte.valorAvista,
    valorRegistrado: fonte.valorFinal,
    valorOriginalRegistrado: fonte.valorTotalOrcamento,
    quantidadeParcelas: fonte.quantidadeParcelas,
    valorParcela: fonte.valorParcela,
  });
  const valorFinal = resolvido.valorFinal;
  const valorOriginal = resolvido.valorOriginal ?? valorFinal ?? 0;
  const contrato = fonte.contrato;
  const statusExibicao = contrato?.status
    ? labelClienteContratoStatusExibicao(
        {
          status: contrato.status,
          data_inicio: contrato.dataInicio ?? "",
          data_fim: contrato.dataFim ?? null,
          encerrado_em: contrato.encerradoEm ?? null,
          tipo_contrato: contrato.tipoContrato ?? null,
          condicao_pagamento:
            contrato.condicaoPagamento ?? fonte.condicaoPagamento ?? "",
          contrato_assinado_em: contrato.contratoAssinadoEm ?? null,
          modalidadeOrcamento: fonte.modalidade,
          mensalidadePagamento: fonte.mensalidadePagamento,
        },
        hojeIso
      )
    : "—";
  const financeiro = contrato?.status
    ? labelPagamentoContrato({
        status: contrato.status,
        boleto_pago: contrato.boletoPago === true,
      })
    : "—";
  const statusFinanceiro =
    financeiro !== "—" &&
    financeiro !== statusExibicao &&
    statusExibicao !== "Aguardando pagamento"
      ? financeiro
      : null;

  return {
    aprovacaoId: fonte.aprovacaoId,
    orcamentoId: fonte.orcamentoId,
    contratoId: contrato?.id ?? null,
    aprovadoEm: fonte.aprovadoEm,
    numeroOrcamento: fonte.numeroOrcamento,
    numeroContrato: contrato?.numero ?? null,
    clienteNome: fonte.clienteNome,
    clienteCnpj: fonte.clienteCnpj,
    origem: fonte.origem,
    responsavelNoFechamento: fonte.responsavelNoFechamento,
    responsavelAproximado: fonte.responsavelAproximado,
    quantidadeColaboradores: fonte.quantidadeColaboradores,
    valorOriginalOrcamento: valorOriginal,
    valorFinalAprovado: valorFinal,
    valorFechado: valorFinal ?? valorOriginal,
    valorMensalContratado: ehContratacaoRecorrente(fonte)
      ? positivoMensal(resolvido.valorParcela)
      : null,
    usouValorOriginalFallback: valorFinal == null && valorOriginal > 0,
    formaPagamento: formaPagamentoGestao(resolvido.forma),
    pagamentoLabel: labelPagamentoFechamento(resolvido),
    condicaoPagamento: fonte.condicaoPagamento ?? null,
    statusContrato: contrato?.status ?? null,
    statusExibicao,
    statusFinanceiro,
    orcamentoStatus: fonte.orcamentoStatus,
  };
}

/** valor_final válido; senão fallback no valor original do orçamento. */
export function resolveValorFechado(
  valorFinal: number | null | undefined,
  valorOriginal: number | null | undefined
): { valor: number; usouFallback: boolean } {
  const final = Number(valorFinal);
  if (Number.isFinite(final) && final > 0) {
    return { valor: final, usouFallback: false };
  }
  const original = Number(valorOriginal);
  if (Number.isFinite(original) && original > 0) {
    return { valor: original, usouFallback: true };
  }
  return { valor: 0, usouFallback: false };
}

export function isRenovacaoOrigem(
  origem: string | null | undefined
): boolean {
  return origem === "renovacao";
}

/**
 * Contratos/orçamentos encerrados ou cancelados NÃO entram nos totais comerciais ativos.
 * Centraliza a regra da Gestão Comercial.
 */
export function isContratoContabilizavel(params: {
  statusContrato?: string | null;
  orcamentoStatus?: string | null;
}): boolean {
  return !isContratoEncerradoOuCancelado(params);
}

export function isContratoEncerradoOuCancelado(params: {
  statusContrato?: string | null;
  orcamentoStatus?: string | null;
}): boolean {
  const contrato = (params.statusContrato ?? "").trim().toLowerCase();
  const orcamento = (params.orcamentoStatus ?? "").trim().toLowerCase();

  if (contrato === "encerrado" || contrato === "cancelado") return true;
  if (orcamento === "contrato_encerrado" || orcamento === "cancelado") {
    return true;
  }
  return false;
}

/** @deprecated Prefer isContratoEncerradoOuCancelado / isContratoContabilizavel */
export function isContratoEncerradoStatus(
  status: string | null | undefined,
  orcamentoStatus?: string | null
): boolean {
  return isContratoEncerradoOuCancelado({
    statusContrato: status,
    orcamentoStatus,
  });
}

export function isContratoAtivoStatus(
  status: string | null | undefined,
  orcamentoStatus?: string | null
): boolean {
  return isContratoContabilizavel({
    statusContrato: status,
    orcamentoStatus,
  });
}

function positivoMensal(valor: number | null | undefined): number | null {
  const n = Number(valor);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100) / 100;
}

/** Recorrente: modalidade, forma gravada ou condição em mensalidades. Pontual fica de fora. */
function ehContratacaoRecorrente(fonte: FechamentoGestaoComercialFonte): boolean {
  if (fonte.modalidade === ORCAMENTO_MODALIDADE_PONTUAL) return false;
  if (isOrcamentoMensalidade(fonte.modalidade)) return true;
  if (
    fonte.mensalidadePagamento === "mensal" ||
    fonte.mensalidadePagamento === "avista"
  ) {
    return true;
  }
  return (
    mesesRegistradosContratacao(fonte.condicaoPagamento, fonte.meses) != null
  );
}

function toDateOnlyIso(iso: string): string {
  return iso.slice(0, 10);
}

function inRange(dateIso: string, inicio: string, fim: string): boolean {
  const d = toDateOnlyIso(dateIso);
  return d >= inicio && d <= fim;
}

export function rangeMes(ano: number, mes: number): { inicio: string; fim: string } {
  const m = String(mes).padStart(2, "0");
  const last = new Date(ano, mes, 0).getDate();
  return {
    inicio: `${ano}-${m}-01`,
    fim: `${ano}-${m}-${String(last).padStart(2, "0")}`,
  };
}

export function rangeAno(ano: number): { inicio: string; fim: string } {
  return { inicio: `${ano}-01-01`, fim: `${ano}-12-31` };
}

export function mesAnterior(ano: number, mes: number): { ano: number; mes: number } {
  if (mes <= 1) return { ano: ano - 1, mes: 12 };
  return { ano, mes: mes - 1 };
}

export function calcComparacaoMes(
  valorAtual: number,
  valorAnterior: number,
  meta?: {
    origemAtual?: GestaoComercialOrigemDado | null;
    origemAnterior?: GestaoComercialOrigemDado | null;
  }
): GestaoComercialComparacao {
  const diferenca = valorAtual - valorAnterior;
  const base = {
    origemAtual: meta?.origemAtual ?? null,
    origemAnterior: meta?.origemAnterior ?? null,
  };
  if (valorAnterior === 0) {
    return {
      valorAtual,
      valorAnterior,
      diferenca,
      percentual: null,
      tendencia: "sem_base",
      label: "Sem base de comparação no mês anterior.",
      ...base,
    };
  }
  const percentual = (diferenca / valorAnterior) * 100;
  if (Math.abs(diferenca) < 0.005) {
    return {
      valorAtual,
      valorAnterior,
      diferenca: 0,
      percentual: 0,
      tendencia: "igual",
      label: "0% em relação ao mês anterior",
      ...base,
    };
  }
  const sinal = percentual > 0 ? "+" : "";
  return {
    valorAtual,
    valorAnterior,
    diferenca,
    percentual,
    tendencia: percentual > 0 ? "alta" : "baixa",
    label: `${sinal}${percentual.toFixed(0)}% em relação ao mês anterior`,
    ...base,
  };
}

function ordenarFechamentos(
  rows: GestaoComercialFechamentoRow[]
): GestaoComercialFechamentoRow[] {
  return [...rows].sort((a, b) => b.aprovadoEm.localeCompare(a.aprovadoEm));
}

function sumValor(rows: GestaoComercialFechamentoRow[]): number {
  return rows.reduce((s, r) => s + r.valorFechado, 0);
}

/**
 * Soma a mensalidade de cada contrato da seleção, uma vez.
 * Usa o valor mensal gravado, não o total fechado dividido por 12.
 */
export function somarMensalidadesContratosFechados(
  rows: GestaoComercialFechamentoRow[]
): number {
  const vistos = new Set<string>();
  let centavos = 0;
  const ordenadas = [...rows].sort((a, b) =>
    b.aprovadoEm.localeCompare(a.aprovadoEm)
  );
  for (const row of ordenadas) {
    const mensal = positivoMensal(row.valorMensalContratado);
    if (mensal == null) continue;
    const chave = row.contratoId?.trim() || `aprovacao:${row.aprovacaoId}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    centavos += Math.round(mensal * 100);
  }
  return centavos / 100;
}

export function formatMensalidadesContratosFechados(valor: number): string {
  return `${formatCurrency(valor)}/mês`;
}

function ticket(rows: GestaoComercialFechamentoRow[]): number {
  if (rows.length === 0) return 0;
  return sumValor(rows) / rows.length;
}

function grupoFrom(
  rows: GestaoComercialFechamentoRow[],
  chave: string,
  label: string,
  totalValor: number
): GestaoComercialGrupoResumo {
  const valorFechado = sumValor(rows);
  return {
    chave,
    label,
    quantidade: rows.length,
    valorFechado,
    ticketMedio: ticket(rows),
    percentualValor: totalValor > 0 ? (valorFechado / totalValor) * 100 : 0,
  };
}

export function filterFechamentos(
  rows: GestaoComercialFechamentoRow[],
  filters: GestaoComercialFilters,
  range: { inicio: string; fim: string },
  options?: { ignoreStatusFilter?: boolean }
): GestaoComercialFechamentoRow[] {
  return rows.filter((row) => {
    if (!inRange(row.aprovadoEm, range.inicio, range.fim)) return false;
    if (
      filters.responsavel &&
      row.responsavelNoFechamento !== filters.responsavel
    ) {
      return false;
    }
    if (filters.origem && row.origem !== filters.origem) return false;
    if (filters.tipo === "renovacao" && !isRenovacaoOrigem(row.origem)) {
      return false;
    }
    if (filters.tipo === "novo" && isRenovacaoOrigem(row.origem)) {
      return false;
    }
    if (!options?.ignoreStatusFilter) {
      const contabilizavel = isContratoContabilizavel({
        statusContrato: row.statusContrato,
        orcamentoStatus: row.orcamentoStatus,
      });
      if (filters.statusContrato === "ativos" && !contabilizavel) return false;
      if (filters.statusContrato === "encerrados" && contabilizavel) return false;
      // "todos" → sem filtro de status
    }
    return true;
  });
}

export const GESTAO_COMERCIAL_DETALHES_INDISPONIVEIS_MSG =
  "Informação indisponível para o período anterior ao sistema.";

export function historicoKey(ano: number, mes: number): string {
  return `${ano}-${String(mes).padStart(2, "0")}`;
}

export function indexHistoricoMensal(
  items: GestaoComercialHistoricoMensal[]
): Map<string, number> {
  const map = new Map<string, number>();
  for (const item of items) {
    map.set(historicoKey(item.ano, item.mes), item.valorFechado);
  }
  return map;
}

/**
 * Histórico manual entra nos totais de valor mesmo com filtro "Ativos",
 * porque não há status de contrato individual nesses consolidados.
 * Só fica de fora quando o filtro é exclusivamente "encerrados" ou
 * quando há filtros dimensionais (responsável/origem/tipo).
 */
export function podeUsarHistoricoManual(filters: GestaoComercialFilters): boolean {
  if (filters.statusContrato === "encerrados") return false;
  if (filters.responsavel) return false;
  if (filters.origem) return false;
  if (filters.tipo) return false;
  return true;
}

export interface GestaoComercialMesResolvido {
  valorFechado: number | null;
  quantidade: number | null;
  ticketMedio: number | null;
  origem: GestaoComercialOrigemDado | null;
  rows: GestaoComercialFechamentoRow[];
}

/**
 * Prioridade: dado real do sistema (se houver ≥1 fechamento no mês) >
 * histórico manual > sem valor (null, não zero fictício).
 * Nunca soma histórico + real no mesmo mês.
 */
export function resolveValorMesGestaoComercial(
  allRows: GestaoComercialFechamentoRow[],
  filters: GestaoComercialFilters,
  ano: number,
  mes: number,
  historicoMap: Map<string, number>
): GestaoComercialMesResolvido {
  const range = rangeMes(ano, mes);
  const rows = filterFechamentos(allRows, filters, range);
  if (rows.length > 0) {
    const valorFechado = sumValor(rows);
    return {
      valorFechado,
      quantidade: rows.length,
      ticketMedio: ticket(rows),
      origem: "sistema",
      rows,
    };
  }

  if (podeUsarHistoricoManual(filters)) {
    const hist = historicoMap.get(historicoKey(ano, mes));
    if (hist != null && Number.isFinite(hist)) {
      return {
        valorFechado: hist,
        quantidade: null,
        ticketMedio: null,
        origem: "historico_manual",
        rows: [],
      };
    }
  }

  return {
    valorFechado: null,
    quantidade: null,
    ticketMedio: null,
    origem: null,
    rows: [],
  };
}

export function labelOrigemGestaoComercial(
  origem: GestaoComercialOrigemDado | null | undefined
): string {
  if (origem === "historico_manual") {
    return "Histórico anterior ao sistema";
  }
  if (origem === "sistema") {
    return "Dados reais do sistema";
  }
  return "Sem dados";
}

export function labelOrigemAnoGestaoComercial(
  origem: GestaoComercialOrigemAno | null | undefined
): string {
  if (origem === "mista") {
    return "Histórico consolidado e dados reais";
  }
  return labelOrigemGestaoComercial(origem);
}

export function labelPeriodoAteMes(mesAte: number): string {
  if (mesAte <= 0) return "Sem período";
  if (mesAte === 12) return "Ano completo";
  if (mesAte === 1) return "Janeiro";
  return `Janeiro a ${MESES_PT[mesAte - 1]}`;
}

export function listarAnosDisponiveisGestaoComercial(params: {
  historico: GestaoComercialHistoricoMensal[];
  allRows: GestaoComercialFechamentoRow[];
  now?: Date;
}): number[] {
  const now = params.now ?? new Date();
  const set = new Set<number>();
  set.add(now.getFullYear());
  for (const h of params.historico) {
    if (Number.isFinite(h.ano)) set.add(h.ano);
  }
  for (const row of params.allRows) {
    const y = Number(String(row.aprovadoEm).slice(0, 4));
    if (Number.isFinite(y) && y >= 2000) set.add(y);
  }
  return Array.from(set).sort((a, b) => a - b);
}

export function somarMesesGestaoComercial(params: {
  allRows: GestaoComercialFechamentoRow[];
  filters: GestaoComercialFilters;
  historicoMap: Map<string, number>;
  ano: number;
  mesAte: number;
}): {
  valor: number;
  origem: GestaoComercialOrigemAno | null;
  ultimoMesComValor: number;
} {
  let valor = 0;
  let temSistema = false;
  let temHistorico = false;
  let ultimoMesComValor = 0;
  const limite = Math.max(0, Math.min(12, params.mesAte));
  for (let mes = 1; mes <= limite; mes++) {
    const resolved = resolveValorMesGestaoComercial(
      params.allRows,
      params.filters,
      params.ano,
      mes,
      params.historicoMap
    );
    if (resolved.valorFechado == null) continue;
    valor += resolved.valorFechado;
    ultimoMesComValor = mes;
    if (resolved.origem === "sistema") temSistema = true;
    if (resolved.origem === "historico_manual") temHistorico = true;
  }
  const origem: GestaoComercialOrigemAno | null =
    temSistema && temHistorico
      ? "mista"
      : temSistema
        ? "sistema"
        : temHistorico
          ? "historico_manual"
          : null;
  return { valor, origem, ultimoMesComValor };
}

function calcVariacao(
  atual: number,
  anterior: number
): {
  diferenca: number;
  percentual: number | null;
  tendencia: "alta" | "baixa" | "igual" | "sem_base";
} {
  const diferenca = atual - anterior;
  if (anterior === 0) {
    return { diferenca, percentual: null, tendencia: "sem_base" };
  }
  const percentual = (diferenca / anterior) * 100;
  if (Math.abs(diferenca) < 0.005) {
    return { diferenca: 0, percentual: 0, tendencia: "igual" };
  }
  return {
    diferenca,
    percentual,
    tendencia: percentual > 0 ? "alta" : "baixa",
  };
}

export function buildEvolucaoAnualGestaoComercial(
  allRows: GestaoComercialFechamentoRow[],
  filters: GestaoComercialFilters,
  historico: GestaoComercialHistoricoMensal[] = [],
  now = new Date()
): GestaoComercialEvolucaoAnual {
  const historicoMap = indexHistoricoMensal(historico);
  const anosDisponiveis = listarAnosDisponiveisGestaoComercial({
    historico,
    allRows,
    now,
  });
  const anoAtual = now.getFullYear();
  const mesCorrente = now.getMonth() + 1;
  const historicoFiltrado =
    Boolean(filters.responsavel) ||
    Boolean(filters.origem) ||
    Boolean(filters.tipo) ||
    filters.statusContrato === "encerrados";

  const filtersChart: GestaoComercialFilters = {
    ...filters,
    usarPeriodoPersonalizado: false,
    periodoInicio: "",
    periodoFim: "",
  };

  const totaisPorAno = new Map<
    number,
    {
      valor: number;
      parcial: boolean;
      mesAte: number;
      origem: GestaoComercialOrigemAno | null;
    }
  >();

  for (const ano of anosDisponiveis) {
    const parcial = ano === anoAtual;
    const mesLimite = ano > anoAtual ? 0 : parcial ? mesCorrente : 12;
    const soma = somarMesesGestaoComercial({
      allRows,
      filters: filtersChart,
      historicoMap,
      ano,
      mesAte: mesLimite,
    });
    const mesAte = parcial
      ? soma.ultimoMesComValor || mesCorrente
      : 12;
    // Recalcula parcial até o último mês com dados (não inventa meses vazios).
    const efetivo =
      parcial && soma.ultimoMesComValor > 0 && soma.ultimoMesComValor !== mesLimite
        ? somarMesesGestaoComercial({
            allRows,
            filters: filtersChart,
            historicoMap,
            ano,
            mesAte: soma.ultimoMesComValor,
          })
        : soma;
    totaisPorAno.set(ano, {
      valor: efetivo.valor,
      parcial,
      mesAte: parcial ? efetivo.ultimoMesComValor || mesCorrente : 12,
      origem: efetivo.origem,
    });
  }

  const pontosAnuais: GestaoComercialAnoPonto[] = anosDisponiveis.map((ano) => {
    const atual = totaisPorAno.get(ano)!;
    const anoAnterior = ano - 1;
    const ant = totaisPorAno.get(anoAnterior);
    let valorComparavelAnterior: number | null = null;
    if (ant) {
      if (atual.parcial) {
        const cmp = somarMesesGestaoComercial({
          allRows,
          filters: filtersChart,
          historicoMap,
          ano: anoAnterior,
          mesAte: atual.mesAte,
        });
        valorComparavelAnterior = cmp.valor;
      } else if (!ant.parcial) {
        valorComparavelAnterior = ant.valor;
      }
    }
    const variacao =
      valorComparavelAnterior != null
        ? calcVariacao(atual.valor, valorComparavelAnterior)
        : null;

    return {
      ano,
      valorTotal: atual.valor,
      parcial: atual.parcial,
      mesAte: atual.mesAte,
      periodoLabel: atual.parcial
        ? labelPeriodoAteMes(atual.mesAte)
        : "Ano completo",
      origem: atual.origem,
      variacaoPercentual: variacao?.percentual ?? null,
      variacaoAbsoluta: variacao?.diferenca ?? null,
      valorComparavelAnterior,
      anoComparavelAnterior:
        valorComparavelAnterior != null ? anoAnterior : null,
    };
  });

  const acumuladoMensal: GestaoComercialAcumuladoMes[] = MESES_PT.map(
    (label, idx) => {
      const mes = idx + 1;
      const porAno: Record<number, number | null> = {};
      for (const ano of anosDisponiveis) {
        const meta = totaisPorAno.get(ano)!;
        if (ano > anoAtual) {
          porAno[ano] = null;
          continue;
        }
        if (ano === anoAtual && mes > meta.mesAte) {
          porAno[ano] = null;
          continue;
        }
        if (ano < anoAtual && mes > 12) {
          porAno[ano] = null;
          continue;
        }
        const soma = somarMesesGestaoComercial({
          allRows,
          filters: filtersChart,
          historicoMap,
          ano,
          mesAte: mes,
        });
        porAno[ano] = soma.valor;
      }
      return { mes, label, porAno };
    }
  );

  const anosCompletos = pontosAnuais.filter((p) => !p.parcial && p.valorTotal > 0);
  let melhorAnoCompleto: GestaoComercialEvolucaoAnual["melhorAnoCompleto"] = null;
  for (const p of anosCompletos) {
    if (!melhorAnoCompleto || p.valorTotal > melhorAnoCompleto.valor) {
      melhorAnoCompleto = { ano: p.ano, valor: p.valorTotal };
    }
  }

  let crescimentoUltimosCompletos: GestaoComercialEvolucaoAnual["crescimentoUltimosCompletos"] =
    null;
  if (anosCompletos.length >= 2) {
    const ordenados = [...anosCompletos].sort((a, b) => a.ano - b.ano);
    const recente = ordenados[ordenados.length - 1];
    const anterior = ordenados[ordenados.length - 2];
    const v = calcVariacao(recente.valorTotal, anterior.valorTotal);
    crescimentoUltimosCompletos = {
      anoAnterior: anterior.ano,
      anoRecente: recente.ano,
      diferenca: v.diferenca,
      percentual: v.percentual,
    };
  }

  let anoAtualVsMesmoPeriodo: GestaoComercialEvolucaoAnual["anoAtualVsMesmoPeriodo"] =
    null;
  const pontoAtual = pontosAnuais.find((p) => p.ano === anoAtual && p.parcial);
  if (pontoAtual && pontoAtual.valorComparavelAnterior != null) {
    const v = calcVariacao(
      pontoAtual.valorTotal,
      pontoAtual.valorComparavelAnterior
    );
    anoAtualVsMesmoPeriodo = {
      anoAtual,
      anoAnterior: anoAtual - 1,
      mesAte: pontoAtual.mesAte,
      periodoLabel: pontoAtual.periodoLabel,
      valorAtual: pontoAtual.valorTotal,
      valorAnterior: pontoAtual.valorComparavelAnterior,
      diferenca: v.diferenca,
      percentual: v.percentual,
      tendencia: v.tendencia,
    };
  }

  return {
    pontosAnuais,
    acumuladoMensal,
    anosDisponiveis,
    melhorAnoCompleto,
    crescimentoUltimosCompletos,
    anoAtualVsMesmoPeriodo,
    historicoFiltrado,
  };
}

function emptyDetalheGroups(valorFechado: number) {
  return {
    porOrigem: [] as GestaoComercialGrupoResumo[],
    porResponsavel: [] as GestaoComercialGrupoResumo[],
    novosVsRenovacao: {
      novos: grupoFrom([], "novo", "Novos clientes", valorFechado),
      renovacoes: grupoFrom([], "renovacao", "Renovações", valorFechado),
    },
    pagamento: {
      avistaQtd: 0,
      parceladoQtd: 0,
      avistaValor: 0,
      parceladoValor: 0,
    },
  };
}

export function buildGestaoComercialDashboard(
  allRows: GestaoComercialFechamentoRow[],
  filters: GestaoComercialFilters,
  historico: GestaoComercialHistoricoMensal[] = []
): GestaoComercialDashboard {
  const historicoMap = indexHistoricoMensal(historico);
  const ano = filters.ano;
  const mesRef = filters.mes ?? new Date().getMonth() + 1;

  let rangeCards: { inicio: string; fim: string };
  if (filters.usarPeriodoPersonalizado && filters.periodoInicio && filters.periodoFim) {
    rangeCards = {
      inicio: filters.periodoInicio,
      fim: filters.periodoFim,
    };
  } else {
    rangeCards = rangeMes(ano, mesRef);
  }

  const mesAtual = resolveValorMesGestaoComercial(
    allRows,
    filters,
    ano,
    mesRef,
    historicoMap
  );

  // Período personalizado: soma meses cobertos (sem duplicar histórico+real).
  let valorFechado: number;
  let origemValorPeriodo: GestaoComercialOrigemDado | null;
  let indicadoresDetalhadosDisponiveis: boolean;
  let rows: GestaoComercialFechamentoRow[];
  let rowsValorFechado: GestaoComercialFechamentoRow[];

  if (filters.usarPeriodoPersonalizado && filters.periodoInicio && filters.periodoFim) {
    const inicio = new Date(`${filters.periodoInicio}T12:00:00`);
    const fim = new Date(`${filters.periodoFim}T12:00:00`);
    let total = 0;
    let temSistema = false;
    let temHistorico = false;
    const vistos = new Set<string>();
    const acumuladas: GestaoComercialFechamentoRow[] = [];
    const cursor = new Date(inicio.getFullYear(), inicio.getMonth(), 1);
    const end = new Date(fim.getFullYear(), fim.getMonth(), 1);
    while (cursor <= end) {
      const resolved = resolveValorMesGestaoComercial(
        allRows,
        filters,
        cursor.getFullYear(),
        cursor.getMonth() + 1,
        historicoMap
      );
      if (resolved.valorFechado != null) total += resolved.valorFechado;
      if (resolved.origem === "sistema") {
        temSistema = true;
        for (const row of resolved.rows) {
          const chave = row.aprovacaoId.trim() || `orcamento:${row.orcamentoId}`;
          if (vistos.has(chave)) continue;
          vistos.add(chave);
          acumuladas.push(row);
        }
      }
      if (resolved.origem === "historico_manual") temHistorico = true;
      cursor.setMonth(cursor.getMonth() + 1);
    }
    valorFechado = total;
    rowsValorFechado = acumuladas;
    rows = filterFechamentos(allRows, filters, rangeCards);
    indicadoresDetalhadosDisponiveis = temSistema && rows.length > 0;
    origemValorPeriodo = temSistema
      ? "sistema"
      : temHistorico
        ? "historico_manual"
        : null;
  } else {
    valorFechado = mesAtual.valorFechado ?? 0;
    rows = mesAtual.rows;
    rowsValorFechado = mesAtual.origem === "sistema" ? mesAtual.rows : [];
    origemValorPeriodo = mesAtual.origem;
    indicadoresDetalhadosDisponiveis = mesAtual.origem === "sistema";
  }

  const contratosFechados = indicadoresDetalhadosDisponiveis ? rows.length : 0;
  const renovacoesRows = indicadoresDetalhadosDisponiveis
    ? rows.filter((r) => isRenovacaoOrigem(r.origem))
    : [];
  const novosRows = indicadoresDetalhadosDisponiveis
    ? rows.filter((r) => !isRenovacaoOrigem(r.origem))
    : [];

  const noPeriodo = filterFechamentos(allRows, filters, rangeCards, {
    ignoreStatusFilter: true,
  });
  const encerradosRows = indicadoresDetalhadosDisponiveis
    ? noPeriodo.filter((r) =>
        isContratoEncerradoOuCancelado({
          statusContrato: r.statusContrato,
          orcamentoStatus: r.orcamentoStatus,
        })
      )
    : [];
  const encerrados = encerradosRows.length;
  const ativos = indicadoresDetalhadosDisponiveis
    ? noPeriodo.filter((r) =>
        isContratoContabilizavel({
          statusContrato: r.statusContrato,
          orcamentoStatus: r.orcamentoStatus,
        })
      ).length
    : 0;

  const ant = mesAnterior(ano, mesRef);
  const mesAntResolvido = resolveValorMesGestaoComercial(
    allRows,
    filters,
    ant.ano,
    ant.mes,
    historicoMap
  );
  const valorAnterior = mesAntResolvido.valorFechado ?? 0;
  const comparacao = calcComparacaoMes(valorFechado, valorAnterior, {
    origemAtual: origemValorPeriodo,
    origemAnterior: mesAntResolvido.origem,
  });

  const now = new Date();
  const serieMensalAno: GestaoComercialSerieMes[] = MESES_PT.map((label, idx) => {
    const mes = idx + 1;
    if (ano > now.getFullYear()) {
      return {
        mes,
        label,
        valorFechado: null,
        quantidade: null,
        ticketMedio: null,
        origem: null,
      };
    }
    if (ano === now.getFullYear() && mes > now.getMonth() + 1) {
      return {
        mes,
        label,
        valorFechado: null,
        quantidade: null,
        ticketMedio: null,
        origem: null,
      };
    }
    const resolved = resolveValorMesGestaoComercial(
      allRows,
      filters,
      ano,
      mes,
      historicoMap
    );
    return {
      mes,
      label,
      valorFechado: resolved.valorFechado,
      quantidade: resolved.quantidade,
      ticketMedio: resolved.ticketMedio,
      origem: resolved.origem,
    };
  }).filter((s) => {
    if (ano < now.getFullYear()) return true;
    if (ano > now.getFullYear()) return false;
    return s.mes <= now.getMonth() + 1;
  });

  const totalAnualValor = serieMensalAno.reduce(
    (s, m) => s + (m.valorFechado ?? 0),
    0
  );

  // Comparativo: ano selecionado × ano anterior (ex.: 2026×2025, 2024×2023).
  const anoComparacaoB = ano;
  const anoComparacaoA = ano - 1;
  const serieComparacaoAnual: GestaoComercialSerieAnualMes[] = MESES_PT.map(
    (label, idx) => {
      const mes = idx + 1;
      const a = resolveValorMesGestaoComercial(
        allRows,
        filters,
        anoComparacaoA,
        mes,
        historicoMap
      );
      const b = resolveValorMesGestaoComercial(
        allRows,
        filters,
        anoComparacaoB,
        mes,
        historicoMap
      );
      const futuroA =
        anoComparacaoA === now.getFullYear() && mes > now.getMonth() + 1;
      const futuroB =
        anoComparacaoB === now.getFullYear() && mes > now.getMonth() + 1;
      return {
        mes,
        label,
        valorAnoA: futuroA ? null : a.valorFechado,
        valorAnoB: futuroB ? null : b.valorFechado,
        origemAnoA: futuroA ? null : a.origem,
        origemAnoB: futuroB ? null : b.origem,
      };
    }
  );

  const evolucaoAnual = buildEvolucaoAnualGestaoComercial(
    allRows,
    filters,
    historico,
    now
  );

  const detalhes = indicadoresDetalhadosDisponiveis
    ? (() => {
        const origemMap = new Map<string, GestaoComercialFechamentoRow[]>();
        for (const row of rows) {
          const key = row.origem ?? "__null__";
          const list = origemMap.get(key) ?? [];
          list.push(row);
          origemMap.set(key, list);
        }
        const porOrigem = Array.from(origemMap.entries())
          .map(([chave, list]) =>
            grupoFrom(
              list,
              chave,
              formatOrcamentoOrigemCliente(chave === "__null__" ? null : chave),
              valorFechado
            )
          )
          .sort((a, b) => b.valorFechado - a.valorFechado);

        const respMap = new Map<string, GestaoComercialFechamentoRow[]>();
        for (const row of rows) {
          const key = row.responsavelNoFechamento || "Não informado";
          const list = respMap.get(key) ?? [];
          list.push(row);
          respMap.set(key, list);
        }
        const porResponsavel = Array.from(respMap.entries())
          .map(([chave, list]) => grupoFrom(list, chave, chave, valorFechado))
          .sort((a, b) => b.valorFechado - a.valorFechado);

        const avista = rows.filter((r) => r.formaPagamento === "avista");
        const parcelado = rows.filter((r) => r.formaPagamento === "parcelado");

        return {
          porOrigem,
          porResponsavel,
          novosVsRenovacao: {
            novos: grupoFrom(novosRows, "novo", "Novos clientes", valorFechado),
            renovacoes: grupoFrom(
              renovacoesRows,
              "renovacao",
              "Renovações",
              valorFechado
            ),
          },
          pagamento: {
            avistaQtd: avista.length,
            parceladoQtd: parcelado.length,
            avistaValor: sumValor(avista),
            parceladoValor: sumValor(parcelado),
          },
        };
      })()
    : emptyDetalheGroups(valorFechado);

  return {
    filtrosEfetivos: {
      inicio: rangeCards.inicio,
      fim: rangeCards.fim,
      mesRef,
      anoRef: ano,
    },
    rows: indicadoresDetalhadosDisponiveis ? ordenarFechamentos(rows) : [],
    detalhesIndicadores: {
      valorFechado: ordenarFechamentos(rowsValorFechado),
      ticket: indicadoresDetalhadosDisponiveis ? ordenarFechamentos(rows) : [],
      novos: ordenarFechamentos(novosRows),
      renovacoes: ordenarFechamentos(renovacoesRows),
      aprovados: indicadoresDetalhadosDisponiveis ? ordenarFechamentos(rows) : [],
      encerrados: ordenarFechamentos(encerradosRows),
    },
    valorFechado,
    indicadoresDetalhadosDisponiveis,
    origemValorPeriodo,
    contratosFechados,
    ticketMedio: indicadoresDetalhadosDisponiveis ? ticket(rows) : 0,
    novosClientes: novosRows.length,
    renovacoes: renovacoesRows.length,
    contratosEncerrados: encerrados,
    contratosAtivos: ativos,
    mensalidadesContratosFechados: indicadoresDetalhadosDisponiveis
      ? somarMensalidadesContratosFechados(rows)
      : null,
    comparacao,
    serieMensalAno,
    serieComparacaoAnual,
    anoComparacaoA,
    anoComparacaoB,
    evolucaoAnual,
    totalAnualValor,
    ...detalhes,
    mensagemDetalhesIndisponiveis: indicadoresDetalhadosDisponiveis
      ? null
      : GESTAO_COMERCIAL_DETALHES_INDISPONIVEIS_MSG,
  };
}

export function formatComparacaoDiferenca(comp: GestaoComercialComparacao): string {
  if (comp.tendencia === "sem_base") return "—";
  const sinal = comp.diferenca > 0 ? "+" : "";
  return `${sinal}${formatCurrency(comp.diferenca)}`;
}

export interface GestaoComercialTabelaMesLinha {
  mes: number;
  label: string;
  valorFechado: number | null;
  quantidade: number | null;
  origem: GestaoComercialOrigemDado | null;
  historicoAnterior: boolean;
}

export interface GestaoComercialTabelaMensal {
  linhas: GestaoComercialTabelaMesLinha[];
  /** Soma dos valores do ano; null conta como zero, igual ao total do cabeçalho. */
  totalValor: number;
  /**
   * Soma das quantidades disponíveis.
   * null quando nenhum mês tem contagem (não é zero confirmado).
   */
  totalQuantidade: number | null;
  /** Há mês de histórico com valor e sem quantidade de contratos. */
  quantidadeParcial: boolean;
}

/**
 * Tabela de janeiro a dezembro a partir da mesma série do gráfico.
 * null permanece indisponível; 0 permanece zero confirmado.
 * Meses ausentes na série (futuros) entram como indisponíveis e não alteram o total.
 */
export function montarTabelaEvolucaoMensal(
  data: GestaoComercialSerieMes[]
): GestaoComercialTabelaMensal {
  const byMes = new Map<number, GestaoComercialSerieMes>();
  for (const item of data) {
    if (item.mes >= 1 && item.mes <= 12) byMes.set(item.mes, item);
  }

  const linhas: GestaoComercialTabelaMesLinha[] = MESES_PT.map((label, idx) => {
    const mes = idx + 1;
    const found = byMes.get(mes);
    const origem = found?.origem ?? null;
    return {
      mes,
      label: found?.label || label,
      valorFechado: found ? found.valorFechado : null,
      quantidade: found ? found.quantidade : null,
      origem,
      historicoAnterior: origem === "historico_manual",
    };
  });

  const totalValor = linhas.reduce((s, m) => s + (m.valorFechado ?? 0), 0);
  const comQuantidade = linhas.filter((m) => m.quantidade != null);
  const totalQuantidade =
    comQuantidade.length > 0
      ? comQuantidade.reduce((s, m) => s + (m.quantidade as number), 0)
      : null;
  const quantidadeParcial = linhas.some(
    (m) => m.historicoAnterior && m.quantidade == null && m.valorFechado != null
  );

  return { linhas, totalValor, totalQuantidade, quantidadeParcial };
}

/** null → indisponível; 0 → zero confirmado. */
export function formatCelulaQuantidadeEvolucaoMensal(
  quantidade: number | null
): string {
  if (quantidade == null) return "—";
  return String(quantidade);
}

/** null → indisponível; 0 → R$ 0,00. */
export function formatCelulaValorEvolucaoMensal(valor: number | null): string {
  if (valor == null) return "—";
  return formatCurrency(valor);
}

