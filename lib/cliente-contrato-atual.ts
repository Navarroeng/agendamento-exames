import { todayIsoSaoPaulo } from "@/lib/agendamento-datetime";
import { resolverContratacaoComercial } from "@/lib/contratacao-comercial";
import { formatCurrency } from "@/lib/money";
import { vigenciaContratualConfiavel } from "@/lib/contrato-navarro";
import {
  resolverGradeMensalidades,
  type ParcelaMensalidadeRegistrada,
} from "@/lib/mensalidade-parcelas";
import { isOrcamentoMensalidade } from "@/lib/orcamento-modalidade";
import type { ClienteContratoRecord, ClienteContratoStatus } from "@/lib/types";

/** Contexto da cobrança mensal, quando o contrato veio de orçamento. */
export type ContextoCobrancaContrato = {
  modalidadeOrcamento?: string | null;
  mensalidadePagamento?: string | null;
  mensalidadeDiaVencimento?: number | null;
  /** `quinto_dia_util` quando a mensalidade não usa dia 10 nem dia 20. */
  mensalidadeVencimentoRegra?: string | null;
  /**
   * 2 = cobertura e texto novos.
   * 3 = mesma cobertura, com renovação pela variação do quadro.
   * Ausente ou 1 preserva o contrato anterior.
   */
  contratoModeloVersao?: number | null;
  /** Demissional avulso quando o valor gravado difere do admissional. */
  exameDemissionalReais?: number | null;
  parcelasMensalidade?: ParcelaMensalidadeRegistrada[];
  /** Flag gravada na aprovação. Não substitui a data quando ela existe. */
  contrato_assinado?: boolean | null;
  /**
   * Leitura de `orcamento_aprovacoes.contrato_assinado_em` para o campo Início.
   * nao_carregada: a consulta da aprovação não concluiu.
   * vazia: a consulta concluiu e a data da aba está vazia.
   * informada: a consulta concluiu e há data.
   * Não entra nas regras de vigência, financeiro ou liberação de agendamento.
   */
  assinaturaAbaContratoEstado?: "nao_carregada" | "vazia" | "informada";
  /**
   * Data da aba Contrato quando `assinaturaAbaContratoEstado` é `informada`.
   * Permanece nula nos outros estados. Não copia `cliente_contratos.contrato_assinado_em`.
   */
  assinaturaAbaContratoEm?: string | null;
  /**
   * Exame clínico admissional avulso acordado na contratação mensal, em reais.
   * Ausente em contratos antigos: a tela usa o catálogo da modalidade.
   */
  exameAdmissionalReais?: number | null;
  /**
   * Condição gravada na contratação deste contrato.
   * Ausente ou null não autoriza exibir renovação automática.
   */
  renovacaoAutomatica?: boolean | null;
  /**
   * Quantidade gravada na aprovação do orçamento que originou o contrato.
   * Só aparece no histórico quando o próprio contrato não tem quantidade.
   * Não substitui `quantidade_colaboradores` e não é gravada de volta.
   */
  quantidadeColaboradoresOrcamento?: number | null;
  /**
   * Status gravado na aba Procuração desta contratação.
   * Ausente quando o contrato não veio de orçamento.
   * Não herda a procuração de outro contrato do mesmo cliente.
   */
  procuracaoStatus?: string | null;
};

export type ClienteContratoConsulta = ClienteContratoRecord &
  ContextoCobrancaContrato;

const STATUS_OPERACIONAL: ClienteContratoStatus[] = [
  "ativo",
  "em_renovacao",
  "pago",
];

const STATUS_PIPELINE: ClienteContratoStatus[] = [
  "ativo",
  "em_renovacao",
  "pago",
  "aguardando_pagamento",
  "assinado",
  "enviado",
  "aguardando_envio",
];

const STATUS_ASSINADO: ClienteContratoStatus[] = [
  "assinado",
  "aguardando_pagamento",
  "ativo",
  "em_renovacao",
  "pago",
];

