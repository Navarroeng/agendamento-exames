import "server-only";

import { randomUUID } from "node:crypto";
import { todayIsoSaoPaulo } from "@/lib/agendamento-datetime";
import { podeEnviarDocumentoRh } from "@/lib/acesso-externo-agrovias";
import {
  categoriaDocumentoRhValida,
  grupoDocumentoRh,
  nomeCategoriaDocumentoRh,
  tipoConteudoDocumentoRh,
  validarAnexoDocumentoRh,
  type CategoriaDocumentoRh,
  type OrigemDocumentoRh,
} from "@/lib/documentos-rh";
import {
  caminhoAnexoGestaoPermitido,
  examesProximosDoColaborador,
  examesRealizadosDoColaborador,
  validarAnexoGestao,
  type SituacaoDocumentoRh,
} from "@/lib/gestao-plataformas";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolverEscopoGestaoPlataformas } from "@/services/gestao-plataformas.server";
import {
  listarColaboradoresPortal,
  listarHistoricoExamesColaborador,
} from "@/services/portal-colaboradores.server";

const BUCKET = "gestao-plataformas-anexos";
type AdminGestao = ReturnType<typeof createAdminClient>;

type LinhaDocumentoRh = {
  id: string;
  colaborador_id: string;
  identificacao: string;
  categoria: string | null;
  arquivo_path: string | null;
  situacao: SituacaoDocumentoRh;
  vigente: boolean;
};

function nomeSeguro(nome: string): string {
  const base = nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(-80);
  return base || "arquivo";
}

type ExameFicha = {
  id: string;
  dataIso: string | null;
  dataLabel: string;
  tipoExame: string;
  situacao: string;
};

export async function listarExamesRealizadosGestao(colaboradorId: string): Promise<
  | { ok: true; realizados: ExameFicha[]; proximos: ExameFicha[] }
  | { ok: false; status: number; error: string }
> {
  const escopo = await resolverEscopoGestaoPlataformas();
  if (!escopo.ok) return escopo;
  const { colaboradores } = await listarColaboradoresPortal(escopo.escopo.clienteId);
  const linha = colaboradores.find((item) => item.id === colaboradorId.trim());
  if (!linha) {
    return { ok: false, status: 404, error: "Colaborador não encontrado no cadastro da AGROVIAS." };
  }
  const historico = await listarHistoricoExamesColaborador({
    clienteId: escopo.escopo.clienteId,
    cpf: linha.cpfDigits,
    agendamentoId: linha.historicoAgendamentoId,
  });
  const hoje = todayIsoSaoPaulo();
  return {
    ok: true,
    realizados: examesRealizadosDoColaborador({ exames: historico, hoje }),
    proximos: examesProximosDoColaborador({ exames: historico, hoje }),
  };
}

async function carregarDocumentoRh(
  admin: AdminGestao,
  clienteId: string,
  id: string
): Promise<LinhaDocumentoRh | null> {
  const { data } = await admin
    .from("gestao_plataforma_documentos_rh")
    .select("id, colaborador_id, identificacao, categoria, arquivo_path, situacao, vigente")
    .eq("id", id)
    .eq("cliente_id", clienteId)
    .maybeSingle();
  if (!data) return null;
  return {
    id: String(data.id),
    colaborador_id: String(data.colaborador_id),
    identificacao: String(data.identificacao ?? ""),
    categoria: data.categoria ? String(data.categoria) : null,
    arquivo_path: data.arquivo_path ? String(data.arquivo_path) : null,
    situacao: String(data.situacao || "recebido") as SituacaoDocumentoRh,
    vigente: data.vigente !== false,
  };
}

