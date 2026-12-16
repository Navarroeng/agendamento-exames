import { MARCADOR_PDF_RENOVACAO_QUADRO } from "@/lib/contrato-modelo-rotulo";

/**
 * O PDF está atualizado quando a revisão das condições gravada nele
 * é a revisão vigente da aprovação e, no modelo 3, o arquivo carrega a
 * marca da renovação por quadro. O carimbo desatualizado_em é só o sinal
 * legado, usado quando o documento ainda não tem revisão.
 * Contrato assinado não é reclassificado: o arquivo histórico permanece.
 */

export function revisaoCondicoesAprovacao(aprovacao: {
  condicoes_revisao?: number | string | null;
}): number | null {
  return revisaoInteira(aprovacao.condicoes_revisao, 1);
}

export function revisaoCondicoesDocumento(documento: {
  condicoes_revisao?: number | string | null;
}): number | null {
  return revisaoInteira(documento.condicoes_revisao, 0);
}

export function pdfContratoEstaDesatualizado(
  documento: {
    condicoes_revisao?: number | string | null;
    desatualizado_em?: string | null;
    arquivo_nome?: string | null;
    storage_path?: string | null;
  },
  aprovacao: {
    condicoes_revisao?: number | string | null;
    contrato_assinado?: boolean | null;
    contrato_modelo_versao?: unknown;
  }
): boolean {
  if (aprovacao.contrato_assinado) return false;
  if (Number(aprovacao.contrato_modelo_versao) === 3) {
    const gravado = `${documento.arquivo_nome ?? ""} ${documento.storage_path ?? ""}`;
    if (!gravado.includes(MARCADOR_PDF_RENOVACAO_QUADRO)) return true;
  }
  const vigente = revisaoCondicoesAprovacao(aprovacao);
  const usada = revisaoCondicoesDocumento(documento);
  if (vigente != null && usada != null) {
    return usada !== vigente;
  }
  return Boolean(documento.desatualizado_em);
}

function revisaoInteira(
  value: number | string | null | undefined,
  minimo: number
): number | null {
  if (value == null || value === "") return null;
  const numero = Number(value);
  if (!Number.isInteger(numero) || numero < minimo) return null;
  return numero;
}
