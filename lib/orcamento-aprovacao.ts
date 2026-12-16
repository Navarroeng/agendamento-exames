import { formatCurrency } from "@/lib/money";
import {
  calcCondicoesPagamentoProposta,
  calcValorParcela,
  itensRegistroParaDescontoAvista,
} from "@/lib/orcamento-pagamento";
import {
  ORCAMENTO_MENSALIDADE_CONDICAO_PAGAMENTO,
  formatValorMensalidade,
  isOrcamentoMensalidade,
} from "@/lib/orcamento-modalidade";
import {
  calcularAvistaPorDesconto,
  calcularAvistaPorValorFinal,
  montarBaseMensalidadeAvista,
  MENSALIDADE_PERCENTUAL_ACIMA_100_MSG,
  resolverMesesVigenciaMensalidade,
  textoCondicoesMensalidadeAvista,
  parseDecimalBr,
  validarCalculoMensalidadeAvista,
  validarVencimentoAvista,
  type ItemValorMensalidade,
  type MensalidadeDescontoTipo,
  type MensalidadeFonteCalculo,
  type MensalidadeFormaPagamento,
} from "@/lib/orcamento-mensalidade-pagamento";
import {
  DIA_VENCIMENTO_MENSALIDADE_PENDENTE_MSG,
  MENSALIDADE_VENCIMENTO_QUINTO_DIA_UTIL,
  diaVencimentoMensalidadeValido,
} from "@/lib/contrato-navarro";
import {
  laudoPontualOcultaColaboradores,
  resolveLaudoPontualKind,
} from "@/lib/servico-laudo-pontual";
import type { ServicoItemRef } from "@/lib/servico-treinamentos";
import { orcamentoPermitePagamentoAVista } from "@/lib/servico-aet";
import { orcamentoEhExclusivoLtcat } from "@/lib/servico-ltcat";
import { orcamentoEhExclusivoPgr } from "@/lib/servico-pgr";
import {
  formatCondicaoParcelasCentavos,
  orcamentoEhExclusivoParecerTecnico,
  parcelasCentavosParecerTecnico,
  parseQuantidadeParcelasInteira,
} from "@/lib/servico-parecer-tecnico";
import {
  resolveItemValorServico,
  resolveQuantidadeColaboradoresOrcamento,
} from "@/lib/orcamento-calculo";
import type { OrcamentoComItens } from "@/lib/orcamento-types";

function ocultaQuantidadeColaboradores(
  itens: ServicoItemRef[] | null | undefined
): boolean {
  return (
    laudoPontualOcultaColaboradores(resolveLaudoPontualKind(itens)) ||
    orcamentoEhExclusivoParecerTecnico(itens)
  );
}

export type OrcamentoContratoAndamento =
  | "nao_enviado"
  | "enviado"
  | "assinado"
  | "aguardando_pagamento"
  | "pago";

export const ORCAMENTO_CONTRATO_ANDAMENTO_LABELS: Record<
  OrcamentoContratoAndamento,
  string
> = {
  nao_enviado: "Não enviado",
  enviado: "Enviado",
  assinado: "Assinado",
  aguardando_pagamento: "Aguardando pagamento",
  pago: "Pago",
};

export type OrcamentoAprovacaoFormaPagamento = "avista" | "parcelado";

export interface OrcamentoAprovacaoItemRecord {
  id: string;
  aprovacao_id: string;
  servico_id: string | null;
  servico_nome: string;
  quantidade: number;
  valor_unitario: number;
  valor_total: number;
  ordem: number;
  created_at?: string;
}

