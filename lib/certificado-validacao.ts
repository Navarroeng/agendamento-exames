/**
 * Validação pública de certificados NR emitidos pela Navarro.
 * Lógica pura (sem banco e sem crypto), usada pelo gerador de PDF, pelo serviço e pela página.
 */

/** Domínio oficial. Nunca usar localhost, VERCEL_URL ou domínio de preview no QR Code. */
export const ORIGEM_VALIDACAO_CERTIFICADO = "https://sst.navarroeng.com.br";
export const CAMINHO_VALIDACAO_CERTIFICADO = "/validar";

/** 32 símbolos sem 0, 1, I e O (evita confusão de leitura). 32 divide 256: sem viés no sorteio. */
export const ALFABETO_CODIGO_VALIDACAO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const TAMANHO_CODIGO_VALIDACAO = 16;
const PADRAO_CODIGO_VALIDACAO = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{16}$/;

export function formatarCodigoValidacao(codigo: string): string {
  return codigo.match(/.{1,4}/g)?.join("-") ?? codigo;
}

/** Aceita o código com ou sem hífens/espaços, em qualquer caixa. Retorna null se inválido. */
export function normalizarCodigoValidacao(valor: unknown): string | null {
  const limpo = String(valor ?? "").toUpperCase().replace(/[\s-]/g, "");
  return PADRAO_CODIGO_VALIDACAO.test(limpo) ? limpo : null;
}

export function urlValidacaoCertificado(codigo: string): string {
  return `${ORIGEM_VALIDACAO_CERTIFICADO}${CAMINHO_VALIDACAO_CERTIFICADO}/${codigo}`;
}

/** Validade do treinamento pela data civil de vencimento (YYYY-MM-DD) frente a hoje (America/Sao_Paulo). */
export function situacaoValidadeCertificado(
  vencimentoIso: string,
  hojeIso: string
): "dentro_da_validade" | "vencido" {
  return vencimentoIso >= hojeIso ? "dentro_da_validade" : "vencido";
}

/** CPF para exibição pública: nunca mais que os dois últimos dígitos. */
export function mascararCpfPublico(valor: unknown): string {
  const bruto = String(valor ?? "").trim();
  if (/^\*{3}\.\*{3}\.\*{3}-\d{2}$/.test(bruto)) return bruto;
  const digitos = bruto.replace(/\D/g, "");
  if (digitos.length !== 11) return "—";
  return `***.***.***-${digitos.slice(9)}`;
}

export type StatusAutenticidadeCertificado =
  | "autentico"
  | "substituido"
  | "removido"
  | "nao_encontrado";

export type SituacaoAssinaturasCertificado =
  | "aguardando_assinaturas"
  | "versao_assinada_anexada"
  | "anexo_externo";

export type DadosConferenciaCertificado = {
  participanteNome: string;
  cpfMascarado: string;
  empresaNome: string;
  codigoNr: string;
  nomeTreinamento: string;
  cargaHorariaMinutos: number | null;
  dataRealizacao: string;
  dataConclusao?: string | null;
  emitidoEm: string;
  vencimentoEm: string | null;
  origemValidade?: "normativo" | "interno" | null;
  maquinaEquipamento?: string | null;
  atividadeDesenvolvida?: string | null;
  classeInstalacaoNr20?: string | null;
  escopoAviso?: string | null;
  responsavelNome: string;
  responsavelQualificacao: string;
};

export type ConferenciaCertificado = {
  codigo: string;
  autenticidade: StatusAutenticidadeCertificado;
  /** Só existe quando o registro é autêntico. */
  validade: { situacao: "dentro_da_validade" | "vencido"; vencimentoEm: string } | null;
  assinaturas: SituacaoAssinaturasCertificado | null;
  /** Dados da emissão congelados no PDF. Só existe quando o registro é autêntico. */
  dados: DadosConferenciaCertificado | null;
};

