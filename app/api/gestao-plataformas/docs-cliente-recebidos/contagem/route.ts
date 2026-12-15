import { NextResponse } from "next/server";
import { contarDocsClientePendentesStaff } from "@/services/gestao-docs-cliente-recebidos.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const resultado = await contarDocsClientePendentesStaff();
    if (!resultado.ok) {
      return NextResponse.json(
        { error: resultado.error, total: null },
        {
          status: resultado.status,
          headers: { "Cache-Control": "private, no-store" },
        }
      );
    }
    return NextResponse.json(
      { total: resultado.total },
      {
        headers: { "Cache-Control": "private, max-age=15" },
      }
    );
  } catch (err) {
    console.error("[api/gestao-plataformas/docs-cliente-recebidos/contagem] GET", err);
    return NextResponse.json(
      { error: "Não foi possível carregar a contagem.", total: null },
      { status: 500, headers: { "Cache-Control": "private, no-store" } }
    );
  }
}
