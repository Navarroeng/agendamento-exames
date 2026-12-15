import { NextResponse } from "next/server";
import { urlDocsClienteRecebidoStaff } from "@/services/gestao-docs-cliente-recebidos.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const id = String(url.searchParams.get("id") ?? "");
    const resultado = await urlDocsClienteRecebidoStaff({ id });
    if (!resultado.ok) {
      return NextResponse.json({ error: resultado.error }, { status: resultado.status });
    }
    return NextResponse.json(
      { url: resultado.url },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("[api/gestao-plataformas/docs-cliente-recebidos/url] GET", err);
    return NextResponse.json(
      { error: "Não foi possível abrir o arquivo." },
      { status: 500 }
    );
  }
}
