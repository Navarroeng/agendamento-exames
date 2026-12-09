import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import {
  aptoParaEmitirCertificado,
  calcularProximoTreinamento,
  calcularVencimentoCertificado12Meses,
  mapTreinamentoNrRow,
  parseInstrutoresNr,
  pendenciasEmissaoCertificado,
  pendenciasRascunhoTreinamento,
  type SituacaoTreinamentoNr,
  type SnapshotCertificadoNr,
  type TipoTreinamentoNr,
  type TreinamentoNrRegistro,
} from "@/lib/gestao-plataforma-treinamentos";
import { gerarPdfCertificadoNr } from "@/lib/certificado-nr-pdf";
import { resolverEscopoGestaoPlataformas } from "@/services/gestao-plataformas.server";
import { listarColaboradoresPortal } from "@/services/portal-colaboradores.server";

const BUCKET = "gestao-plataformas-anexos";

function texto(valor: unknown): string {
  return String(valor ?? "").trim();
}

function dataOuNull(valor: unknown): string | null {
  const bruto = texto(valor);
  return /^\d{4}-\d{2}-\d{2}$/.test(bruto) ? bruto : null;
}

function tipoOuNull(valor: unknown): TipoTreinamentoNr | null {
  const bruto = texto(valor);
  return bruto === "inicial" || bruto === "periodico" || bruto === "eventual"
    ? bruto
    : null;
}

export async function listarTreinamentosGestao(colaboradorId?: string): Promise<
  | { ok: true; treinamentos: TreinamentoNrRegistro[] }
  | { ok: false; status: number; error: string }
> {
  const escopo = await resolverEscopoGestaoPlataformas();
  if (!escopo.ok) return escopo;
  const admin = createAdminClient();
  let consulta = admin
    .from("gestao_plataforma_treinamentos")
    .select("*")
    .eq("cliente_id", escopo.escopo.clienteId)
    .eq("vigente", true)
    .order("criado_em", { ascending: false });
  if (colaboradorId?.trim()) {
    consulta = consulta.eq("colaborador_id", colaboradorId.trim());
  }
  const { data, error } = await consulta;
  if (error) {
    if (/gestao_plataforma_treinamentos|does not exist|schema cache/i.test(error.message)) {
      return { ok: true, treinamentos: [] };
    }
    return { ok: false, status: 500, error: "Não foi possível carregar os treinamentos." };
  }
  return {
    ok: true,
    treinamentos: ((data ?? []) as Record<string, unknown>[]).map(mapTreinamentoNrRow),
  };
}

type EntradaTreinamento = {
  id?: string;
  colaboradorId: string;
  cursoId?: string | null;
  situacao: SituacaoTreinamentoNr;
  codigoNr?: string | null;
  nomeTreinamento: string;
  conteudoProgramatico?: string | null;
  dataInicio?: string | null;
  dataConclusao?: string | null;
  cargaHorariaMinutos?: number | null;
  localRealizacao?: string | null;
  tipoTreinamento?: TipoTreinamentoNr | null;
  modalidade?: string | null;
  instrutores?: { nome: string; qualificacao: string }[];
  responsavelTecnicoNome?: string | null;
  responsavelTecnicoQualificacao?: string | null;
  organizacaoMinistrante?: string | null;
  proximoTreinamentoEm?: string | null;
  confirmarConclusao?: boolean;
};

export async function salvarTreinamentoGestao(
  entrada: EntradaTreinamento
): Promise<
  | { ok: true; treinamento: TreinamentoNrRegistro; pendencias: string[] }
  | { ok: false; status: number; error: string }
