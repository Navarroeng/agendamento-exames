import { NextResponse } from "next/server";
import {
  DashboardGerencialAuthError,
  DashboardGerencialValorError,
  salvarContratosAntigosMes,
} from "@/services/dashboard-gerencial.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as
      | { ano?: unknown; mes?: unknown; valor?: unknown }
      | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Informe o mês e o valor." },
        { status: 400 }
      );
    }
    const salvo = await salvarContratosAntigosMes(
      Number(body.ano),
      Number(body.mes),
      body.valor
    );
    return NextResponse.json(salvo);
  } catch (error) {
    if (error instanceof DashboardGerencialAuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof DashboardGerencialValorError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[dashboard contratos antigos]", error);
    return NextResponse.json(
      { error: "Erro ao salvar os contratos antigos." },
      { status: 500 }
    );
  }
}
