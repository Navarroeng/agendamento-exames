import { NextResponse } from "next/server";
import { listarAsosLiberadosPortal } from "@/services/portal-asos-liberados.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const resultado = await listarAsosLiberadosPortal({
      busca: url.searchParams.get("busca") ?? "",
      periodo: url.searchParams.get("periodo") ?? "todas",
      pagina: Number(url.searchParams.get("pagina") ?? "1"),
      porPagina: Number(url.searchParams.get("porPagina") ?? "20"),
    });
    if (!resultado.ok) {
      return NextResponse.json({ error: resultado.error }, { status: resultado.status });
    }
    return NextResponse.json(resultado);
  } catch (err) {
    console.error("[api/portal-agrovias/asos-liberados] GET", err);
    return NextResponse.json(
      { error: "Não foi possível carregar os ASOs liberados." },
      { status: 500 }
    );
  }
}