function isoData(value: string | null | undefined): string {
  const texto = (value ?? "").trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(texto) ? texto : "";
}

export function contratoEncerrado(
  contrato: Pick<ClienteContratoRecord, "status" | "encerrado_em"> & {
    aprovacao_revertida_em?: string | null;
  }
): boolean {
  return (
    contrato.status === "encerrado" ||
    contrato.status === "cancelado" ||
    Boolean(contrato.encerrado_em) ||
    Boolean(contrato.aprovacao_revertida_em)
  );
}

/**
 * Gestão SST cobrada mês a mês.
 * À vista e as demais modalidades continuam exigindo o pagamento para ativar.
 * A condição gravada cobre o registro antigo, em que o tipo ficou "anual".
 */
export function contratoCobrancaMensal(
  contrato: Pick<ClienteContratoRecord, "tipo_contrato" | "condicao_pagamento"> &
    ContextoCobrancaContrato
): boolean {
  if (contrato.mensalidadePagamento === "avista") return false;
  if (
    contrato.modalidadeOrcamento &&
    isOrcamentoMensalidade(contrato.modalidadeOrcamento)
  ) {
    return true;
  }
  if (contrato.modalidadeOrcamento) return false;
  if (contrato.tipo_contrato === "mensal") return true;
  const condicao = contrato.condicao_pagamento ?? "";
  if (/à\s*vista|\bavista\b/i.test(condicao)) return false;
  return /mensalidade/i.test(condicao);
}

export function contratoAssinado(
  contrato: Pick<
    ClienteContratoRecord,
    "status" | "contrato_assinado_em"
  >
): boolean {
  if (isoData(contrato.contrato_assinado_em)) return true;
  return STATUS_ASSINADO.includes(contrato.status);
}

function vigenciaDoContrato(
  contrato: Pick<ClienteContratoRecord, "data_inicio" | "data_fim">
): { inicio: string; fim: string } | null {
  return vigenciaContratualConfiavel(contrato.data_inicio, contrato.data_fim);
}

/** Vigência real já começou e ainda não terminou. Data de aprovação não substitui as duas datas. */
export function contratoVigenciaCobreData(
  contrato: Pick<ClienteContratoRecord, "data_inicio" | "data_fim">,
  hojeIso: string
): boolean {
  const vigencia = vigenciaDoContrato(contrato);
  if (!vigencia) return false;
  const hoje = isoData(hojeIso);
  return vigencia.inicio <= hoje && hoje <= vigencia.fim;
}

export function contratoInicioFuturo(
  contrato: Pick<ClienteContratoRecord, "data_inicio" | "data_fim">,
  hojeIso: string
): boolean {
  const vigencia = vigenciaDoContrato(contrato);
  if (!vigencia) return false;
  return vigencia.inicio > isoData(hojeIso);
}

const STATUS_RENOVACAO_SEM_SLOT_ATIVO: ClienteContratoStatus[] = [
  "aguardando_envio",
  "enviado",
  "assinado",
  "aguardando_pagamento",
];

/**
 * Contratação à vista assinada e paga que não pôde receber status ativo.
 * O índice permite um único ativo por cliente, e a sincronização da
 * renovação não mensal não encerra o contrato anterior.
 */
export function contratacaoAvistaAssinadaEPaga(
  contrato: Pick<
    ClienteContratoRecord,
    | "status"
    | "contrato_assinado_em"
    | "orcamento_id"
    | "boleto_pago"
    | "liberado_para_agendamento"
    | "encerrado_em"
  > & {
    contrato_assinado?: boolean | null;
    aprovacao_revertida_em?: string | null;
  }
): boolean {
  if (contratoEncerrado(contrato)) return false;
  if (!STATUS_RENOVACAO_SEM_SLOT_ATIVO.includes(contrato.status)) return false;
  const assinada =
    Boolean(isoData(contrato.contrato_assinado_em)) ||
    contrato.contrato_assinado === true;
  if (!assinada) return false;
  if (contrato.orcamento_id?.trim()) return contrato.boleto_pago === true;
  return contrato.liberado_para_agendamento === true;
}

