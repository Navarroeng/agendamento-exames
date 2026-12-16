/**
 * Visão gerencial do Dashboard (somente administrador).
 *
 * Fontes, quando as telas divergem:
 * - Fechado, renovações e evolução: Gestão Comercial
 *   (`buildGestaoComercialDashboard`, data `aprovado_em`, filtro ativos).
 *   O card de valor segue o card da origem (`null` do mês vira 0).
 *   A série mantém `null` como indisponível e 0 como zero confirmado.
 *   O ano seguinte ao civil em America/Sao_Paulo entra inteiro na série.
 *   A linha de mensalidades usa `mensalidadesContratosFechados`
 *   (valor mensal gravado de cada contrato do card, uma vez).
 *   Histórico sem detalhe fica indisponível. Período sem mensalidade vale 0.
 * - Orçamentos em aberto: status em elaboração, enviado e em negociação,
 *   no mês de `created_at` da proposta (fuso America/Sao_Paulo).
 *   A revisão altera status, valor, `data_proposta` ou `updated_at` e não muda
 *   o mês de origem. Cada id entra uma vez, com status, valor e mensalidade
 *   vigentes. A mensalidade é o item Gestão SST mensal; serviço avulso fica só no total.
 *   Aprovado, reprovado (recusado), cancelado e contrato encerrado ficam de fora.
 *   Mês sem proposta elegível vale 0. O card abre `/orcamentos`.
 * - A pagar a clínicas: `buildResumoClinicasMes` com `porVencimento` e sem
 *   filtro de clínica, campo `valorPrevisto` do mesmo mês do cabeçalho.
 *   O valor é integral, antes de pagamentos. O card abre Custos Clínicas nesse mês.
 * - A receber de exames: `buildResumoClientesMes` sem filtro de cliente ou status,
 *   campo `valorPrevisto` da competência anterior ao mês do cabeçalho.
 *   Janeiro consulta dezembro do ano anterior. O valor é integral, antes de pagamentos.
 * - A receber de mensalidades: `consultarCobrancas` da página Cobranças,
 *   situação Todas, sem busca e sem Todos os vencidos. A competência é o
 *   vencimento da parcela. Previsto permanece após a baixa; em aberto diminui.
 * - Contratos a vencer: consulta principal de Clientes > Vencimentos, da data
 *   de hoje até o fim da janela. Renovação já vinculada continua na lista.
 *   O prazo curto e o destaque âmbar usam essa mesma data de referência.
 * - Resultado previsto: exames da competência anterior, mensalidades pelo
 *   vencimento, custos do mês e pagamentos à vista pela data do Financeiro.
 *   Valor já presente em Cobranças não entra de novo na linha à vista.
 *   Contratos antigos a receber é um total manual do mês, fora de Cobranças
 *   e das outras entradas. Entra no total e no resultado; não altera exames.
 */
import {
  anoMesCivilSaoPaulo,
  dataAgendamentoIsoSaoPaulo,
} from "@/lib/agendamento-datetime";
import { resolverContratacaoComercial } from "@/lib/contratacao-comercial";
import { isGestaoMensalSstNome } from "@/lib/orcamento-modalidade";
import { addCalendarDaysIso } from "@/lib/dashboard/month-bounds";
import {
  buildResumoClientesMes,
  buildResumoClinicasMes,
  type FaturaMesRow,
  type ItemResumoCustoClinica,
} from "@/lib/fatura-mes-resumo";
import type { ClienteCatalogItem } from "@/lib/fatura-empresa-match";
import {
  faturaStatusContaNoResumoEmitido,
  faturaStatusHistoricoInativo,
} from "@/lib/fatura-reemissao";
import {
  buildGestaoComercialDashboard,
  defaultGestaoComercialFilters,
  isRenovacaoOrigem,
  MESES_PT,
  rangeMes,
  type GestaoComercialFechamentoRow,
  type GestaoComercialFilters,
  type GestaoComercialHistoricoMensal,
  type GestaoComercialSerieMes,
} from "@/lib/gestao-comercial";
import { mesAnterior, mesReferenciaBR } from "@/lib/clinica-fechamento";
import type {
  ClinicaCicloConfig,
  PeriodoRegistradoClinica,
} from "@/lib/clinica-fechamento";
import {
  centavosParaReais,
  consultarCobrancas,
  type CobrancaParcela,
} from "@/lib/cobrancas-mensalidades";
import {
  mapearRenovacoesVinculadas,
  montarVencimentosDoMes,
  type LinhaVencimentoContrato,
} from "@/lib/cliente-contrato-vencimentos";
import type { ClienteContratoConsulta } from "@/lib/cliente-contrato-atual";
import {
  custosClinicaConferido,
  custosClinicaEmAberto,
} from "@/lib/custos-clinicas-conferencia";
import type { OrcamentoStatus } from "@/lib/orcamento-types";
import type { AgendamentoWithExames, FaturaRecord } from "@/lib/types";

