/**
 * Cobrança de treinamentos na mesma fatura dos exames.
 * O valor combinado fica no registro do treinamento. O catálogo não reescreve cobranças já salvas.
 * A situação de pagamento vem da fatura vinculada.
 */

import { dataAgendamentoIsoSaoPaulo } from "@/lib/agendamento-datetime";
import { formatCurrency } from "@/lib/money";
import { isPerfilAdmin, isPerfilStaffNavarro, type PerfilUsuarioTipo } from "@/lib/permissions";
import type { FaturaItemInsert, FaturaStatus } from "@/lib/types";

export const SITUACOES_FINANCEIRAS_TREINAMENTO = [
  "a_revisar",
  "pendente",
  "sem_cobranca",
  "cobrado_anteriormente",
  "cancelado",
] as const;

export type SituacaoFinanceiraTreinamento =
  (typeof SITUACOES_FINANCEIRAS_TREINAMENTO)[number];

export type SituacaoFinanceiraExibicao =
  | "a_revisar"
  | "pendente"
  | "faturado"
  | "pago"
  | "sem_cobranca"
  | "ja_cobrado"
  | "cancelado";

export const ROTULO_SITUACAO_FINANCEIRA: Record<SituacaoFinanceiraExibicao, string> = {
  a_revisar: "A revisar",
  pendente: "Pendente de faturamento",
  faturado: "Faturado",
  pago: "Pago",
  sem_cobranca: "Sem cobrança",
  ja_cobrado: "Já cobrado",
  cancelado: "Cancelado",
};

export const COLABORADOR_NAO_IDENTIFICADO = "Colaborador não identificado";

/**
 * Nome da coluna e do filtro. Usa o nome gravado no registro.
 * Sem ele, só o cadastro da mesma empresa com o mesmo ID. O snapshot do
 * certificado entra por último, porque também foi gravado nesse registro.
 */
export function nomeColaboradorTreinamento(input: {
  nomeGravado?: string | null;
  colaboradorId?: string | null;
  nomePorId?: ReadonlyMap<string, string> | null;
  nomeNoSnapshot?: string | null;
}): string {
  const gravado = String(input.nomeGravado ?? "").trim();
  if (gravado) return gravado;
  const id = String(input.colaboradorId ?? "").trim();
  const peloId = id ? String(input.nomePorId?.get(id) ?? "").trim() : "";
  if (peloId) return peloId;
  const noRegistro = String(input.nomeNoSnapshot ?? "").trim();
  return noRegistro || COLABORADOR_NAO_IDENTIFICADO;
}

export function rotuloValorTreinamento(input: {
  situacao: SituacaoFinanceiraExibicao;
  valorCentavos: number | null;
  sugestaoCentavos?: number | null;
}): { texto: string; entraNoTotal: boolean } {
  if (input.situacao === "sem_cobranca") {
    return { texto: "Sem cobrança", entraNoTotal: false };
  }
  if (input.situacao === "a_revisar") {
    if (precoCatalogoDefinido(input.sugestaoCentavos)) {
      return {
        texto: `Sugestão: ${formatCurrency((input.sugestaoCentavos as number) / 100)}`,
        entraNoTotal: false,
      };
    }
    return { texto: "A definir", entraNoTotal: false };
  }
  if (input.valorCentavos != null && Number.isFinite(input.valorCentavos) && input.valorCentavos > 0) {
    return {
      texto: formatCurrency(input.valorCentavos / 100),
      entraNoTotal: input.situacao !== "cancelado",
    };
  }
  return { texto: "—", entraNoTotal: false };
}

/** Mantém o menu de ⋯ dentro da tela, inclusive quando a coluna fica na borda direita. */
export function posicaoMenuAcoes(input: {
  top: number;
  right: number;
  bottom: number;
  larguraViewport: number;
  alturaViewport: number;
  larguraMenu?: number;
  alturaMenu?: number;
}): { top: number; left: number } {
  const largura = input.larguraMenu ?? 176;
  const altura = input.alturaMenu ?? 148;
  const left = Math.max(8, Math.min(input.right - largura, input.larguraViewport - largura - 8));
  const abaixo = input.bottom + 4;
  const top =
    abaixo + altura > input.alturaViewport ? Math.max(8, input.top - altura - 4) : abaixo;
  return { top, left };
}

