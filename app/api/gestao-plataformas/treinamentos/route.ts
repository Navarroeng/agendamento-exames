import { NextResponse } from "next/server";
import type { AuditoriaUsuarioContext } from "@/lib/auditoria";
import { requireClientesStaffActor } from "@/services/colaborador-movimentacoes.server";
import { carregarGestaoPlataformas } from "@/services/gestao-plataformas.server";
import {
  anexarArquivoTreinamento,
  emitirCertificadoTreinamento,
  listarTreinamentosGestao,
  removerTreinamentoGestao,
  salvarTreinamentoGestao,
  urlArquivoTreinamento,
} from "@/services/gestao-plataforma-treinamentos.server";
import {
  MENSAGEM_ERRO_TREINAMENTO_NR,
  type CodigoErroTreinamentoNr,
  type SituacaoTreinamentoNr,
} from "@/lib/gestao-plataforma-treinamentos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Resposta de erro com categoria (`codigo`) para a interface mostrar a mensagem correta. */
function erroJson(status: number, error: string, codigo?: CodigoErroTreinamentoNr) {
  return NextResponse.json({ error, ...(codigo ? { codigo } : {}) }, { status });
}

async function painelAtualizado(actor: AuditoriaUsuarioContext) {
  const painel = await carregarGestaoPlataformas({ actor });
  if (!painel.ok) return { ok: true as const };
  return { ok: true as const, ...painel.painel };
}

