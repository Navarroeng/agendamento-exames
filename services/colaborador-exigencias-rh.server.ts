import "server-only";

import {
  chaveExigenciaRhPadrao,
  chaveExigenciaRhValida,
  gerarChaveExigenciaPersonalizada,
  indexarExigenciasPorColaborador,
  mapExigenciaRhRow,
  nomeExigenciaRhPadrao,
  seedExigenciasPadraoPayload,
  type EstadoConfigExigenciasRh,
  type ExigenciaRhRegistro,
} from "@/lib/colaborador-exigencias-rh";
import { CATEGORIAS_DOCUMENTO_RH } from "@/lib/documentos-rh";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Exigências documentais de RH por colaborador.
 *
 * Estas funções não verificam o perfil de quem chama: elas recebem o `clienteId` já
 * resolvido por `resolverEscopoGestaoPlataformas` e o `ator` da sessão da equipe.
 * O acesso é fechado em `executarGestaoPlataformas` (rota protegida por
 * `requireClientesStaffActor`). O portal externo só lê.
 *
 * Remover uma exigência nunca apaga arquivos: só marca `ativa = false`.
 */

type AdminExigencias = ReturnType<typeof createAdminClient>;

export type ResultadoExigenciaRh =
  | { ok: true }
  | { ok: false; status: number; error: string };

const TABELA = "gestao_plataforma_colaborador_exigencias_rh";
const TABELA_EVENTOS = "gestao_plataforma_colaborador_exigencias_rh_eventos";
const COLUNAS =
  "id, cliente_id, colaborador_id, chave, nome, ativa, criado_em, criado_por, atualizado_em, removido_em, removido_por, restaurado_em, restaurado_por";
const LOTE_SEED = 400;

type AcaoEventoExigencia = "incluir" | "remover" | "restaurar";

function texto(valor: unknown): string {
  return String(valor ?? "").trim();
}

export async function consultarExigenciasRhCliente(
  admin: AdminExigencias,
  clienteId: string
): Promise<{ ok: true; linhas: ExigenciaRhRegistro[] } | { ok: false }> {
  const linhas: ExigenciaRhRegistro[] = [];
  const pagina = 1000;
  for (let inicio = 0; ; inicio += pagina) {
    const { data, error } = await admin
      .from(TABELA)
      .select(COLUNAS)
      .eq("cliente_id", clienteId)
      .order("criado_em", { ascending: true })
      .order("id", { ascending: true })
      .range(inicio, inicio + pagina - 1);
    if (error) return { ok: false };
    const rows = (data ?? []) as Record<string, unknown>[];
    for (const row of rows) {
      const linha = mapExigenciaRhRow(row);
      if (linha) linhas.push(linha);
    }
    if (rows.length < pagina) break;
  }
  return { ok: true, linhas };
}

export function estadoConfigExigenciasRh(
  consulta: { ok: true; linhas: readonly ExigenciaRhRegistro[] } | { ok: false }
): EstadoConfigExigenciasRh {
  if (!consulta.ok) return { status: "indisponivel" };
  return { status: "ok", porColaborador: indexarExigenciasPorColaborador(consulta.linhas) };
}

async function registrarEventoExigencia(params: {
  admin: AdminExigencias;
  clienteId: string;
  eventos: {
    colaboradorId: string;
    exigenciaId: string;
    chave: string;
    nome: string;
  }[];
  acao: AcaoEventoExigencia;
  ator: string;
}): Promise<boolean> {
  if (params.eventos.length === 0) return true;
  const { error } = await params.admin.from(TABELA_EVENTOS).insert(
    params.eventos.map((evento) => ({
      cliente_id: params.clienteId,
      colaborador_id: evento.colaboradorId,
      exigencia_id: evento.exigenciaId,
      chave: evento.chave,
      nome: evento.nome,
      acao: params.acao,
      ator: params.ator,
    }))
  );
  return !error;
}

/**
 * Semeia as 8 exigências padrão de um colaborador novo.
 * Idempotente: não reativa nem altera exigências já existentes (inclusive removidas).
 */