export const DASHBOARD_GERENCIAL_FONTES = {
  fechado:
    "Gestão Comercial: valor contratado pela data de aprovação, contratos ativos.",
  orcamentos:
    "Orçamentos em aberto criados no mês: created_at da proposta, status e valor vigentes.",
  pagar:
    "Custos Clínicas: Previsto no mês, valor integral, sem filtro de clínica.",
  receber:
    "Faturas Clientes: Previsto no mês da competência anterior, valor integral.",
  receberMensalidades:
    "Cobranças: Valor previsto pelo vencimento da parcela, situação Todas.",
  resultado:
    "Exames da competência anterior, mensalidades e custos previstos, à vista pela data do pagamento.",
  vencer:
    "Clientes > Vencimentos, consulta principal, janela a partir de hoje.",
  renovados:
    "Gestão Comercial: origem renovação no mês. O valor é parte do total fechado.",
  evolucao:
    "Gestão Comercial: série de janeiro a dezembro, gráfico e tabela.",
} as const;

export const JANELAS_VENCIMENTO_DIAS = [30, 60, 90] as const;
export type JanelaVencimentoDias = (typeof JANELAS_VENCIMENTO_DIAS)[number];
export const LISTA_CURTA_VENCIMENTOS = 5;
/** Vencimentos até este número de dias, inclusive hoje, recebem o destaque âmbar. */
export const DIAS_VENCIMENTO_DESTAQUE = 7;
export const MESES_RECENTES_ATRASO_CLINICA = 18;

const ORCAMENTO_STATUS_ABERTO: readonly OrcamentoStatus[] = [
  "em_elaboracao",
  "enviado",
  "em_negociacao",
];

export type OrigemValorFechado = "sistema" | "historico_manual" | null;

export interface ResumoFechadoMes {
  valor: number;
  origem: OrigemValorFechado;
  detalhesDisponiveis: boolean;
  mensagemIndisponivel: string | null;
  quantidade: number | null;
  novos: number | null;
  renovacoes: number | null;
  porOrigem: { label: string; quantidade: number; valor: number }[];
  /** Null só no histórico sem detalhe. Zero é mês sem mensalidade elegível. */
  mensalidades: number | null;
}

export interface ResumoCarteiraOrcamentos {
  valor: number;
  quantidade: number;
  rotulo: "Propostas criadas no mês";
  mensalidades: number;
}

export interface ResumoSaldoFinanceiro {
  valor: number;
  quantidade: number;
  atrasados: number;
  atrasadosQuantidade: number;
}

export interface ResumoPrevistoMes {
  valor: number;
  detalhe: string;
}

export interface ResumoMensalidadesReceber {
  valor: number;
  emAberto: number;
}

export interface ResultadoPrevistoMes {
  periodo: string;
  exames: number;
  treinamentos: number;
  mensalidades: number;
  /** Null quando o pagamento à vista não pode ser apurado. Zero é ausência confirmada. */
  avista: number | null;
  /** Total manual do mês. Zero é ausência de lançamento. */
  contratosAntigos: number;
  custos: number;
  entradas: number;
  entradasParcial: boolean;
  resultadoExames: number;
  resultado: number;
  resultadoParcial: boolean;
}

export interface PagamentoAvistaFonte {
  aprovacaoId: string;
  boletoPago: boolean;
  pagoEmIso: string | null;
  modalidade?: string | null;
  mensalidadePagamento?: string | null;
  valorMensal?: number | null;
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
}

export interface ResumoRenovadosMes {
  quantidade: number | null;
  valor: number | null;
  parteDoFechado: boolean;
}

export interface EvolucaoGerencial {
  serie: GestaoComercialSerieMes[];
  totalAnual: number;
}

export interface LinhaVencimentoGerencial {
  contratoId: string;
  clienteId: string;
  clienteNome: string;
  fimPrevisto: string;
  situacao: string;
  renovado: boolean;
  renovacaoNumero: string | null;
}

export interface JanelaVencimentosGerencial {
  dias: JanelaVencimentoDias;
  total: number;
  linhas: LinhaVencimentoGerencial[];
}

export type ItemMensalidadeProposta = {
  servico_nome?: string | null;
  valor_total?: number | string | null;
};

