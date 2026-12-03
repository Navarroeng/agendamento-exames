import { NextResponse } from "next/server";
import { todayIsoSaoPaulo } from "@/lib/agendamento-datetime";
import { periodoValidoGerencial } from "@/lib/dashboard-gerencial";
import {
  DashboardGerencialAuthError,
  carregarDashboardGerencial,
} from "@/services/dashboard-gerencial.server";
import { GestaoComercialForbiddenError } from "@/services/gestao-comercial.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function periodoDaUrl(request: Request): { ano: number; mes: number } {
  const url = new URL(request.url);
  const hoje = todayIsoSaoPaulo();
  const [anoHoje, mesHoje] = hoje.split("-").map(Number);
  const ano = Number(url.searchParams.get("ano"));
  const mes = Number(url.searchParams.get("mes"));
  if (periodoValidoGerencial(ano, mes)) return { ano, mes };
  return { ano: anoHoje, mes: mesHoje };
}

export async function GET(request: Request) {
  try {
    const { ano, mes } = periodoDaUrl(request);
    const payload = await carregarDashboardGerencial(ano, mes);
    return NextResponse.json(payload);
  } catch (error) {
    if (error instanceof DashboardGerencialAuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof GestaoComercialForbiddenError) {
      return NextResponse.json(
        { error: "Acesso restrito a administradores." },
        { status: 403 }
      );
    }
    console.error("[dashboard gerencial]", error);
    return NextResponse.json(
      { error: "Erro ao carregar a visão gerencial." },
      { status: 500 }
    );
  }
}
