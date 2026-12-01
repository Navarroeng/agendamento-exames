import { NextResponse } from "next/server";
import { auditoriaActorFromAuth } from "@/lib/auditoria";
import { FaturaEnvioDestinatariosError } from "@/lib/fatura-envio-destinatarios";
import { requireFaturasStaffApi } from "@/lib/faturas-api-auth.server";
import { enviarFaturaClientePorEmailResend } from "@/services/fatura-envio-email.server";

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
    };
    const email = typeof body.email === "string" ? body.email : undefined;
    const emails = Array.isArray(body.emails)
      ? body.emails.map((item) => (typeof item === "string" ? item : "invalido"))
      : undefined;

    const result = await enviarFaturaClientePorEmailResend({
      faturaId,
      email,
      emails,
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
    console.error("[faturas/envio/enviar POST]", err);
    const message =
      err instanceof Error
        ? err.message
        : "Não foi possível enviar a fatura. Tente novamente.";
    const status =
      message.includes("Não autorizado") ||
      message.includes("inválid") ||
      message.includes("não pode") ||
      message.includes("já foi enviada") ||
      message.includes("não encontrada")
        ? 400
        : message.includes("Não foi possível enviar")
          ? 502
          : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