export type OrcamentoCarteiraFonte = {
  id: string;
  status: string;
  valor_total: number | string | null;
  /** Criação da proposta original. Revisão posterior não substitui esta data. */
  created_at?: string | null;
  data_proposta?: string | null;
  updated_at?: string | null;
  /** Itens da versão vigente. A revisão substitui estes valores no mesmo id. */
  itens?: readonly ItemMensalidadeProposta[] | null;
};

export type FaturaReceberFonte = Pick<
  FaturaRecord,
  "id" | "tipo" | "status" | "pago" | "valor_total" | "data_vencimento"
>;

export function filtrosGestaoDoMes(
  ano: number,
  mes: number
): GestaoComercialFilters {
  return {
    ...defaultGestaoComercialFilters(new Date(ano, mes - 1, 15)),
    ano,
    mes,
    periodoInicio: "",
    periodoFim: "",
    responsavel: "",
    origem: "",
    tipo: "",
    statusContrato: "ativos",
    usarPeriodoPersonalizado: false,
  };
}

export function resumirFechadoMes(
  fechamentos: GestaoComercialFechamentoRow[],
  historico: GestaoComercialHistoricoMensal[],
  ano: number,
  mes: number
): { fechado: ResumoFechadoMes; renovados: ResumoRenovadosMes; evolucao: EvolucaoGerencial } {
  const dashboard = buildGestaoComercialDashboard(
    fechamentos,
    filtrosGestaoDoMes(ano, mes),
    historico
  );
  const detalhes = dashboard.indicadoresDetalhadosDisponiveis;
  return {
    fechado: {
      valor: dashboard.valorFechado,
      origem: dashboard.origemValorPeriodo,
      detalhesDisponiveis: detalhes,
      mensagemIndisponivel: dashboard.mensagemDetalhesIndisponiveis,
      quantidade: detalhes ? dashboard.contratosFechados : null,
      novos: detalhes ? dashboard.novosClientes : null,
      renovacoes: detalhes ? dashboard.renovacoes : null,
      porOrigem: detalhes
        ? dashboard.porOrigem.map((grupo) => ({
            label: grupo.label,
            quantidade: grupo.quantidade,
            valor: grupo.valorFechado,
          }))
        : [],
      mensalidades:
        dashboard.origemValorPeriodo === "historico_manual"
          ? null
          : (dashboard.mensalidadesContratosFechados ?? 0),
    },
    renovados: {
      quantidade: detalhes ? dashboard.renovacoes : null,
      valor: detalhes
        ? dashboard.novosVsRenovacao.renovacoes.valorFechado
        : null,
      parteDoFechado: detalhes,
    },
    evolucao: {
      serie: dashboard.serieMensalAno,
      totalAnual: dashboard.totalAnualValor,
    },
  };
}

export function orcamentoStatusEmAberto(
  status: string | null | undefined
): boolean {
  return ORCAMENTO_STATUS_ABERTO.includes(status as OrcamentoStatus);
}

/** Valor mensal do item Gestão SST na versão vigente. Avulso não entra. */
export function valorMensalPropostaVigente(
  orcamento: Pick<OrcamentoCarteiraFonte, "itens">
): number {
  let centavos = 0;
  for (const item of orcamento.itens ?? []) {
    if (!isGestaoMensalSstNome(item.servico_nome)) continue;
    const valor = Number(item.valor_total);
    if (!Number.isFinite(valor) || valor <= 0) continue;
    centavos += Math.round(valor * 100);
  }
  return centavos / 100;
}

/** Data civil da criação original, em America/Sao_Paulo. */
export function dataCriacaoPropostaOriginal(
  createdAt: string | null | undefined
): string | null {
  return dataAgendamentoIsoSaoPaulo(createdAt);
}

/**
 * Propostas em aberto criadas no mês. Cada id conta uma vez.
 * Status e valor são os da linha vigente; `data_proposta` e `updated_at` não movem o mês.
 */
export function resumirCarteiraOrcamentos(
  orcamentos: readonly OrcamentoCarteiraFonte[],
  ano: number,
  mes: number
): ResumoCarteiraOrcamentos {
  const { inicio, fim } = rangeMes(ano, mes);
  const vistos = new Set<string>();
  let valor = 0;
  let quantidade = 0;
  let mensalidadesCentavos = 0;
  for (const orcamento of orcamentos) {
    const id = orcamento.id.trim();
    if (!id || vistos.has(id)) continue;
    vistos.add(id);
    if (!orcamentoStatusEmAberto(orcamento.status)) continue;
    const criacao = dataCriacaoPropostaOriginal(orcamento.created_at);
    if (!criacao || criacao < inicio || criacao > fim) continue;
    const total = Number(orcamento.valor_total);
    valor += Number.isFinite(total) ? total : 0;
    quantidade += 1;
    mensalidadesCentavos += Math.round(valorMensalPropostaVigente(orcamento) * 100);
  }
  return {
    valor,
    quantidade,
    rotulo: "Propostas criadas no mês",
    mensalidades: mensalidadesCentavos / 100,
  };
}