> {
  const escopo = await resolverEscopoGestaoPlataformas();
  if (!escopo.ok) return escopo;
  const colaboradorId = entrada.colaboradorId.trim();
  if (!colaboradorId) {
    return { ok: false, status: 400, error: "Informe o colaborador." };
  }

  const { colaboradores } = await listarColaboradoresPortal(escopo.escopo.clienteId);
  if (!colaboradores.some((linha) => linha.id === colaboradorId)) {
    return {
      ok: false,
      status: 400,
      error: "Colaborador não encontrado no cadastro da AGROVIAS.",
    };
  }

  const admin = createAdminClient();
  let curso: Record<string, unknown> | null = null;
  if (entrada.cursoId) {
    const { data } = await admin
      .from("gestao_plataforma_cursos")
      .select("*")
      .eq("id", entrada.cursoId)
      .eq("cliente_id", escopo.escopo.clienteId)
      .maybeSingle();
    curso = (data as Record<string, unknown> | null) ?? null;
    if (!curso) {
      return { ok: false, status: 400, error: "Selecione um treinamento do catálogo." };
    }
  }

  const nomeTreinamento =
    texto(entrada.nomeTreinamento) ||
    texto(curso?.titulo_treinamento) ||
    texto(curso?.nome);
  const situacao: SituacaoTreinamentoNr = entrada.confirmarConclusao
    ? "concluido"
    : entrada.situacao === "anexo_externo"
      ? "anexo_externo"
      : entrada.situacao === "concluido"
        ? "concluido"
        : "rascunho";

  const periodicidade =
    curso?.periodicidade_meses == null ? null : Number(curso.periodicidade_meses) || null;
  const dataConclusao = dataOuNull(entrada.dataConclusao) ?? dataOuNull(entrada.dataInicio);
  const proximo =
    dataOuNull(entrada.proximoTreinamentoEm) ??
    calcularProximoTreinamento(dataConclusao, periodicidade);

  const payload = {
    cliente_id: escopo.escopo.clienteId,
    colaborador_id: colaboradorId,
    curso_id: entrada.cursoId || curso?.id || null,
    situacao,
    codigo_nr: texto(entrada.codigoNr) || texto(curso?.codigo) || null,
    nome_treinamento: nomeTreinamento,
    conteudo_programatico:
      texto(entrada.conteudoProgramatico) || texto(curso?.conteudo_programatico) || null,
    data_inicio: dataOuNull(entrada.dataInicio),
    data_conclusao: dataConclusao,
    carga_horaria_minutos:
      entrada.cargaHorariaMinutos ??
      (curso?.carga_horaria_minutos == null ? null : Number(curso.carga_horaria_minutos)),
    local_realizacao: texto(entrada.localRealizacao) || null,
    tipo_treinamento: entrada.tipoTreinamento || tipoOuNull(curso?.tipo_treinamento),
    modalidade: texto(entrada.modalidade) || texto(curso?.modalidade) || null,
    instrutores:
      entrada.instrutores && entrada.instrutores.length > 0
        ? entrada.instrutores
        : parseInstrutoresNr(curso?.instrutores),
    responsavel_tecnico_nome:
      texto(entrada.responsavelTecnicoNome) || texto(curso?.responsavel_tecnico_nome) || null,
    responsavel_tecnico_qualificacao:
      texto(entrada.responsavelTecnicoQualificacao) ||
      texto(curso?.responsavel_tecnico_qualificacao) ||
      null,
    organizacao_ministrante:
      texto(entrada.organizacaoMinistrante) ||
      texto(curso?.organizacao_ministrante) ||
      "NAVARRO ENGENHARIA",
    proximo_treinamento_em: proximo,
    atualizado_em: new Date().toISOString(),
    vigente: true,
  };

  if (situacao === "rascunho") {
    const faltas = pendenciasRascunhoTreinamento({
      cursoId: payload.curso_id ? String(payload.curso_id) : null,
      nomeTreinamento: payload.nome_treinamento,
      dataInicio: payload.data_inicio,
    });
    if (faltas.length > 0 && !entrada.id) {
      // permite rascunho mínimo, mas exige ao menos nome e início para criar
      if (!payload.nome_treinamento || payload.nome_treinamento.length < 2) {
        return { ok: false, status: 400, error: faltas[0] };
      }
    }
  }

  const { data, error } = entrada.id
    ? await admin
        .from("gestao_plataforma_treinamentos")
        .update(payload)
        .eq("id", entrada.id)
        .eq("cliente_id", escopo.escopo.clienteId)
        .select("*")
        .maybeSingle()
    : await admin
        .from("gestao_plataforma_treinamentos")
        .insert(payload)
        .select("*")
        .maybeSingle();

  if (error || !data) {
    if (/gestao_plataforma_treinamentos|does not exist|schema cache/i.test(error?.message ?? "")) {
      return {
        ok: false,
        status: 503,
        error:
          "A estrutura de treinamentos NR ainda não foi aplicada no banco. Execute a migration 177.",
      };
    }
    return {
      ok: false,
      status: 409,
      error: error?.message || "Não foi possível salvar o treinamento.",
    };
  }

  const treinamento = mapTreinamentoNrRow(data as Record<string, unknown>);
  return {
    ok: true,
    treinamento,
    pendencias: pendenciasEmissaoCertificado(treinamento),
  };
}

function numeroCertificado(clienteId: string): string {
  const agora = new Date();
  const y = agora.getFullYear();
  const m = String(agora.getMonth() + 1).padStart(2, "0");
  const d = String(agora.getDate()).padStart(2, "0");
  const sufixo = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `NR-${y}${m}${d}-${clienteId.slice(0, 4).toUpperCase()}-${sufixo}`;
}