export interface OrcamentoAprovacaoRecord {
  id: string;
  orcamento_id: string;
  quantidade_colaboradores: number;
  valor_final: number;
  condicao_pagamento: string | null;
  quantidade_parcelas: number | null;
  valor_parcela: number | null;
  desconto_percentual: number;
  valor_avista: number | null;
  observacoes: string | null;
  aprovado_por: string;
  aprovado_em: string;
  /** Snapshot do responsável do processo no fechamento (Gestão Comercial). */
  responsavel_no_fechamento?: string | null;
  /** true = backfill aproximado (registros anteriores ao snapshot). */
  responsavel_no_fechamento_aproximado?: boolean | null;
  contrato_enviado: boolean;
  contrato_enviado_em: string | null;
  contrato_assinado: boolean;
  contrato_assinado_em: string | null;
  observacao_contrato: string | null;
  boleto_vencimento: string | null;
  boleto_pago: boolean;
  boleto_pago_em: string | null;
  comprovante_path: string | null;
  comprovante_nome: string | null;
  comprovante_tipo: string | null;
  comprovante_tamanho: number | null;
  observacao_pagamento: string | null;
  /** true = a equipe já solicitou a emissão dos boletos. Null nas contratações anteriores. */
  boletos_emissao_solicitada?: boolean | null;
  /** Data da solicitação. Não é emissão nem pagamento. */
  boletos_emissao_solicitada_em?: string | null;
  pagamento_confirmado_em?: string | null;
  pagamento_confirmado_por?: string | null;
  contrato_salvo_em?: string | null;
  financeiro_salvo_em?: string | null;
  procuracao_status?: "pendente" | "ativa" | "nao_necessaria";
  observacao_procuracao?: string | null;
  procuracao_salva_em?: string | null;
  procuracao_atualizada_em?: string | null;
  procuracao_atualizada_por?: string | null;
  funcionarios_lista_path?: string | null;
  funcionarios_lista_nome?: string | null;
  funcionarios_lista_tipo?: string | null;
  funcionarios_lista_tamanho?: number | null;
  funcionarios_lista_salva_em?: string | null;
  funcionarios_vagas_salvas_em?: string | null;
  logo_path?: string | null;
  logo_nome?: string | null;
  logo_tipo?: string | null;
  logo_tamanho?: number | null;
  logo_salva_em?: string | null;
  /** true = incluir logo; false = sem logo; null = ainda não decidiu. */
  possui_logo?: boolean | null;
  visita_tecnica_necessaria?: boolean | null;
  visita_tecnica_data?: string | null;
  visita_tecnica_horario?: string | null;
  visita_tecnica_endereco?: string | null;
  visita_tecnica_observacoes?: string | null;
  visita_tecnica_salva_em?: string | null;
  /** mensal | avista. Null em registros antigos = mensal. */
  mensalidade_pagamento?: MensalidadeFormaPagamento | null;
  mensalidade_valor_mensal?: number | null;
  mensalidade_meses?: number | null;
  mensalidade_valor_bruto?: number | null;
  mensalidade_valor_pontual?: number | null;
  mensalidade_desconto_valor?: number | null;
  mensalidade_desconto_tipo?: MensalidadeDescontoTipo | null;
  mensalidade_vencimento?: string | null;
  /** Dia 10 ou 20 das mensalidades do plano. Não é o prazo do pagamento antecipado. */
  mensalidade_dia_vencimento?: number | null;
  /**
   * `quinto_dia_util` quando a mensalidade vence no 5º dia útil.
   * Null com dia 10 ou 20 mantém o dia fixo. Não representa o dia 05.
   */
  mensalidade_vencimento_regra?: string | null;
  /**
   * 1 = texto e cobertura anteriores.
   * 2 = condições novas da Gestão SST, com renovação pela tabela de R$ 130.
   * 3 = renovação pela variação do quadro, carimbada na aprovação definitiva.
   * Ausente equivale ao modelo anterior. A data corrente não promove a versão.
   */
  contrato_modelo_versao?: number | null;
  /** Base da fórmula de renovação gravada nesta contratação, em centavos. */
  mensalidade_renovacao_base_centavos?: number | null;
  /** Acréscimo por colaborador a partir do segundo, em centavos. */
  mensalidade_renovacao_incremento_centavos?: number | null;
  /** Mensalidade gravada para a vigência renovada de Gestão SST com plataformas, em centavos. */
  mensalidade_renovacao_valor_centavos?: number | null;
  /** Início da vigência à qual a mensalidade de renovação gravada se refere. */
  mensalidade_renovacao_vigencia_inicio?: string | null;
  /** Limite de plataformas acordado para a renovação. A quantidade em uso não reduz o valor. */
  mensalidade_plataformas_limite?: number | null;
  /** Exame clínico avulso admissional acordado nesta contratação, em centavos. */
  mensalidade_exame_avulso_centavos?: number | null;
  /** Exame clínico avulso demissional acordado nesta contratação, em centavos. */
  mensalidade_exame_demissional_centavos?: number | null;
  /**
   * true = renovação automática; false = sem renovação automática.
   * Null ou ausente não é evidência de renovação automática.
   */
  mensalidade_renovacao_automatica?: boolean | null;
  /** Preenchido enquanto esta aprovação está revertida e fora dos indicadores. */
  revertida_em?: string | null;
  revertida_por?: string | null;
  motivo_reversao?: string | null;
  /** Versão das condições comerciais vigentes. Sobe só quando elas mudam. */
  condicoes_revisao?: number | null;
  /** Vigência em que a última alteração de contratação passou a valer. */
  contratacao_efeito_vigencia_inicio?: string | null;
  /** Número da mensalidade a partir da qual a última alteração vale. */
  contratacao_efeito_numero?: number | null;
  /** Vencimento da mensalidade em que a última alteração passa a valer. */
  contratacao_efeito_vencimento?: string | null;
  /** Mensalidade que permanece nas parcelas anteriores a essa alteração. */
  contratacao_valor_anterior?: number | null;
  /** Quantidade que permanece nas parcelas anteriores a essa alteração. */
  contratacao_quantidade_anterior?: number | null;
  /**
   * Versão documental aberta pela alteração de contratação.
   * pendente_geracao ou gerado. Nula quando não há versão nova em aberto.
   */
  contrato_versao_situacao?: "pendente_geracao" | "gerado" | null;
  created_at: string;
  updated_at: string;
  orcamento_aprovacao_itens?: OrcamentoAprovacaoItemRecord[];
}

export const CONTRATO_EXIGE_ORCAMENTO_APROVADO_MSG =
  "Só é possível gerar o contrato de um orçamento aprovado.";

export const APROVACAO_REVERTIDA_NAO_VIGENTE_MSG =
  "A aprovação anterior foi revertida. Confirme a nova aprovação antes de alterar o contrato.";

export const APROVACAO_NAO_PERSISTIDA_MSG =
  "A nova aprovação não foi gravada. O orçamento continua sem o status Aprovado.";

/** Ciclo usado pelo cabeçalho, pelas etapas e pelo gerador. Aprovação revertida fica só no histórico. */
export function aprovacaoCicloVigente(
  aprovacao: { revertida_em?: string | null } | null | undefined,
  orcamentoStatus: string | null | undefined
): boolean {
  return (
    Boolean(aprovacao) &&
    !aprovacao?.revertida_em &&
    orcamentoStatus === "aprovado"
  );
}

export interface OrcamentoAprovacaoFormValues {
  /** true = aprovar conforme o orçamento original (sem alterações). */
  condicoes_iguais: boolean;
  forma_pagamento: OrcamentoAprovacaoFormaPagamento;
  quantidade_colaboradores: string;
  valor_final: string;
  quantidade_parcelas: string;
  observacoes: string;
  /** Condição da mensalidade já aprovada. Ignorada nas demais modalidades. */
  mensalidade_pagamento: MensalidadeFormaPagamento;
  mensalidade_desconto_tipo: MensalidadeDescontoTipo;
  mensalidade_desconto: string;
  mensalidade_valor_avista: string;
  mensalidade_vencimento: string;
  mensalidade_fonte: MensalidadeFonteCalculo;
  mensalidade_meses: string;
  /** "10", "20" ou vazio. Não é apagado ao alternar para à vista. */
  mensalidade_dia_vencimento: string;
  /** "quinto_dia_util" ou vazio. */
  mensalidade_vencimento_regra: string;
}

function camposMensalidadeForm(
  aprovacao?: Pick<
    OrcamentoAprovacaoRecord,
    | "mensalidade_pagamento"
    | "mensalidade_meses"
    | "mensalidade_desconto_tipo"
    | "mensalidade_desconto_valor"
    | "desconto_percentual"
    | "mensalidade_vencimento"
    | "valor_avista"
    | "mensalidade_dia_vencimento"
    | "mensalidade_vencimento_regra"
    | "condicao_pagamento"
    | "mensalidade_valor_bruto"
  > | null
): Pick<
  OrcamentoAprovacaoFormValues,
  | "mensalidade_pagamento"
  | "mensalidade_desconto_tipo"
  | "mensalidade_desconto"
  | "mensalidade_valor_avista"
  | "mensalidade_vencimento"
  | "mensalidade_fonte"
  | "mensalidade_meses"
  | "mensalidade_dia_vencimento"
  | "mensalidade_vencimento_regra"