export function resumirValoresListagem(
  itens: { situacao: SituacaoFinanceiraExibicao; valorCentavos: number | null }[]
): { valorCentavos: number; aRevisar: number } {
  let valorCentavos = 0;
  let aRevisar = 0;
  for (const item of itens) {
    if (item.situacao === "a_revisar") {
      aRevisar += 1;
      continue;
    }
    if (rotuloValorTreinamento(item).entraNoTotal && item.valorCentavos) {
      valorCentavos += item.valorCentavos;
    }
  }
  return { valorCentavos, aRevisar };
}

export const FATURA_TREINAMENTO_VINCULADA_MSG =
  "Este treinamento está vinculado a uma fatura. Cancele ou reabra a emissão da fatura antes de alterar o valor ou remover o treinamento. A fatura e o histórico não são apagados.";

export const PRECO_CATALOGO_AUSENTE_MSG =
  "O catálogo não tem preço definido para esta NR. Informe o valor a cobrar ou marque Sem cobrança. A ausência de preço não vira R$ 0,00.";

export const AJUSTE_VALOR_SEM_PERMISSAO_MSG =
  "Somente um administrador pode ajustar o valor em relação ao catálogo.";

const VALOR_MINIMO_CENTAVOS = 100;

export function podeLerTreinamentos(
  perfil: PerfilUsuarioTipo | null | undefined
): boolean {
  return isPerfilStaffNavarro(perfil);
}

export function podeRegistrarTreinamento(
  perfil: PerfilUsuarioTipo | null | undefined
): boolean {
  return isPerfilStaffNavarro(perfil);
}

export function podeAjustarValorTreinamento(
  perfil: PerfilUsuarioTipo | null | undefined
): boolean {
  return isPerfilAdmin(perfil);
}

export function podeRevisarTreinamentoAntigo(
  perfil: PerfilUsuarioTipo | null | undefined
): boolean {
  return isPerfilAdmin(perfil);
}

export function podeFaturarTreinamentos(
  perfil: PerfilUsuarioTipo | null | undefined
): boolean {
  return isPerfilStaffNavarro(perfil);
}

/** Preço utilizável do catálogo. Zero e vazio não são preço combinado. */
export function precoCatalogoDefinido(centavos: number | null | undefined): centavos is number {
  return typeof centavos === "number" && Number.isInteger(centavos) && centavos >= VALOR_MINIMO_CENTAVOS;
}

/**
 * Registro usado pela consulta do mês, pela prévia e pela emissão.
 * A data civil já gravada permanece. Timestamp vira o dia em America/Sao_Paulo.
 */
export type TreinamentoCompetenciaFatura = {
  id: string;
  clienteId: string;
  clienteNome: string;
  colaboradorNome: string;
  codigoNr: string | null;
  nomeTreinamento: string;
  dataRealizacao: string | null;
  valorCentavos: number | null;
  situacao: SituacaoFinanceiraTreinamento | null;
  vigente: boolean;
  faturaAtivaId: string | null;
};

export function dataCivilTreinamento(valor: string | null | undefined): string | null {
  return dataAgendamentoIsoSaoPaulo(valor);
}

/**
 * Entra em fatura nova somente com valor confirmado, situação pendente,
 * vigência e sem fatura ativa. A revisar, sem cobrança e já faturado ficam de fora.
 * A competência é o dia civil da realização no fuso de São Paulo.
 */
export function treinamentoElegivelParaFatura(
  input: Pick<
    TreinamentoCompetenciaFatura,
    "situacao" | "vigente" | "faturaAtivaId" | "valorCentavos" | "dataRealizacao"
  >,
  periodo: { inicio: string; fim: string }
): boolean {
  if (input.situacao !== "pendente" || input.vigente !== true || input.faturaAtivaId) {
    return false;
  }
  if (!precoCatalogoDefinido(input.valorCentavos)) return false;
  const data = dataCivilTreinamento(input.dataRealizacao);
  const inicio = dataCivilTreinamento(periodo.inicio);
  const fim = dataCivilTreinamento(periodo.fim);
  if (!data || !inicio || !fim) return false;
  return data >= inicio && data <= fim;
}

