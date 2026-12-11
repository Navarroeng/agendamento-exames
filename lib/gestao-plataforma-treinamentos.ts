/** Treinamentos NR da Gestão AgroVias — tipos e regras de apresentação/emissão. */

import { formatDateIsoSaoPaulo } from "@/lib/agendamento-datetime";
import {
  buscarModeloCertificadoNr,
  cargaHorariaMinimaNr20Minutos,
  codigoNrCanonico,
  inferirCursoNr20Explicito,
  modalidadeEhPresencial,
  type ClasseInstalacaoNr20,
  type CursoNr20Tipo,
  type OrigemValidadeCertificado,
} from "@/lib/certificado-nr-modelos";
import { normalizarCodigoValidacao } from "@/lib/certificado-validacao";
import { addMonthsToIsoDate } from "@/lib/cliente-contrato-dates";
import { cpfImpressoCompletoNoCertificado } from "@/lib/cpf-certificado";

export const TIPOS_TREINAMENTO_NR = ["inicial", "periodico", "eventual"] as const;
export type TipoTreinamentoNr = (typeof TIPOS_TREINAMENTO_NR)[number];

export const TIPO_TREINAMENTO_NR_LABEL: Record<TipoTreinamentoNr, string> = {
  inicial: "Inicial",
  periodico: "Periódico",
  eventual: "Eventual",
};

export const SITUACOES_TREINAMENTO_NR = [
  "rascunho",
  "concluido",
  "aguardando_assinaturas",
  "assinado",
  "anexo_externo",
] as const;
export type SituacaoTreinamentoNr = (typeof SITUACOES_TREINAMENTO_NR)[number];

export const SITUACAO_TREINAMENTO_NR_LABEL: Record<SituacaoTreinamentoNr, string> = {
  rascunho: "Rascunho",
  concluido: "Concluído",
  aguardando_assinaturas: "Aguardando assinaturas",
  assinado: "Assinado",
  anexo_externo: "Certificado anexado",
};

export type InstrutorTreinamentoNr = {
  nome: string;
  qualificacao: string;
};

export type CursoCatalogoNr = {
  id: string;
  nome: string;
  valorCentavos: number;
  inativadoEm: string | null;
  codigo: string | null;
  tituloTreinamento: string | null;
  conteudoProgramatico: string | null;
  cargaHorariaMinutos: number | null;
  cargaHorariaTeoriaMinutos: number | null;
  cargaHorariaPraticaMinutos: number | null;
  tipoTreinamento: TipoTreinamentoNr | null;
  modalidade: string | null;
  periodicidadeMeses: number | null;
  instrutores: InstrutorTreinamentoNr[];
  responsavelTecnicoNome: string | null;
  responsavelTecnicoQualificacao: string | null;
  organizacaoMinistrante: string | null;
};

