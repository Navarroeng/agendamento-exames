import { NextResponse } from "next/server";
import {
  fichaPortalAgrovias,
  type AbaFichaPortalApi,
} from "@/services/acesso-externo-agrovias.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ABAS = new Set<AbaFichaPortalApi>([
  "obras",
  "agendamentos",
  "asos",
  "esocial",
  "cursos",
  "rh",
]);

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const colaboradorId = url.searchParams.get("colaboradorId") ?? "";
    const abaBruta = url.searchParams.get("aba") ?? "obras";
    const aba = ABAS.has(abaBruta as AbaFichaPortalApi) ? (abaBruta as AbaFichaPortalApi) : "obras";
    const resultado = await fichaPortalAgrovias(colaboradorId, aba);
    if (!resultado.ok) {
      return NextResponse.json({ error: resultado.error }, { status: resultado.status });
    }
    return NextResponse.json(resultado);
  } catch (err) {
    console.error("[api/portal-agrovias/ficha] GET", err);
    return NextResponse.json({ error: "Não foi possível abrir a ficha." }, { status: 500 });
  }
}
