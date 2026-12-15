import "server-only";

import {
  filtrarDocsClienteRecebidos,
  montarLinhaDocsClienteRecebido,
  ordenarDocsClienteRecebidos,
  paginarDocsClienteRecebidos,
  type AbaDocsClienteRecebidos,
  type DocsClienteRecebidoFonte,
  type DocsClienteRecebidoLinha,
  type MotivoInvalidacaoDocsCliente,
} from "@/lib/gestao-docs-cliente-recebidos";
import { caminhoAnexoGestaoPermitido } from "@/lib/gestao-plataformas";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireClientesStaffActor } from "@/services/colaborador-movimentacoes.server";
import { resolverEscopoGestaoPlataformas } from "@/services/gestao-plataformas.server";
import { listarColaboradoresPortal } from "@/services/portal-colaboradores.server";

type AdminGestao = ReturnType<typeof createAdminClient>;

const BUCKET = "gestao-plataformas-anexos";
const CACHE_TTL_MS = 15_000;

type CacheContagem = { valor: number; em: number };
const contagemCache = new Map<string, CacheContagem>();

export function invalidarCacheContagemDocsCliente(clienteId?: string): void {
  if (!clienteId) {
    contagemCache.clear();
    return;
  }
  contagemCache.delete(clienteId);
}

function mapaNomesColaboradores(
  colaboradores: { id: string; nome: string }[]
): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const item of colaboradores) {
    mapa.set(item.id, item.nome.trim() || "Colaborador");
  }
  return mapa;
}

function mapLinhaDb(
  row: Record<string, unknown>,
  nomes: Map<string, string>
): DocsClienteRecebidoFonte {
  const arquivoPath = String(row.arquivo_path ?? "").trim();
  return {
    id: String(row.id),
    documentoId: String(row.documento_id),
    colaboradorId: String(row.colaborador_id),
    colaboradorNome: nomes.get(String(row.colaborador_id)) ?? "Colaborador",
    identificacao: String(row.identificacao ?? "").trim() || "Documento",
    categoria: row.categoria ? String(row.categoria) : null,
    arquivoPath,
    arquivoVersao: String(row.arquivo_versao ?? "").trim() || String(row.documento_id),
    recebidoEm: String(row.recebido_em ?? ""),
    enviadoPorNome: String(row.enviado_por_nome ?? "").trim() || "Não informado",
    situacao: String(row.situacao) as DocsClienteRecebidoFonte["situacao"],
    conferidoEm: row.conferido_em ? String(row.conferido_em) : null,
    conferidoPorNome: row.conferido_por_nome ? String(row.conferido_por_nome) : null,
    invalidadoEm: row.invalidado_em ? String(row.invalidado_em) : null,
    invalidadoMotivo: row.invalidado_motivo
      ? (String(row.invalidado_motivo) as MotivoInvalidacaoDocsCliente)
      : null,
    arquivoDisponivel: Boolean(arquivoPath),
  };
}

export async function registrarRecebimentoDocumentoCliente(params: {
  admin: AdminGestao;
  clienteId: string;
  colaboradorId: string;
  documentoId: string;
  substituidoId?: string | null;
  identificacao: string;
  categoria: string | null;
  arquivoPath: string;
  arquivoVersao: string;
  recebidoEm: string;
  enviadoPorUserId?: string | null;
  enviadoPorNome: string;
}): Promise<void> {
  if (params.substituidoId) {
    await invalidarRecebimentoDocumentoCliente({
      admin: params.admin,
      clienteId: params.clienteId,
      documentoId: params.substituidoId,
      motivo: "substituido",
      quando: params.recebidoEm,
    });
  }

  const { error } = await params.admin.from("gestao_plataforma_docs_cliente_recebidos").upsert(
    {
      cliente_id: params.clienteId,
      documento_id: params.documentoId,
      colaborador_id: params.colaboradorId,
      identificacao: params.identificacao.trim() || "Documento",
      categoria: params.categoria,
      arquivo_path: params.arquivoPath,
      arquivo_versao: params.arquivoVersao,
      recebido_em: params.recebidoEm,
      enviado_por_user_id: params.enviadoPorUserId ?? null,
      enviado_por_nome: params.enviadoPorNome.trim() || "AgroVias",
      situacao: "pendente",
      conferido_em: null,
      conferido_por_user_id: null,
      conferido_por_nome: null,
      invalidado_em: null,
      invalidado_motivo: null,
    },
    { onConflict: "documento_id", ignoreDuplicates: true }
  );

  if (error) {
    // Unique conflict already treated by ignoreDuplicates; other errors are logged.
    if (error.code !== "23505") {
      console.error("[docs-cliente-recebidos] registrar", error.message);
    }
  }
  invalidarCacheContagemDocsCliente(params.clienteId);
}

