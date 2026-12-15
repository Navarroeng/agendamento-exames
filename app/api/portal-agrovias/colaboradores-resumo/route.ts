import { NextResponse } from "next/server";
import { resumoLinhasColaboradoresPortal } from "@/services/acesso-externo-agrovias.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const ids = url.searchParams.getAll("id").filter(Boolean);
    const csv = String(url.searchParams.get("ids") ?? "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    const resultado = await resumoLinhasColaboradoresPortal(ids.length > 0 ? ids : csv);
    if (!resultado.ok) {
      return NextResponse.json({ error: resultado.error }, { status: resultado.status });
    }
    return NextResponse.json({ itens: resultado.itens });
  } catch (err) {
    console.error("[api/portal-agrovias/colaboradores-resumo] GET", err);
    return NextResponse.json(
      { error: "Não foi possível carregar o resumo dos colaboradores." },
      { status: 500 }
    );
  }
}