/**
 * Saldo da fatura de exames. Mensalidade SST não é fatura de cliente.
 * Pagamento registrado (`pago`) abate o valor inteiro — não há parcial na fatura.
 */
export function saldoFaturaExameEmitida(fatura: FaturaReceberFonte): number {
  if (fatura.tipo !== "cliente") return 0;
  if (faturaStatusHistoricoInativo(fatura.status)) return 0;
  if (!faturaStatusContaNoResumoEmitido(fatura.status)) return 0;
  if (fatura.pago) return 0;
  const valor = Number(fatura.valor_total);
  return Number.isFinite(valor) ? valor : 0;
}

export function resumirReceberExames(
  faturas: readonly FaturaReceberFonte[],
  ano: number,
  mes: number
): ResumoSaldoFinanceiro {
  const { inicio, fim } = rangeMes(ano, mes);
  const vistos = new Set<string>();
  let valor = 0;
  let quantidade = 0;
  let atrasados = 0;
  let atrasadosQuantidade = 0;

  for (const fatura of faturas) {
    if (vistos.has(fatura.id)) continue;
    vistos.add(fatura.id);
    const saldo = saldoFaturaExameEmitida(fatura);
    if (saldo <= 0) continue;
    const vencimento = (fatura.data_vencimento ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(vencimento)) continue;
    if (vencimento >= inicio && vencimento <= fim) {
      valor += saldo;
      quantidade += 1;
    } else if (vencimento < inicio) {
      atrasados += saldo;
      atrasadosQuantidade += 1;
    }
  }

  return { valor, quantidade, atrasados, atrasadosQuantidade };
}

function chaveMes(ano: number, mes: number): number {
  return ano * 12 + (mes - 1);
}

function mesDaChave(chave: number): { ano: number; mes: number } {
  return { ano: Math.floor(chave / 12), mes: (chave % 12) + 1 };
}

function mesDoVencimento(
  data: string | null | undefined
): { ano: number; mes: number } | null {
  const iso = (data ?? "").slice(0, 10);
  const match = iso.match(/^(\d{4})-(\d{2})-\d{2}$/);
  if (!match) return null;
  const ano = Number(match[1]);
  const mes = Number(match[2]);
  if (mes < 1 || mes > 12) return null;
  return { ano, mes };
}

export function mesesAtrasadosClinica(params: {
  ano: number;
  mes: number;
  faturas: readonly Pick<
    FaturaRecord,
    "tipo" | "data_vencimento" | "status" | "pago" | "conferido_em"
  >[];
  mesesRecentes?: number;
}): { ano: number; mes: number }[] {
  const selecionado = chaveMes(params.ano, params.mes);
  const recentes = params.mesesRecentes ?? MESES_RECENTES_ATRASO_CLINICA;
  const chaves = new Set<number>();
  for (let delta = 1; delta <= recentes; delta += 1) {
    const chave = selecionado - delta;
    if (chave > 0) chaves.add(chave);
  }
  for (const fatura of params.faturas) {
    if (fatura.tipo !== "clinica") continue;
    if (!custosClinicaEmAberto(fatura)) continue;
    const vencimento = mesDoVencimento(fatura.data_vencimento);
    if (!vencimento) continue;
    const chave = chaveMes(vencimento.ano, vencimento.mes);
    if (chave < selecionado) chaves.add(chave);
  }
  return Array.from(chaves)
    .sort((a, b) => a - b)
    .map(mesDaChave);
}

function valorAbertoDaLinhaClinica(row: FaturaMesRow): number {
  if (row.pagamentoAvista) return 0;
  const valor = Number(row.valorTotal);
  if (!Number.isFinite(valor)) return 0;
  if (row.fatura?.pago || custosClinicaConferido(row.fatura)) return 0;
  if (!custosClinicaEmAberto(row.fatura)) return 0;
  return valor;
}

export function resumirAbertoClinicasMes(params: {
  ano: number;
  mes: number;
  agendamentos: AgendamentoWithExames[];
  faturas: FaturaRecord[];
  clinicas: ClinicaCicloConfig[];
  periodosRegistrados: PeriodoRegistradoClinica[];
  itensPorFatura?: ReadonlyMap<string, ItemResumoCustoClinica[]>;
}): { valor: number; quantidade: number } {
  const resumo = buildResumoClinicasMes(
    params.agendamentos,
    params.faturas,
    mesReferenciaBR(params.ano, params.mes),
    "",
    {
      porVencimento: true,
      semVencimento: false,
      anoFechamento: params.ano,
      clinicas: params.clinicas,
      periodosRegistrados: params.periodosRegistrados,
      itensPorFatura: params.itensPorFatura,
    }
  );
  if (!resumo) {
    throw new Error("Mês de vencimento inválido para os custos de clínicas.");
  }
  let valor = 0;
  let quantidade = 0;
  for (const row of resumo.rows) {
    const aberto = valorAbertoDaLinhaClinica(row);
    if (aberto <= 0) continue;
    valor += aberto;
    quantidade += 1;
  }
  return { valor, quantidade };
}