export async function emitirCertificadoTreinamento(params: {
  id: string;
  forcarNovaVersao?: boolean;
}): Promise<
  | {
      ok: true;
      treinamento: TreinamentoNrRegistro;
      pdfBase64: string;
      numeroCertificado: string;
    }
  | { ok: false; status: number; error: string }
> {
  const escopo = await resolverEscopoGestaoPlataformas();
  if (!escopo.ok) return escopo;
  const admin = createAdminClient();
  const { data: atual, error } = await admin
    .from("gestao_plataforma_treinamentos")
    .select("*")
    .eq("id", params.id)
    .eq("cliente_id", escopo.escopo.clienteId)
    .maybeSingle();
  if (error || !atual) {
    return { ok: false, status: 404, error: "Treinamento não encontrado." };
  }
  const registro = mapTreinamentoNrRow(atual as Record<string, unknown>);
  if (!aptoParaEmitirCertificado(registro)) {
    const faltas = pendenciasEmissaoCertificado(registro);
    return {
      ok: false,
      status: 400,
      error: faltas[0] || "Preencha os dados necessários antes de emitir o certificado.",
    };
  }

  if (
    registro.arquivoGeradoPath &&
    registro.numeroCertificado &&
    !params.forcarNovaVersao
  ) {
    const { data: arquivo } = await admin.storage
      .from(BUCKET)
      .download(registro.arquivoGeradoPath);
    if (arquivo) {
      const bytes = new Uint8Array(await arquivo.arrayBuffer());
      return {
        ok: true,
        treinamento: registro,
        pdfBase64: Buffer.from(bytes).toString("base64"),
        numeroCertificado: registro.numeroCertificado,
      };
    }
  }

  const { colaboradores } = await listarColaboradoresPortal(escopo.escopo.clienteId);
  const pessoa = colaboradores.find((item) => item.id === registro.colaboradorId);
  if (!pessoa) {
    return {
      ok: false,
      status: 404,
      error: "Colaborador não encontrado no cadastro da AGROVIAS.",
    };
  }

  // Reabrir / baixar / regenerar o mesmo documento não renova datas nem número.
  const emitidoEm = registro.emitidoEm || new Date().toISOString();
  const vencimentoEm =
    registro.vencimentoEm ||
    calcularVencimentoCertificado12Meses(emitidoEm) ||
    null;
  if (!vencimentoEm) {
    return {
      ok: false,
      status: 500,
      error: "Não foi possível calcular o vencimento do certificado.",
    };
  }
  const numero = registro.numeroCertificado || numeroCertificado(escopo.escopo.clienteId);
  const snapshot: SnapshotCertificadoNr = {
    codigoNr: registro.codigoNr || "NR",
    nomeTreinamento: registro.nomeTreinamento,
    conteudoProgramatico: registro.conteudoProgramatico || "",
    dataInicio: registro.dataInicio || "",
    dataConclusao: registro.dataConclusao || registro.dataInicio || "",
    cargaHorariaMinutos: registro.cargaHorariaMinutos || 0,
    localRealizacao: registro.localRealizacao || "",
    tipoTreinamento: registro.tipoTreinamento || "inicial",
    modalidade: registro.modalidade || "",
    instrutores: registro.instrutores,
    responsavelTecnicoNome: registro.responsavelTecnicoNome || "",
    responsavelTecnicoQualificacao: registro.responsavelTecnicoQualificacao || "",
    organizacaoMinistrante: registro.organizacaoMinistrante || "",
    colaboradorNome: pessoa.nome,
    colaboradorCpf: pessoa.cpfMascarado || pessoa.cpfDigits || "",
    empresaNome: escopo.escopo.clienteNome,
    empresaDocumento: "",
    numeroCertificado: numero,
    emitidoEm,
    vencimentoEm,
    aviso:
      "Este certificado aguarda assinaturas e não autoriza, por si só, a execução de atividades.",
  };

  const pdf = await gerarPdfCertificadoNr(snapshot);
  const path =
    registro.arquivoGeradoPath ||
    `${escopo.escopo.clienteId}/treinamentos/${registro.id}/${numero}.pdf`;
  const upload = await admin.storage.from(BUCKET).upload(path, pdf, {
    contentType: "application/pdf",
    upsert: true,
  });
  if (upload.error) {
    return { ok: false, status: 500, error: "Não foi possível guardar o PDF do certificado." };
  }

  const agora = new Date().toISOString();
  const { data: salvo, error: salvarErro } = await admin
    .from("gestao_plataforma_treinamentos")
    .update({
      situacao: "aguardando_assinaturas",
      numero_certificado: numero,
      emitido_em: emitidoEm,
      vencimento_em: vencimentoEm,
      snapshot,
      arquivo_gerado_path: path,
      arquivo_gerado_nome: registro.arquivoGeradoNome || `${numero}.pdf`,
      arquivo_tipo: "application/pdf",
      arquivo_tamanho: pdf.byteLength,
      atualizado_em: agora,
    })
    .eq("id", registro.id)
    .eq("cliente_id", escopo.escopo.clienteId)
    .select("*")
    .maybeSingle();

  if (salvarErro || !salvo) {
    return { ok: false, status: 500, error: "PDF gerado, mas não foi possível atualizar o registro." };
  }

  return {
    ok: true,
    treinamento: mapTreinamentoNrRow(salvo as Record<string, unknown>),
    pdfBase64: Buffer.from(pdf).toString("base64"),
    numeroCertificado: numero,
  };
}