export type TreinamentoNrRegistro = {
  id: string;
  colaboradorId: string;
  cursoId: string | null;
  situacao: SituacaoTreinamentoNr;
  codigoNr: string | null;
  nomeTreinamento: string;
  conteudoProgramatico: string | null;
  dataInicio: string | null;
  dataConclusao: string | null;
  cargaHorariaMinutos: number | null;
  localRealizacao: string | null;
  horarioInicio: string | null;
  horarioFim: string | null;
  tipoTreinamento: TipoTreinamentoNr | null;
  modalidade: string | null;
  instrutores: InstrutorTreinamentoNr[];
  responsavelTecnicoNome: string | null;
  responsavelTecnicoQualificacao: string | null;
  organizacaoMinistrante: string | null;
  proximoTreinamentoEm: string | null;
  /** Periodicidade configurada para esta emissão (em meses), ou null quando não há prazo fixo. */
  periodicidadeMeses?: number | null;
  /** Distingue prazo normativo de eventual prazo interno mais restritivo. */
  origemValidade?: OrigemValidadeCertificado | null;
  modeloNrId?: string | null;
  maquinaEquipamento?: string | null;
  atividadeDesenvolvida?: string | null;
  classeInstalacaoNr20?: ClasseInstalacaoNr20 | null;
  cursoNr20?: CursoNr20Tipo | null;
  numeroCertificado: string | null;
  emitidoEm: string | null;
  /** Vencimento do certificado conforme periodicidade aplicável, ou null quando não há prazo fixo. */
  vencimentoEm: string | null;
  versao: number;
  vigente: boolean;
  /** Preenchido na exclusão lógica da ficha. */
  removidoEm: string | null;
  removidoPor: string | null;
  arquivoGeradoPath: string | null;
  arquivoGeradoNome: string | null;
  arquivoAssinadoPath: string | null;
  arquivoAssinadoNome: string | null;
  arquivoExternoPath: string | null;
  arquivoExternoNome: string | null;
  /**
   * true quando o PDF emitido traz o CPF completo; false quando foi emitido com CPF mascarado
   * (reemitir); null quando não há snapshot de emissão.
   */
  cpfImpressoCompleto: boolean | null;
  /** Código aleatório público usado no QR Code da versão vigente, ou null se emitido antes do QR. */
  codigoValidacao: string | null;
};

export type SnapshotCertificadoNr = {
  codigoNr: string;
  nomeTreinamento: string;
  conteudoProgramatico: string;
  dataInicio: string;
  dataConclusao: string;
  /** Data civil da realização do treinamento (YYYY-MM-DD). */
  dataRealizacao: string;
  cargaHorariaMinutos: number;
  localRealizacao: string;
  horarioInicio: string;
  horarioFim: string;
  tipoTreinamento: TipoTreinamentoNr;
  modalidade: string;
  instrutores: InstrutorTreinamentoNr[];
  responsavelTecnicoNome: string;
  responsavelTecnicoQualificacao: string;
  organizacaoMinistrante: string;
  organizacaoCnpj: string;
  organizacaoEndereco: string;
  colaboradorNome: string;
  colaboradorCpf: string;
  colaboradorCargo: string;
  empresaNome: string;
  empresaDocumento: string;
  numeroCertificado: string;
  /** Código público aleatório da emissão para conferência via QR Code. */
  codigoValidacao?: string | null;
  emitidoEm: string;
  /** Data civil YYYY-MM-DD do vencimento conforme periodicidade aplicável, ou null se sem prazo fixo. */
  vencimentoEm: string | null;
  /** Periodicidade (meses) aplicada à emissão, ou null quando sem prazo fixo. */
  periodicidadeMeses?: number | null;
  /** Distingue prazo normativo de eventual prazo interno mais restritivo. */
  origemValidade?: OrigemValidadeCertificado | null;
  proximoTreinamentoEm?: string | null;
  modeloNrId?: string | null;
  maquinaEquipamento?: string | null;
  atividadeDesenvolvida?: string | null;
  classeInstalacaoNr20?: ClasseInstalacaoNr20 | null;
  cursoNr20?: CursoNr20Tipo | null;
  escopoAviso?: string | null;
  fonteNormativa?: string | null;
  aviso:
    | "Este certificado aguarda assinaturas e não autoriza, por si só, a execução de atividades."
    | "Documento emitido para registro da capacitação. Não constitui autorização automática para executar atividades.";
};

export function parseInstrutoresNr(valor: unknown): InstrutorTreinamentoNr[] {
  if (!Array.isArray(valor)) return [];
  return valor
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const row = item as Record<string, unknown>;
      const nome = String(row.nome ?? "").trim();
      const qualificacao = String(row.qualificacao ?? "").trim();
      if (!nome) return null;
      return { nome, qualificacao };
    })
    .filter((item): item is InstrutorTreinamentoNr => Boolean(item));
}