/** Treinamento já gravado nesta fatura continua no total do mês, sem abrir outra cobrança. */
export function treinamentoContaNoResumoDaFatura(
  input: TreinamentoCompetenciaFatura,
  periodo: { inicio: string; fim: string },
  faturaId: string | null
): boolean {
  if (treinamentoElegivelParaFatura(input, periodo)) return true;
  if (!faturaId || input.faturaAtivaId !== faturaId) return false;
  if (input.situacao !== "pendente" || input.vigente !== true) return false;
  if (!precoCatalogoDefinido(input.valorCentavos)) return false;
  const data = dataCivilTreinamento(input.dataRealizacao);
  const inicio = dataCivilTreinamento(periodo.inicio);
  const fim = dataCivilTreinamento(periodo.fim);
  if (!data || !inicio || !fim) return false;
  return data >= inicio && data <= fim;
}

export function reaisParaCentavos(reais: number): number | null {
  if (!Number.isFinite(reais) || reais <= 0) return null;
  const centavos = Math.round(reais * 100);
  if (Math.abs(reais - centavos / 100) > 0.001) return null;
  return centavos;
}

/** Texto em reais (1.234,56). Vazio não vira zero. */
export function reaisTextoParaCentavos(valor: string | null | undefined): number | null {
  const texto = String(valor ?? "")
    .trim()
    .replace(/R\$/g, "")
    .replace(/\s/g, "");
  if (!texto) return null;
  const normalizado = texto.includes(",")
    ? texto.replace(/\./g, "").replace(",", ".")
    : texto;
  if (!/^\d+(\.\d{1,2})?$/.test(normalizado)) return null;
  return reaisParaCentavos(Number(normalizado));
}

export function centavosParaReais(centavos: number): number {
  return Math.round(centavos) / 100;
}

export type DecisaoFinanceiraNova = {
  situacao_financeira: SituacaoFinanceiraTreinamento;
  valor_catalogo_centavos: number | null;
  valor_cobrado_centavos: number | null;
  valor_ajustado_por: string | null;
  valor_ajustado_em: string | null;
  motivo_sem_cobranca: string | null;
  observacao_cobranca_anterior: string | null;
};

export function decidirFinanceiroNovoTreinamento(input: {
  precoCatalogoCentavos: number | null | undefined;
  semCobranca: boolean;
  motivoSemCobranca?: string | null;
  valorInformadoCentavos?: number | null;
  podeAjustarValor: boolean;
  usuarioNome: string;
  agora?: string;
}): { ok: true; patch: DecisaoFinanceiraNova } | { ok: false; error: string } {
  const catalogo = precoCatalogoDefinido(input.precoCatalogoCentavos)
    ? input.precoCatalogoCentavos
    : null;
  const agora = input.agora ?? new Date().toISOString();
  const usuario = input.usuarioNome.trim() || "Equipe Navarro";

  if (input.semCobranca) {
    const motivo = String(input.motivoSemCobranca ?? "").trim();
    if (motivo.length < 3) {
      return {
        ok: false,
        error: "Informe a justificativa de Sem cobrança (cortesia, incluído em contrato ou outro motivo).",
      };
    }
    return {
      ok: true,
      patch: {
        situacao_financeira: "sem_cobranca",
        valor_catalogo_centavos: catalogo,
        valor_cobrado_centavos: null,
        valor_ajustado_por: null,
        valor_ajustado_em: null,
        motivo_sem_cobranca: motivo,
        observacao_cobranca_anterior: null,
      },
    };
  }

  const informado =
    input.valorInformadoCentavos == null ? null : input.valorInformadoCentavos;
  if (informado != null && (!Number.isInteger(informado) || informado < VALOR_MINIMO_CENTAVOS)) {
    return {
      ok: false,
      error: "O valor a cobrar precisa ser de pelo menos R$ 1,00, ou marque Sem cobrança.",
    };
  }

  const combinado = informado ?? catalogo;
  if (combinado == null) {
    return { ok: false, error: PRECO_CATALOGO_AUSENTE_MSG };
  }
  if (!precoCatalogoDefinido(catalogo) && !input.podeAjustarValor) {
    return { ok: false, error: `${PRECO_CATALOGO_AUSENTE_MSG} ${AJUSTE_VALOR_SEM_PERMISSAO_MSG}` };
  }
  const ajustou = catalogo == null || combinado !== catalogo;
  if (ajustou && !input.podeAjustarValor) {
    return { ok: false, error: AJUSTE_VALOR_SEM_PERMISSAO_MSG };
  }

  return {
    ok: true,
    patch: {
      situacao_financeira: "pendente",
      valor_catalogo_centavos: catalogo,
      valor_cobrado_centavos: combinado,
      valor_ajustado_por: ajustou ? usuario : null,
      valor_ajustado_em: ajustou ? agora : null,
      motivo_sem_cobranca: null,
      observacao_cobranca_anterior: null,
    },
  };
}

