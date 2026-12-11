/**
 * Padronização de nomes de arquivo para download/visualização de certificados NR.
 *
 * Formato:
 *   Certificado_[NR]_[Nome_do_colaborador]_[Data_do_treinamento].pdf
 * Exemplo:
 *   Certificado_NR06_Francisco_Oliveira_11-12-2026.pdf
 *
 * - Versão assinada anexada: acrescenta `_Assinado` antes de `.pdf`.
 * - Versão histórica: acrescenta `_v<N>` antes de `_Assinado`/`.pdf`.
 * - Data em DD-MM-AAAA sem conversão por fuso horário.
 * - Sem acentos, sem caracteres inválidos, sem CPF, sem IDs internos/UUIDs.
 */

function removerAcentos(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function sanitizarCodigoNr(valor: unknown): string {
  const limpo = removerAcentos(String(valor ?? "").trim())
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "");
  return limpo || "NR";
}

function sanitizarNomeColaborador(valor: unknown): string {
  const limpo = removerAcentos(String(valor ?? "").trim())
    .replace(/[^A-Za-z0-9\s]+/g, " ")
    .trim()
    .replace(/\s+/g, "_");
  return limpo || "Colaborador";
}

/**
 * Converte YYYY-MM-DD (ou ISO começando com YYYY-MM-DD) em DD-MM-AAAA
 * sem usar `new Date()`, evitando qualquer deslocamento de dia por fuso horário.
 */
export function formatarDataArquivoCertificado(valor: unknown): string | null {
  const bruto = String(valor ?? "").trim();
  const iso = bruto.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    return `${iso[3]}-${iso[2]}-${iso[1]}`;
  }
  const br = bruto.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (br) {
    return `${br[1]}-${br[2]}-${br[3]}`;
  }
  return null;
}

export type ParamsNomeArquivoCertificado = {
  codigoNr?: string | null;
  colaboradorNome?: string | null;
  /** Data de realização do treinamento (YYYY-MM-DD). */
  dataTreinamento?: string | null;
  /** Acrescenta `_Assinado` antes de `.pdf`. */
  assinado?: boolean;
  /** Quando informado (>= 1), acrescenta `_v<N>` para distinguir versões históricas. */
  versaoHistorica?: number | null;
};

export function nomeArquivoCertificadoNr(params: ParamsNomeArquivoCertificado): string {
  const nr = sanitizarCodigoNr(params.codigoNr);
  const nome = sanitizarNomeColaborador(params.colaboradorNome);
  const data = formatarDataArquivoCertificado(params.dataTreinamento);
  const partes = ["Certificado", nr, nome];
  if (data) partes.push(data);
  if (
    typeof params.versaoHistorica === "number" &&
    Number.isInteger(params.versaoHistorica) &&
    params.versaoHistorica >= 1
  ) {
    partes.push(`v${params.versaoHistorica}`);
  }
  if (params.assinado) {
    partes.push("Assinado");
  }
  return `${partes.join("_")}.pdf`;
}

/**
 * Monta o header Content-Disposition seguro (ASCII) para download (`attachment`)
 * ou visualização no navegador (`inline`).
 */
export function contentDispositionCertificado(
  nomeArquivo: string,
  disposicao: "inline" | "attachment"
): string {
  const seguro = removerAcentos(nomeArquivo)
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "") || "Certificado.pdf";
  return `${disposicao}; filename="${seguro}"`;
}