export function rotuloCargaHorariaMinutos(minutos: number | null | undefined): string {
  if (!minutos || minutos <= 0) return "Não informada";
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  if (horas === 0) return `${resto} min`;
  if (resto === 0) return `${horas} h`;
  return `${horas} h ${resto} min`;
}

export function calcularProximoTreinamento(
  dataConclusao: string | null | undefined,
  periodicidadeMeses: number | null | undefined
): string | null {
  if (!dataConclusao || !periodicidadeMeses || periodicidadeMeses <= 0) return null;
  const base = new Date(`${dataConclusao}T12:00:00`);
  if (Number.isNaN(base.getTime())) return null;
  base.setMonth(base.getMonth() + periodicidadeMeses);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, "0");
  const d = String(base.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Vencimento do certificado para o modelo operacional NR06 (12 meses após emissão SP).
 * Mantido por compatibilidade com certificados NR06 existentes.
 */
export function calcularVencimentoCertificado12Meses(
  emitidoEmIso: string | null | undefined
): string | null {
  if (!emitidoEmIso) return null;
  const civil = formatDateIsoSaoPaulo(emitidoEmIso);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(civil)) return null;
  return addMonthsToIsoDate(civil, 12);
}

/**
 * Calcula o vencimento coerente com a periodicidade aplicável ao curso/emissão.
 * - Não aplica prazo anual global: quando não houver periodicidade aplicável, retorna null.
 * - Para NR06 sem periodicidade explícita, preserva o modelo operacional de 12 meses após emissão.
 * - Para demais NRs com periodicidade definida, calcula a partir da data de conclusão (ou emissão civil SP).
 */
export function calcularVencimentoCertificado(params: {
  emitidoEmIso: string | null | undefined;
  dataConclusao?: string | null;
  periodicidadeMeses: number | null | undefined;
  codigoNr?: string | null;
}): string | null {
  const canonico = codigoNrCanonico(params.codigoNr);
  const meses =
    params.periodicidadeMeses != null && Number.isFinite(params.periodicidadeMeses) && params.periodicidadeMeses > 0
      ? Math.trunc(params.periodicidadeMeses)
      : null;

  if (canonico === "NR06" && (!meses || meses === 12)) {
    return calcularVencimentoCertificado12Meses(params.emitidoEmIso);
  }
  if (!meses) return null;

  const baseConclusao = String(params.dataConclusao ?? "").trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(baseConclusao)) {
    return addMonthsToIsoDate(baseConclusao, meses);
  }
  if (!params.emitidoEmIso) return null;
  const civil = formatDateIsoSaoPaulo(params.emitidoEmIso);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(civil)) return null;
  return addMonthsToIsoDate(civil, meses);
}

