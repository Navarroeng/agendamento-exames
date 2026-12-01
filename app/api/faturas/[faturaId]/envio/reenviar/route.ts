import { NextResponse } from "next/server";
import { auditoriaActorFromAuth } from "@/lib/auditoria";
import { FaturaEnvioDestinatariosError } from "@/lib/fatura-envio-destinatarios";
import { requireFaturasStaffApi } from "@/lib/faturas-api-auth.server";
import { reenviarFaturaClientePorEmailResend } from "@/services/fatura-reenvio-email.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(
  request: Request,
  context: { params: Promise<{ faturaId: string }> }
) {
  try {
    const auth = await requireFaturasStaffApi();
    if (!auth) {
      return NextResponse.json({ error: "Não autorizado." }, { status: 403 });
    }

    const { faturaId } = await context.params;
    const body = (await request.json().catch(() => ({}))) as {
      email?: unknown;
      emails?: unknown;
      reenvioIntentToken?: string;
    };
    const email = typeof body.email === "string" ? body.email : undefined;
    const emails = Array.isArray(body.emails)
      ? body.emails.map((item) => (typeof item === "string" ? item : "invalido"))
      : undefined;
    const reenvioIntentToken = String(body.reenvioIntentToken ?? "").trim();

    if (!reenvioIntentToken) {
      return NextResponse.json(
        { error: "Intent de reenvio inválido." },
        { status: 400 }
      );
    }

    const result = await reenviarFaturaClientePorEmailResend({
      faturaId,
      email,
      emails,
      reenvioIntentToken,
      request,
      auditContext: auditoriaActorFromAuth(auth),
    });

    return NextResponse.json({
      ok: true,
      fatura: result.fatura,
      resendMessageId: result.resendMessageId,
    });
  } catch (err) {
    if (err instanceof FaturaEnvioDestinatariosError) {
      return NextResponse.json(
        { error: err.message, campos: err.campos },
        { status: 400 }
      );
    }
    console.error("[faturas/envio/reenviar POST]", err);
    const message =
      err instanceof Error
        ? err.message
        : "Não foi possível enviar a fatura. Tente novamente.";
    const status =
      message.includes("Não autorizado") ||
      message.includes("inválid") ||
      message.includes("Intent") ||
      message.includes("não pode") ||
      message.includes("não encontrada") ||
      message.includes("ainda não foi enviada")
        ? 400
        : message.includes("Não foi possível enviar")
          ? 502
          : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