export function resumirPagarClinicas(params: {
  ano: number;
  mes: number;
  agendamentos: AgendamentoWithExames[];
  faturas: FaturaRecord[];
  clinicas: ClinicaCicloConfig[];
  periodosRegistrados: PeriodoRegistradoClinica[];
  itensPorFatura?: ReadonlyMap<string, ItemResumoCustoClinica[]>;
}): ResumoSaldoFinanceiro {
  const mesSelecionado = resumirAbertoClinicasMes(params);
  let atrasados = 0;
  let atrasadosQuantidade = 0;
  for (const anterior of mesesAtrasadosClinica({
    ano: params.ano,
    mes: params.mes,
    faturas: params.faturas,
  })) {
    const aberto = resumirAbertoClinicasMes({
      ...params,
      ano: anterior.ano,
      mes: anterior.mes,
    });
    atrasados += aberto.valor;
    atrasadosQuantidade += aberto.quantidade;
  }
  return {
    valor: mesSelecionado.valor,
    quantidade: mesSelecionado.quantidade,
    atrasados,
    atrasadosQuantidade,
  };
}

function mesesCobertos(inicioIso: string, fimIso: string): { ano: number; mes: number }[] {
  const inicio = mesDoVencimento(inicioIso);
  const fim = mesDoVencimento(fimIso);
  if (!inicio || !fim) return [];
  const meses: { ano: number; mes: number }[] = [];
  for (
    let chave = chaveMes(inicio.ano, inicio.mes);
    chave <= chaveMes(fim.ano, fim.mes);
    chave += 1
  ) {
    meses.push(mesDaChave(chave));
  }
  return meses;
}

function linhaGerencial(
  linha: LinhaVencimentoContrato,
  nomes: ReadonlyMap<string, string>
): LinhaVencimentoGerencial {
  return {
    contratoId: linha.contrato.id,
    clienteId: linha.contrato.cliente_id,
    clienteNome: nomes.get(linha.contrato.cliente_id)?.trim() || "—",
    fimPrevisto: linha.fimPrevisto,
    situacao: linha.situacao,
    renovado: linha.renovacao != null,
    renovacaoNumero: linha.renovacao?.numero ?? null,
  };
}

export function diasAteVencimento(hojeIso: string, fimIso: string): number {
  const inicio = Date.parse(`${hojeIso.slice(0, 10)}T12:00:00`);
  const fim = Date.parse(`${fimIso.slice(0, 10)}T12:00:00`);
  return Math.round((fim - inicio) / 86_400_000);
}

/** Prazo curto da coluna Vencimento, contado na data de referência do sistema. */
export function prazoVencimentoCurto(hojeIso: string, fimIso: string): string {
  const dias = diasAteVencimento(hojeIso, fimIso);
  if (dias <= 0) return "Vence hoje";
  if (dias === 1) return "Em 1 dia";
  return `Em ${dias} dias`;
}

export function vencimentoEmDestaque(hojeIso: string, fimIso: string): boolean {
  const dias = diasAteVencimento(hojeIso, fimIso);
  return dias >= 0 && dias <= DIAS_VENCIMENTO_DESTAQUE;
}

export function textoExibindoVencimentos(
  exibidos: number,
  total: number
): string | null {
  if (exibidos >= total) return null;
  return `Exibindo ${exibidos} de ${total} contratos`;
}

/**
 * Janela inclusive: começa hoje e termina hoje + N dias.
 * Reusa a consulta principal (cancelado e encerrado antecipado ficam de fora).
 */