export function pendenciasEmissaoCertificado(input: {
  situacao: SituacaoTreinamentoNr;
  nomeTreinamento: string;
  codigoNr: string | null;
  conteudoProgramatico: string | null;
  dataInicio: string | null;
  dataConclusao: string | null;
  cargaHorariaMinutos: number | null;
  localRealizacao: string | null;
  tipoTreinamento: TipoTreinamentoNr | null;
  modalidade: string | null;
  instrutores: InstrutorTreinamentoNr[];
  responsavelTecnicoNome: string | null;
  responsavelTecnicoQualificacao: string | null;
  organizacaoMinistrante: string | null;
  modeloNrId?: string | null;
  maquinaEquipamento?: string | null;
  atividadeDesenvolvida?: string | null;
  classeInstalacaoNr20?: ClasseInstalacaoNr20 | null;
  cursoNr20?: CursoNr20Tipo | null;
}): string[] {
  const faltas: string[] = [];
  if (input.situacao === "rascunho") {
    faltas.push("Confirme a conclusão do treinamento antes de emitir o certificado.");
  }
  if (!input.nomeTreinamento.trim()) faltas.push("Nome do treinamento");
  if (!input.codigoNr?.trim()) faltas.push("Código da NR");
  if (!input.conteudoProgramatico?.trim()) faltas.push("Conteúdo programático");
  if (!input.dataInicio) faltas.push("Data de início");
  if (!input.dataConclusao) faltas.push("Data de conclusão");
  if (!input.cargaHorariaMinutos || input.cargaHorariaMinutos <= 0) {
    faltas.push("Carga horária");
  }
  if (!input.localRealizacao?.trim()) faltas.push("Local de realização");
  if (!input.tipoTreinamento) faltas.push("Tipo do treinamento");
  if (!input.modalidade?.trim()) faltas.push("Modalidade");
  if (input.instrutores.length === 0) faltas.push("Instrutor(es)");
  if (input.instrutores.some((item) => !item.qualificacao.trim())) {
    faltas.push("Qualificação do(s) instrutor(es)");
  }
  if (!input.responsavelTecnicoNome?.trim()) faltas.push("Responsável técnico");
  if (!input.responsavelTecnicoQualificacao?.trim()) {
    faltas.push("Qualificação do responsável técnico");
  }
  if (!input.organizacaoMinistrante?.trim()) {
    faltas.push("Organização que ministrou o treinamento");
  }
  if (
    input.dataInicio &&
    input.dataConclusao &&
    input.dataConclusao < input.dataInicio
  ) {
    faltas.push("Data de conclusão anterior ao início");
  }

  // Regras específicas por NR conforme textos oficiais vigentes no MTE.
  const canonico = codigoNrCanonico(input.codigoNr);
  const modelo = buscarModeloCertificadoNr(input.modeloNrId);

  if (canonico === "NR12") {
    if (!input.maquinaEquipamento?.trim()) {
      faltas.push("Identificação da máquina/equipamento (NR-12)");
    }
    if (!input.atividadeDesenvolvida?.trim()) {
      faltas.push("Identificação da atividade desenvolvida (NR-12)");
    }
  }

  if (canonico === "NR18") {
    const ehBasico =
      modelo?.id === "nr18_basico" ||
      /\bb[aá]sic[oa]\b/i.test(input.nomeTreinamento);
    if (ehBasico) {
      if (input.modalidade?.trim() && !modalidadeEhPresencial(input.modalidade)) {
        faltas.push("Modalidade presencial obrigatória para o básico da NR-18 (item 18.14.3)");
      }
      if (
        (input.tipoTreinamento === "inicial" || input.tipoTreinamento === "periodico") &&
        input.cargaHorariaMinutos != null &&
        input.cargaHorariaMinutos > 0 &&
        input.cargaHorariaMinutos < 240
      ) {
        faltas.push("Carga horária mínima de 4 h (240 min) para NR-18 Básico (Anexo I, Quadro 1)");
      }
    }
  }

  if (canonico === "NR20") {
    const cursoResolvido =
      input.cursoNr20 ?? modelo?.cursoNr20 ?? inferirCursoNr20Explicito(input.nomeTreinamento);
    if (!cursoResolvido) {
      faltas.push("Definição do curso oficial da NR-20 (Iniciação, Básico, Intermediário, Avançado I/II ou Específico)");
    } else {
      const exigeClasse =
        cursoResolvido === "basico" ||
        cursoResolvido === "intermediario" ||
        cursoResolvido === "especifico";
      const classeResolvida: ClasseInstalacaoNr20 | null =
        input.classeInstalacaoNr20 ??
        (cursoResolvido === "avancado_1"
          ? "II"
          : cursoResolvido === "avancado_2"
            ? "III"
            : null);
      if (exigeClasse && !classeResolvida) {
        faltas.push("Classe da instalação (NR-20, Anexo I – Tabela 1)");
      }
      if (
        cursoResolvido === "especifico" &&
        classeResolvida === "I"
      ) {
        faltas.push("Curso Específico da NR-20 aplica-se às instalações Classe II ou III");
      }
      const minimaNr20 = cargaHorariaMinimaNr20Minutos({
        curso: cursoResolvido,
        classe: classeResolvida,
        tipoTreinamento: input.tipoTreinamento,
      });
      if (
        minimaNr20 != null &&
        input.cargaHorariaMinutos != null &&
        input.cargaHorariaMinutos > 0 &&
        input.cargaHorariaMinutos < minimaNr20
      ) {
        faltas.push(
          `Carga horária mínima de ${rotuloCargaHorariaMinutos(minimaNr20)} para este curso/classe da NR-20`
        );
      }
    }
  }

  if (canonico === "NR35") {
    if (input.modalidade?.trim() && !modalidadeEhPresencial(input.modalidade)) {
      faltas.push("Modalidade presencial obrigatória na NR-35 (item 35.4.5, Portaria MTE nº 1.259/2026)");
    }
    if (
      (input.tipoTreinamento === "inicial" || input.tipoTreinamento === "periodico") &&
      input.cargaHorariaMinutos != null &&
      input.cargaHorariaMinutos > 0 &&
      input.cargaHorariaMinutos < 480
    ) {
      faltas.push("Carga horária mínima de 8 h (480 min) para treinamento inicial/periódico da NR-35");
    }
  }

  return faltas;
}