export async function garantirExigenciasPadraoColaborador(
  admin: AdminExigencias,
  clienteId: string,
  colaboradorId: string,
  ator: string
): Promise<ResultadoExigenciaRh> {
  const id = texto(colaboradorId);
  if (!id) return { ok: false, status: 400, error: "Colaborador não informado." };
  const semeados = await semearExigenciasPadrao(admin, clienteId, [id], ator);
  if (!semeados) {
    return {
      ok: false,
      status: 500,
      error: "Não foi possível preparar os documentos exigidos do colaborador.",
    };
  }
  return { ok: true };
}

async function semearExigenciasPadrao(
  admin: AdminExigencias,
  clienteId: string,
  colaboradorIds: readonly string[],
  ator: string
): Promise<boolean> {
  const payload = colaboradorIds.flatMap((colaboradorId) =>
    seedExigenciasPadraoPayload({ clienteId, colaboradorId, ator })
  );
  for (let inicio = 0; inicio < payload.length; inicio += LOTE_SEED) {
    const fatia = payload.slice(inicio, inicio + LOTE_SEED);
    const { data, error } = await admin
      .from(TABELA)
      .upsert(fatia, {
        onConflict: "cliente_id,colaborador_id,chave",
        ignoreDuplicates: true,
      })
      .select("id, colaborador_id, chave, nome");
    if (error) return false;
    const criadas = ((data ?? []) as Record<string, unknown>[]).map((row) => ({
      colaboradorId: texto(row.colaborador_id),
      exigenciaId: texto(row.id),
      chave: texto(row.chave),
      nome: texto(row.nome),
    }));
    const historico = await registrarEventoExigencia({
      admin,
      clienteId,
      eventos: criadas,
      acao: "incluir",
      ator,
    });
    if (!historico) console.error("[exigencias-rh] histórico do seed não registrado");
  }
  return true;
}

/**
 * Lê a configuração do cliente e semeia o padrão para quem ainda não tem nenhuma linha
 * (colaborador que acabou de entrar na lista). Quem já tem linhas, mesmo todas removidas,
 * é preservado. Falha de leitura vira `indisponivel`: nunca é tratada como "completo".
 */
/**
 * Compatibilidade pré-migration 184: se a tabela ainda não existir, usa as 8 categorias
 * padrão em memória (mesmo comportamento legado). Nunca interpreta falha como "completo
 * sem exigências". Ações de incluir/remover/restaurar continuam exigindo a migration.
 */
function exigenciasLegadoEmMemoria(
  clienteId: string,
  colaboradorIds: readonly string[]
): ExigenciaRhRegistro[] {
  const agora = new Date().toISOString();
  return Array.from(new Set(colaboradorIds.map(texto).filter(Boolean))).flatMap((colaboradorId) =>
    CATEGORIAS_DOCUMENTO_RH.map((item) => ({
      id: `legado:${colaboradorId}:${item.id}`,
      clienteId,
      colaboradorId,
      chave: item.id,
      nome: item.nome,
      ativa: true,
      criadoEm: agora,
      criadoPor: "legado_pre_184",
      atualizadoEm: agora,
      removidoEm: null,
      removidoPor: null,
      restauradoEm: null,
      restauradoPor: null,
    }))
  );
}