export function vencimentosNaJanela(params: {
  contratos: ClienteContratoConsulta[];
  origemPorOrcamentoId?: ReadonlyMap<string, string | null>;
  hojeIso: string;
  dias: number;
  nomesPorClienteId?: ReadonlyMap<string, string>;
  limiteLista?: number;
}): { total: number; linhas: LinhaVencimentoGerencial[] } {
  const fim = addCalendarDaysIso(params.hojeIso, params.dias);
  const origem = params.origemPorOrcamentoId ?? new Map<string, string | null>();
  const nomes = params.nomesPorClienteId ?? new Map<string, string>();
  const linhas = mesesCobertos(params.hojeIso, fim)
    .flatMap((mes) =>
      montarVencimentosDoMes({
        ano: mes.ano,
        mes: mes.mes,
        contratos: params.contratos,
        origemPorOrcamentoId: origem,
        consulta: "principal",
        hojeIso: params.hojeIso,
      })
    )
    .filter(
      (linha) => linha.fimPrevisto >= params.hojeIso && linha.fimPrevisto <= fim
    )
    .sort((a, b) => {
      const porFim = a.fimPrevisto.localeCompare(b.fimPrevisto);
      if (porFim !== 0) return porFim;
      return (a.contrato.numero ?? "").localeCompare(b.contrato.numero ?? "", "pt-BR");
    });

  const limite = params.limiteLista ?? LISTA_CURTA_VENCIMENTOS;
  return {
    total: linhas.length,
    linhas: linhas.slice(0, limite).map((linha) => linhaGerencial(linha, nomes)),
  };
}

export function resumirJanelasVencimento(params: {
  contratos: ClienteContratoConsulta[];
  origemPorOrcamentoId?: ReadonlyMap<string, string | null>;
  hojeIso: string;
  nomesPorClienteId?: ReadonlyMap<string, string>;
}): JanelaVencimentosGerencial[] {
  return JANELAS_VENCIMENTO_DIAS.map((dias) => ({
    dias,
    ...vencimentosNaJanela({ ...params, dias }),
  }));
}

export function renovacaoRegistradaNoCliente(params: {
  contratoId: string | null;
  contratos: ClienteContratoConsulta[];
  origemPorOrcamentoId: ReadonlyMap<string, string | null>;
}): boolean {
  const contratoId = params.contratoId?.trim();
  if (!contratoId) return false;
  const renovacoes = mapearRenovacoesVinculadas(
    params.contratos,
    params.origemPorOrcamentoId
  );
  for (const renovacao of Array.from(renovacoes.values())) {
    if (renovacao.contratoId === contratoId) return true;
  }
  return false;
}

/** Competência de exames: o mês imediatamente anterior ao selecionado. */
export function competenciaExamesDashboard(
  ano: number,
  mes: number
): { ano: number; mes: number } {
  return mesAnterior(ano, mes);
}

export function rotuloPrevistoExames(ano: number, mes: number): string {
  const competencia = competenciaExamesDashboard(ano, mes);
  return `Previsto de exames · ${MESES_PT[competencia.mes - 1]}/${competencia.ano}`;
}

/** Mesmo Previsto no mês de Custos Clínicas, sem filtro de clínica. */
export function previstoPagarClinicas(params: {
  ano: number;
  mes: number;
  agendamentos: AgendamentoWithExames[];
  faturas: FaturaRecord[];
  clinicas: ClinicaCicloConfig[];
  periodosRegistrados: PeriodoRegistradoClinica[];
  itensPorFatura?: ReadonlyMap<string, ItemResumoCustoClinica[]>;
}): ResumoPrevistoMes {
  const mesBR = mesReferenciaBR(params.ano, params.mes);
  const resumo = buildResumoClinicasMes(
    params.agendamentos,
    params.faturas,
    mesBR,
    "",
    {
      porVencimento: true,
      anoFechamento: params.ano,
      clinicas: params.clinicas,
      periodosRegistrados: params.periodosRegistrados,
      itensPorFatura: params.itensPorFatura,
    }
  );
  return {
    valor: resumo?.resumo.valorPrevisto ?? 0,
    detalhe: "Previsto no mês",
  };
}

/** Mesmo Previsto no mês de Faturas Clientes, na competência anterior. */
export function previstoReceberExames(params: {
  ano: number;
  mes: number;
  agendamentos: AgendamentoWithExames[];
  faturas: FaturaRecord[];
  clientes?: ClienteCatalogItem[];
}): ResumoPrevistoMes {
  const competencia = competenciaExamesDashboard(params.ano, params.mes);
  const mesBR = mesReferenciaBR(competencia.ano, competencia.mes);
  const resumo = buildResumoClientesMes(
    params.agendamentos,
    params.faturas,
    mesBR,
    "",
    params.clientes
  );
  return {
    valor: resumo?.resumo.valorPrevisto ?? 0,
    detalhe: rotuloPrevistoExames(params.ano, params.mes),
  };
}

/**
 * Mesmo resumo de Cobranças: competência pelo vencimento, situação Todas,
 * busca vazia e Todos os vencidos desmarcado.
 */