/**
 * Pode ser o contrato atual: vigência confiável contendo a data.
 * Mensalidade não exige a primeira parcela.
 * À vista operacional entra pelo status. A renovação assinada e paga
 * também entra quando o contrato anterior ainda ocupa o único status ativo,
 * inclusive se o novo início é anterior ao fim previsto do contrato antigo.
 */
export function contratoElegivelComoAtual(
  contrato: ClienteContratoConsulta,
  hojeIso: string
): boolean {
  if (contratoEncerrado(contrato)) return false;
  if (!contratoVigenciaCobreData(contrato, hojeIso)) return false;
  if (contratoCobrancaMensal(contrato)) return contratoAssinado(contrato);
  if (STATUS_OPERACIONAL.includes(contrato.status)) return true;
  return contratacaoAvistaAssinadaEPaga(contrato);
}

function recencia(contrato: ClienteContratoRecord): string {
  const vigencia = vigenciaDoContrato(contrato);
  if (vigencia) return vigencia.inicio;
  return (
    isoData(contrato.aprovado_em) ||
    isoData(contrato.created_at) ||
    isoData(contrato.data_inicio)
  );
}

function maisRecente<T extends ClienteContratoConsulta>(lista: T[]): T | null {
  if (lista.length === 0) return null;
  return [...lista].sort((a, b) => recencia(b).localeCompare(recencia(a)))[0];
}

function preferirMesmaContratacao<T extends ClienteContratoConsulta>(
  atual: T,
  candidato: T
): T {
  const atualTemVigencia = Boolean(vigenciaDoContrato(atual));
  const candidatoTemVigencia = Boolean(vigenciaDoContrato(candidato));
  if (candidatoTemVigencia && !atualTemVigencia) return candidato;
  if (atualTemVigencia && !candidatoTemVigencia) return atual;
  return recencia(candidato) >= recencia(atual) ? candidato : atual;
}

/** Contrato revertido ou encerrado não substitui a contratação ainda aberta do mesmo orçamento. */
function preferirContratoOperacional<T extends ClienteContratoConsulta>(
  atual: T,
  candidato: T
): T {
  const atualAberto = !contratoEncerrado(atual);
  const candidatoAberto = !contratoEncerrado(candidato);
  if (candidatoAberto && !atualAberto) return candidato;
  if (atualAberto && !candidatoAberto) return atual;
  return preferirMesmaContratacao(atual, candidato);
}

/** Uma linha por contratação. Não descarta o vínculo antigo de outro orçamento. */
export function deduplicarContratos<T extends ClienteContratoConsulta>(
  contratos: T[]
): T[] {
  const porId = new Map<string, T>();
  for (const contrato of contratos) porId.set(contrato.id, contrato);
  const semOrcamento: T[] = [];
  const porOrcamento = new Map<string, T>();
  for (const contrato of Array.from(porId.values())) {
    const orcamentoId = contrato.orcamento_id?.trim();
    if (!orcamentoId) {
      semOrcamento.push(contrato);
      continue;
    }
    const anterior = porOrcamento.get(orcamentoId);
    porOrcamento.set(
      orcamentoId,
      anterior ? preferirContratoOperacional(anterior, contrato) : contrato
    );
  }
  return semOrcamento.concat(Array.from(porOrcamento.values()));
}

/**
 * Contrato vigente da contratação atual.
 * Não escolhe o registro mais recente nem um início futuro.
 * Sem vigente, mantém o expirado operacional para a tela não esconder o vínculo.
 */
/**
 * Condição gravada no contrato atual. Sem contrato ou sem o campo, null.
 * Não usa modalidade, parcelas nem forma de pagamento.
 */
