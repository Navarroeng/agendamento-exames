import { randomBytes } from "node:crypto";
import { formatDateIsoSaoPaulo } from "@/lib/agendamento-datetime";
import {
  ALFABETO_CODIGO_VALIDACAO,
  montarConferenciaCertificado,
  normalizarCodigoValidacao,
  TAMANHO_CODIGO_VALIDACAO,
  type ConferenciaCertificado,
  type LinhaValidacaoCertificado,
} from "@/lib/certificado-validacao";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Gera um código aleatório de 16 símbolos (80 bits de entropia) sem viés de módulo,
 * pois 32 divide exatamente 256.
 */
export function gerarCodigoValidacaoCertificado(excluir?: string | null): string {
  for (let tentativa = 0; tentativa < 8; tentativa += 1) {
    const bytes = randomBytes(TAMANHO_CODIGO_VALIDACAO);
    let codigo = "";
    for (let i = 0; i < TAMANHO_CODIGO_VALIDACAO; i += 1) {
      codigo += ALFABETO_CODIGO_VALIDACAO[bytes[i] & 31];
    }
    if (!excluir || codigo !== excluir) return codigo;
  }
  const bytes = randomBytes(TAMANHO_CODIGO_VALIDACAO);
  let fallback = "";
  for (let i = 0; i < TAMANHO_CODIGO_VALIDACAO; i += 1) {
    fallback += ALFABETO_CODIGO_VALIDACAO[bytes[i] & 31];
  }
  return fallback;
}

type LinhaConsultaRaw = {
  vigente: boolean | null;
  situacao: string | null;
  arquivo_gerado_path: string | null;
  arquivo_assinado_path: string | null;
  arquivo_externo_path: string | null;
  snapshot: unknown;
};

function mapLinha(raw: LinhaConsultaRaw): LinhaValidacaoCertificado {
  return {
    vigente: raw.vigente !== false,
    situacao: String(raw.situacao ?? ""),
    arquivoGeradoPath: raw.arquivo_gerado_path ? String(raw.arquivo_gerado_path) : null,
    arquivoAssinadoPath: raw.arquivo_assinado_path ? String(raw.arquivo_assinado_path) : null,
    arquivoExternoPath: raw.arquivo_externo_path ? String(raw.arquivo_externo_path) : null,
  };
}

function objetoSnapshot(valor: unknown): Record<string, unknown> | null {
  return valor && typeof valor === "object" && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : null;
}

const COLUNAS_VALIDACAO =
  "vigente, situacao, arquivo_gerado_path, arquivo_assinado_path, arquivo_externo_path, snapshot";

/**
 * Consulta pública por código de validação (QR Code).
 * Executa apenas no servidor com admin client e devolve somente os campos permitidos
 * (CPF sempre mascarado; nunca expõe caminhos de storage, dados de outras versões ou IDs internos).
 */
export async function consultarCertificadoPublico(
  codigoBruto: string
): Promise<ConferenciaCertificado> {
  const codigo = normalizarCodigoValidacao(codigoBruto);
  if (!codigo) {
    return {
      codigo: String(codigoBruto ?? "").trim().slice(0, 32),
      autenticidade: "nao_encontrado",
      validade: null,
      assinaturas: null,
      dados: null,
    };
  }

  const hojeIso = formatDateIsoSaoPaulo(new Date().toISOString());
  const admin = createAdminClient();

  // 1) Verifica se o código pertence à emissão vigente (atual).
  const { data: atual, error: erroAtual } = await admin
    .from("gestao_plataforma_treinamentos")
    .select(COLUNAS_VALIDACAO)
    .eq("snapshot->>codigoValidacao", codigo)
    .maybeSingle();

  if (erroAtual) {
    console.error("[certificado-validacao] erro ao consultar emissão atual:", erroAtual.message);
  }
  if (atual) {
    const raw = atual as LinhaConsultaRaw;
    return montarConferenciaCertificado({
      codigo,
      hojeIso,
      origem: "atual",
      linha: mapLinha(raw),
      snapshot: objetoSnapshot(raw.snapshot),
    });
  }

  // 2) Verifica se o código pertence a uma versão substituída (arquivada em emissoesAnteriores).
  const { data: anteriores, error: erroAnterior } = await admin
    .from("gestao_plataforma_treinamentos")
    .select(COLUNAS_VALIDACAO)
    .contains("snapshot", { emissoesAnteriores: [{ codigoValidacao: codigo }] })
    .limit(1);

  if (erroAnterior) {
    console.error("[certificado-validacao] erro ao consultar versões anteriores:", erroAnterior.message);
  }
  const anterior = Array.isArray(anteriores) ? (anteriores[0] as LinhaConsultaRaw | undefined) : undefined;
  if (anterior) {
    return montarConferenciaCertificado({
      codigo,
      hojeIso,
      origem: "anterior",
      linha: mapLinha(anterior),
      snapshot: null,
    });
  }

  return {
    codigo: codigo.match(/.{1,4}/g)?.join("-") ?? codigo,
    autenticidade: "nao_encontrado",
    validade: null,
    assinaturas: null,
    dados: null,
  };
}
