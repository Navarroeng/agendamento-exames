import { NextResponse } from "next/server";
import { detalheAgendamentoPortal } from "@/services/acesso-externo-agrovias.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get("id")?.trim() ?? "";
    if (!id) {
      return NextResponse.json({ error: "Informe o agendamento." }, { status: 400 });
    }
    const resultado = await detalheAgendamentoPortal(id);
    if (!resultado.ok) {
      return NextResponse.json({ error: resultado.error }, { status: resultado.status });
    }
    return NextResponse.json(resultado);
  } catch (err) {
    console.error("[api/portal-agrovias/agendamento] GET", err);
    return NextResponse.json({ error: "Não foi possível abrir o agendamento." }, { status: 500 });
  }
}