export async function carregarExigenciasRhCliente(params: {
  admin: AdminExigencias;
  clienteId: string;
  colaboradorIds: readonly string[];
  ator: string;
  semear?: boolean;
}): Promise<{
  estado: EstadoConfigExigenciasRh;
  linhas: ExigenciaRhRegistro[] | null;
  migrationPendente?: boolean;
}> {
  let consulta = await consultarExigenciasRhCliente(params.admin, params.clienteId);
  if (!consulta.ok) {
    const legado = exigenciasLegadoEmMemoria(params.clienteId, params.colaboradorIds);
    return {
      estado: { status: "ok", porColaborador: indexarExigenciasPorColaborador(legado) },
      linhas: legado,
      migrationPendente: true,
    };
  }

  if (params.semear !== false) {
    const configurados = new Set(consulta.linhas.map((linha) => linha.colaboradorId));
    const faltantes = Array.from(
      new Set(params.colaboradorIds.map(texto).filter((id) => id && !configurados.has(id)))
    );
    if (faltantes.length > 0) {
      const semeados = await semearExigenciasPadrao(
        params.admin,
        params.clienteId,
        faltantes,
        params.ator
      );
      if (semeados) {
        consulta = await consultarExigenciasRhCliente(params.admin, params.clienteId);
      }
      if (!consulta.ok) {
        const legado = exigenciasLegadoEmMemoria(params.clienteId, params.colaboradorIds);
        return {
          estado: { status: "ok", porColaborador: indexarExigenciasPorColaborador(legado) },
          linhas: legado,
          migrationPendente: true,
        };
      }
      const idsComLinha = new Set(consulta.linhas.map((linha) => linha.colaboradorId));
      const aindaFaltam = Array.from(
        new Set(params.colaboradorIds.map(texto).filter((id) => Boolean(id) && !idsComLinha.has(id)))
      );
      if (aindaFaltam.length > 0) {
        const virtual = exigenciasLegadoEmMemoria(params.clienteId, aindaFaltam);
        const mescla = [...consulta.linhas, ...virtual];
        return {
          estado: { status: "ok", porColaborador: indexarExigenciasPorColaborador(mescla) },
          linhas: mescla,
        };
      }
    }
  }
  return { estado: estadoConfigExigenciasRh(consulta), linhas: consulta.linhas };
}

/** Variante de um colaborador só (ficha). Semeia o padrão se ele ainda não tem linhas. */
export async function carregarExigenciasRhColaborador(params: {
  admin: AdminExigencias;
  clienteId: string;
  colaboradorId: string;
  ator: string;
}): Promise<{
  estado: EstadoConfigExigenciasRh;
  linhas: ExigenciaRhRegistro[] | null;
}> {
  const colaboradorId = texto(params.colaboradorId);
  const consultar = async (): Promise<
    { ok: true; linhas: ExigenciaRhRegistro[] } | { ok: false }
  > => {
    const { data, error } = await params.admin
      .from(TABELA)
      .select(COLUNAS)
      .eq("cliente_id", params.clienteId)
      .eq("colaborador_id", colaboradorId)
      .order("criado_em", { ascending: true })
      .order("id", { ascending: true });
    if (error) return { ok: false };
    const linhas = ((data ?? []) as Record<string, unknown>[])
      .map((row) => mapExigenciaRhRow(row))
      .filter((linha): linha is ExigenciaRhRegistro => linha !== null);
    return { ok: true, linhas };
  };
  let consulta = await consultar();
  if (!consulta.ok) {
    const legado = exigenciasLegadoEmMemoria(params.clienteId, [colaboradorId]);
    return {
      estado: { status: "ok", porColaborador: indexarExigenciasPorColaborador(legado) },
      linhas: legado,
    };
  }
  if (consulta.linhas.length === 0 && colaboradorId) {
    const semeados = await semearExigenciasPadrao(
      params.admin,
      params.clienteId,
      [colaboradorId],
      params.ator
    );
    if (semeados) consulta = await consultar();
    if (!consulta.ok) {
      const legado = exigenciasLegadoEmMemoria(params.clienteId, [colaboradorId]);
      return {
        estado: { status: "ok", porColaborador: indexarExigenciasPorColaborador(legado) },
        linhas: legado,
      };
    }
  }
  return {
    estado: estadoConfigExigenciasRh(consulta),
    linhas: consulta.linhas,
  };
}

async function lerExigencia(
  admin: AdminExigencias,
  clienteId: string,
  colaboradorId: string,
  chave: string
): Promise<{ ok: true; linha: ExigenciaRhRegistro | null } | { ok: false }> {
  const { data, error } = await admin
    .from(TABELA)
    .select(COLUNAS)
    .eq("cliente_id", clienteId)
    .eq("colaborador_id", colaboradorId)
    .eq("chave", chave)
    .maybeSingle();
  if (error) return { ok: false };
  return { ok: true, linha: data ? mapExigenciaRhRow(data as Record<string, unknown>) : null };
}