export function decidirRevisaoTreinamentoAntigo(input: {
  situacaoAtual: SituacaoFinanceiraTreinamento | null;
  faturaAtivaId: string | null;
  acao: "liberar" | "sem_cobranca" | "ja_cobrado";
  valorCentavos?: number | null;
  motivo?: string | null;
  usuarioNome: string;
  agora?: string;
}): { ok: true; patch: DecisaoFinanceiraNova } | { ok: false; error: string } {
  if (input.faturaAtivaId) {
    return { ok: false, error: FATURA_TREINAMENTO_VINCULADA_MSG };
  }
  if (input.situacaoAtual !== "a_revisar") {
    return {
      ok: false,
      error: "Só registros antigos ainda sem definição financeira podem ser revisados por aqui.",
    };
  }
  if (input.acao === "liberar") {
    return decidirFinanceiroNovoTreinamento({
      precoCatalogoCentavos: null,
      semCobranca: false,
      valorInformadoCentavos: input.valorCentavos ?? null,
      podeAjustarValor: true,
      usuarioNome: input.usuarioNome,
      agora: input.agora,
    });
  }
  if (input.acao === "sem_cobranca") {
    return decidirFinanceiroNovoTreinamento({
      precoCatalogoCentavos: null,
      semCobranca: true,
      motivoSemCobranca: input.motivo,
      podeAjustarValor: true,
      usuarioNome: input.usuarioNome,
      agora: input.agora,
    });
  }
  const observacao = String(input.motivo ?? "").trim();
  if (observacao.length < 3) {
    return {
      ok: false,
      error: "Registre a observação de que este treinamento já foi cobrado, sem gerar novo recebível.",
    };
  }
  return {
    ok: true,
    patch: {
      situacao_financeira: "cobrado_anteriormente",
      valor_catalogo_centavos: null,
      valor_cobrado_centavos: null,
      valor_ajustado_por: input.usuarioNome.trim() || "Equipe Navarro",
      valor_ajustado_em: input.agora ?? new Date().toISOString(),
      motivo_sem_cobranca: null,
      observacao_cobranca_anterior: observacao,
    },
  };
}

export function exibirSituacaoFinanceira(input: {
  situacao: SituacaoFinanceiraTreinamento | null;
  faturaAtivaId: string | null;
  faturaStatus: FaturaStatus | string | null;
  faturaPaga: boolean;
}): SituacaoFinanceiraExibicao {
  if (input.situacao === "cancelado") return "cancelado";
  if (input.situacao === "sem_cobranca") return "sem_cobranca";
  if (input.situacao === "cobrado_anteriormente") return "ja_cobrado";
  if (input.situacao === "a_revisar" || !input.situacao) return "a_revisar";
  if (!input.faturaAtivaId) return "pendente";
  const status = String(input.faturaStatus ?? "");
  if (status === "cancelada" || status === "substituida" || status === "reemitida") {
    return "pendente";
  }
  if (input.faturaPaga && (status === "emitida" || status === "vencida")) return "pago";
  if (status === "emitida" || status === "vencida" || status === "necessita_reemissao") {
    return "faturado";
  }
  return "pendente";
}

