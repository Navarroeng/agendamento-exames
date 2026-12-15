import "server-only";

import { randomUUID } from "node:crypto";
import { todayIsoSaoPaulo } from "@/lib/agendamento-datetime";
import { podeEnviarDocumentoRh } from "@/lib/acesso-externo-agrovias";
import {
  resolverVinculoEnvioAsoAssinado,
  tipoOcupacionalAso,
} from "@/lib/aso-assinado-ficha";
import {
  categoriaDocumentoRhAceita,
  categoriaDocumentoRhValida,
  avaliarAcessoRemocaoRh,
  erroArquivoVigenteRh,
  grupoDocumentoRh,
  nomeCategoriaDocumentoRh,
  tipoConteudoDocumentoRh,
  validarAnexoDocumentoRh,
  type CategoriaDocumentoRh,
  type OrigemDocumentoRh,
} from "@/lib/documentos-rh";
import { arquivoRhLiberado } from "@/lib/acesso-externo-agrovias";
import { isAgendamentoCancelado } from "@/lib/contrato-agendamentos";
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
import { complementosFichaPortal } from "@/services/portal-agrovias-publicacoes.server";
import {
  invalidarRecebimentoDocumentoCliente,
  registrarRecebimentoDocumentoCliente,
} from "@/services/gestao-docs-cliente-recebidos.server";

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
  agendamento_id: string | null;
  substituido_em: string | null;
  removido_em: string | null;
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
  | {
      ok: true;
      realizados: ExameFicha[];
      proximos: ExameFicha[];
      atendimentos: { proximos: unknown[]; historico: unknown[] };
      esocial: { id: string; tipoEvento: string; dataTransmissao: string; recibo: string }[];
    }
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
  const proximos = examesProximosDoColaborador({ exames: historico, hoje });
  const realizados = examesRealizadosDoColaborador({ exames: historico, hoje });

  const admin = createAdminClient();
  const { data: agendamentosDetalhe } = await admin
    .from("agendamentos")
    .select(
      "id, colaborador, colaborador_cpf, aso, status, data_agendamento, horario, clinica_id, clinica_nome, envio_esocial, data_envio_esocial, esocial_recibo, esocial_envio_cancelado, agendamento_exames(id, tipo_exame)"
    )
    .eq("cliente_id", escopo.escopo.clienteId)
    .order("data_agendamento", { ascending: false })
    .limit(200);

  const complementos = await complementosFichaPortal({
    clienteId: escopo.escopo.clienteId,
    clienteNome: escopo.escopo.clienteNome,
    cpf: linha.cpfDigits,
    nome: linha.nome,
    hoje,
    agendamentoId: linha.historicoAgendamentoId,
    agendamentosVisiveis: [...proximos, ...realizados].map((item) => ({
      id: item.id,
      tipoExame: item.tipoExame,
      dataLabel: item.dataLabel,
      horarioLabel: "",
      situacao: item.situacao,
    })),
    agendamentosDetalhe: (agendamentosDetalhe ?? []) as {
      id?: string | null;
      colaborador?: string | null;
      colaborador_cpf?: string | null;
      aso?: string | null;
      status?: string | null;
      data_agendamento?: string | null;
      horario?: string | null;
      clinica_id?: string | null;
      clinica_nome?: string | null;
      envio_esocial?: boolean | string | null;
      data_envio_esocial?: string | null;
      esocial_recibo?: string | null;
      esocial_envio_cancelado?: boolean | null;
      agendamento_exames?: { id?: string | null; tipo_exame?: string | null }[] | null;
    }[],
    abas: ["agendamentos", "esocial"],
  });

  return {
    ok: true,
    realizados,
    proximos,
    atendimentos: complementos.atendimentos,
    esocial: complementos.esocial.map((item) => ({
      id: item.id,
      tipoEvento: item.tipoEvento,
      dataTransmissao: item.dataTransmissao,
      recibo: item.recibo,
    })),
  };
}