export function aptoParaEmitirCertificado(
  input: Parameters<typeof pendenciasEmissaoCertificado>[0]
): boolean {
  return (
    (input.situacao === "concluido" ||
      input.situacao === "aguardando_assinaturas" ||
      input.situacao === "assinado") &&
    pendenciasEmissaoCertificado(input).length === 0
  );
}

export function pendenciasRascunhoTreinamento(input: {
  cursoId: string | null;
  nomeTreinamento: string;
  dataInicio: string | null;
}): string[] {
  const faltas: string[] = [];
  if (!input.cursoId && !input.nomeTreinamento.trim()) {
    faltas.push("Selecione a NR/treinamento do catálogo ou informe o nome.");
  }
  if (!input.dataInicio) faltas.push("Data de início");
  return faltas;
}

export function rotuloCatalogoNr(curso: {
  codigo?: string | null;
  tituloTreinamento?: string | null;
  nome: string;
}): string {
  const codigo = curso.codigo?.trim();
  const titulo = curso.tituloTreinamento?.trim();
  if (codigo && titulo) return `${codigo} — ${titulo}`;
  if (codigo) return `${codigo} — ${curso.nome}`;
  return curso.nome;
}

function textoLinha(valor: unknown): string {
  return String(valor ?? "").trim();
}

function dataLinha(valor: unknown): string | null {
  const bruto = textoLinha(valor);
  return /^\d{4}-\d{2}-\d{2}$/.test(bruto) ? bruto : null;
}

function tipoLinha(valor: unknown): TipoTreinamentoNr | null {
  const bruto = textoLinha(valor);
  return bruto === "inicial" || bruto === "periodico" || bruto === "eventual" ? bruto : null;
}

/** Lê o CPF gravado na emissão. Null quando a linha não tem snapshot. */
function cpfImpressoCompletoNaLinha(snapshot: unknown): boolean | null {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return null;
  const cpf = (snapshot as Record<string, unknown>).colaboradorCpf;
  if (cpf === undefined || cpf === null || cpf === "") return null;
  return cpfImpressoCompletoNoCertificado(cpf);
}

/** Lê o código público do QR Code gravado no snapshot da versão atual. */
function codigoValidacaoNaLinha(snapshot: unknown): string | null {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return null;
  return normalizarCodigoValidacao((snapshot as Record<string, unknown>).codigoValidacao);
}

function situacaoLinha(valor: unknown): SituacaoTreinamentoNr {
  const bruto = textoLinha(valor);
  if (
    bruto === "rascunho" ||
    bruto === "concluido" ||
    bruto === "aguardando_assinaturas" ||
    bruto === "assinado" ||
    bruto === "anexo_externo"
  ) {
    return bruto;
  }
  return "rascunho";
}