export function renovacaoSalvaDoContratoAtual(
  contratos: ClienteContratoConsulta[],
  hojeIso?: string
): boolean | null {
  const atual = selecionarContratoAtual(contratos, hojeIso);
  if (atual?.renovacaoAutomatica === true) return true;
  if (atual?.renovacaoAutomatica === false) return false;
  return null;
}

export function selecionarContratoAtual<T extends ClienteContratoConsulta>(
  contratos: T[],
  hojeIso: string = todayIsoSaoPaulo()
): T | null {
  const lista = deduplicarContratos(contratos);
  const hoje = isoData(hojeIso) || todayIsoSaoPaulo();
  const abertos = lista.filter((contrato) => !contratoEncerrado(contrato));
  const vigente = maisRecente(
    abertos.filter((contrato) => contratoElegivelComoAtual(contrato, hoje))
  );
  if (vigente) return vigente;

  const semInicioFuturo = abertos.filter(
    (contrato) => !contratoInicioFuturo(contrato, hoje)
  );
  if (semInicioFuturo.length === 0) {
    const futuros = abertos
      .filter(
        (contrato) =>
          contratoInicioFuturo(contrato, hoje) && contratoAssinado(contrato)
      )
      .sort((a, b) => {
        const inicioA = vigenciaDoContrato(a)?.inicio ?? "";
        const inicioB = vigenciaDoContrato(b)?.inicio ?? "";
        return inicioA.localeCompare(inicioB);
      });
    return futuros[0] ?? null;
  }

  const expirado = maisRecente(
    semInicioFuturo.filter((contrato) => {
      const vigencia = vigenciaDoContrato(contrato);
      return (
        STATUS_OPERACIONAL.includes(contrato.status) &&
        Boolean(vigencia) &&
        vigencia!.fim < hoje
      );
    })
  );
  if (expirado) return expirado;

  const ordenados = [...semInicioFuturo].sort((a, b) =>
    recencia(b).localeCompare(recencia(a))
  );
  for (const status of STATUS_PIPELINE) {
    const encontrado = ordenados.find((contrato) => contrato.status === status);
    if (encontrado) return encontrado;
  }
  return null;
}

export function ordenarContratosRecentes<T extends ClienteContratoConsulta>(
  contratos: T[]
): T[] {
  return [...deduplicarContratos(contratos)].sort((a, b) => {
    const porRecencia = recencia(b).localeCompare(recencia(a));
    if (porRecencia !== 0) return porRecencia;
    return (b.numero ?? "").localeCompare(a.numero ?? "");
  });
}

function centavos(valor: number): number {
  return Math.round(Number(valor) * 100);
}

function mesesNaCondicao(condicao: string | null | undefined): number | null {
  const match = (condicao ?? "").match(/(\d+)\s*mensalidades?/i);
  if (!match) return null;
  const quantidade = Number(match[1]);
  return Number.isInteger(quantidade) && quantidade > 0 ? quantidade : null;
}

function pagamentoAvista(
  contrato: Pick<ClienteContratoRecord, "condicao_pagamento"> &
    ContextoCobrancaContrato
): boolean {
  if (contrato.mensalidadePagamento === "avista") return true;
  return /à\s*vista|\bavista\b/i.test(contrato.condicao_pagamento ?? "");
}

function parcelasDaContratacao(
  contrato: Pick<ClienteContratoConsulta, "parcelasMensalidade">
): Array<{ valorCentavos: number }> {
  return (contrato.parcelasMensalidade ?? [])
    .filter((parcela) => Number(parcela.valor) > 0)
    .map((parcela) => ({ valorCentavos: centavos(Number(parcela.valor)) }));
}

/**
 * Total da vigência e condição, só com o que foi gravado na contratação.
 * Parcela incompleta não reduz o total quando a condição já informa a quantidade.
 * Não usa a fórmula de renovação.
 */