async function carregarDocumentoRh(
  admin: AdminGestao,
  clienteId: string,
  id: string
): Promise<LinhaDocumentoRh | null> {
  const completo = await admin
    .from("gestao_plataforma_documentos_rh")
    .select(
      "id, colaborador_id, identificacao, categoria, arquivo_path, situacao, vigente, agendamento_id, substituido_em, removido_em"
    )
    .eq("id", id)
    .eq("cliente_id", clienteId)
    .maybeSingle();
  const data =
    completo.error &&
    (completo.error.code === "42703" || /agendamento_id|schema cache/i.test(completo.error.message ?? ""))
      ? (
          await admin
            .from("gestao_plataforma_documentos_rh")
            .select("id, colaborador_id, identificacao, categoria, arquivo_path, situacao, vigente, substituido_em, removido_em")
            .eq("id", id)
            .eq("cliente_id", clienteId)
            .maybeSingle()
        ).data
      : completo.data;
  if (!data) return null;
  const row = data as Record<string, unknown>;
  return {
    id: String(row.id),
    colaborador_id: String(row.colaborador_id),
    identificacao: String(row.identificacao ?? ""),
    categoria: row.categoria ? String(row.categoria) : null,
    arquivo_path: row.arquivo_path ? String(row.arquivo_path) : null,
    situacao: String(row.situacao || "recebido") as SituacaoDocumentoRh,
    vigente: row.vigente !== false,
    agendamento_id: row.agendamento_id ? String(row.agendamento_id) : null,
    substituido_em: row.substituido_em ? String(row.substituido_em) : null,
    removido_em: row.removido_em ? String(row.removido_em) : null,
  };
}

function asoAssinadoAtivoLinha(doc: LinhaDocumentoRh): boolean {
  return (
    grupoDocumentoRh(doc) === "aso_assinado" &&
    Boolean(doc.arquivo_path) &&
    !doc.removido_em &&
    !doc.substituido_em
  );
}