export async function anexarArquivoTreinamento(params: {
  id: string;
  tipo: "externo" | "assinado";
  arquivo: { nome: string; tipo: string; bytes: Uint8Array };
}): Promise<
  | { ok: true; treinamento: TreinamentoNrRegistro }
  | { ok: false; status: number; error: string }
> {
  const escopo = await resolverEscopoGestaoPlataformas();
  if (!escopo.ok) return escopo;
  const admin = createAdminClient();
  const { data: atual } = await admin
    .from("gestao_plataforma_treinamentos")
    .select("*")
    .eq("id", params.id)
    .eq("cliente_id", escopo.escopo.clienteId)
    .maybeSingle();
  if (!atual) return { ok: false, status: 404, error: "Treinamento não encontrado." };

  const path = `${escopo.escopo.clienteId}/treinamentos/${params.id}/${params.tipo}-${Date.now()}-${params.arquivo.nome}`;
  const upload = await admin.storage.from(BUCKET).upload(path, params.arquivo.bytes, {
    contentType: params.arquivo.tipo || "application/pdf",
    upsert: false,
  });
  if (upload.error) {
    return { ok: false, status: 500, error: "Não foi possível guardar o arquivo." };
  }

  const patch =
    params.tipo === "assinado"
      ? {
          situacao: "assinado",
          arquivo_assinado_path: path,
          arquivo_assinado_nome: params.arquivo.nome,
          arquivo_tipo: params.arquivo.tipo || "application/pdf",
          arquivo_tamanho: params.arquivo.bytes.byteLength,
          atualizado_em: new Date().toISOString(),
        }
      : {
          situacao: "anexo_externo",
          arquivo_externo_path: path,
          arquivo_externo_nome: params.arquivo.nome,
          arquivo_tipo: params.arquivo.tipo || "application/pdf",
          arquivo_tamanho: params.arquivo.bytes.byteLength,
          atualizado_em: new Date().toISOString(),
        };

  const { data, error } = await admin
    .from("gestao_plataforma_treinamentos")
    .update(patch)
    .eq("id", params.id)
    .eq("cliente_id", escopo.escopo.clienteId)
    .select("*")
    .maybeSingle();
  if (error || !data) {
    return { ok: false, status: 500, error: "Não foi possível vincular o arquivo." };
  }
  return { ok: true, treinamento: mapTreinamentoNrRow(data as Record<string, unknown>) };
}

export async function urlArquivoTreinamento(params: {
  id: string;
  kind: "gerado" | "assinado" | "externo";
  baixar?: boolean;
}): Promise<{ ok: true; url: string } | { ok: false; status: number; error: string }> {
  const escopo = await resolverEscopoGestaoPlataformas();
  if (!escopo.ok) return escopo;
  const admin = createAdminClient();
  const { data } = await admin
    .from("gestao_plataforma_treinamentos")
    .select("arquivo_gerado_path, arquivo_assinado_path, arquivo_externo_path, arquivo_gerado_nome, arquivo_assinado_nome, arquivo_externo_nome")
    .eq("id", params.id)
    .eq("cliente_id", escopo.escopo.clienteId)
    .maybeSingle();
  if (!data) return { ok: false, status: 404, error: "Arquivo não encontrado." };
  const path =
    params.kind === "gerado"
      ? data.arquivo_gerado_path
      : params.kind === "assinado"
        ? data.arquivo_assinado_path
        : data.arquivo_externo_path;
  const nome =
    params.kind === "gerado"
      ? data.arquivo_gerado_nome
      : params.kind === "assinado"
        ? data.arquivo_assinado_nome
        : data.arquivo_externo_nome;
  if (!path) return { ok: false, status: 404, error: "Arquivo não encontrado." };
  const { data: assinado, error } = await admin.storage
    .from(BUCKET)
    .createSignedUrl(String(path), 120, {
      download: params.baixar ? String(nome || "certificado.pdf") : undefined,
    });
  if (error || !assinado?.signedUrl) {
    return { ok: false, status: 500, error: "Não foi possível abrir o arquivo." };
  }
  return { ok: true, url: assinado.signedUrl };
}
