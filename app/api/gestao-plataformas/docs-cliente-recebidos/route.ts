import { NextResponse } from "next/server";
import {
  conferirDocsClienteRecebidoStaff,
  listarDocsClienteRecebidosStaff,
} from "@/services/gestao-docs-cliente-recebidos.server";
import type { AbaDocsClienteRecebidos } from "@/lib/gestao-docs-cliente-recebidos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function abaValida(valor: string | null): AbaDocsClienteRecebidos {
  return valor === "conferidos" ? "conferidos" : "nao_conferidos";
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const resultado = await listarDocsClienteRecebidosStaff({
      aba: abaValida(url.searchParams.get("aba")),
      busca: url.searchParams.get("busca"),
      pagina: Number(url.searchParams.get("pagina") ?? "1"),
      porPagina: Number(url.searchParams.get("porPagina") ?? "20"),
    });
    if (!resultado.ok) {
      return NextResponse.json({ error: resultado.error }, { status: resultado.status });
    }
    return NextResponse.json(resultado, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    console.error("[api/gestao-plataformas/docs-cliente-recebidos] GET", err);
    return NextResponse.json(
      { error: "Não foi possível carregar os documentos recebidos." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { id?: string; acao?: string };
    if (body.acao !== "conferir") {
      return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
    }
    const resultado = await conferirDocsClienteRecebidoStaff({
      id: String(body.id ?? ""),
    });
    if (!resultado.ok) {
      return NextResponse.json({ error: resultado.error }, { status: resultado.status });
    }
    return NextResponse.json(resultado, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    console.error("[api/gestao-plataformas/docs-cliente-recebidos] POST", err);
    return NextResponse.json(
      { error: "Não foi possível marcar como conferido." },
      { status: 500 }
    );
  }
}