/**
 * A aba Registros não mostra treinamento removido nem cancelado.
 * O registro permanece no banco para o histórico e para a fatura já emitida.
 * O filtro “Todas” também não os traz de volta.
 */
export function treinamentoVisivelNaListagem(input: {
  vigente: boolean;
  situacao: SituacaoFinanceiraExibicao | SituacaoFinanceiraTreinamento | null;
}): boolean {
  if (!input.vigente) return false;
  return input.situacao !== "cancelado";
}

export function rotuloServicoTreinamento(input: {
  codigoNr?: string | null;
  nomeTreinamento: string;
}): string {
  const codigo = input.codigoNr?.trim();
  const nome = input.nomeTreinamento.trim();
  if (codigo && nome) return `${codigo} — ${nome}`;
  return nome || codigo || "Treinamento";
}

export function itemFaturaDeTreinamento(input: {
  treinamentoId: string;
  dataRealizacao: string;
  colaboradorNome: string;
  clienteNome: string;
  codigoNr?: string | null;
  nomeTreinamento: string;
  valorCentavos: number;
}): FaturaItemInsert {
  const valor = centavosParaReais(input.valorCentavos);
  return {
    agendamento_id: null,
    treinamento_id: input.treinamentoId,
    tipo_item: "treinamento",
    data_agendamento: input.dataRealizacao,
    colaborador: input.colaboradorNome.trim() || COLABORADOR_NAO_IDENTIFICADO,
    cliente_nome: input.clienteNome,
    clinica_nome: "",
    tipo_aso: "Treinamento",
    exame_nome: rotuloServicoTreinamento(input),
    valor_unitario: valor,
    quantidade: 1,
    valor_total: valor,
  };
}

export function ehItemTreinamento(item: {
  tipo_item?: string | null;
  treinamento_id?: string | null;
  tipo_aso?: string | null;
}): boolean {
  return (
    item.tipo_item === "treinamento" ||
    Boolean(item.treinamento_id) ||
    item.tipo_aso === "Treinamento"
  );
}

export function separarItensFatura(itens: FaturaItemInsert[]): {
  exames: FaturaItemInsert[];
  treinamentos: FaturaItemInsert[];
} {
  return {
    exames: itens.filter((item) => !ehItemTreinamento(item)),
    treinamentos: itens.filter((item) => ehItemTreinamento(item)),
  };
}

export function subtotaisFatura(itens: FaturaItemInsert[]): {
  exames: number;
  treinamentos: number;
  total: number;
  qtdExames: number;
  qtdTreinamentos: number;
} {
  let exames = 0;
  let treinamentos = 0;
  let qtdExames = 0;
  let qtdTreinamentos = 0;
  for (const item of itens) {
    const valor = Number(item.valor_total) || 0;
    if (ehItemTreinamento(item)) {
      treinamentos += valor;
      qtdTreinamentos += 1;
    } else {
      exames += valor;
      qtdExames += 1;
    }
  }
  const totalCentavos = Math.round(exames * 100) + Math.round(treinamentos * 100);
  return {
    exames: Math.round(exames * 100) / 100,
    treinamentos: Math.round(treinamentos * 100) / 100,
    total: totalCentavos / 100,
    qtdExames,
    qtdTreinamentos,
  };
}

export function composicaoFatura(itens: { tipo_item?: string | null; treinamento_id?: string | null; tipo_aso?: string | null }[]):
  | "exames"
  | "treinamentos"
  | "mista" {
  const partes = subtotaisFatura(itens as FaturaItemInsert[]);
  if (partes.qtdTreinamentos > 0 && partes.qtdExames > 0) return "mista";
  if (partes.qtdTreinamentos > 0) return "treinamentos";
  return "exames";
}

