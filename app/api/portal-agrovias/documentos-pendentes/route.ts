import { NextResponse } from "next/server";
import { listarDocumentosPendentesPortal } from "@/services/acesso-externo-agrovias.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const resultado = await listarDocumentosPendentesPortal({
      busca: String(url.searchParams.get("busca") ?? ""),
      categorias: url.searchParams.getAll("categoria").filter(Boolean),
      obraIds: url.searchParams.getAll("obra").filter(Boolean),
      plataformaIds: url.searchParams.getAll("plataforma").filter(Boolean),
      incluirDemitidos: url.searchParams.get("demitidos") === "1",
      pagina: Number(url.searchParams.get("pagina") ?? "1"),
      porPagina: Number(url.searchParams.get("porPagina") ?? "20"),
    });
    if (!resultado.ok) {
      return NextResponse.json({ error: resultado.error }, { status: resultado.status });
    }
    return NextResponse.json(resultado);
  } catch (err) {
    console.error("[api/portal-agrovias/documentos-pendentes] GET", err);
    return NextResponse.json(
      { error: "Não foi possível carregar os documentos pendentes." },
      { status: 500 }
    );
  }
}
