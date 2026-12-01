import type { AuditoriaUsuarioContext } from "@/lib/auditoria";
import {
  corpoDestinatariosFaturaEnvio,
  FaturaEnvioDestinatariosError,
  type CampoDestinatarioErro,
} from "@/lib/fatura-envio-destinatarios";
import {
  obterEmailEnvioSugeridoCliente,
  type FaturaEnvioEmailFonte,
} from "@/lib/fatura-envio-sugestao";
import { lerTodosOsLotes } from "@/lib/consulta-lotes";
import { createClient } from "@/lib/supabase/client";
import type { FaturaComItens } from "@/lib/types";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Histórico de envios confirmados deste cliente, em qualquer competência.
 * Consulta só leitura: não envia e-mail nem altera a fatura.
 */
export async function listarEnviosEmailCliente(
  referenciaId: string
): Promise<FaturaEnvioEmailFonte[]> {
  const refId = referenciaId.trim();
  if (!UUID_RE.test(refId)) return [];

  const supabase = createClient();
  return lerTodosOsLotes(async (from, to) => {
    const { data, error } = await supabase
      .from("faturas")
      .select("id, tipo, referencia_id, fatura_enviada_email, fatura_enviada_em")
      .eq("tipo", "cliente")
      .eq("referencia_id", refId)
      .not("fatura_enviada_em", "is", null)
      .order("fatura_enviada_em", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to);
    if (error) throw error;
    return (data ?? []) as FaturaEnvioEmailFonte[];
  });
}

/**
 * Último e-mail válido de faturamento do cliente.
 * A chave é `referencia_id`. Não usa o nome da empresa nem `clientes.email`.
 */
export async function buscarUltimoEmailEnvioCliente(
  referenciaId: string | null | undefined,
  excludeFaturaId?: string | null,
  listarEnvios: (
    referenciaId: string
  ) => Promise<FaturaEnvioEmailFonte[]> = listarEnviosEmailCliente
): Promise<string | null> {
  const refId = referenciaId?.trim() ?? "";
  if (!refId) return null;
  const envios = await listarEnvios(refId);
  return obterEmailEnvioSugeridoCliente(envios, refId, excludeFaturaId);
}

type FaturaEnvioAuditOptions = { auditContext?: AuditoriaUsuarioContext };

function lerCamposErroResposta(value: unknown): CampoDestinatarioErro[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const campos: CampoDestinatarioErro[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const row = item as { index?: unknown; campo?: unknown; message?: unknown };
    if (typeof row.index !== "number" || typeof row.message !== "string") {
      return null;
    }
    campos.push({
      index: row.index,
      campo: typeof row.campo === "number" ? row.campo : row.index + 1,
      message: row.message,
    });
  }
  return campos;
}

async function lerFaturaEnvioResponse(res: Response): Promise<FaturaComItens> {
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    fatura?: FaturaComItens;
    campos?: unknown;
  };

  if (!res.ok || !json.ok || !json.fatura) {
    const campos = lerCamposErroResposta(json.campos);
    if (campos) {
      throw new FaturaEnvioDestinatariosError(
        json.error || "Informe um e-mail válido para o envio da fatura.",
        campos
      );
    }
    throw new Error(
      json.error || "Não foi possível enviar a fatura. Tente novamente."
    );
  }

  return json.fatura;
}

export async function enviarFaturaClientePorEmail(
  faturaId: string,
  email: string | readonly string[],
  auditOptions?: FaturaEnvioAuditOptions
): Promise<FaturaComItens> {
  const id = faturaId.trim();
  if (!id) throw new Error("Fatura inválida.");

  const res = await fetch(
    `/api/faturas/${encodeURIComponent(id)}/envio/enviar`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...corpoDestinatariosFaturaEnvio(email),
        usuarioNome: auditOptions?.auditContext?.usuarioNome,
        usuarioEmail: auditOptions?.auditContext?.usuarioEmail,
      }),
    }
  );

  return lerFaturaEnvioResponse(res);
}

export async function prepararReenvioFaturaCliente(
  faturaId: string
): Promise<{ reenvioIntentToken: string }> {
  const id = faturaId.trim();
  if (!id) throw new Error("Fatura inválida.");

  const res = await fetch(
    `/api/faturas/${encodeURIComponent(id)}/envio/reenviar/intent`,
    { method: "POST" }
  );

  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    reenvioIntentToken?: string;
  };

  if (!res.ok || !json.ok || !json.reenvioIntentToken) {
    throw new Error(json.error || "Não foi possível preparar o reenvio.");
  }

  return { reenvioIntentToken: json.reenvioIntentToken };
}

export async function reenviarFaturaClientePorEmail(
  faturaId: string,
  email: string | readonly string[],
  reenvioIntentToken: string,
  auditOptions?: FaturaEnvioAuditOptions
): Promise<FaturaComItens> {
  const id = faturaId.trim();
  if (!id) throw new Error("Fatura inválida.");

  const res = await fetch(
    `/api/faturas/${encodeURIComponent(id)}/envio/reenviar`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...corpoDestinatariosFaturaEnvio(email),
        reenvioIntentToken,
        usuarioNome: auditOptions?.auditContext?.usuarioNome,
        usuarioEmail: auditOptions?.auditContext?.usuarioEmail,
      }),
    }
  );

  return lerFaturaEnvioResponse(res);
}
