import { NextResponse } from "next/server";
import { contentDispositionCertificado } from "@/lib/certificado-nome-arquivo";
import { reaisTextoParaCentavos } from "@/lib/treinamento-financeiro";
import { requireClientesStaffActor } from "@/services/colaborador-movimentacoes.server";
import {
  anexarCertificadoDeQualquerEmpresa,
  baixarCertificadoDeQualquerEmpresa,
  emitirCertificadoDeQualquerEmpresa,
  listarColaboradoresDaEmpresa,
  listarOpcoesTreinamento,
  listarPaginaTreinamentos,
  registrarTreinamentoEmpresa,
  removerTreinamentoDeQualquerEmpresa,
  revisarTreinamentoAntigo,
} from "@/services/treinamentos.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const staff = await requireClientesStaffActor();
  if (!staff.ok) return NextResponse.json({ error: staff.error }, { status: staff.status });
  const url = new URL(request.url);

  const downloadId = url.searchParams.get("download") ?? "";
  const kind = url.searchParams.get("kind");
  if (downloadId && (kind === "gerado" || kind === "assinado" || kind === "externo")) {
    const arquivo = await baixarCertificadoDeQualquerEmpresa(downloadId, kind);
    if (!arquivo.ok) return NextResponse.json({ error: arquivo.error }, { status: arquivo.status });
    return new NextResponse(Buffer.from(arquivo.bytes), {
      status: 200,
      headers: {
        "Content-Type": arquivo.contentType || "application/pdf",
        "Content-Disposition": contentDispositionCertificado(arquivo.nomeArquivo, "inline"),
        "Cache-Control": "private, no-store",
      },
    });
  }

  if (url.searchParams.get("opcoes") === "1") {
    const opcoes = await listarOpcoesTreinamento();
    if (!opcoes.ok) return NextResponse.json({ error: opcoes.error }, { status: opcoes.status });
    return NextResponse.json({
      ok: true,
      empresas: opcoes.empresas,
      cursos: opcoes.cursos,
      podeAjustarValor: staff.perfil === "admin",
      podeRevisar: staff.perfil === "admin",
    });
  }

  const empresaColaboradores = url.searchParams.get("colaboradores") ?? "";
  if (empresaColaboradores) {
    const colaboradores = await listarColaboradoresDaEmpresa(empresaColaboradores);
    return NextResponse.json({ ok: true, colaboradores });
  }

  const pagina = Number(url.searchParams.get("pagina") ?? "1");
  const lista = await listarPaginaTreinamentos({
    empresaId: url.searchParams.get("empresa") ?? "",
    colaborador: url.searchParams.get("colaborador") ?? "",
    nr: url.searchParams.get("nr") ?? "",
    inicio: url.searchParams.get("inicio") ?? "",
    fim: url.searchParams.get("fim") ?? "",
    situacao: url.searchParams.get("situacao") ?? "",
    pagina: Number.isFinite(pagina) ? pagina : 1,
  });
  if (!lista.ok) return NextResponse.json({ error: lista.error }, { status: lista.status });
  return NextResponse.json(lista);
}

export async function POST(request: Request) {
  const staff = await requireClientesStaffActor();
  if (!staff.ok) return NextResponse.json({ error: staff.error }, { status: staff.status });
  const contentType = request.headers.get("content-type") || "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const id = String(form.get("id") ?? "");
    const tipo = String(form.get("tipo") ?? "");
    const arquivo = form.get("arquivo");
    if (!id || tipo !== "assinado" || !(arquivo instanceof File)) {
      return NextResponse.json({ error: "Envie o certificado assinado." }, { status: 400 });
    }
    const resultado = await anexarCertificadoDeQualquerEmpresa({
      id,
      tipo: "assinado",
      arquivo: {
        nome: arquivo.name,
        tipo: arquivo.type,
        bytes: new Uint8Array(await arquivo.arrayBuffer()),
      },
    });
    if (!resultado.ok) return NextResponse.json({ error: resultado.error }, { status: resultado.status });
    return NextResponse.json({ ok: true });
  }

  const body = (await request.json()) as Record<string, unknown>;
  const acao = String(body.acao ?? "registrar");

  if (acao === "revisar") {
    const resultado = await revisarTreinamentoAntigo({
      actor: staff.actor,
      perfil: staff.perfil,
      id: String(body.id ?? ""),
      acao:
        body.decisao === "sem_cobranca" || body.decisao === "ja_cobrado" || body.decisao === "liberar"
          ? body.decisao
          : "liberar",
      valorCentavos:
        body.valor == null ? null : reaisTextoParaCentavos(String(body.valor)),
      motivo: body.motivo ? String(body.motivo) : null,
    });
    if (!resultado.ok) return NextResponse.json({ error: resultado.error }, { status: resultado.status });
    return NextResponse.json({ ok: true });
  }

  if (acao === "emitir") {
    const resultado = await emitirCertificadoDeQualquerEmpresa(
      String(body.id ?? ""),
      Boolean(body.forcarNovaVersao)
    );
    if (!resultado.ok) return NextResponse.json({ error: resultado.error }, { status: resultado.status });
    return NextResponse.json({
      ok: true,
      pdfBase64: resultado.pdfBase64,
      nomeArquivo: resultado.nomeArquivo,
      numeroCertificado: resultado.numeroCertificado,
    });
  }

  if (acao === "remover") {
    const resultado = await removerTreinamentoDeQualquerEmpresa(
      String(body.id ?? ""),
      staff.actor.usuarioNome
    );
    if (!resultado.ok) return NextResponse.json({ error: resultado.error }, { status: resultado.status });
    return NextResponse.json({ ok: true });
  }

  const valor =
    body.valorCobradoCentavos == null
      ? null
      : typeof body.valorCobradoCentavos === "number"
        ? Math.round(body.valorCobradoCentavos)
        : reaisTextoParaCentavos(String(body.valorCobradoCentavos));
  const resultado = await registrarTreinamentoEmpresa({
    actor: staff.actor,
    perfil: staff.perfil,
    clienteId: String(body.clienteId ?? ""),
    colaboradorId: String(body.colaboradorId ?? ""),
    colaboradorNome: String(body.colaboradorNome ?? ""),
    cursoId: String(body.cursoId ?? ""),
    dataRealizacao: String(body.dataRealizacao ?? ""),
    semCobranca: body.semCobranca === true,
    motivoSemCobranca: body.motivoSemCobranca ? String(body.motivoSemCobranca) : null,
    valorCobradoCentavos: valor,
    observacao: body.observacao ? String(body.observacao) : null,
    requestId: body.requestId ? String(body.requestId) : null,
    conteudoProgramatico: body.conteudoProgramatico ? String(body.conteudoProgramatico) : null,
    tipoTreinamento:
      body.tipoTreinamento === "inicial" ||
      body.tipoTreinamento === "periodico" ||
      body.tipoTreinamento === "eventual"
        ? body.tipoTreinamento
        : null,
    modalidade: body.modalidade ? String(body.modalidade) : null,
    cargaHorariaMinutos:
      body.cargaHorariaMinutos == null ? null : Number(body.cargaHorariaMinutos),
    localRealizacao: body.localRealizacao ? String(body.localRealizacao) : null,
  });
  if (!resultado.ok) return NextResponse.json({ error: resultado.error }, { status: resultado.status });
  return NextResponse.json({ ok: true, id: resultado.treinamento.id });
}