const ERRO_ESTRUTURA =
  "A configuração de documentos exigidos ainda não está disponível no banco.";

async function reativarExigencia(params: {
  admin: AdminExigencias;
  clienteId: string;
  linha: ExigenciaRhRegistro;
  ator: string;
  agora: string;
}): Promise<ResultadoExigenciaRh> {
  const { error } = await params.admin
    .from(TABELA)
    .update({
      ativa: true,
      restaurado_em: params.agora,
      restaurado_por: params.ator,
      atualizado_em: params.agora,
    })
    .eq("id", params.linha.id)
    .eq("cliente_id", params.clienteId);
  if (error) {
    return { ok: false, status: 409, error: "Não foi possível restaurar a exigência." };
  }
  const historico = await registrarEventoExigencia({
    admin: params.admin,
    clienteId: params.clienteId,
    eventos: [
      {
        colaboradorId: params.linha.colaboradorId,
        exigenciaId: params.linha.id,
        chave: params.linha.chave,
        nome: params.linha.nome,
      },
    ],
    acao: "restaurar",
    ator: params.ator,
  });
  if (!historico) {
    return {
      ok: false,
      status: 500,
      error: "A exigência foi restaurada, mas o histórico não pôde ser registrado.",
    };
  }
  return { ok: true };
}

/**
 * Inclui uma exigência para o colaborador.
 * - Categoria padrão removida antes: restaura (não duplica).
 * - Sem `chave` (ou chave "personalizado"): cria exigência personalizada com `nome`.
 */
export async function incluirExigenciaRh(params: {
  admin: AdminExigencias;
  clienteId: string;
  colaboradorId: string;
  chave?: string | null;
  nome?: string | null;
  ator: string;
}): Promise<ResultadoExigenciaRh> {
  const { admin, clienteId, ator } = params;
  const colaboradorId = texto(params.colaboradorId);
  if (!colaboradorId) return { ok: false, status: 400, error: "Colaborador não informado." };
  const agora = new Date().toISOString();
  const chaveInformada = texto(params.chave);
  const novaPersonalizada = !chaveInformada || chaveInformada === "personalizado";

  if (!novaPersonalizada && !chaveExigenciaRhValida(chaveInformada)) {
    return { ok: false, status: 400, error: "Documento exigido inválido." };
  }

  if (!novaPersonalizada) {
    const atual = await lerExigencia(admin, clienteId, colaboradorId, chaveInformada);
    if (!atual.ok) return { ok: false, status: 503, error: ERRO_ESTRUTURA };
    if (atual.linha) {
      if (atual.linha.ativa) return { ok: true };
      return reativarExigencia({ admin, clienteId, linha: atual.linha, ator, agora });
    }
    if (!chaveExigenciaRhPadrao(chaveInformada)) {
      return { ok: false, status: 404, error: "Documento exigido não encontrado." };
    }
  }

  const chave = novaPersonalizada ? gerarChaveExigenciaPersonalizada() : chaveInformada;
  let nome: string;
  if (novaPersonalizada) {
    nome = texto(params.nome).replace(/\s+/g, " ");
    if (nome.length < 2 || nome.length > 120) {
      return {
        ok: false,
        status: 400,
        error: "Informe o nome do documento com 2 a 120 caracteres.",
      };
    }
    const consulta = await consultarExigenciasRhCliente(admin, clienteId);
    if (!consulta.ok) return { ok: false, status: 503, error: ERRO_ESTRUTURA };
    const duplicada = consulta.linhas.some(
      (linha) =>
        linha.colaboradorId === colaboradorId &&
        linha.ativa &&
        linha.nome.localeCompare(nome, "pt-BR", { sensitivity: "base" }) === 0
    );
    if (duplicada) {
      return { ok: false, status: 409, error: "Este documento já é exigido deste colaborador." };
    }
  } else {
    nome = nomeExigenciaRhPadrao(chave);
  }

  const { data, error } = await admin
    .from(TABELA)
    .insert({
      cliente_id: clienteId,
      colaborador_id: colaboradorId,
      chave,
      nome,
      ativa: true,
      criado_por: ator,
    })
    .select("id")
    .single();
  if (error || !data) {
    if (error?.code === "23505") {
      return { ok: false, status: 409, error: "Este documento já é exigido deste colaborador." };
    }
    return { ok: false, status: 409, error: "Não foi possível incluir o documento exigido." };
  }
  const historico = await registrarEventoExigencia({
    admin,
    clienteId,
    eventos: [{ colaboradorId, exigenciaId: String(data.id), chave, nome }],
    acao: "incluir",
    ator,
  });
  if (!historico) {
    return {
      ok: false,
      status: 500,
      error: "O documento foi incluído, mas o histórico não pôde ser registrado.",
    };
  }
  return { ok: true };
}