export async function invalidarRecebimentoDocumentoCliente(params: {
  admin: AdminGestao;
  clienteId: string;
  documentoId: string;
  motivo: MotivoInvalidacaoDocsCliente;
  quando?: string;
}): Promise<void> {
  const quando = params.quando ?? new Date().toISOString();
  const { error } = await params.admin
    .from("gestao_plataforma_docs_cliente_recebidos")
    .update({
      situacao: "invalidado",
      invalidado_em: quando,
      invalidado_motivo: params.motivo,
    })
    .eq("cliente_id", params.clienteId)
    .eq("documento_id", params.documentoId)
    .eq("situacao", "pendente");
  if (error) {
    console.error("[docs-cliente-recebidos] invalidar", error.message);
  }
  invalidarCacheContagemDocsCliente(params.clienteId);
}

export async function marcarRecebimentoConferidoPorDocumento(params: {
  admin: AdminGestao;
  clienteId: string;
  documentoId: string;
  conferidoPorUserId: string | null;
  conferidoPorNome: string;
  quando?: string;
}): Promise<void> {
  const quando = params.quando ?? new Date().toISOString();
  await params.admin
    .from("gestao_plataforma_docs_cliente_recebidos")
    .update({
      situacao: "conferido",
      conferido_em: quando,
      conferido_por_user_id: params.conferidoPorUserId,
      conferido_por_nome: params.conferidoPorNome.trim() || "Navarro",
    })
    .eq("cliente_id", params.clienteId)
    .eq("documento_id", params.documentoId)
    .eq("situacao", "pendente");
  invalidarCacheContagemDocsCliente(params.clienteId);
}

export async function contarDocsClientePendentes(
  clienteId: string
): Promise<{ ok: true; total: number } | { ok: false; error: string }> {
  const cached = contagemCache.get(clienteId);
  if (cached && Date.now() - cached.em < CACHE_TTL_MS) {
    return { ok: true, total: cached.valor };
  }
  const admin = createAdminClient();
  const { count, error } = await admin
    .from("gestao_plataforma_docs_cliente_recebidos")
    .select("id", { count: "exact", head: true })
    .eq("cliente_id", clienteId)
    .eq("situacao", "pendente");
  if (error) {
    return { ok: false, error: "Não foi possível carregar a contagem de documentos recebidos." };
  }
  const total = count ?? 0;
  contagemCache.set(clienteId, { valor: total, em: Date.now() });
  return { ok: true, total };
}

export async function contarDocsClientePendentesStaff(): Promise<
  | { ok: true; total: number; clienteId: string }
  | { ok: false; status: number; error: string }
> {
  const staff = await requireClientesStaffActor();
  if (!staff.ok) return staff;
  const escopo = await resolverEscopoGestaoPlataformas();
  if (!escopo.ok) return escopo;
  const contagem = await contarDocsClientePendentes(escopo.escopo.clienteId);
  if (!contagem.ok) {
    return { ok: false, status: 500, error: contagem.error };
  }
  return { ok: true, total: contagem.total, clienteId: escopo.escopo.clienteId };
}