> {
  const forma = resolverFormaMensalidadeAprovada(aprovacao);
  const tipo =
    aprovacao?.mensalidade_desconto_tipo === "percentual" ? "percentual" : "valor";
  const meses = resolverMesesVigenciaMensalidade({
    mesesSalvos: aprovacao?.mensalidade_meses,
  });
  const descontoValor = Number(aprovacao?.mensalidade_desconto_valor) || 0;
  const percentual = Number(aprovacao?.desconto_percentual) || 0;
  return {
    mensalidade_pagamento: forma,
    mensalidade_desconto_tipo: tipo,
    mensalidade_desconto:
      forma === "avista"
        ? tipo === "percentual"
          ? percentual.toLocaleString("pt-BR", {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })
          : descontoValor > 0
            ? descontoValor.toFixed(2).replace(".", ",")
            : ""
        : "",
    mensalidade_valor_avista:
      forma === "avista" && Number(aprovacao?.valor_avista) > 0
        ? Number(aprovacao?.valor_avista).toFixed(2).replace(".", ",")
        : "",
    mensalidade_vencimento:
      forma === "avista" ? (aprovacao?.mensalidade_vencimento ?? "").slice(0, 10) : "",
    mensalidade_fonte: "desconto",
    mensalidade_meses: String(meses),
    mensalidade_dia_vencimento:
      diaVencimentoMensalidadeValido(
        aprovacao?.mensalidade_dia_vencimento
      )?.toString() ?? "",
    mensalidade_vencimento_regra:
      aprovacao?.mensalidade_vencimento_regra ===
      MENSALIDADE_VENCIMENTO_QUINTO_DIA_UTIL
        ? MENSALIDADE_VENCIMENTO_QUINTO_DIA_UTIL
        : "",
  };
}

/**
 * Recupera Mensal ou À vista pelos campos da aprovação.
 * Não lê o texto das observações. Ausência dos campos novos não transforma
 * todo histórico em mensal: total bruto e valor à vista já gravados prevalecem.
 */
export function resolverFormaMensalidadeAprovada(
  aprovacao?: {
    mensalidade_pagamento?: string | null;
    condicao_pagamento?: string | null;
    valor_avista?: number | null;
    mensalidade_valor_bruto?: number | null;
    mensalidade_meses?: number | null;
  } | null
): MensalidadeFormaPagamento {
  if (aprovacao?.mensalidade_pagamento === "avista") return "avista";
  if (aprovacao?.mensalidade_pagamento === "mensal") return "mensal";
  const bruto = Number(aprovacao?.mensalidade_valor_bruto) || 0;
  const avista = Number(aprovacao?.valor_avista) || 0;
  const condicao = (aprovacao?.condicao_pagamento ?? "").trim();
  if (bruto > 0 && avista > 0) return "avista";
  if (
    /^à\s*vista$/i.test(condicao) &&
    (bruto > 0 || Number(aprovacao?.mensalidade_meses) > 0)
  ) {
    return "avista";
  }
  return "mensal";
}

export interface OrcamentoAprovacaoInsertPayload {
  quantidade_colaboradores: number;
  valor_final: number;
  condicao_pagamento: string | null;
  quantidade_parcelas: number | null;
  valor_parcela: number | null;
  desconto_percentual: number;
  valor_avista: number | null;
  observacoes: string | null;
  aprovado_por: string;
  itens: Array<{
    servico_id: string | null;
    servico_nome: string;
    quantidade: number;
    valor_unitario: number;
    valor_total: number;
    ordem: number;
  }>;
  mensalidade_pagamento?: MensalidadeFormaPagamento | null;
  mensalidade_valor_mensal?: number | null;
  mensalidade_meses?: number | null;
  mensalidade_valor_bruto?: number | null;
  mensalidade_valor_pontual?: number | null;
  mensalidade_desconto_valor?: number | null;
  mensalidade_desconto_tipo?: MensalidadeDescontoTipo | null;
  mensalidade_vencimento?: string | null;
  mensalidade_fonte?: MensalidadeFonteCalculo | null;
  mensalidade_desconto_informado?: number | null;
  mensalidade_dia_vencimento?: number | null;
  mensalidade_vencimento_regra?: typeof MENSALIDADE_VENCIMENTO_QUINTO_DIA_UTIL | null;
}

/** Campos comerciais das condições finais (sem itens / aprovado_por). */
export type OrcamentoCondicoesComerciaisPayload = Pick<
  OrcamentoAprovacaoInsertPayload,
  | "quantidade_colaboradores"
  | "valor_final"
  | "condicao_pagamento"
  | "quantidade_parcelas"
  | "valor_parcela"
  | "desconto_percentual"
  | "valor_avista"
  | "observacoes"
> & {
  mensalidade_pagamento?: MensalidadeFormaPagamento | null;
  mensalidade_valor_mensal?: number | null;
  mensalidade_meses?: number | null;
  mensalidade_valor_bruto?: number | null;
  mensalidade_valor_pontual?: number | null;
  mensalidade_desconto_valor?: number | null;
  mensalidade_desconto_tipo?: MensalidadeDescontoTipo | null;
  mensalidade_vencimento?: string | null;
  mensalidade_fonte?: MensalidadeFonteCalculo | null;
  /** Valor digitado no desconto (reais ou %), antes de derivar o outro campo. */
  mensalidade_desconto_informado?: number | null;
  mensalidade_dia_vencimento?: number | null;
  mensalidade_vencimento_regra?: typeof MENSALIDADE_VENCIMENTO_QUINTO_DIA_UTIL | null;
};

export interface OrcamentoAprovacaoCondicoesHistoricoRecord {
  id: string;
  aprovacao_id: string;
  orcamento_id: string;
  alterado_em: string;
  alterado_por: string;
  quantidade_anterior: number;
  quantidade_nova: number;
  valor_anterior: number;
  valor_novo: number;
  pagamento_anterior: string;
  pagamento_novo: string;
  observacoes_anteriores: string | null;
  observacoes_novas: string | null;
}

export interface OrcamentoContratoDocumentalUpdatePayload {
  contrato_enviado: boolean;
  contrato_enviado_em: string | null;
  contrato_assinado: boolean;
  contrato_assinado_em: string | null;
  observacao_contrato: string | null;
}