async function validarAgendamentoAsoAssinado(params: {
  admin: AdminGestao;
  clienteId: string;
  colaboradorId: string;
  agendamentoId: string;
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const { colaboradores } = await listarColaboradoresPortal(params.clienteId);
  const colaborador = colaboradores.find((item) => item.id === params.colaboradorId);
  if (!colaborador) {
    return { ok: false, status: 404, error: "Colaborador não encontrado no cadastro da AGROVIAS." };
  }
  const { data, error } = await params.admin
    .from("agendamentos")
    .select("id, status, aso, data_agendamento, colaborador_cpf")
    .eq("id", params.agendamentoId)
    .eq("cliente_id", params.clienteId)
    .maybeSingle();
  if (error || !data) {
    return { ok: false, status: 400, error: "Agendamento inválido para o ASO assinado." };
  }
  if (isAgendamentoCancelado(data.status)) {
    return { ok: false, status: 400, error: "Agendamento cancelado não gera ASO assinado." };
  }
  const status = String(data.status ?? "").trim().toLowerCase();
  if (status !== "agendado" && status !== "aso_retido") {
    return { ok: false, status: 400, error: "Agendamento inválido para o ASO assinado." };
  }
  if (!tipoOcupacionalAso(String(data.aso ?? ""))) {
    return { ok: false, status: 400, error: "O atendimento precisa ser ocupacional." };
  }
  const cpfAg = String(data.colaborador_cpf ?? "").replace(/\D/g, "");
  const cpfColab = colaborador.cpfDigits.replace(/\D/g, "");
  if (cpfColab && cpfAg && cpfColab !== cpfAg) {
    return { ok: false, status: 400, error: "O agendamento não pertence a este colaborador." };
  }
  if (!cpfColab && colaborador.historicoAgendamentoId !== params.agendamentoId) {
    return { ok: false, status: 400, error: "O agendamento não pertence a este colaborador." };
  }
  return { ok: true };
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

async function vigentesDaCategoria(
  admin: AdminGestao,
  clienteId: string,
  colaboradorId: string,
  categoria: string
): Promise<{ ok: true; vigentes: { id: string; nome: string }[] } | { ok: false; status: number; error: string }> {
  const { data, error } = await admin
    .from("gestao_plataforma_documentos_rh")
    .select("id, identificacao, categoria, arquivo_path, arquivo_nome, vigente")
    .eq("cliente_id", clienteId)
    .eq("colaborador_id", colaboradorId);
  if (error) return { ok: false, status: 409, error: "Não foi possível registrar o documento de RH." };
  const vigentes = (data ?? [])
    .filter(
      (linha) =>
        linha.vigente !== false &&
        Boolean(linha.arquivo_path) &&
        grupoDocumentoRh({
          categoria: linha.categoria ? String(linha.categoria) : null,
          identificacao: String(linha.identificacao ?? ""),
        }) === categoria
    )
    .map((linha) => ({
      id: String(linha.id),
      nome: String(linha.arquivo_nome ?? "").trim() || String(linha.identificacao ?? "").trim(),
    }));
  return { ok: true, vigentes };
}

function funcaoRhAusente(erro: { code?: string; message?: string } | null): boolean {
  if (!erro) return false;
  if (erro.code === "PGRST202") return true;
  const mensagem = erro.message ?? "";
  return mensagem.includes("publicar_documento_rh_vigente") && /schema cache|Could not find|does not exist/i.test(mensagem);
}

async function publicarCategoriaSemFuncao(params: {
  admin: AdminGestao;
  clienteId: string;
  colaboradorId: string;
  categoria: string;
  identificacao: string;
  origem: OrigemDocumentoRh;
  responsavel: string;
  agora: string;
  novoId: string;
  substituirId: string | null;
  documentoId: string | null;
  agendamentoId: string | null;
  path: string;
  nome: string;
  tipo: string;
  tamanho: number;
}): Promise<
  | { ok: true; documentoId: string; arquivoPath: string; substituidoId: string | null }
  | { ok: false; status: number; error: string }
> {
  const falha = async (erro: { code?: string; message?: string } | null, fallback: string) => {
    await removerArquivoRh(params.admin, params.path);
    return { ok: false as const, status: 409, error: mensagemErroRh(erro, fallback) };
  };
  const payloadAgendamento =
    params.categoria === "aso_assinado" ? { agendamento_id: params.agendamentoId } : {};
  if (params.substituirId) {
    const { data: retirado, error: retiraErro } = await params.admin
      .from("gestao_plataforma_documentos_rh")
      .update({ vigente: false, substituido_em: params.agora })
      .eq("id", params.substituirId)
      .eq("cliente_id", params.clienteId)
      .eq("colaborador_id", params.colaboradorId)
      .is("substituido_em", null)
      .select("id");
    if (retiraErro || !retirado?.length) {
      await removerArquivoRh(params.admin, params.path);
      return {
        ok: false,
        status: 409,
        error: "Não foi possível substituir o arquivo. A versão anterior foi mantida.",
      };
    }
    const { error } = await params.admin.from("gestao_plataforma_documentos_rh").insert({
      id: params.novoId,
      cliente_id: params.clienteId,
      colaborador_id: params.colaboradorId,
      identificacao: params.identificacao,
      categoria: params.categoria,
      origem: params.origem,
      vigente: true,
      ...payloadAgendamento,
      arquivo_path: params.path,
      arquivo_nome: params.nome,
      arquivo_tipo: params.tipo,
      arquivo_tamanho: params.tamanho,
      situacao: "recebido",
      enviado_em: params.agora,
      enviado_por: params.responsavel,
    });
    if (error) {
      await params.admin
        .from("gestao_plataforma_documentos_rh")
        .update({ vigente: true, substituido_em: null })
        .eq("id", params.substituirId)
        .eq("cliente_id", params.clienteId)
        .eq("vigente", false);
      return falha(error, "Não foi possível substituir o arquivo. A versão anterior foi mantida.");
    }
  } else if (params.documentoId) {
    const { data, error } = await params.admin
      .from("gestao_plataforma_documentos_rh")
      .update({
        identificacao: params.identificacao,
        categoria: params.categoria,
        origem: params.origem,
        vigente: true,
        ...payloadAgendamento,
        arquivo_path: params.path,
        arquivo_nome: params.nome,
        arquivo_tipo: params.tipo,
        arquivo_tamanho: params.tamanho,
        situacao: "recebido",
        observacao: null,
        enviado_em: params.agora,
        enviado_por: params.responsavel,
      })
      .eq("id", params.documentoId)
      .eq("cliente_id", params.clienteId)
      .eq("colaborador_id", params.colaboradorId)
      .is("arquivo_path", null)
      .select("id");
    if (error || !data?.length) return falha(error, "Não foi possível registrar o envio.");
  } else {
    const { error } = await params.admin.from("gestao_plataforma_documentos_rh").insert({
      id: params.novoId,
      cliente_id: params.clienteId,
      colaborador_id: params.colaboradorId,
      identificacao: params.identificacao,
      categoria: params.categoria,
      origem: params.origem,
      vigente: true,
      ...payloadAgendamento,
      arquivo_path: params.path,
      arquivo_nome: params.nome,
      arquivo_tipo: params.tipo,
      arquivo_tamanho: params.tamanho,
      situacao: "recebido",
      enviado_em: params.agora,
      enviado_por: params.responsavel,
    });
    if (error) return falha(error, "Não foi possível registrar o documento de RH.");
  }
  const documentoId = params.documentoId ?? params.novoId;
  await params.admin.from("gestao_plataforma_documento_rh_eventos").insert({
    cliente_id: params.clienteId,
    documento_id: documentoId,
    situacao: "recebido",
    responsavel: params.responsavel,
  });
  return {
    ok: true,
    documentoId,
    arquivoPath: params.path,
    substituidoId: params.substituirId,
  };
}

function mensagemErroRh(erro: { code?: string; message?: string } | null, fallback: string): string {
  const mensagem = erro?.message?.trim() ?? "";
  if (mensagem.includes("Esta categoria já tem um arquivo vigente.")) {
    return "Esta categoria já tem um arquivo vigente.";
  }
  if (mensagem.includes("Este arquivo não pode ser substituído.")) {
    return "Este arquivo não pode ser substituído.";
  }
  if (mensagem.includes("Este documento não está aguardando envio.")) {
    return "Este documento não está aguardando envio.";
  }
  if (erro?.code === "23505") return "Esta categoria já tem um arquivo vigente.";
  return fallback;
}

export async function registrarDocumentoRhArquivo(params: {
  admin: AdminGestao;
  clienteId: string;
  colaboradorId: string;
  categoria: string | null;
  identificacao: string | null;
  documentoId: string | null;
  substituirId: string | null;
  agendamentoId?: string | null;
  semAgendamento?: boolean;
  origem: OrigemDocumentoRh;
  responsavel: string;
  responsavelUserId?: string | null;
  arquivo: { nome: string; tipo: string; bytes: Uint8Array };
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const erroArquivo = validarAnexoDocumentoRh({
    nome: params.arquivo.nome,
    tipo: params.arquivo.tipo,
    tamanho: params.arquivo.bytes.byteLength,
  });
  if (erroArquivo) return { ok: false, status: 400, error: erroArquivo };
  if (params.categoria && !categoriaDocumentoRhAceita(params.categoria)) {
    return { ok: false, status: 400, error: "Categoria de documento inválida." };
  }

  const colaboradorId = params.colaboradorId.trim();
  const agora = new Date().toISOString();
  const responsavel = params.responsavel.trim() || (params.origem === "agrovias" ? "AgroVias" : "Navarro");

  async function okComRecebimento(meta: {
    documentoId: string;
    arquivoPath: string;
    substituidoId?: string | null;
    identificacao: string;
    categoria: string | null;
  }): Promise<{ ok: true }> {
    if (params.origem === "agrovias") {
      try {
        await registrarRecebimentoDocumentoCliente({
          admin: params.admin,
          clienteId: params.clienteId,
          colaboradorId,
          documentoId: meta.documentoId,
          substituidoId: meta.substituidoId ?? null,
          identificacao: meta.identificacao,
          categoria: meta.categoria,
          arquivoPath: meta.arquivoPath,
          arquivoVersao: meta.documentoId,
          recebidoEm: agora,
          enviadoPorUserId: params.responsavelUserId ?? null,
          enviadoPorNome: responsavel,
        });
      } catch (erro) {
        console.error("[docs-cliente-recebidos] pós-upload", erro);
      }
    }
    return { ok: true };
  }

  async function resolverAgendamentoCategoria(
    categoria: string,
    substituirId: string | null
  ): Promise<{ ok: true; agendamentoId: string | null } | { ok: false; status: number; error: string }> {
    if (categoria !== "aso_assinado") return { ok: true, agendamentoId: null };
    if (substituirId) {
      const atual = await carregarDocumentoRh(params.admin, params.clienteId, substituirId);
      const herdado = atual?.agendamento_id ?? null;
      const informado = params.semAgendamento
        ? null
        : String(params.agendamentoId ?? "").trim() || herdado;
      if (informado) {
        const validacao = await validarAgendamentoAsoAssinado({
          admin: params.admin,
          clienteId: params.clienteId,
          colaboradorId,
          agendamentoId: informado,
        });
        if (!validacao.ok) return validacao;
      }
      return { ok: true, agendamentoId: informado };
    }
    const { colaboradores } = await listarColaboradoresPortal(params.clienteId);
    const colaborador = colaboradores.find((item) => item.id === colaboradorId);
    const historico = await listarHistoricoExamesColaborador({
      clienteId: params.clienteId,
      cpf: colaborador?.cpfDigits,
      agendamentoId: colaborador?.historicoAgendamentoId,
    });
    const { data: docsData } = await params.admin
      .from("gestao_plataforma_documentos_rh")
      .select("id, agendamento_id, arquivo_nome, arquivo_path, vigente, substituido_em, removido_em")
      .eq("cliente_id", params.clienteId)
      .eq("colaborador_id", colaboradorId);
    const documentos = ((docsData ?? []) as Record<string, unknown>[]).map((row) => ({
      id: String(row.id),
      agendamentoId: row.agendamento_id ? String(row.agendamento_id) : null,
      arquivoNome: String(row.arquivo_nome ?? ""),
      vigente: row.vigente !== false,
      temArquivo: Boolean(row.arquivo_path),
      removidoEm: row.removido_em ? String(row.removido_em) : null,
      substituidoEm: row.substituido_em ? String(row.substituido_em) : null,
    }));
    const vinculo = resolverVinculoEnvioAsoAssinado({
      agendamentos: historico,
      documentos,
      informado: params.agendamentoId,
      semAgendamento: Boolean(params.semAgendamento),
    });
    if (!vinculo.ok) return { ok: false, status: 400, error: vinculo.erro };
    if (vinculo.agendamentoId) {
      const validacao = await validarAgendamentoAsoAssinado({
        admin: params.admin,
        clienteId: params.clienteId,
        colaboradorId,
        agendamentoId: vinculo.agendamentoId,
      });
      if (!validacao.ok) return validacao;
    }
    return { ok: true, agendamentoId: vinculo.agendamentoId };
  }

  async function concluirCategoria(envio: {
    categoria: string;
    identificacao: string;
    substituirId: string | null;
    documentoId: string | null;
    agendamentoId: string | null;
  }): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
    const ocupacao = await vigentesDaCategoria(params.admin, params.clienteId, colaboradorId, envio.categoria);
    if (!ocupacao.ok) return ocupacao;
    const podeSegundoAso =
      envio.categoria === "aso_assinado" &&
      !envio.substituirId &&
      Boolean(envio.agendamentoId);
    const erroOcupacao = podeSegundoAso
      ? null
      : erroArquivoVigenteRh({
          vigentes: ocupacao.vigentes,
          substituirId: envio.substituirId,
        });
    if (erroOcupacao) return { ok: false, status: 409, error: erroOcupacao };
    const novoId = envio.documentoId ?? randomUUID();
    const guardado = await guardarArquivoRh({
      admin: params.admin,
      clienteId: params.clienteId,
      documentoId: novoId,
      arquivo: params.arquivo,
    });
    if (!guardado.ok) return guardado;
    const tipo = tipoConteudoDocumentoRh(params.arquivo.nome, params.arquivo.tipo);
    const { error: rpcErro } = await params.admin.rpc("publicar_documento_rh_vigente", {
      p_cliente_id: params.clienteId,
      p_colaborador_id: colaboradorId,
      p_categoria: envio.categoria,
      p_identificacao: envio.identificacao,
      p_origem: params.origem,
      p_responsavel: responsavel,
      p_arquivo_path: guardado.path,
      p_arquivo_nome: params.arquivo.nome,
      p_arquivo_tipo: tipo,
      p_arquivo_tamanho: params.arquivo.bytes.byteLength,
      p_enviado_em: agora,
      p_novo_id: novoId,
      p_substituir_id: envio.substituirId,
      p_documento_id: envio.documentoId,
      p_agendamento_id: envio.agendamentoId,
    });
    if (!rpcErro) {
      return okComRecebimento({
        documentoId: novoId,
        arquivoPath: guardado.path,
        substituidoId: envio.substituirId,
        identificacao: envio.identificacao,
        categoria: envio.categoria,
      });
    }
    if (!funcaoRhAusente(rpcErro)) {
      await removerArquivoRh(params.admin, guardado.path);
      return { ok: false, status: 409, error: mensagemErroRh(rpcErro, "Não foi possível registrar o documento de RH.") };
    }
    const publicado = await publicarCategoriaSemFuncao({
      admin: params.admin,
      clienteId: params.clienteId,
      colaboradorId,
      categoria: envio.categoria,
      identificacao: envio.identificacao,
      origem: params.origem,
      responsavel,
      agora,
      novoId,
      substituirId: envio.substituirId,
      documentoId: envio.documentoId,
      agendamentoId: envio.agendamentoId,
      path: guardado.path,
      nome: params.arquivo.nome,
      tipo,
      tamanho: params.arquivo.bytes.byteLength,
    });
    if (!publicado.ok) return publicado;
    return okComRecebimento({
      documentoId: publicado.documentoId,
      arquivoPath: publicado.arquivoPath,
      substituidoId: publicado.substituidoId,
      identificacao: envio.identificacao,
      categoria: envio.categoria,
    });
  }

  if (params.substituirId) {
    const atual = await carregarDocumentoRh(params.admin, params.clienteId, params.substituirId);
    if (!atual || atual.colaborador_id !== colaboradorId) {
      return { ok: false, status: 404, error: "Documento não encontrado." };
    }
    const podeSubstituir = Boolean(atual.arquivo_path) && (atual.vigente || asoAssinadoAtivoLinha(atual));
    if (!podeSubstituir) {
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
    if (params.categoria) {
      const vinculo = await resolverAgendamentoCategoria(params.categoria, atual.id);
      if (!vinculo.ok) return vinculo;
      return concluirCategoria({
        categoria: params.categoria,
        identificacao,
        substituirId: atual.id,
        documentoId: null,
        agendamentoId: vinculo.agendamentoId,
      });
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
    return okComRecebimento({
      documentoId: novoId,
      arquivoPath: guardado.path,
      substituidoId: atual.id,
      identificacao,
      categoria: params.categoria,
    });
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
    const grupo = grupoDocumentoRh(atual);
    const categoria = grupo === "outros" ? null : grupo;
    if (categoria) {
      const vinculo = await resolverAgendamentoCategoria(categoria, null);
      if (!vinculo.ok) return vinculo;
      return concluirCategoria({
        categoria,
        identificacao: nomeCategoriaDocumentoRh(categoria) ?? atual.identificacao,
        substituirId: null,
        documentoId: atual.id,
        agendamentoId: vinculo.agendamentoId,
      });
    }
    const guardado = await guardarArquivoRh({
      admin: params.admin,
      clienteId: params.clienteId,
      documentoId: atual.id,
      arquivo: params.arquivo,
    });
    if (!guardado.ok) return guardado;
    const { error } = await params.admin
      .from("gestao_plataforma_documentos_rh")
      .update({
        identificacao: categoria
          ? nomeCategoriaDocumentoRh(categoria) ||
            String(params.identificacao ?? "").trim() ||
            atual.identificacao
          : atual.identificacao,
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
    return okComRecebimento({
      documentoId: atual.id,
      arquivoPath: guardado.path,
      substituidoId: null,
      identificacao: atual.identificacao,
      categoria,
    });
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
    ? nomeCategoriaDocumentoRh(params.categoria) ?? String(params.identificacao ?? "").trim()
    : String(params.identificacao ?? "").trim();
  if (identificacao.length < 2) {
    return { ok: false, status: 400, error: "Informe a identificação do documento de RH." };
  }
  if (params.categoria) {
    const vinculo = await resolverAgendamentoCategoria(params.categoria, null);
    if (!vinculo.ok) return vinculo;
    return concluirCategoria({
      categoria: params.categoria,
      identificacao,
      substituirId: null,
      documentoId: null,
      agendamentoId: vinculo.agendamentoId,
    });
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
  return okComRecebimento({
    documentoId: novoId,
    arquivoPath: guardado.path,
    substituidoId: null,
    identificacao,
    categoria: null,
  });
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
  agendamentoId?: string | null;
  semAgendamento?: boolean;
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
    agendamentoId: params.semAgendamento ? null : String(params.agendamentoId ?? "").trim() || null,
    semAgendamento: Boolean(params.semAgendamento),
    origem: "navarro",
    responsavel: String(params.responsavel ?? "").trim() || "Navarro",
    arquivo: params.arquivo,
  });
}

function colunaRemocaoAusente(erro: { code?: string; message?: string } | null): boolean {
  if (!erro) return false;
  return erro.code === "42703" || /removido_em|removido_por|schema cache/i.test(erro.message ?? "");
}

export async function marcarDocumentoRhRemovido(params: {
  admin: AdminGestao;
  clienteId: string;
  colaboradorId: string;
  documentoId: string;
  responsavel: string;
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const atual = await carregarDocumentoRh(params.admin, params.clienteId, params.documentoId);
  const asoAtivo = atual ? asoAssinadoAtivoLinha(atual) : false;
  const acesso = avaliarAcessoRemocaoRh({
    encontrado: Boolean(atual),
    colaboradorConfere: atual?.colaborador_id === params.colaboradorId,
    arquivoPath: atual?.arquivo_path ?? null,
    vigente: Boolean(atual?.vigente),
    asoAssinadoAtivo: asoAtivo,
    caminhoLiberado: atual?.arquivo_path
      ? arquivoRhLiberado({ path: atual.arquivo_path, clienteId: params.clienteId })
      : false,
  });
  if (!acesso.ok) return acesso;
  if (!atual?.arquivo_path) return { ok: false, status: 409, error: "Este arquivo não está vigente." };
  const agora = new Date().toISOString();
  const responsavel = params.responsavel.trim() || "Não informado";
  // Remoção não reativa outro arquivo; só tira a apresentação deste.
  let consulta = params.admin
    .from("gestao_plataforma_documentos_rh")
    .update({
      vigente: false,
      situacao: "recebido",
      substituido_em: agora,
      removido_em: agora,
      removido_por: responsavel,
    })
    .eq("id", atual.id)
    .eq("cliente_id", params.clienteId)
    .eq("colaborador_id", params.colaboradorId)
    .is("substituido_em", null);
  if (atual.vigente) consulta = consulta.eq("vigente", true);
  let resultado = await consulta.select("id");
  if (colunaRemocaoAusente(resultado.error)) {
    let legado = params.admin
      .from("gestao_plataforma_documentos_rh")
      .update({
        vigente: false,
        situacao: "recebido",
        substituido_em: agora,
        observacao: `Removido por ${responsavel}.`,
      })
      .eq("id", atual.id)
      .eq("cliente_id", params.clienteId)
      .eq("colaborador_id", params.colaboradorId)
      .is("substituido_em", null);
    if (atual.vigente) legado = legado.eq("vigente", true);
    resultado = await legado.select("id");
  }
  if (resultado.error || !resultado.data?.length) {
    return { ok: false, status: 409, error: "Este arquivo não está vigente." };
  }
  await params.admin.from("gestao_plataforma_documento_rh_eventos").insert({
    cliente_id: params.clienteId,
    documento_id: atual.id,
    situacao: atual.situacao,
    observacao: "Arquivo removido da categoria.",
    responsavel,
  });
  try {
    await invalidarRecebimentoDocumentoCliente({
      admin: params.admin,
      clienteId: params.clienteId,
      documentoId: atual.id,
      motivo: "removido",
      quando: agora,
    });
  } catch (erro) {
    console.error("[docs-cliente-recebidos] remoção", erro);
  }
  return { ok: true };
}

export async function removerDocumentoRhGestao(params: {
  id: string;
  responsavel: string;
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const escopo = await resolverEscopoGestaoPlataformas();
  if (!escopo.ok) return escopo;
  const admin = createAdminClient();
  const atual = await carregarDocumentoRh(admin, escopo.escopo.clienteId, params.id);
  if (!atual) return { ok: false, status: 404, error: "Documento não encontrado." };
  const { colaboradores } = await listarColaboradoresPortal(escopo.escopo.clienteId);
  if (!colaboradores.some((linha) => linha.id === atual.colaborador_id)) {
    return { ok: false, status: 404, error: "Colaborador não encontrado no cadastro da AGROVIAS." };
  }
  return marcarDocumentoRhRemovido({
    admin,
    clienteId: escopo.escopo.clienteId,
    colaboradorId: atual.colaborador_id,
    documentoId: params.id,
    responsavel: params.responsavel,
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
