import { NextResponse } from "next/server";
import {
  enviarDocumentoPortalAgrovias,
  removerDocumentoPortalAgrovias,
} from "@/services/acesso-externo-agrovias.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(request: Request) {
  try {
    const id = String(new URL(request.url).searchParams.get("id") ?? "");
    if (!id) return NextResponse.json({ error: "Arquivo inválido." }, { status: 400 });
    const resultado = await removerDocumentoPortalAgrovias(id);
    if (!resultado.ok) {
      return NextResponse.json({ error: resultado.error }, { status: resultado.status });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/portal-agrovias/documento] DELETE", err);
    return NextResponse.json({ error: "Não foi possível remover o arquivo." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const arquivo = form.get("arquivo");
    if (!(arquivo instanceof File)) {
      return NextResponse.json({ error: "Envie o arquivo do documento." }, { status: 400 });
    }
    const semAgendamento = String(form.get("semAgendamento") ?? "") === "1";
    const resultado = await enviarDocumentoPortalAgrovias({
      colaboradorId: String(form.get("colaboradorId") ?? ""),
      documentoId: String(form.get("documentoId") ?? ""),
      categoria: String(form.get("categoria") ?? ""),
      identificacao: String(form.get("identificacao") ?? ""),
      substituirId: String(form.get("substituirId") ?? ""),
      agendamentoId: semAgendamento ? null : String(form.get("agendamentoId") ?? ""),
      semAgendamento,
      arquivo: {
        nome: arquivo.name,
        tipo: arquivo.type,
        bytes: new Uint8Array(await arquivo.arrayBuffer()),
      },
    });
    if (!resultado.ok) {
      return NextResponse.json({ error: resultado.error }, { status: resultado.status });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/portal-agrovias/documento] POST", err);
    return NextResponse.json({ error: "Não foi possível enviar o documento." }, { status: 500 });
  }
}