export interface OrcamentoFinanceiroUpdatePayload {
  boleto_vencimento: string | null;
  boleto_pago: boolean;
  boleto_pago_em: string | null;
  comprovante_path: string | null;
  comprovante_nome: string | null;
  comprovante_tipo: string | null;
  comprovante_tamanho: number | null;
  observacao_pagamento: string | null;
  pagamento_confirmado_por?: string | null;
}

/** @deprecated Prefer payloads documentais/financeiros separados. */
export interface OrcamentoContratoUpdatePayload
  extends OrcamentoContratoDocumentalUpdatePayload,
    OrcamentoFinanceiroUpdatePayload {}

export type OrcamentoFinanceiroAndamento =
  | "aguardando_vencimento"
  | "aguardando_pagamento"
  | "pago";

export const ORCAMENTO_FINANCEIRO_ANDAMENTO_LABELS: Record<
  OrcamentoFinanceiroAndamento,
  string
> = {
  aguardando_vencimento: "Aguardando vencimento",
  aguardando_pagamento: "Aguardando pagamento",
  pago: "Pago",
};

export interface OrcamentoAprovacaoDiffItem {
  label: string;
  original: string;
  aprovado: string;
  changed: boolean;
}

export interface OrcamentoResumoComercial {
  quantidadeColaboradores: number;
  valorTotal: number;
  valorAVista: number;
  parcelas: number;
  valorParcela: number;
  textoParcelado: string;
  textoAVista: string;
}

export function resolveContratoAndamento(
  aprovacao: Pick<
    OrcamentoAprovacaoRecord,
    | "contrato_enviado"
    | "contrato_assinado"
    | "boleto_pago"
    | "boleto_vencimento"
  > | null
): OrcamentoContratoAndamento {
  if (!aprovacao) return "nao_enviado";
  if (aprovacao.boleto_pago) return "pago";
  if (aprovacao.contrato_assinado) {
    return aprovacao.boleto_vencimento
      ? "aguardando_pagamento"
      : "assinado";
  }
  if (aprovacao.contrato_enviado) return "enviado";
  return "nao_enviado";
}

export type OrcamentoContratoDocumentalAndamento =
  | "nao_enviado"
  | "enviado"
  | "assinado"
  | "pendente_geracao"
  | "gerado";

/** Andamento apenas documental (aba Contrato), sempre da versão atual. */
export function resolveContratoDocumentalAndamento(
  aprovacao: (Pick<
    OrcamentoAprovacaoRecord,
    "contrato_enviado" | "contrato_assinado"
  > & {
    contrato_versao_situacao?: OrcamentoAprovacaoRecord["contrato_versao_situacao"];
  }) | null
): OrcamentoContratoDocumentalAndamento {
  if (!aprovacao) return "nao_enviado";
  if (aprovacao.contrato_assinado) return "assinado";
  if (aprovacao.contrato_enviado) return "enviado";
  if (aprovacao.contrato_versao_situacao === "pendente_geracao") {
    return "pendente_geracao";
  }
  if (aprovacao.contrato_versao_situacao === "gerado") return "gerado";
  return "nao_enviado";
}

export const ORCAMENTO_CONTRATO_DOCUMENTAL_LABELS: Record<
  OrcamentoContratoDocumentalAndamento,
  string
> = {
  nao_enviado: "Aguardando envio",
  enviado: "Enviado",
  assinado: "Assinado",
  pendente_geracao: "Pendente de geração",
  gerado: "Gerado",
};

/** A versão nova ainda não foi assinada. A liberação operacional não segue esse estado. */
export function revisaoDocumentalSemAssinaturaAtual(
  aprovacao: (Pick<OrcamentoAprovacaoRecord, "contrato_assinado"> & {
    contrato_versao_situacao?: OrcamentoAprovacaoRecord["contrato_versao_situacao"];
  }) | null
): boolean {
  if (!aprovacao || aprovacao.contrato_assinado) return false;
  return (
    aprovacao.contrato_versao_situacao === "pendente_geracao" ||
    aprovacao.contrato_versao_situacao === "gerado"
  );
}

export function rotuloBotaoGerarContrato(params: {
  temPdfAtual: boolean;
  desatualizado: boolean;
  situacao?: string | null;
}): string {
  if (params.situacao === "pendente_geracao") return "Gerar novo contrato";
  if (!params.temPdfAtual) return "Gerar contrato";
  if (params.desatualizado) return "Gerar contrato atualizado";
  return "Gerar novamente";
}

export function resolveFinanceiroAndamento(
  aprovacao: Pick<
    OrcamentoAprovacaoRecord,
    "boleto_vencimento" | "boleto_pago"
  > | null
): OrcamentoFinanceiroAndamento {
  if (!aprovacao) return "aguardando_vencimento";
  if (aprovacao.boleto_pago) return "pago";
  if (aprovacao.boleto_vencimento) return "aguardando_pagamento";
  return "aguardando_vencimento";
}

export function buildResumoComercialOrcamento(
  orcamento: OrcamentoComItens
): OrcamentoResumoComercial {
  const quantidade = ocultaQuantidadeColaboradores(orcamento.orcamento_itens)
    ? 0
    : resolveQuantidadeColaboradoresOrcamento(orcamento) || 1;
  const valorTotal = Number(orcamento.valor_total) || 0;
  if (isOrcamentoMensalidade(orcamento.modalidade)) {
    return {
      quantidadeColaboradores: quantidade,
      valorTotal,
      valorAVista: 0,
      parcelas: 0,
      valorParcela: 0,
      textoParcelado: ORCAMENTO_MENSALIDADE_CONDICAO_PAGAMENTO,
      textoAVista: "",
    };
  }
  if (orcamentoEhExclusivoParecerTecnico(orcamento.orcamento_itens)) {
    const parcelas =
      parseQuantidadeParcelasInteira(orcamento.quantidade_parcelas) ?? 1;
    const centavos = parcelasCentavosParecerTecnico(valorTotal, parcelas);
    return {
      quantidadeColaboradores: 0,
      valorTotal,
      valorAVista: 0,
      parcelas,
      valorParcela: (centavos[0] ?? 0) / 100,
      textoParcelado: formatCondicaoParcelasCentavos(valorTotal, parcelas),
      textoAVista: "",
    };
  }
  const pagamento = calcCondicoesPagamentoProposta(
    valorTotal,
    orcamento.quantidade_parcelas,
    itensRegistroParaDescontoAvista(orcamento.orcamento_itens ?? [])
  );
  return {
    quantidadeColaboradores: quantidade,
    valorTotal,
    valorAVista: pagamento.valorAVista,
    parcelas: pagamento.parcelas,
    valorParcela: pagamento.valorParcela,
    textoParcelado: pagamento.textoParcelado,
    textoAVista: pagamento.textoAVista,
  };
}