async function guardarArquivoRh(params: {
  admin: AdminGestao;
  clienteId: string;
  documentoId: string;
  arquivo: { nome: string; tipo: string; bytes: Uint8Array };
}): Promise<{ ok: true; path: string } | { ok: false; status: number; error: string }> {
  const path = `${params.clienteId}/rh/${params.documentoId}/${randomUUID()}-${nomeSeguro(params.arquivo.nome)}`;
  if (!caminhoAnexoGestaoPermitido({ path, clienteId: params.clienteId })) {
    return { ok: false, status: 400, error: "Caminho de arquivo inválido." };
  }
  const { error } = await params.admin.storage.from(BUCKET).upload(path, params.arquivo.bytes, {
    contentType: tipoConteudoDocumentoRh(params.arquivo.nome, params.arquivo.tipo),
    upsert: false,
  });
  if (error) return { ok: false, status: 500, error: "Não foi possível guardar o documento de RH." };
  return { ok: true, path };
}

async function removerArquivoRh(admin: AdminGestao, path: string): Promise<void> {
  await admin.storage.from(BUCKET).remove([path]);
}

async function desfazerDocumentoRh(admin: AdminGestao, clienteId: string, id: string, path: string): Promise<void> {
  await admin.from("gestao_plataforma_documento_rh_eventos").delete().eq("documento_id", id).eq("cliente_id", clienteId);
  await admin.from("gestao_plataforma_documentos_rh").delete().eq("id", id).eq("cliente_id", clienteId);
  await removerArquivoRh(admin, path);
}

