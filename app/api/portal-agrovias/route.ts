import { NextResponse } from "next/server";
import {
  listarPortalAgrovias,
  type SecaoPortalAgroviasApi,
} from "@/services/acesso-externo-agrovias.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SECOES = new Set<SecaoPortalAgroviasApi>([
  "visao",
  "colaboradores",
  "documentos",
  "periodicos",
  "agendamentos",
  "plataformas",
  "obras",
]);

export async function GET(request: Request) {
  try {
    const secaoBruta = new URL(request.url).searchParams.get("secao") ?? "visao";
    const secao = SECOES.has(secaoBruta as SecaoPortalAgroviasApi)
      ? (secaoBruta as SecaoPortalAgroviasApi)
      : "visao";
    const resultado = await listarPortalAgrovias(secao);
    if (!resultado.ok) {
      return NextResponse.json({ error: resultado.error }, { status: resultado.status });
    }
    return NextResponse.json(resultado);
  } catch (err) {
    console.error("[api/portal-agrovias] GET", err);
    return NextResponse.json({ error: "Não foi possível abrir os colaboradores." }, { status: 500 });
  }
}
