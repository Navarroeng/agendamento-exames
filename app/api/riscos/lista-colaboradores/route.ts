import { NextResponse } from "next/server";
import { auditoriaActorFromSessionPerfil } from "@/lib/auditoria";
import { createClient } from "@/lib/supabase/server";
import {
  confirmarListaColaboradores,
  reconciliarListaColaboradores,
  resumirListaColaboradores,
  salvarSelecaoColaboradorPesquisa,
} from "@/services/riscos-lista-colaboradores.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function actorDaSessao() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, status: 401, error: "Não autenticado." };

  const { data: perfil, error } = await supabase
    .from("perfis_usuarios")
    .select("perfil, ativo, nome, email")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) throw error;
  if (!perfil || perfil.ativo === false) {
    return { ok: false as const, status: 401, error: "Não autenticado." };
  }
  return {
    ok: true as const,
    actor: auditoriaActorFromSessionPerfil({ user, perfil }),
  };
}

function erroHttp(err: unknown) {
  const message =
    err instanceof Error
      ? err.message
      : "Não foi possível atualizar a lista de colaboradores.";
  const detalhes =
    err && typeof err === "object" && "detalhes" in err
      ? (err as { detalhes?: unknown }).detalhes
      : undefined;
  const status = message.includes("não encontrado")
    ? 404
    : message.includes("já foi iniciada") ||
        message.includes("pausado") ||
        message.includes("cancelado")
      ? 409
      : message.includes("Confirme") ||
          message.includes("Selecione") ||
          message.includes("Complete") ||
          message.includes("Não há colaboradores")
        ? 422
        : 500;
  return NextResponse.json(
    { ok: false, error: message, detalhes },
    { status }
  );
}

export async function GET(request: Request) {
  try {
    const sessao = await actorDaSessao();
    if (!sessao.ok) {
      return NextResponse.json({ error: sessao.error }, { status: sessao.status });
    }
    const url = new URL(request.url);
    const orcamentoId = url.searchParams.get("orcamentoId");
    const campanhaId = url.searchParams.get("campanhaId");
    const visao = url.searchParams.get("visao");
    if (visao === "resumo") {
      const resumo = await resumirListaColaboradores({ orcamentoId, campanhaId });
      return NextResponse.json({ ok: true, ...resumo });
    }
    const conferencia = await reconciliarListaColaboradores({
      orcamentoId,
      campanhaId,
    });
    return NextResponse.json({ ok: true, ...conferencia });
  } catch (err) {
    console.error("[riscos/lista-colaboradores GET]", err);
    return erroHttp(err);
  }
}

export async function POST(request: Request) {
  try {
    const sessao = await actorDaSessao();
    if (!sessao.ok) {
      return NextResponse.json({ error: sessao.error }, { status: sessao.status });
    }
    const body = (await request.json()) as {
      acao?: string;
      orcamentoId?: string | null;
      campanhaId?: string | null;
      colaboradorId?: string;
      selecionado?: boolean;
    };
    const alvo = {
      orcamentoId: body.orcamentoId,
      campanhaId: body.campanhaId,
    };
    if (body.acao === "selecionar") {
      const conferencia = await salvarSelecaoColaboradorPesquisa(
        {
          ...alvo,
          colaboradorId: String(body.colaboradorId ?? ""),
          selecionado: body.selecionado === true,
        },
        sessao.actor
      );
      return NextResponse.json({ ok: true, ...conferencia });
    }
    if (body.acao === "confirmar") {
      const conferencia = await confirmarListaColaboradores(alvo, sessao.actor);
      return NextResponse.json({ ok: true, ...conferencia });
    }
    const conferencia = await reconciliarListaColaboradores(alvo);
    return NextResponse.json({ ok: true, ...conferencia });
  } catch (err) {
    console.error("[riscos/lista-colaboradores POST]", err);
    return erroHttp(err);
  }
}