export async function listarDocsClienteRecebidosStaff(params: {
  aba: AbaDocsClienteRecebidos;
  busca?: string | null;
  pagina?: number;
  porPagina?: number;
}): Promise<
  | {
      ok: true;
      totalPendente: number;
      totalFiltrado: number;
      pagina: number;
      temMais: boolean;
      itens: DocsClienteRecebidoLinha[];
    }
  | { ok: false; status: number; error: string }
> {
  const staff = await requireClientesStaffActor();
  if (!staff.ok) return staff;
  const escopo = await resolverEscopoGestaoPlataformas();
  if (!escopo.ok) return escopo;
  const admin = createAdminClient();
  const clienteId = escopo.escopo.clienteId;

  const situacoes =
    params.aba === "nao_conferidos" ? ["pendente"] : ["conferido", "invalidado"];

  const { data, error } = await admin
    .from("gestao_plataforma_docs_cliente_recebidos")
    .select(
      "id, documento_id, colaborador_id, identificacao, categoria, arquivo_path, arquivo_versao, recebido_em, enviado_por_nome, situacao, conferido_em, conferido_por_nome, invalidado_em, invalidado_motivo"
    )
    .eq("cliente_id", clienteId)
    .in("situacao", situacoes)
    .order("recebido_em", { ascending: false })
    .limit(500);

  if (error) {
    return {
      ok: false,
      status: 500,
      error: "Não foi possível carregar os documentos recebidos do cliente.",
    };
  }

  const { colaboradores } = await listarColaboradoresPortal(clienteId);
  const nomes = mapaNomesColaboradores(colaboradores);
  const fontes = ((data ?? []) as Record<string, unknown>[]).map((row) =>
    mapLinhaDb(row, nomes)
  );
  const linhas = ordenarDocsClienteRecebidos(
    fontes.map(montarLinhaDocsClienteRecebido)
  );
  const filtradas = filtrarDocsClienteRecebidos({
    linhas,
    aba: params.aba,
    busca: params.busca,
  });
  const pagina = paginarDocsClienteRecebidos({
    linhas: filtradas,
    pagina: params.pagina ?? 1,
    porPagina: params.porPagina ?? 20,
  });

  const contagem = await contarDocsClientePendentes(clienteId);
  if (!contagem.ok) {
    return { ok: false, status: 500, error: contagem.error };
  }
  return {
    ok: true,
    totalPendente: contagem.total,
    totalFiltrado: pagina.total,
    pagina: pagina.pagina,
    temMais: pagina.temMais,
    itens: pagina.itens,
  };
}

export async function conferirDocsClienteRecebidoStaff(params: {
  id: string;
}): Promise<
  | { ok: true; totalPendente: number; item: DocsClienteRecebidoLinha }
  | { ok: false; status: number; error: string }