function moneyToForm(value: number): string {
  return value > 0 ? value.toFixed(2).replace(".", ",") : "";
}

function copyItensFromOrcamento(
  orcamento: OrcamentoComItens
): OrcamentoAprovacaoInsertPayload["itens"] {
  const quantidade =
    resolveQuantidadeColaboradoresOrcamento(orcamento) || 1;
  return [...(orcamento.orcamento_itens ?? [])]
    .sort((a, b) => a.ordem - b.ordem)
    .map((item, index) => {
      const valor = resolveItemValorServico(item);
      return {
        servico_id: item.servico_id,
        servico_nome: item.servico_nome,
        quantidade: Number(item.quantidade) || quantidade,
        valor_unitario: valor,
        valor_total: valor,
        ordem: index,
      };
    });
}

function resolveFormaPagamentoFromRecord(
  aprovacao: OrcamentoAprovacaoRecord,
  itens?: { servico_id?: string | null; servico_nome?: string | null }[] | null
): OrcamentoAprovacaoFormaPagamento {
  if (!orcamentoPermitePagamentoAVista(itens ?? aprovacao.orcamento_aprovacao_itens)) {
    return "parcelado";
  }
  if (
    aprovacao.quantidade_parcelas != null &&
    aprovacao.quantidade_parcelas > 1
  ) {
    return "parcelado";
  }
  if (aprovacao.valor_parcela != null && Number(aprovacao.valor_parcela) > 0) {
    return "parcelado";
  }
  const condicao = (aprovacao.condicao_pagamento ?? "").toLowerCase();
  if (condicao.includes("x de") || /^\d+x\b/.test(condicao)) {
    return "parcelado";
  }
  return "avista";
}

function formatCondicaoParceladaAet(
  aprovacao: Pick<
    OrcamentoAprovacaoRecord,
    | "quantidade_parcelas"
    | "valor_parcela"
    | "valor_final"
    | "condicao_pagamento"
  >
): string {
  const parcelas =
    aprovacao.quantidade_parcelas != null &&
    Number(aprovacao.quantidade_parcelas) >= 1
      ? Number(aprovacao.quantidade_parcelas)
      : null;
  const valorFinal = Number(aprovacao.valor_final) || 0;
  const valorParcelaSalvo =
    aprovacao.valor_parcela != null && Number(aprovacao.valor_parcela) > 0
      ? Number(aprovacao.valor_parcela)
      : null;
  const valorParcela =
    valorParcelaSalvo ??
    (parcelas != null && valorFinal > 0
      ? calcValorParcela(valorFinal, parcelas)
      : null);
  if (parcelas != null && valorParcela != null && valorParcela > 0) {
    return `${parcelas}x de ${formatCurrency(valorParcela)}`;
  }
  const condicao = (aprovacao.condicao_pagamento ?? "").trim();
  if (
    condicao &&
    !/^à\s*vista$/i.test(condicao) &&
    !/avista/i.test(condicao)
  ) {
    return condicao;
  }
  if (valorFinal > 0) {
    return `1x de ${formatCurrency(valorFinal)}`;
  }
  return "—";
}

function pagamentoOuDescontoDivergeDoOriginal(
  orcamento: OrcamentoComItens,
  aprovacao: OrcamentoAprovacaoRecord,
  resumo: OrcamentoResumoComercial
): boolean {
  if (isOrcamentoMensalidade(orcamento.modalidade)) {
    if (resolverFormaMensalidadeAprovada(aprovacao) === "avista") return true;
    if (/à\s*vista|\bavista\b/i.test(aprovacao.condicao_pagamento ?? "")) {
      return true;
    }
    if ((Number(aprovacao.mensalidade_desconto_valor) || 0) > 0.009) return true;
    if ((Number(aprovacao.desconto_percentual) || 0) > 0.009) return true;
    return false;
  }

  const forma = resolveFormaPagamentoFromRecord(
    aprovacao,
    orcamento.orcamento_itens
  );
  if (forma === "avista") return true;
  const parcelasSalvas = Number(aprovacao.quantidade_parcelas);
  if (
    Number.isFinite(parcelasSalvas) &&
    parcelasSalvas >= 1 &&
    resumo.parcelas >= 1 &&
    parcelasSalvas !== resumo.parcelas
  ) {
    return true;
  }
  const descontoEsperado = orcamentoPermitePagamentoAVista(
    orcamento.orcamento_itens
  )
    ? 5
    : 0;
  return (
    Math.abs((Number(aprovacao.desconto_percentual) || 0) - descontoEsperado) >
    0.009
  );
}

export function aprovacaoSegueOrcamentoOriginal(
  orcamento: OrcamentoComItens,
  aprovacao: OrcamentoAprovacaoRecord
): boolean {
  const resumo = buildResumoComercialOrcamento(orcamento);
  const qtdOk =
    ocultaQuantidadeColaboradores(orcamento.orcamento_itens) ||
    Number(aprovacao.quantidade_colaboradores) === resumo.quantidadeColaboradores;
  const valorOk =
    Math.abs(Number(aprovacao.valor_final) - resumo.valorTotal) < 0.009;
  if (!qtdOk || !valorOk) return false;
  return !pagamentoOuDescontoDivergeDoOriginal(orcamento, aprovacao, resumo);
}

export function buildAprovacaoFormFromOrcamento(
  orcamento: OrcamentoComItens
): OrcamentoAprovacaoFormValues {
  const resumo = buildResumoComercialOrcamento(orcamento);
  return {
    condicoes_iguais: true,
    forma_pagamento: "parcelado",
    quantidade_colaboradores: String(resumo.quantidadeColaboradores),
    valor_final: moneyToForm(resumo.valorTotal),
    quantidade_parcelas: String(resumo.parcelas),
    observacoes: "",
    ...camposMensalidadeForm(null),
  };
}