/** Soft-remove: o arquivo enviado permanece no armazenamento e no histórico. */
export async function removerExigenciaRh(params: {
  admin: AdminExigencias;
  clienteId: string;
  colaboradorId: string;
  chave: string;
  ator: string;
}): Promise<ResultadoExigenciaRh> {
  const { admin, clienteId, ator } = params;
  const colaboradorId = texto(params.colaboradorId);
  const chave = texto(params.chave);
  if (!colaboradorId) return { ok: false, status: 400, error: "Colaborador não informado." };
  if (!chaveExigenciaRhValida(chave)) {
    return { ok: false, status: 400, error: "Documento exigido inválido." };
  }
  const atual = await lerExigencia(admin, clienteId, colaboradorId, chave);
  if (!atual.ok) return { ok: false, status: 503, error: ERRO_ESTRUTURA };
  if (!atual.linha) {
    return { ok: false, status: 404, error: "Documento exigido não encontrado." };
  }
  if (!atual.linha.ativa) return { ok: true };
  const agora = new Date().toISOString();
  const { error } = await admin
    .from(TABELA)
    .update({
      ativa: false,
      removido_em: agora,
      removido_por: ator,
      atualizado_em: agora,
    })
    .eq("id", atual.linha.id)
    .eq("cliente_id", clienteId);
  if (error) {
    return { ok: false, status: 409, error: "Não foi possível remover o documento exigido." };
  }
  const historico = await registrarEventoExigencia({
    admin,
    clienteId,
    eventos: [
      {
        colaboradorId,
        exigenciaId: atual.linha.id,
        chave: atual.linha.chave,
        nome: atual.linha.nome,
      },
    ],
    acao: "remover",
    ator,
  });
  if (!historico) {
    return {
      ok: false,
      status: 500,
      error: "O documento foi removido da exigência, mas o histórico não pôde ser registrado.",
    };
  }
  return { ok: true };
}

export async function restaurarExigenciaRh(params: {
  admin: AdminExigencias;
  clienteId: string;
  colaboradorId: string;
  chave: string;
  ator: string;
}): Promise<ResultadoExigenciaRh> {
  const { admin, clienteId, ator } = params;
  const colaboradorId = texto(params.colaboradorId);
  const chave = texto(params.chave);
  if (!colaboradorId) return { ok: false, status: 400, error: "Colaborador não informado." };
  if (!chaveExigenciaRhValida(chave)) {
    return { ok: false, status: 400, error: "Documento exigido inválido." };
  }
  const atual = await lerExigencia(admin, clienteId, colaboradorId, chave);
  if (!atual.ok) return { ok: false, status: 503, error: ERRO_ESTRUTURA };
  if (!atual.linha) {
    return { ok: false, status: 404, error: "Documento exigido não encontrado." };
  }
  if (atual.linha.ativa) return { ok: true };
  return reativarExigencia({
    admin,
    clienteId,
    linha: atual.linha,
    ator,
    agora: new Date().toISOString(),
  });
}
