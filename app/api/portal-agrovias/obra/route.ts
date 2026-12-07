import { NextResponse } from "next/server";
import { obraPortalAgrovias } from "@/services/acesso-externo-agrovias.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get("id") ?? "";
    const resultado = await obraPortalAgrovias(id);
    if (!resultado.ok) {
      return NextResponse.json({ error: resultado.error }, { status: resultado.status });
    }
    return NextResponse.json(resultado);
  } catch (err) {
    console.error("[api/portal-agrovias/obra] GET", err);
    return NextResponse.json({ error: "Não foi possível carregar a obra." }, { status: 500 });
  }
}