export async function registrarDocumentoRhArquivo(params: {
  admin: AdminGestao;
  clienteId: string;
  colaboradorId: string;
  categoria: CategoriaDocumentoRh | null;
  identificacao: string | null;
  documentoId: string | null;
  substituirId: string | null;
  origem: OrigemDocumentoRh;
  responsavel: string;
  arquivo: { nome: string; tipo: string; bytes: Uint8Array };
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const erroArquivo = validarAnexoDocumentoRh({
    nome: params.arquivo.nome,
    tipo: params.arquivo.tipo,
    tamanho: params.arquivo.bytes.byteLength,
  });
  if (erroArquivo) return { ok: false, status: 400, error: erroArquivo };

  const colaboradorId = params.colaboradorId.trim();
  const agora = new Date().toISOString();
  const responsavel = params.responsavel.trim() || (params.origem === "agrovias" ? "AgroVias" : "Navarro");

  if (params.substituirId) {
    const atual = await carregarDocumentoRh(params.admin, params.clienteId, params.substituirId);
    if (!atual || atual.colaborador_id !== colaboradorId) {
      return { ok: false, status: 404, error: "Documento não encontrado." };
    }
    if (!atual.arquivo_path || !atual.vigente) {
      return { ok: false, status: 409, error: "Este arquivo não pode ser substituído." };
    }
    const grupoNovo = params.categoria ?? "outros";
    if (grupoDocumentoRh(atual) !== grupoNovo) {
      return { ok: false, status: 400, error: "A substituição precisa ser da mesma categoria." };
    }
    const identificacao = params.categoria
      ? nomeCategoriaDocumentoRh(params.categoria) ?? atual.identificacao
      : atual.identificacao.trim();
    if (identificacao.length < 2) {
      return { ok: false, status: 400, error: "Informe a identificação do documento de RH." };
    }
    const novoId = randomUUID();
    const guardado = await guardarArquivoRh({
      admin: params.admin,
      clienteId: params.clienteId,
      documentoId: novoId,
      arquivo: params.arquivo,
    });
    if (!guardado.ok) return guardado;
    const { error: insertErro } = await params.admin.from("gestao_plataforma_documentos_rh").insert({
      id: novoId,
      cliente_id: params.clienteId,
      colaborador_id: colaboradorId,
      identificacao,
      categoria: params.categoria,
      origem: params.origem,
      vigente: true,
      arquivo_path: guardado.path,
      arquivo_nome: params.arquivo.nome,
      arquivo_tipo: tipoConteudoDocumentoRh(params.arquivo.nome, params.arquivo.tipo),
      arquivo_tamanho: params.arquivo.bytes.byteLength,
      situacao: "recebido",
      enviado_em: agora,
      enviado_por: responsavel,
    });
    if (insertErro) {
      await removerArquivoRh(params.admin, guardado.path);
      return { ok: false, status: 409, error: "Não foi possível registrar o documento de RH." };
    }
    await params.admin.from("gestao_plataforma_documento_rh_eventos").insert({
      cliente_id: params.clienteId,
      documento_id: novoId,
      situacao: "recebido",
      responsavel,
    });
    const { data: retirado, error: retiraErro } = await params.admin
      .from("gestao_plataforma_documentos_rh")
      .update({ vigente: false, substituido_em: agora })
      .eq("id", atual.id)
      .eq("cliente_id", params.clienteId)
      .eq("colaborador_id", colaboradorId)
      .eq("vigente", true)
      .select("id");
    if (retiraErro || !retirado?.length) {
      await desfazerDocumentoRh(params.admin, params.clienteId, novoId, guardado.path);
      return {
        ok: false,
        status: 409,
        error: "Não foi possível substituir o arquivo. A versão anterior foi mantida.",
      };
    }
    return { ok: true };
  }

  if (params.documentoId) {
    const atual = await carregarDocumentoRh(params.admin, params.clienteId, params.documentoId);
    if (!atual || atual.colaborador_id !== colaboradorId) {
      return { ok: false, status: 404, error: "Documento não encontrado." };
    }
    if (atual.arquivo_path) {
      const grupo = grupoDocumentoRh(atual);
      return registrarDocumentoRhArquivo({
        ...params,
        documentoId: null,
        substituirId: atual.id,
        categoria: grupo === "outros" ? null : grupo,
        identificacao: atual.identificacao,
      });
    }
    if (!podeEnviarDocumentoRh(atual.situacao)) {
      return { ok: false, status: 409, error: "Este documento não está aguardando envio." };
    }
    const guardado = await guardarArquivoRh({
      admin: params.admin,
      clienteId: params.clienteId,
      documentoId: atual.id,
      arquivo: params.arquivo,
    });
    if (!guardado.ok) return guardado;
    const grupo = grupoDocumentoRh(atual);
    const categoria = grupo === "outros" ? null : grupo;
    const { error } = await params.admin
      .from("gestao_plataforma_documentos_rh")
      .update({
        identificacao: categoria ? nomeCategoriaDocumentoRh(categoria) : atual.identificacao,
        categoria,
        origem: params.origem,
        vigente: true,
        arquivo_path: guardado.path,
        arquivo_nome: params.arquivo.nome,
        arquivo_tipo: tipoConteudoDocumentoRh(params.arquivo.nome, params.arquivo.tipo),
        arquivo_tamanho: params.arquivo.bytes.byteLength,
        situacao: "recebido",
        observacao: null,
        enviado_em: agora,
        enviado_por: responsavel,
      })
      .eq("id", atual.id)
      .eq("cliente_id", params.clienteId)
      .eq("colaborador_id", colaboradorId);
    if (error) {
      await removerArquivoRh(params.admin, guardado.path);
      return { ok: false, status: 409, error: "Não foi possível registrar o envio." };
    }
    await params.admin.from("gestao_plataforma_documento_rh_eventos").insert({
      cliente_id: params.clienteId,
      documento_id: atual.id,
      situacao: "recebido",
      responsavel,
    });
    return { ok: true };
  }

  if (params.categoria) {
    const { data, error } = await params.admin
      .from("gestao_plataforma_documentos_rh")
      .select("id, identificacao, categoria, arquivo_path, situacao, vigente, incluido_em")
      .eq("cliente_id", params.clienteId)
      .eq("colaborador_id", colaboradorId)
      .in("situacao", ["aguardando_envio", "reenvio_solicitado"])
      .is("arquivo_path", null)
      .order("incluido_em", { ascending: true });
    if (error) return { ok: false, status: 409, error: "Não foi possível registrar o documento de RH." };
    const pendente = (data ?? []).find(
      (linha) =>
        grupoDocumentoRh({
          categoria: linha.categoria ? String(linha.categoria) : null,
          identificacao: String(linha.identificacao ?? ""),
        }) === params.categoria
    );
    if (pendente?.id) {
      return registrarDocumentoRhArquivo({
        ...params,
        documentoId: String(pendente.id),
        substituirId: null,
      });
    }
  }

  const identificacao = params.categoria
    ? nomeCategoriaDocumentoRh(params.categoria) ?? ""
    : String(params.identificacao ?? "").trim();
  if (identificacao.length < 2) {
    return { ok: false, status: 400, error: "Informe a identificação do documento de RH." };
  }
  const novoId = randomUUID();
  const guardado = await guardarArquivoRh({
    admin: params.admin,
    clienteId: params.clienteId,
    documentoId: novoId,
    arquivo: params.arquivo,
  });
  if (!guardado.ok) return guardado;
  const { error } = await params.admin.from("gestao_plataforma_documentos_rh").insert({
    id: novoId,
    cliente_id: params.clienteId,
    colaborador_id: colaboradorId,
    identificacao,
    categoria: params.categoria,
    origem: params.origem,
    vigente: true,
    arquivo_path: guardado.path,
    arquivo_nome: params.arquivo.nome,
    arquivo_tipo: tipoConteudoDocumentoRh(params.arquivo.nome, params.arquivo.tipo),
    arquivo_tamanho: params.arquivo.bytes.byteLength,
    situacao: "recebido",
    enviado_em: agora,
    enviado_por: responsavel,
  });
  if (error) {
    await removerArquivoRh(params.admin, guardado.path);
    return { ok: false, status: 409, error: "Não foi possível registrar o documento de RH." };
  }
  await params.admin.from("gestao_plataforma_documento_rh_eventos").insert({
    cliente_id: params.clienteId,
    documento_id: novoId,
    situacao: "recebido",
    responsavel,
  });
  return { ok: true };
}

export async function gravarAnexoGestao(params: {
  tipo: "certificado" | "rh";
  colaboradorId: string;
  cursoId?: string | null;
  realizadoEm?: string | null;
  validade?: string | null;
  identificacao?: string | null;
  categoria?: string | null;
  documentoId?: string | null;
  substituirId?: string | null;
  responsavel?: string | null;
  arquivo: { nome: string; tipo: string; bytes: Uint8Array };
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const escopo = await resolverEscopoGestaoPlataformas();
  if (!escopo.ok) return escopo;
  const clienteId = escopo.escopo.clienteId;
  const colaboradorId = params.colaboradorId.trim();
  const { colaboradores } = await listarColaboradoresPortal(clienteId);
  if (!colaboradores.some((linha) => linha.id === colaboradorId)) {
    return { ok: false, status: 400, error: "Colaborador não encontrado no cadastro da AGROVIAS." };
  }
  const admin = createAdminClient();
  const id = randomUUID();
  const pasta = params.tipo === "certificado" ? "certificados" : "rh";
  const path = `${clienteId}/${pasta}/${id}/${nomeSeguro(params.arquivo.nome)}`;
  if (!caminhoAnexoGestaoPermitido({ path, clienteId })) {
    return { ok: false, status: 400, error: "Caminho de arquivo inválido." };
  }

  if (params.tipo === "certificado") {
    const erroArquivo = validarAnexoGestao({
      nome: params.arquivo.nome,
      tipo: params.arquivo.tipo,
      tamanho: params.arquivo.bytes.byteLength,
    });
    if (erroArquivo) return { ok: false, status: 400, error: erroArquivo };
    const realizadoEm = String(params.realizadoEm ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(realizadoEm)) {
      return { ok: false, status: 400, error: "Informe a data de realização do curso." };
    }
    const cursoId = String(params.cursoId ?? "").trim();
    const { data: curso, error: cursoErro } = await admin
      .from("gestao_plataforma_cursos")
      .select("id")
      .eq("id", cursoId)
      .eq("cliente_id", clienteId)
      .maybeSingle();
    if (cursoErro || !curso) {
      return { ok: false, status: 400, error: "Selecione um curso do catálogo da AGROVIAS." };
    }
    const { error: uploadErro } = await admin.storage.from(BUCKET).upload(path, params.arquivo.bytes, {
      contentType: params.arquivo.tipo || "application/octet-stream",
      upsert: false,
    });
    if (uploadErro) {
      return { ok: false, status: 500, error: "Não foi possível guardar o certificado." };
    }
    const { error } = await admin.from("gestao_plataforma_certificados").insert({
      id,
      cliente_id: clienteId,
      colaborador_id: colaboradorId,
      curso_id: cursoId,
      realizado_em: realizadoEm,
      validade: params.validade ? String(params.validade).slice(0, 10) : null,
      arquivo_path: path,
      arquivo_nome: params.arquivo.nome,
      arquivo_tipo: params.arquivo.tipo || null,
      arquivo_tamanho: params.arquivo.bytes.byteLength,
    });
    if (error) {
      return { ok: false, status: 409, error: "Não foi possível registrar o certificado." };
    }
    return { ok: true };
  }

  const categoriaBruta = String(params.categoria ?? "").trim();
  const categoria = categoriaBruta && categoriaDocumentoRhValida(categoriaBruta) ? categoriaBruta : null;
  if (categoriaBruta && !categoria) {
    return { ok: false, status: 400, error: "Categoria de documento inválida." };
  }
  return registrarDocumentoRhArquivo({
    admin,
    clienteId,
    colaboradorId,
    categoria,
    identificacao: params.identificacao ?? null,
    documentoId: String(params.documentoId ?? "").trim() || null,
    substituirId: String(params.substituirId ?? "").trim() || null,
    origem: "navarro",
    responsavel: String(params.responsavel ?? "").trim() || "Navarro",
    arquivo: params.arquivo,
  });
}

export async function urlAnexoGestao(params: {
  tipo: "certificado" | "rh";
  id: string;
  baixar?: boolean;
}): Promise<{ ok: true; url: string } | { ok: false; status: number; error: string }> {
  const escopo = await resolverEscopoGestaoPlataformas();
  if (!escopo.ok) return escopo;
  const admin = createAdminClient();
  const tabela =
    params.tipo === "certificado"
      ? "gestao_plataforma_certificados"
      : "gestao_plataforma_documentos_rh";
  const { data, error } = await admin
    .from(tabela)
    .select("arquivo_path, arquivo_nome, cliente_id, colaborador_id")
    .eq("id", params.id)
    .eq("cliente_id", escopo.escopo.clienteId)
    .maybeSingle();
  if (error || !data?.arquivo_path) {
    return { ok: false, status: 404, error: "Arquivo não encontrado." };
  }
  if (params.tipo === "rh") {
    const { colaboradores } = await listarColaboradoresPortal(escopo.escopo.clienteId);
    if (!colaboradores.some((linha) => linha.id === String(data.colaborador_id ?? ""))) {
      return { ok: false, status: 404, error: "Colaborador não encontrado no cadastro da AGROVIAS." };
    }
  }
  const path = String(data.arquivo_path);
  if (!caminhoAnexoGestaoPermitido({ path, clienteId: escopo.escopo.clienteId })) {
    return { ok: false, status: 403, error: "Arquivo fora do vínculo da AGROVIAS." };
  }
  const nome = String(data.arquivo_nome ?? "").trim() || "documento";
  const { data: assinado, error: urlErro } = await admin.storage
    .from(BUCKET)
    .createSignedUrl(path, 120, params.baixar ? { download: nome } : undefined);
  if (urlErro || !assinado?.signedUrl) {
    return { ok: false, status: 500, error: "Não foi possível abrir o arquivo." };
  }
  return { ok: true, url: assinado.signedUrl };
}