> {
  const staff = await requireClientesStaffActor();
  if (!staff.ok) return staff;
  const escopo = await resolverEscopoGestaoPlataformas();
  if (!escopo.ok) return escopo;
  const admin = createAdminClient();
  const clienteId = escopo.escopo.clienteId;
  const id = params.id.trim();
  if (!id) return { ok: false, status: 400, error: "Documento inválido." };

  const agora = new Date().toISOString();
  const { data, error } = await admin
    .from("gestao_plataforma_docs_cliente_recebidos")
    .update({
      situacao: "conferido",
      conferido_em: agora,
      conferido_por_user_id: staff.actor.usuarioId,
      conferido_por_nome: staff.actor.usuarioNome,
    })
    .eq("id", id)
    .eq("cliente_id", clienteId)
    .eq("situacao", "pendente")
    .select(
      "id, documento_id, colaborador_id, identificacao, categoria, arquivo_path, arquivo_versao, recebido_em, enviado_por_nome, situacao, conferido_em, conferido_por_nome, invalidado_em, invalidado_motivo"
    )
    .maybeSingle();

  if (error) {
    return { ok: false, status: 409, error: "Não foi possível marcar como conferido." };
  }
  if (!data) {
    const { data: atual } = await admin
      .from("gestao_plataforma_docs_cliente_recebidos")
      .select(
        "id, documento_id, colaborador_id, identificacao, categoria, arquivo_path, arquivo_versao, recebido_em, enviado_por_nome, situacao, conferido_em, conferido_por_nome, invalidado_em, invalidado_motivo"
      )
      .eq("id", id)
      .eq("cliente_id", clienteId)
      .maybeSingle();
    if (!atual) {
      return { ok: false, status: 404, error: "Documento não encontrado." };
    }
    if (String(atual.situacao) === "conferido") {
      const { colaboradores } = await listarColaboradoresPortal(clienteId);
      const item = montarLinhaDocsClienteRecebido(
        mapLinhaDb(atual as Record<string, unknown>, mapaNomesColaboradores(colaboradores))
      );
      const contagem = await contarDocsClientePendentes(clienteId);
      return {
        ok: true,
        totalPendente: contagem.ok ? contagem.total : 0,
        item,
      };
    }
    if (String(atual.situacao) === "invalidado") {
      return {
        ok: false,
        status: 409,
        error: "Este recebimento não está mais pendente de conferência.",
      };
    }
    return { ok: false, status: 409, error: "Não foi possível marcar como conferido." };
  }

  invalidarCacheContagemDocsCliente(clienteId);
  const { colaboradores } = await listarColaboradoresPortal(clienteId);
  const item = montarLinhaDocsClienteRecebido(
    mapLinhaDb(data as Record<string, unknown>, mapaNomesColaboradores(colaboradores))
  );
  const contagem = await contarDocsClientePendentes(clienteId);
  return {
    ok: true,
    totalPendente: contagem.ok ? contagem.total : 0,
    item,
  };
}

export async function urlDocsClienteRecebidoStaff(params: {
  id: string;
}): Promise<{ ok: true; url: string } | { ok: false; status: number; error: string }> {
  const staff = await requireClientesStaffActor();
  if (!staff.ok) return staff;
  const escopo = await resolverEscopoGestaoPlataformas();
  if (!escopo.ok) return escopo;
  const admin = createAdminClient();
  const clienteId = escopo.escopo.clienteId;
  const id = params.id.trim();
  if (!id) return { ok: false, status: 400, error: "Documento inválido." };

  const { data: ocorrencia, error } = await admin
    .from("gestao_plataforma_docs_cliente_recebidos")
    .select("id, documento_id, arquivo_path, situacao")
    .eq("id", id)
    .eq("cliente_id", clienteId)
    .maybeSingle();
  if (error || !ocorrencia) {
    return { ok: false, status: 404, error: "Documento não encontrado." };
  }

  const pathOcorrencia = String(ocorrencia.arquivo_path ?? "").trim();
  const documentoId = String(ocorrencia.documento_id);

  const { data: documento } = await admin
    .from("gestao_plataforma_documentos_rh")
    .select("id, arquivo_path, arquivo_nome, cliente_id")
    .eq("id", documentoId)
    .eq("cliente_id", clienteId)
    .maybeSingle();

  // Prefere o path da ocorrência (versão do recebimento); confirma existência no storage.
  const pathPreferido = pathOcorrencia || String(documento?.arquivo_path ?? "").trim();
  if (!pathPreferido) {
    return {
      ok: false,
      status: 404,
      error: "Arquivo indisponível para esta versão do documento.",
    };
  }
  if (!caminhoAnexoGestaoPermitido({ path: pathPreferido, clienteId })) {
    return { ok: false, status: 403, error: "Arquivo fora do vínculo da AGROVIAS." };
  }

  // Se o documento foi substituído/removido e o path da ocorrência diverge do vigente,
  // ainda tentamos a versão registrada na ocorrência.
  const nome = String(documento?.arquivo_nome ?? "").trim() || "documento";
  const { data: assinado, error: urlErro } = await admin.storage
    .from(BUCKET)
    .createSignedUrl(pathPreferido, 120);
  if (urlErro || !assinado?.signedUrl) {
    return {
      ok: false,
      status: 404,
      error: "Arquivo indisponível para esta versão do documento.",
    };
  }
  void nome;
  return { ok: true, url: assinado.signedUrl };
}