export function buildAprovacaoFormFromRecord(
  orcamento: OrcamentoComItens,
  aprovacao: OrcamentoAprovacaoRecord
): OrcamentoAprovacaoFormValues {
  const forma = resolveFormaPagamentoFromRecord(
    aprovacao,
    orcamento.orcamento_itens
  );
  const iguais = aprovacaoSegueOrcamentoOriginal(orcamento, aprovacao);
  const resumo = buildResumoComercialOrcamento(orcamento);

  return {
    condicoes_iguais: iguais,
    forma_pagamento: forma,
    quantidade_colaboradores: String(aprovacao.quantidade_colaboradores),
    valor_final: moneyToForm(Number(aprovacao.valor_final) || 0),
    quantidade_parcelas:
      aprovacao.quantidade_parcelas != null
        ? String(aprovacao.quantidade_parcelas)
        : String(resumo.parcelas),
    observacoes: aprovacao.observacoes ?? "",
    ...camposMensalidadeForm(aprovacao),
  };
}

export function buildAprovacaoInsertPayload(
  orcamento: OrcamentoComItens,
  form: OrcamentoAprovacaoFormValues,
  aprovadoPor: string,
  parseMoneyFn: (value: string) => number
): OrcamentoAprovacaoInsertPayload {
  const itens = copyItensFromOrcamento(orcamento);
  const resumo = buildResumoComercialOrcamento(orcamento);

  if (form.condicoes_iguais) {
    if (isOrcamentoMensalidade(orcamento.modalidade)) {
      return {
        quantidade_colaboradores: resumo.quantidadeColaboradores,
        valor_final: resumo.valorTotal,
        condicao_pagamento: ORCAMENTO_MENSALIDADE_CONDICAO_PAGAMENTO,
        quantidade_parcelas: null,
        valor_parcela: null,
        desconto_percentual: 0,
        valor_avista: null,
        observacoes: form.observacoes.trim() || null,
        aprovado_por: aprovadoPor.trim(),
        itens,
      };
    }
    if (!orcamentoPermitePagamentoAVista(orcamento.orcamento_itens)) {
      return {
        quantidade_colaboradores: resumo.quantidadeColaboradores,
        valor_final: resumo.valorTotal,
        condicao_pagamento: resumo.textoParcelado,
        quantidade_parcelas: resumo.parcelas,
        valor_parcela: resumo.valorParcela,
        desconto_percentual: 0,
        valor_avista: null,
        observacoes: form.observacoes.trim() || null,
        aprovado_por: aprovadoPor.trim(),
        itens,
      };
    }
    return {
      quantidade_colaboradores: resumo.quantidadeColaboradores,
      valor_final: resumo.valorTotal,
      condicao_pagamento: resumo.textoParcelado,
      quantidade_parcelas: resumo.parcelas,
      valor_parcela: resumo.valorParcela,
      desconto_percentual: 5,
      valor_avista: resumo.valorAVista > 0 ? resumo.valorAVista : null,
      observacoes: form.observacoes.trim() || null,
      aprovado_por: aprovadoPor.trim(),
      itens,
    };
  }

  const quantidade = ocultaQuantidadeColaboradores(orcamento.orcamento_itens)
    ? 0
    : Number(form.quantidade_colaboradores) || 1;
  const valorFinal = parseMoneyFn(form.valor_final);

  if (isOrcamentoMensalidade(orcamento.modalidade)) {
    const comercial = montarCondicoesMensalidade(
      form,
      valorFinal,
      quantidade,
      orcamento.orcamento_itens,
      parseMoneyFn
    );
    return {
      ...comercial,
      aprovado_por: aprovadoPor.trim(),
      itens,
    };
  }

  if (
    form.forma_pagamento === "avista" &&
    orcamentoPermitePagamentoAVista(orcamento.orcamento_itens)
  ) {
    return {
      quantidade_colaboradores: quantidade,
      valor_final: valorFinal,
      condicao_pagamento: "À vista",
      quantidade_parcelas: null,
      valor_parcela: null,
      desconto_percentual: 0,
      valor_avista: valorFinal > 0 ? valorFinal : null,
      observacoes: form.observacoes.trim() || null,
      aprovado_por: aprovadoPor.trim(),
      itens,
    };
  }

  const parcelas = Math.max(1, Number(form.quantidade_parcelas) || 1);
  const valorParcela = calcValorParcela(valorFinal, parcelas);
  const textoParcelado = `${parcelas}x de ${formatCurrency(valorParcela)}`;

  return {
    quantidade_colaboradores: quantidade,
    valor_final: valorFinal,
    condicao_pagamento: textoParcelado,
    quantidade_parcelas: parcelas,
    valor_parcela: valorParcela,
    desconto_percentual: 0,
    valor_avista: null,
    observacoes: form.observacoes.trim() || null,
    aprovado_por: aprovadoPor.trim(),
    itens,
  };
}

export function buildAprovacaoDiffs(
  orcamento: OrcamentoComItens,
  form: OrcamentoAprovacaoFormValues,
  parseMoneyFn: (value: string) => number
): OrcamentoAprovacaoDiffItem[] {
  if (form.condicoes_iguais) return [];

  const resumo = buildResumoComercialOrcamento(orcamento);
  const qtdAprovada = Number(form.quantidade_colaboradores) || 0;
  const valorAprovado = parseMoneyFn(form.valor_final);
  const isMensalidade = isOrcamentoMensalidade(orcamento.modalidade);
  const parcelasAprovadas = Math.max(1, Number(form.quantidade_parcelas) || 1);
  const valorParcelaAprovado = calcValorParcela(valorAprovado, parcelasAprovadas);
  const pagamentoAprovado = isMensalidade
    ? `${ORCAMENTO_MENSALIDADE_CONDICAO_PAGAMENTO} · ${formatValorMensalidade(valorAprovado)}`
    : form.forma_pagamento === "avista" &&
        orcamentoPermitePagamentoAVista(orcamento.orcamento_itens)
      ? `À vista · ${formatCurrency(valorAprovado)}`
      : `${parcelasAprovadas}x de ${formatCurrency(valorParcelaAprovado)}`;

  const diffs: OrcamentoAprovacaoDiffItem[] = [];
  if (
    !ocultaQuantidadeColaboradores(orcamento.orcamento_itens) &&
    !orcamentoEhExclusivoLtcat(orcamento.orcamento_itens) &&
    !orcamentoEhExclusivoPgr(orcamento.orcamento_itens)
  ) {
    diffs.push({
      label: "Quantidade de colaboradores",
      original: String(resumo.quantidadeColaboradores || "—"),
      aprovado: String(qtdAprovada || "—"),
      changed: resumo.quantidadeColaboradores !== qtdAprovada,
    });
  }
  diffs.push(
    {
      label: isMensalidade ? "Valor da mensalidade" : "Valor",
      original: isMensalidade
        ? formatValorMensalidade(resumo.valorTotal)
        : formatCurrency(resumo.valorTotal),
      aprovado: isMensalidade
        ? formatValorMensalidade(valorAprovado)
        : formatCurrency(valorAprovado),
      changed: Math.abs(resumo.valorTotal - valorAprovado) > 0.009,
    },
    {
      label: "Pagamento",
      original: isMensalidade
        ? ORCAMENTO_MENSALIDADE_CONDICAO_PAGAMENTO
        : orcamentoPermitePagamentoAVista(orcamento.orcamento_itens)
          ? `Parcelado · ${resumo.textoParcelado} · À vista ${resumo.textoAVista}`
          : `Parcelado · ${resumo.textoParcelado}`,
      aprovado: pagamentoAprovado,
      changed: true,
    },
  );
  return diffs;
}