export type LinhaValidacaoCertificado = {
  vigente: boolean;
  situacao: string;
  arquivoGeradoPath: string | null;
  arquivoAssinadoPath: string | null;
  arquivoExternoPath: string | null;
};

function texto(valor: unknown): string {
  return String(valor ?? "").trim();
}

function cargaOuNull(valor: unknown): number | null {
  const numero = Number(valor);
  return Number.isFinite(numero) && numero > 0 ? numero : null;
}

/**
 * Monta o que a página pública mostra. Os dados vêm do snapshot da emissão (congelado no PDF),
 * e o status do registro vem da linha atual (vigente, situação e arquivos).
 *
 * - removido: a linha foi excluída da ficha (inclui o caso de cancelamento); não mostra dados.
 * - substituido: o código pertence a uma emissão anterior; não mostra dados.
 * - nao_encontrado: a emissão atual não tem PDF concluído.
 */
export function montarConferenciaCertificado(params: {
  codigo: string;
  hojeIso: string;
  origem: "atual" | "anterior";
  linha: LinhaValidacaoCertificado;
  snapshot: Record<string, unknown> | null;
}): ConferenciaCertificado {
  const { codigo, hojeIso, origem, linha, snapshot } = params;
  const base = { codigo: formatarCodigoValidacao(codigo), validade: null, assinaturas: null, dados: null };

  if (!linha.vigente) return { ...base, autenticidade: "removido" };
  if (origem === "anterior") return { ...base, autenticidade: "substituido" };
  if (!linha.arquivoGeradoPath || !snapshot) return { ...base, autenticidade: "nao_encontrado" };

  const vencimentoBruto = texto(snapshot.vencimentoEm).slice(0, 10);
  const vencimentoEm = /^\d{4}-\d{2}-\d{2}$/.test(vencimentoBruto) ? vencimentoBruto : null;
  const emitidoEm = texto(snapshot.emitidoEm);
  const origemValidadeRaw = texto(snapshot.origemValidade);
  const origemValidade =
    origemValidadeRaw === "normativo" || origemValidadeRaw === "interno"
      ? origemValidadeRaw
      : null;
  const assinaturas: SituacaoAssinaturasCertificado =
    linha.situacao === "anexo_externo" && linha.arquivoExternoPath
      ? "anexo_externo"
      : linha.situacao === "assinado" && linha.arquivoAssinadoPath
        ? "versao_assinada_anexada"
        : "aguardando_assinaturas";

  return {
    codigo: formatarCodigoValidacao(codigo),
    autenticidade: "autentico",
    validade: vencimentoEm
      ? { situacao: situacaoValidadeCertificado(vencimentoEm, hojeIso), vencimentoEm }
      : null,
    assinaturas,
    dados: {
      participanteNome: texto(snapshot.colaboradorNome),
      cpfMascarado: mascararCpfPublico(snapshot.colaboradorCpf),
      empresaNome: texto(snapshot.empresaNome),
      codigoNr: texto(snapshot.codigoNr),
      nomeTreinamento: texto(snapshot.nomeTreinamento),
      cargaHorariaMinutos: cargaOuNull(snapshot.cargaHorariaMinutos),
      dataRealizacao: texto(snapshot.dataRealizacao || snapshot.dataInicio).slice(0, 10),
      dataConclusao: texto(snapshot.dataConclusao).slice(0, 10) || null,
      emitidoEm,
      vencimentoEm,
      origemValidade,
      maquinaEquipamento: texto(snapshot.maquinaEquipamento) || null,
      atividadeDesenvolvida: texto(snapshot.atividadeDesenvolvida) || null,
      classeInstalacaoNr20: texto(snapshot.classeInstalacaoNr20) || null,
      escopoAviso: texto(snapshot.escopoAviso) || null,
      responsavelNome: texto(snapshot.responsavelTecnicoNome),
      responsavelQualificacao: texto(snapshot.responsavelTecnicoQualificacao),
    },
  };
}
