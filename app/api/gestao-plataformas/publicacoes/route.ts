import { NextResponse } from "next/server";
import { requireClientesStaffActor } from "@/services/colaborador-movimentacoes.server";
import {
  listarPublicacoesInternas,
} from "@/services/portal-agrovias-publicacoes.server";
import { resolverEscopoGestaoPlataformas } from "@/services/gestao-plataformas.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Publicações SST/ASO sob demanda — não entram no carregamento da Visão geral. */
export async function GET() {
  try {
    const staff = await requireClientesStaffActor();
    if (!staff.ok) {
      return NextResponse.json({ error: staff.error }, { status: staff.status });
    }
    const escopo = await resolverEscopoGestaoPlataformas();
    if (!escopo.ok) {
      return NextResponse.json({ error: escopo.error }, { status: escopo.status });
    }
    const publicacoes = await listarPublicacoesInternas(escopo.escopo.clienteId);
    return NextResponse.json({
      ok: true,
      publicacoesCarregadas: true,
      documentosSst: publicacoes.documentosSst,
      asosPublicados: publicacoes.asosPublicados,
    });
  } catch (err) {
    console.error("[api/gestao-plataformas/publicacoes] GET", err);
    return NextResponse.json(
      { error: "Não foi possível carregar as publicações." },
      { status: 500 }
    );
  }
}