function objetoSnapshotRow(valor: unknown): Record<string, unknown> | null {
  return valor && typeof valor === "object" && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : null;
}

function origemValidadeLinha(valor: unknown): OrigemValidadeCertificado | null {
  const bruto = textoLinha(valor);
  return bruto === "normativo" || bruto === "interno" ? bruto : null;
}

function classeNr20Linha(valor: unknown): ClasseInstalacaoNr20 | null {
  const bruto = textoLinha(valor).toUpperCase();
  return bruto === "I" || bruto === "II" || bruto === "III" ? bruto : null;
}

function cursoNr20Linha(valor: unknown): CursoNr20Tipo | null {
  const bruto = textoLinha(valor);
  return bruto === "iniciacao" ||
    bruto === "basico" ||
    bruto === "intermediario" ||
    bruto === "avancado_1" ||
    bruto === "avancado_2" ||
    bruto === "especifico"
    ? bruto
    : null;
}

export function mapTreinamentoNrRow(row: Record<string, unknown>): TreinamentoNrRegistro {
  const snap = objetoSnapshotRow(row.snapshot);
  const periodicidadeBruta =
    row.periodicidade_meses != null ? row.periodicidade_meses : snap?.periodicidadeMeses;
  const periodicidadeNum =
    periodicidadeBruta == null ? null : Number(periodicidadeBruta) || null;
  return {
    id: String(row.id),
    colaboradorId: textoLinha(row.colaborador_id),
    cursoId: row.curso_id ? String(row.curso_id) : null,
    situacao: situacaoLinha(row.situacao),
    codigoNr: row.codigo_nr ? textoLinha(row.codigo_nr) : null,
    nomeTreinamento: textoLinha(row.nome_treinamento) || "Treinamento",
    conteudoProgramatico: row.conteudo_programatico ? textoLinha(row.conteudo_programatico) : null,
    dataInicio: dataLinha(row.data_inicio),
    dataConclusao: dataLinha(row.data_conclusao),
    cargaHorariaMinutos:
      row.carga_horaria_minutos == null ? null : Number(row.carga_horaria_minutos) || null,
    localRealizacao: row.local_realizacao ? textoLinha(row.local_realizacao) : null,
    horarioInicio: row.horario_inicio ? textoLinha(row.horario_inicio) : null,
    horarioFim: row.horario_fim ? textoLinha(row.horario_fim) : null,
    tipoTreinamento: tipoLinha(row.tipo_treinamento),
    modalidade: row.modalidade ? textoLinha(row.modalidade) : null,
    instrutores: parseInstrutoresNr(row.instrutores),
    responsavelTecnicoNome: row.responsavel_tecnico_nome
      ? textoLinha(row.responsavel_tecnico_nome)
      : null,
    responsavelTecnicoQualificacao: row.responsavel_tecnico_qualificacao
      ? textoLinha(row.responsavel_tecnico_qualificacao)
      : null,
    organizacaoMinistrante: row.organizacao_ministrante
      ? textoLinha(row.organizacao_ministrante)
      : null,
    proximoTreinamentoEm: dataLinha(row.proximo_treinamento_em),
    periodicidadeMeses: periodicidadeNum,
    origemValidade: origemValidadeLinha(row.origem_validade ?? snap?.origemValidade),
    modeloNrId: textoLinha(row.modelo_nr_id ?? snap?.modeloNrId) || null,
    maquinaEquipamento: textoLinha(row.maquina_equipamento ?? snap?.maquinaEquipamento) || null,
    atividadeDesenvolvida:
      textoLinha(row.atividade_desenvolvida ?? snap?.atividadeDesenvolvida) || null,
    classeInstalacaoNr20: classeNr20Linha(
      row.classe_instalacao_nr20 ?? snap?.classeInstalacaoNr20
    ),
    cursoNr20: cursoNr20Linha(row.curso_nr20 ?? snap?.cursoNr20),
    numeroCertificado: row.numero_certificado ? textoLinha(row.numero_certificado) : null,
    emitidoEm: row.emitido_em ? String(row.emitido_em) : null,
    vencimentoEm: dataLinha(row.vencimento_em),
    versao: Number(row.versao) || 1,
    vigente: row.vigente !== false,
    removidoEm: row.removido_em ? String(row.removido_em) : null,
    removidoPor: row.removido_por ? textoLinha(row.removido_por) : null,
    arquivoGeradoPath: row.arquivo_gerado_path ? textoLinha(row.arquivo_gerado_path) : null,
    arquivoGeradoNome: row.arquivo_gerado_nome ? textoLinha(row.arquivo_gerado_nome) : null,
    arquivoAssinadoPath: row.arquivo_assinado_path ? textoLinha(row.arquivo_assinado_path) : null,
    arquivoAssinadoNome: row.arquivo_assinado_nome ? textoLinha(row.arquivo_assinado_nome) : null,
    arquivoExternoPath: row.arquivo_externo_path ? textoLinha(row.arquivo_externo_path) : null,
    arquivoExternoNome: row.arquivo_externo_nome ? textoLinha(row.arquivo_externo_nome) : null,
    cpfImpressoCompleto: cpfImpressoCompletoNaLinha(row.snapshot),
    codigoValidacao: codigoValidacaoNaLinha(row.snapshot),
  };
}