export function formatCondicaoAprovada(
  aprovacao: OrcamentoAprovacaoRecord
): string {
  if (resolverFormaMensalidadeAprovada(aprovacao) === "avista") {
    return textoCondicoesMensalidadeAvista({
      meses: resolverMesesVigenciaMensalidade({
        mesesSalvos: aprovacao.mensalidade_meses,
      }),
      valorMensal: Number(aprovacao.mensalidade_valor_mensal ?? aprovacao.valor_final) || 0,
      valorBruto: Number(aprovacao.mensalidade_valor_bruto) || 0,
      descontoValor: Number(aprovacao.mensalidade_desconto_valor) || 0,
      descontoPercentual: Number(aprovacao.desconto_percentual) || 0,
      valorFinal: Number(aprovacao.valor_avista) || 0,
      vencimentoIso: (aprovacao.mensalidade_vencimento ?? "").slice(0, 10),
      valorPontual: Number(aprovacao.mensalidade_valor_pontual) || 0,
    });
  }
  const condicao = (aprovacao.condicao_pagamento ?? "").trim();
  if (/mensalidade/i.test(condicao)) {
    return condicao;
  }
  if (!orcamentoPermitePagamentoAVista(aprovacao.orcamento_aprovacao_itens)) {
    return formatCondicaoParceladaAet(aprovacao);
  }
  const forma = resolveFormaPagamentoFromRecord(aprovacao);
  if (forma === "avista") {
    const valor =
      aprovacao.valor_avista != null && Number(aprovacao.valor_avista) > 0
        ? Number(aprovacao.valor_avista)
        : Number(aprovacao.valor_final);
    return `À vista · ${formatCurrency(valor)}`;
  }
  if (
    aprovacao.quantidade_parcelas != null &&
    aprovacao.valor_parcela != null
  ) {
    return `${aprovacao.quantidade_parcelas}x de ${formatCurrency(
      Number(aprovacao.valor_parcela)
    )}`;
  }
  return aprovacao.condicao_pagamento?.trim() || "—";
}

function vencimentoMensalDoForm(form: OrcamentoAprovacaoFormValues): {
  mensalidade_dia_vencimento: number | null;
  mensalidade_vencimento_regra: typeof MENSALIDADE_VENCIMENTO_QUINTO_DIA_UTIL | null;
} {
  const quinto =
    form.mensalidade_vencimento_regra === MENSALIDADE_VENCIMENTO_QUINTO_DIA_UTIL;
  return {
    mensalidade_dia_vencimento: quinto
      ? null
      : diaVencimentoMensalidadeValido(Number(form.mensalidade_dia_vencimento)),
    mensalidade_vencimento_regra: quinto
      ? MENSALIDADE_VENCIMENTO_QUINTO_DIA_UTIL
      : null,
  };
}

export function validarCondicoesMensalidadeForm(
  form: OrcamentoAprovacaoFormValues,
  itens: ItemValorMensalidade[] | null | undefined,
  parseMoneyFn: (value: string) => number
): string | null {
  const valorMensal = parseMoneyFn(form.valor_final);
  if (valorMensal <= 0) return "Informe o valor da mensalidade.";
  if (form.mensalidade_pagamento !== "avista") {
    const vencimento = vencimentoMensalDoForm(form);
    if (!vencimento.mensalidade_dia_vencimento && !vencimento.mensalidade_vencimento_regra) {
      return DIA_VENCIMENTO_MENSALIDADE_PENDENTE_MSG;
    }
    return null;
  }
  const meses = resolverMesesVigenciaMensalidade({
    mesesSalvos: Number(form.mensalidade_meses) || null,
  });
  const tipoDesconto =
    form.mensalidade_desconto_tipo === "percentual" ? "percentual" : "valor";
  const descontoInformado =
    tipoDesconto === "percentual"
      ? parseDecimalBr(form.mensalidade_desconto ?? "")
      : parseMoneyFn(form.mensalidade_desconto ?? "");
  if (tipoDesconto === "percentual" && descontoInformado > 100) {
    return MENSALIDADE_PERCENTUAL_ACIMA_100_MSG;
  }
  const base = montarBaseMensalidadeAvista({ valorMensal, meses, itens });
  const calculo =
    form.mensalidade_fonte === "final"
      ? calcularAvistaPorValorFinal(
          base,
          parseMoneyFn(form.mensalidade_valor_avista ?? "")
        )
      : calcularAvistaPorDesconto(base, tipoDesconto, descontoInformado);
  return (
    validarCalculoMensalidadeAvista(
      calculo,
      form.mensalidade_fonte === "final" ? "final" : "desconto"
    ) ?? validarVencimentoAvista(form.mensalidade_vencimento)
  );
}