export function resumirMensalidadesCobrancas(params: {
  parcelas: CobrancaParcela[];
  ano: number;
  mes: number;
  hojeIso: string;
}): ResumoMensalidadesReceber {
  const consulta = consultarCobrancas({
    parcelas: params.parcelas,
    hojeIso: params.hojeIso,
    competencia: { year: params.ano, month: params.mes },
    busca: "",
    situacao: "todas",
    todosVencidos: false,
    page: 1,
  });
  return {
    valor: centavosParaReais(consulta.resumo.previstoCentavos),
    emAberto: centavosParaReais(consulta.resumo.emAbertoCentavos),
  };
}

function centavosDeReais(valor: number): number {
  return Math.round(valor * 100);
}

function reaisDeCentavos(centavos: number): number {
  return centavos / 100;
}

function dataEfetivaPagamento(valor: string | null): string | null {
  return dataAgendamentoIsoSaoPaulo(valor);
}

/**
 * Pagamentos à vista confirmados no Financeiro, pela data efetiva.
 * Cada aprovação entra uma vez. Aprovação já lançada em Cobranças fica de fora.
 * Data ou valor ausente torna a linha indisponível.
 */
export function resumirPagamentosAvista(params: {
  pagamentos: PagamentoAvistaFonte[];
  aprovacoesEmCobrancas: ReadonlySet<string>;
  ano: number;
  mes: number;
}): number | null {
  const competencia = `${params.ano}-${String(params.mes).padStart(2, "0")}`;
  const vistos = new Set<string>();
  let total = 0;
  for (const pagamento of params.pagamentos) {
    const id = pagamento.aprovacaoId.trim();
    if (!id || vistos.has(id)) continue;
    vistos.add(id);
    if (!pagamento.boletoPago) continue;
    const contratacao = resolverContratacaoComercial({
      modalidade: pagamento.modalidade,
      mensalidadePagamento: pagamento.mensalidadePagamento,
      valorMensal: pagamento.valorMensal,
      meses: pagamento.meses,
      condicaoPagamento: pagamento.condicaoPagamento,
      valorBruto: pagamento.valorBruto,
      valorPontual: pagamento.valorPontual,
      descontoValor: pagamento.descontoValor,
      valorAvista: pagamento.valorAvista,
      valorRegistrado: pagamento.valorFinal,
      valorOriginalRegistrado: pagamento.valorTotalOrcamento,
      quantidadeParcelas: pagamento.quantidadeParcelas,
      valorParcela: pagamento.valorParcela,
    });
    if (contratacao.forma !== "avista") continue;
    if (params.aprovacoesEmCobrancas.has(id)) continue;
    const data = dataEfetivaPagamento(pagamento.pagoEmIso);
    if (!data || contratacao.valorFinal == null) return null;
    if (!data.startsWith(competencia)) continue;
    total += centavosDeReais(contratacao.valorFinal);
  }
  return reaisDeCentavos(total);
}

const CONTRATOS_ANTIGOS_MAX_CENTAVOS = 9_999_999_999;

/**
 * Valor do lançamento manual. Vazio limpa o mês. Rejeita negativo e fração
 * além de centavos. Não consulta Cobranças: essa linha não repete as outras.
 */
export function validarValorContratosAntigos(
  valor: unknown
): { ok: true; centavos: number | null } | { ok: false; mensagem: string } {
  if (valor == null || valor === "") return { ok: true, centavos: null };
  const numero = numeroContratosAntigos(valor);
  if (numero == null || !Number.isFinite(numero)) {
    return { ok: false, mensagem: "Informe um valor em reais." };
  }
  if (numero < 0) {
    return { ok: false, mensagem: "O valor não pode ser negativo." };
  }
  const centavos = Math.round(numero * 100);
  if (Math.abs(numero - centavos / 100) > 0.001) {
    return {
      ok: false,
      mensagem: "Informe o valor com até duas casas decimais.",
    };
  }
  if (centavos > CONTRATOS_ANTIGOS_MAX_CENTAVOS) {
    return { ok: false, mensagem: "O valor informado é alto demais." };
  }
  return { ok: true, centavos };
}

function numeroContratosAntigos(valor: unknown): number | null {
  if (typeof valor === "number") return valor;
  if (typeof valor !== "string") return null;
  const texto = valor.trim();
  if (!texto) return null;
  const normalizado = texto
    .replace(/R\$/g, "")
    .replace(/\s/g, "")
    .replace(/\./g, "")
    .replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(normalizado)) return Number.NaN;
  return Number(normalizado);
}