export function tituloFaturaCliente(composicao: "exames" | "treinamentos" | "mista"): string {
  if (composicao === "mista") return "FATURA DE EXAMES E TREINAMENTOS";
  if (composicao === "treinamentos") return "FATURA DE TREINAMENTOS";
  return "FATURA DE EXAMES OCUPACIONAIS";
}

export function textoEmailFatura(composicao: "exames" | "treinamentos" | "mista"): string {
  if (composicao === "mista") return "exames e treinamentos realizados";
  if (composicao === "treinamentos") return "treinamentos realizados";
  return "exames realizados";
}

export function assuntoFaturaCliente(composicao: "exames" | "treinamentos" | "mista"): string {
  if (composicao === "mista") return "Fatura de exames e treinamentos";
  if (composicao === "treinamentos") return "Fatura de treinamentos";
  return "Fatura de Exames Ocupacionais";
}

export function observacoesFaturaCliente(composicao: "exames" | "treinamentos" | "mista"): string[] {
  const servico =
    composicao === "mista"
      ? "Valores referentes a exames ocupacionais e treinamentos no período."
      : composicao === "treinamentos"
        ? "Valores referentes a treinamentos no período."
        : "Valores referentes a exames ocupacionais no período.";
  return [
    servico,
    "Pagamento conforme condições comerciais acordadas.",
    "Documento gerado pelo sistema Navarro Engenharia.",
  ];
}

/** Uma cobrança por treinamento: o faturado prevalece sobre a pendência de mesmo id. */
export function receitaTreinamentosCentavos(input: {
  pendentes: { id: string; valorCentavos: number }[];
  faturados: { treinamentoId: string; valorCentavos: number }[];
}): number {
  const vistos = new Set<string>();
  let total = 0;
  for (const item of input.faturados) {
    if (!item.treinamentoId || vistos.has(item.treinamentoId)) continue;
    vistos.add(item.treinamentoId);
    if (item.valorCentavos > 0) total += item.valorCentavos;
  }
  for (const item of input.pendentes) {
    if (!item.id || vistos.has(item.id)) continue;
    vistos.add(item.id);
    if (item.valorCentavos > 0) total += item.valorCentavos;
  }
  return total;
}

/**
 * Simula a reserva concorrente: só entra quem ainda está pendente e sem fatura.
 * O banco aplica a mesma condição com UPDATE ... WHERE fatura_ativa_id IS NULL.
 */
export function reservarTreinamentos(input: {
  solicitados: string[];
  estado: { id: string; situacao: SituacaoFinanceiraTreinamento; faturaAtivaId: string | null }[];
}): { ok: true; reservados: string[] } | { ok: false; error: string } {
  const porId = new Map(input.estado.map((item) => [item.id, item]));
  const unicos = Array.from(new Set(input.solicitados));
  if (unicos.length !== input.solicitados.length) {
    return { ok: false, error: "Treinamento repetido na mesma fatura." };
  }
  const reservados: string[] = [];
  for (const id of unicos) {
    const atual = porId.get(id);
    if (!atual || atual.situacao !== "pendente" || atual.faturaAtivaId) {
      return {
        ok: false,
        error: "Um ou mais treinamentos não estão pendentes ou já foram faturados.",
      };
    }
    reservados.push(id);
    atual.faturaAtivaId = "reservado";
  }
  return { ok: true, reservados };
}

export type TreinamentoListaItem = {
  id: string;
  clienteId: string;
  empresaNome: string;
  colaboradorId: string;
  colaboradorNome: string;
  codigoNr: string | null;
  nomeTreinamento: string;
  dataRealizacao: string | null;
  valorCentavos: number | null;
  /** Preço do catálogo só para exibição e pré-preenchimento. Não é cobrança. */
  sugestaoCentavos: number | null;
  situacao: SituacaoFinanceiraExibicao;
  faturaId: string | null;
  faturaNumero: string | null;
  numeroCertificado: string | null;
  situacaoCertificado: string;
  observacao: string | null;
};

export function treinoVoltaParaPendencia(input: {
  situacao: SituacaoFinanceiraTreinamento | null;
  vigente: boolean;
}): boolean {
  return input.vigente && input.situacao === "pendente";
}