function montarCondicoesMensalidade(
  form: OrcamentoAprovacaoFormValues,
  valorMensal: number,
  quantidade: number,
  itens: ItemValorMensalidade[] | null | undefined,
  parseMoneyFn: (value: string) => number
): OrcamentoCondicoesComerciaisPayload {
  const meses = resolverMesesVigenciaMensalidade({
    mesesSalvos: Number(form.mensalidade_meses) || null,
  });
  const observacoes = form.observacoes.trim() || null;
  if (form.mensalidade_pagamento !== "avista") {
    return {
      quantidade_colaboradores: quantidade,
      valor_final: valorMensal,
      condicao_pagamento: `${meses} mensalidades`,
      quantidade_parcelas: null,
      valor_parcela: null,
      desconto_percentual: 0,
      valor_avista: null,
      observacoes,
      mensalidade_pagamento: "mensal",
      mensalidade_valor_mensal: valorMensal,
      mensalidade_meses: meses,
      mensalidade_valor_bruto: null,
      mensalidade_valor_pontual: null,
      mensalidade_desconto_valor: null,
      mensalidade_desconto_tipo: null,
      mensalidade_vencimento: null,
      mensalidade_fonte: null,
      ...vencimentoMensalDoForm(form),
    };
  }

  const base = montarBaseMensalidadeAvista({
    valorMensal,
    meses,
    itens,
  });
  const tipoDesconto = form.mensalidade_desconto_tipo === "percentual" ? "percentual" : "valor";
  const descontoInformado =
    tipoDesconto === "percentual"
      ? parseDecimalBr(form.mensalidade_desconto ?? "")
      : parseMoneyFn(form.mensalidade_desconto ?? "");
  const calculo =
    form.mensalidade_fonte === "final"
      ? calcularAvistaPorValorFinal(
          base,
          parseMoneyFn(form.mensalidade_valor_avista ?? "")
        )
      : calcularAvistaPorDesconto(base, tipoDesconto, descontoInformado);
  const erro =
    validarCalculoMensalidadeAvista(
      calculo,
      form.mensalidade_fonte === "final" ? "final" : "desconto"
    ) ?? validarVencimentoAvista(form.mensalidade_vencimento);
  if (erro) throw new Error(erro);

  return {
    quantidade_colaboradores: quantidade,
    valor_final: valorMensal,
    condicao_pagamento: "À vista",
    quantidade_parcelas: 1,
    valor_parcela: calculo.valorFinal,
    desconto_percentual: calculo.descontoPercentual,
    valor_avista: calculo.valorFinal,
    observacoes,
    mensalidade_pagamento: "avista",
    mensalidade_valor_mensal: calculo.valorMensal,
    mensalidade_meses: calculo.meses,
    mensalidade_valor_bruto: calculo.valorBruto,
    mensalidade_valor_pontual: calculo.valorPontual,
    mensalidade_desconto_valor: calculo.descontoValor,
    mensalidade_desconto_tipo: tipoDesconto,
    mensalidade_vencimento: (form.mensalidade_vencimento ?? "").trim(),
    mensalidade_fonte: form.mensalidade_fonte,
    mensalidade_desconto_informado: descontoInformado,
  };
}

/**
 * Monta payload comercial a partir do formulário (sempre valores editados;
 * não usa o atalho "conforme original").
 */
export function buildCondicoesComerciaisFromForm(
  form: OrcamentoAprovacaoFormValues,
  parseMoneyFn: (value: string) => number,
  modalidade?: string | null,
  itens?: ({ servico_id?: string | null; servico_nome?: string | null } &
    ItemValorMensalidade)[] | null
): OrcamentoCondicoesComerciaisPayload {
  const quantidade = ocultaQuantidadeColaboradores(itens)
    ? 0
    : Number(form.quantidade_colaboradores) || 1;
  const valorFinal = parseMoneyFn(form.valor_final);

  if (isOrcamentoMensalidade(modalidade)) {
    return montarCondicoesMensalidade(
      form,
      valorFinal,
      quantidade,
      itens,
      parseMoneyFn
    );
  }

  if (
    form.forma_pagamento === "avista" &&
    orcamentoPermitePagamentoAVista(itens)
  ) {
    return {
      quantidade_colaboradores: quantidade,
      valor_final: valorFinal,
      condicao_pagamento: "À vista",
      quantidade_parcelas: null,
      valor_parcela: null,
      desconto_percentual: 0,
      valor_avista: valorFinal > 0 ? valorFinal : null,
      observacoes: form.observacoes.trim() || null,
    };
  }

  const parcelas = Math.max(1, Number(form.quantidade_parcelas) || 1);
  const valorParcela = calcValorParcela(valorFinal, parcelas);
  const textoParcelado = `${parcelas}x de ${formatCurrency(valorParcela)}`;

  return {
    quantidade_colaboradores: quantidade,
    valor_final: valorFinal,
    condicao_pagamento: textoParcelado,
    quantidade_parcelas: parcelas,
    valor_parcela: valorParcela,
    desconto_percentual: 0,
    valor_avista: null,
    observacoes: form.observacoes.trim() || null,
  };
}

export function formatPagamentoFromCondicoes(
  payload: OrcamentoCondicoesComerciaisPayload
): string {
  if (payload.mensalidade_pagamento === "mensal") {
    const meses =
      payload.mensalidade_meses ||
      resolverMesesVigenciaMensalidade({ mesesSalvos: null });
    return `${meses} mensalidades`;
  }
  return formatCondicaoAprovada({
    quantidade_parcelas: payload.quantidade_parcelas,
    valor_parcela: payload.valor_parcela,
    valor_avista: payload.valor_avista,
    valor_final: payload.valor_final,
    condicao_pagamento: payload.condicao_pagamento,
    desconto_percentual: payload.desconto_percentual,
    mensalidade_pagamento: payload.mensalidade_pagamento,
    mensalidade_valor_mensal: payload.mensalidade_valor_mensal,
    mensalidade_meses: payload.mensalidade_meses,
    mensalidade_valor_bruto: payload.mensalidade_valor_bruto,
    mensalidade_valor_pontual: payload.mensalidade_valor_pontual,
    mensalidade_desconto_valor: payload.mensalidade_desconto_valor,
    mensalidade_vencimento: payload.mensalidade_vencimento,
  } as OrcamentoAprovacaoRecord);
}

export function condicoesComerciaisMudaram(
  before: OrcamentoAprovacaoRecord,
  after: OrcamentoCondicoesComerciaisPayload
): boolean {
  if (Number(before.quantidade_colaboradores) !== after.quantidade_colaboradores) {
    return true;
  }
  if (Math.abs(Number(before.valor_final) - after.valor_final) > 0.009) {
    return true;
  }
  if (
    formatCondicaoAprovada(before) !== formatPagamentoFromCondicoes(after)
  ) {
    return true;
  }
  const obsAntes = (before.observacoes ?? "").trim();
  const obsDepois = (after.observacoes ?? "").trim();
  return obsAntes !== obsDepois;
}