export function montarResultadoPrevistoMes(params: {
  ano: number;
  mes: number;
  exames: number;
  treinamentos?: number;
  mensalidades: number;
  custos: number;
  avista: number | null;
  contratosAntigos?: number;
}): ResultadoPrevistoMes {
  const exames = centavosDeReais(params.exames);
  const treinamentos = centavosDeReais(params.treinamentos ?? 0);
  const mensalidades = centavosDeReais(params.mensalidades);
  const custos = centavosDeReais(params.custos);
  const avista =
    params.avista == null ? null : centavosDeReais(params.avista);
  const contratosAntigos = centavosDeReais(params.contratosAntigos ?? 0);
  const entradas =
    exames + treinamentos + mensalidades + (avista ?? 0) + contratosAntigos;
  const parcial = avista == null;
  return {
    periodo: `${MESES_PT[params.mes - 1]}/${params.ano}`,
    exames: reaisDeCentavos(exames),
    treinamentos: reaisDeCentavos(treinamentos),
    mensalidades: reaisDeCentavos(mensalidades),
    avista: avista == null ? null : reaisDeCentavos(avista),
    contratosAntigos: reaisDeCentavos(contratosAntigos),
    custos: reaisDeCentavos(custos),
    entradas: reaisDeCentavos(entradas),
    entradasParcial: parcial,
    resultadoExames: reaisDeCentavos(exames - custos),
    resultado: reaisDeCentavos(entradas - custos),
    resultadoParcial: parcial,
  };
}

export function hrefsDashboardGerencial(ano: number, mes: number): {
  fechado: string;
  orcamentos: string;
  pagar: string;
  receber: string;
  receberMensalidades: string;
  renovados: string;
  vencimentos: string;
} {
  const mesBR = mesReferenciaBR(ano, mes);
  const exames = competenciaExamesDashboard(ano, mes);
  return {
    fechado: `/gestao-comercial?ano=${ano}&mes=${mes}`,
    orcamentos: "/orcamentos",
    pagar: `/custos-clinicas?mes=${encodeURIComponent(mesBR)}`,
    receber: `/faturas-clientes?mes=${encodeURIComponent(
      mesReferenciaBR(exames.ano, exames.mes)
    )}`,
    receberMensalidades: `/cobrancas?ano=${ano}&mes=${mes}`,
    renovados: `/gestao-comercial?ano=${ano}&mes=${mes}&tipo=renovacao`,
    vencimentos: "/clientes?aba=vencimentos",
  };
}

export function renovacoesDoMes(
  fechamentos: GestaoComercialFechamentoRow[],
  historico: GestaoComercialHistoricoMensal[],
  ano: number,
  mes: number
): GestaoComercialFechamentoRow[] {
  const dashboard = buildGestaoComercialDashboard(
    fechamentos,
    filtrosGestaoDoMes(ano, mes),
    historico
  );
  if (!dashboard.indicadoresDetalhadosDisponiveis) return [];
  return dashboard.rows.filter((row) => isRenovacaoOrigem(row.origem));
}

export interface RelacionadoRenovacao {
  orcamentoId: string;
  contratoId: string | null;
  clienteId: string | null;
  clienteNome: string;
  numeroOrcamento: string;
  renovacaoRegistrada: boolean;
  hrefOrcamento: string;
  hrefCliente: string | null;
}

export interface DashboardGerencialPayload {
  ano: number;
  mes: number;
  hoje: string;
  fechado: ResumoFechadoMes;
  orcamentos: ResumoCarteiraOrcamentos;
  pagar: ResumoPrevistoMes;
  receber: ResumoPrevistoMes;
  receberMensalidades: ResumoMensalidadesReceber;
  resultado: ResultadoPrevistoMes;
  renovados: ResumoRenovadosMes & { relacionados: RelacionadoRenovacao[] };
  evolucao: EvolucaoGerencial;
  vencimentos: JanelaVencimentosGerencial[];
  hrefs: ReturnType<typeof hrefsDashboardGerencial>;
}

export function periodoValidoGerencial(
  ano: number,
  mes: number
): boolean {
  return Number.isInteger(ano) && ano >= 2000 && ano <= 2100 && mes >= 1 && mes <= 12;
}

/**
 * Anos do filtro gerencial, do mais novo ao mais antigo.
 * Inclui os cinco anos anteriores, o ano civil atual e o seguinte
 * em America/Sao_Paulo, além do ano já selecionado quando estiver fora dessa faixa.
 */
export function anosSeletorGerencial(
  anoSelecionado: number,
  now: Date = new Date()
): number[] {
  const atual = anoMesCivilSaoPaulo(now).ano;
  const lista = new Set<number>();
  for (let valor = atual - 5; valor <= atual + 1; valor += 1) {
    lista.add(valor);
  }
  if (Number.isInteger(anoSelecionado)) lista.add(anoSelecionado);
  return Array.from(lista)
    .filter((valor) => valor >= 1900 && valor <= 2100)
    .sort((a, b) => b - a);
}