export function resumoComercialContrato(
  contrato: Pick<
    ClienteContratoRecord,
    | "valor_contrato"
    | "condicao_pagamento"
    | "tipo_contrato"
    | "quantidade_parcelas"
    | "valor_parcela"
    | "valor_avista"
  > &
    ContextoCobrancaContrato
): { total: number | null; condicao: string } {
  if (pagamentoAvista(contrato)) {
    const liquido = Number(contrato.valor_avista);
    const parcela = Number(contrato.valor_parcela);
    const contratado = Number(contrato.valor_contrato);
    const total =
      Number.isFinite(liquido) && liquido > 0
        ? liquido
        : Number(contrato.quantidade_parcelas) === 1 && parcela > 0
          ? parcela
          : Number.isFinite(contratado) && contratado > 0
            ? contratado
            : null;
    return { total, condicao: "À vista" };
  }

  const parcelas = parcelasDaContratacao(contrato);
  const meses = mesesNaCondicao(contrato.condicao_pagamento);
  const quantidadeSalva = Number(contrato.quantidade_parcelas);
  const valorParcela = Number(contrato.valor_parcela);
  const valorRegistrado = Number(contrato.valor_contrato);
  const parcelasCompletas =
    parcelas.length > 0 && (meses == null || parcelas.length === meses);

  if (parcelasCompletas) {
    const totalCentavos = parcelas.reduce(
      (soma, parcela) => soma + parcela.valorCentavos,
      0
    );
    const iguais = parcelas.every(
      (parcela) => parcela.valorCentavos === parcelas[0].valorCentavos
    );
    return {
      total: totalCentavos / 100,
      condicao: iguais
        ? `${parcelas.length}x de ${formatCurrency(parcelas[0].valorCentavos / 100)}`
        : contrato.condicao_pagamento?.trim() || `${parcelas.length} parcelas`,
    };
  }

  if (
    Number.isInteger(quantidadeSalva) &&
    quantidadeSalva > 1 &&
    valorParcela > 0
  ) {
    return {
      total: (centavos(valorParcela) * quantidadeSalva) / 100,
      condicao: `${quantidadeSalva}x de ${formatCurrency(valorParcela)}`,
    };
  }

  const resolvido = resolverContratacaoComercial({
    modalidade: contrato.modalidadeOrcamento,
    mensalidadePagamento: contrato.mensalidadePagamento,
    valorMensal: valorRegistrado,
    valorMensalOriginal: valorRegistrado,
    condicaoPagamento: contrato.condicao_pagamento,
    valorAvista: contrato.valor_avista,
    valorRegistrado,
    valorOriginalRegistrado: valorRegistrado,
    quantidadeParcelas: contrato.quantidade_parcelas,
    valorParcela: contrato.valor_parcela,
  });
  return {
    total: resolvido.valorFinal,
    condicao: resolvido.pagamento,
  };
}

export function labelFinanceiroMensalidade(
  contrato: Pick<
    ClienteContratoConsulta,
    | "data_inicio"
    | "data_fim"
    | "valor_contrato"
    | "mensalidadeDiaVencimento"
    | "mensalidadeVencimentoRegra"
    | "parcelasMensalidade"
  >,
  hojeIso: string = todayIsoSaoPaulo()
): string {
  const grade = resolverGradeMensalidades({
    vigenciaInicio: contrato.data_inicio,
    vigenciaFim: contrato.data_fim,
    dia: contrato.mensalidadeDiaVencimento,
    vencimentoRegra: contrato.mensalidadeVencimentoRegra,
    valorMensal: contrato.valor_contrato,
    registradas: contrato.parcelasMensalidade,
    hojeIso,
  });
  if (!grade.ok || grade.parcelas.length === 0) return "—";
  if (grade.parcelas.some((parcela) => parcela.situacao === "vencida")) {
    return "Parcelas vencidas";
  }
  if (grade.parcelas.some((parcela) => parcela.situacao === "vence_hoje")) {
    return "Parcela vence hoje";
  }
  if (grade.parcelas.every((parcela) => parcela.situacao === "paga")) {
    return "Pago";
  }
  return "Parcelas a vencer";
}