/** Categoria de falha exibida ao usuário. Detalhes técnicos ficam só no log do servidor. */
export type CodigoErroTreinamentoNr =
  | "VALIDACAO"
  | "NAO_ENCONTRADO"
  | "REGISTRO"
  | "PDF"
  | "ARMAZENAMENTO";

export const MENSAGEM_ERRO_TREINAMENTO_NR: Record<CodigoErroTreinamentoNr, string> = {
  VALIDACAO: "Preencha os dados obrigatórios antes de continuar.",
  NAO_ENCONTRADO: "Treinamento não encontrado. Atualize a página e tente novamente.",
  REGISTRO:
    "Não foi possível salvar as informações do treinamento. Nada foi alterado de forma parcial. Tente novamente.",
  PDF: "Não foi possível gerar o PDF do certificado. Tente novamente; se o erro continuar, acione o suporte.",
  ARMAZENAMENTO:
    "O PDF foi gerado, mas não foi possível guardá-lo agora. Tente novamente; o número do certificado será mantido.",
};

/** Identificador enviado pelo formulário para que repetir o envio não crie outro treinamento. */
export function requestIdRegistroValido(valor: unknown): string | null {
  const bruto = String(valor ?? "").trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bruto)
    ? bruto
    : null;
}

/**
 * Situação após gerar o PDF. Não rebaixa um treinamento que já tem versão assinada
 * ou anexo externo: regenerar o PDF não deve apagar essa informação.
 */
export function situacaoAposEmissaoNr(situacaoAtual: SituacaoTreinamentoNr): SituacaoTreinamentoNr {
  if (situacaoAtual === "assinado" || situacaoAtual === "anexo_externo") return situacaoAtual;
  return "aguardando_assinaturas";
}

/** Patch de exclusão lógica (sem apagar arquivos nem certificados baixados). */
export function patchRemocaoTreinamentoNr(responsavel: string, agora = new Date().toISOString()) {
  return {
    vigente: false as const,
    removido_em: agora,
    removido_por: responsavel.trim() || "Não informado",
    atualizado_em: agora,
  };
}

/** Treinamentos ativos da ficha (exclui removidos). */
export function treinamentosVigentesNaFicha(
  itens: TreinamentoNrRegistro[],
  colaboradorId: string
): TreinamentoNrRegistro[] {
  return itens.filter(
    (item) => item.colaboradorId === colaboradorId && item.vigente !== false
  );
}
