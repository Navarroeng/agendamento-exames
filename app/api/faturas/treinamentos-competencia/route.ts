import { NextResponse } from "next/server";
import { requireClientesStaffActor } from "@/services/colaborador-movimentacoes.server";
import { listarTreinamentosNoPeriodo } from "@/services/treinamentos.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const staff = await requireClientesStaffActor();
  if (!staff.ok) {
    return NextResponse.json({ error: staff.error }, { status: staff.status });
  }
  const url = new URL(request.url);
  const inicio = url.searchParams.get("inicio") ?? "";
  const fim = url.searchParams.get("fim") ?? "";
  const clienteId = url.searchParams.get("clienteId") ?? "";
  const resultado = await listarTreinamentosNoPeriodo({
    inicio,
    fim,
    clienteId: clienteId || undefined,
  });
  if (!resultado.ok) {
    return NextResponse.json({ error: resultado.error }, { status: resultado.status });
  }
  return NextResponse.json({ treinamentos: resultado.treinamentos });
}