export async function GET(request: Request) {
  try {
    const staff = await requireClientesStaffActor();
    if (!staff.ok) {
      return NextResponse.json({ error: staff.error }, { status: staff.status });
    }
    const url = new URL(request.url);
    const id = url.searchParams.get("id") ?? "";
    const kind = url.searchParams.get("kind");
    if (id && (kind === "gerado" || kind === "assinado" || kind === "externo")) {
      const resultado = await urlArquivoTreinamento({
        id,
        kind,
        baixar: url.searchParams.get("baixar") === "1",
      });
      if (!resultado.ok) {
        return NextResponse.json({ error: resultado.error }, { status: resultado.status });
      }
      return NextResponse.json({ ok: true, url: resultado.url });
    }
    const lista = await listarTreinamentosGestao(url.searchParams.get("colaboradorId") ?? undefined);
    if (!lista.ok) {
      return NextResponse.json({ error: lista.error }, { status: lista.status });
    }
    return NextResponse.json({ ok: true, treinamentos: lista.treinamentos });
  } catch (err) {
    console.error("[api/gestao-plataformas/treinamentos] GET", err);
    return NextResponse.json({ error: "Não foi possível carregar os treinamentos." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  let acao = "";
  try {
    const staff = await requireClientesStaffActor();
    if (!staff.ok) {
      return NextResponse.json({ error: staff.error }, { status: staff.status });
    }
    const contentType = request.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const id = String(form.get("id") ?? "");
      const tipo = String(form.get("tipo") ?? "");
      const arquivo = form.get("arquivo");
      if (!id || (tipo !== "externo" && tipo !== "assinado") || !(arquivo instanceof File)) {
        return NextResponse.json({ error: "Envie o arquivo do treinamento." }, { status: 400 });
      }
      const bytes = new Uint8Array(await arquivo.arrayBuffer());
      const resultado = await anexarArquivoTreinamento({
        id,
        tipo,
        arquivo: { nome: arquivo.name, tipo: arquivo.type, bytes },
      });
      if (!resultado.ok) {
        return NextResponse.json({ error: resultado.error }, { status: resultado.status });
      }
      const painel = await painelAtualizado(staff.actor);
      return NextResponse.json({ ...painel, ok: true, treinamento: resultado.treinamento });
    }

    const body = (await request.json()) as Record<string, unknown>;
    acao = String(body.acao ?? "");
    if (body.acao === "emitir") {
      const resultado = await emitirCertificadoTreinamento({
        id: String(body.id ?? ""),
        forcarNovaVersao: Boolean(body.forcarNovaVersao),
      });
      if (!resultado.ok) {
        return erroJson(resultado.status, resultado.error, resultado.codigo);
      }
      const painel = await painelAtualizado(staff.actor);
      return NextResponse.json({
        ...painel,
        ok: true,
        treinamento: resultado.treinamento,
        pdfBase64: resultado.pdfBase64,
        numeroCertificado: resultado.numeroCertificado,
      });
    }

    if (body.acao === "remover") {
      const resultado = await removerTreinamentoGestao({
        id: String(body.id ?? ""),
        responsavel: staff.actor.usuarioNome || staff.actor.usuarioEmail || "Equipe Navarro",
      });
      if (!resultado.ok) {
        return NextResponse.json({ error: resultado.error }, { status: resultado.status });
      }
      const painel = await painelAtualizado(staff.actor);
      return NextResponse.json({
        ...painel,
        ok: true,
        treinamento: resultado.treinamento,
      });
    }

    const resultado = await salvarTreinamentoGestao({
      id: body.id ? String(body.id) : undefined,
      colaboradorId: String(body.colaboradorId ?? ""),
      cursoId: body.cursoId ? String(body.cursoId) : null,
      situacao: (String(body.situacao ?? "rascunho") as SituacaoTreinamentoNr) || "rascunho",
      codigoNr: body.codigoNr ? String(body.codigoNr) : null,
      nomeTreinamento: String(body.nomeTreinamento ?? ""),
      conteudoProgramatico: body.conteudoProgramatico ? String(body.conteudoProgramatico) : null,
      dataInicio: body.dataInicio ? String(body.dataInicio) : null,
      dataConclusao: body.dataConclusao ? String(body.dataConclusao) : null,
      cargaHorariaMinutos:
        body.cargaHorariaMinutos == null ? null : Number(body.cargaHorariaMinutos),
      localRealizacao: body.localRealizacao ? String(body.localRealizacao) : null,
      horarioInicio: body.horarioInicio ? String(body.horarioInicio) : null,
      horarioFim: body.horarioFim ? String(body.horarioFim) : null,
      tipoTreinamento:
        body.tipoTreinamento === "inicial" ||
        body.tipoTreinamento === "periodico" ||
        body.tipoTreinamento === "eventual"
          ? body.tipoTreinamento
          : null,
      modalidade: body.modalidade ? String(body.modalidade) : null,
      instrutores: Array.isArray(body.instrutores)
        ? body.instrutores.map((item) => ({
            nome: String((item as { nome?: string }).nome ?? ""),
            qualificacao: String((item as { qualificacao?: string }).qualificacao ?? ""),
          }))
        : [],
      responsavelTecnicoNome: body.responsavelTecnicoNome
        ? String(body.responsavelTecnicoNome)
        : null,
      responsavelTecnicoQualificacao: body.responsavelTecnicoQualificacao
        ? String(body.responsavelTecnicoQualificacao)
        : null,
      organizacaoMinistrante: body.organizacaoMinistrante
        ? String(body.organizacaoMinistrante)
        : null,
      proximoTreinamentoEm: body.proximoTreinamentoEm
        ? String(body.proximoTreinamentoEm)
        : null,
      confirmarConclusao: Boolean(body.confirmarConclusao),
      requestId: body.requestId ? String(body.requestId) : null,
    });
    if (!resultado.ok) {
      return erroJson(resultado.status, resultado.error, resultado.codigo);
    }
    const painel = await painelAtualizado(staff.actor);
    return NextResponse.json({
      ...painel,
      ok: true,
      treinamento: resultado.treinamento,
      pendencias: resultado.pendencias,
    });
  } catch (err) {
    // Erro inesperado: detalhes só no log do servidor (sem dados pessoais).
    const codigo: CodigoErroTreinamentoNr = acao === "emitir" ? "PDF" : "REGISTRO";
    console.error("[api/gestao-plataformas/treinamentos] POST", {
      acao: acao || "salvar",
      codigo,
      detalhe: err instanceof Error ? `${err.name}: ${err.message}`.slice(0, 300) : "erro desconhecido",
    });
    return erroJson(500, MENSAGEM_ERRO_TREINAMENTO_NR[codigo], codigo);
  }
}
