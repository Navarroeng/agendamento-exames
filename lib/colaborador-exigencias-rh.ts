import {
  CATEGORIAS_DOCUMENTO_RH,
  grupoDocumentoRh,
  nomeCategoriaDocumentoRh,
  type CategoriaDocumentoRh,
} from "@/lib/documentos-rh";
import {
  documentoRhAtendeCategoria,
  type DocumentoRhPendenciaFonte,
} from "@/lib/portal-documentos-pendentes";
import { alocacaoEmAndamento, type AlocacaoRegistro } from "@/lib/gestao-plataformas";

export const CHAVES_EXIGENCIA_RH_PADRAO = CATEGORIAS_DOCUMENTO_RH.map((item) => item.id);

export type ExigenciaRhRegistro = {
  id: string;
  clienteId: string;
  colaboradorId: string;
  chave: string;
  nome: string;
  ativa: boolean;
  criadoEm: string;
  criadoPor: string | null;
  atualizadoEm: string;
  removidoEm: string | null;
  removidoPor: string | null;
  restauradoEm: string | null;
  restauradoPor: string | null;
};

export type ExigenciaRhAtiva = {
  chave: string;
  nome: string;
  padrao: boolean;
};

export type EstadoConfigExigenciasRh =
  | { status: "ok"; porColaborador: Map<string, ExigenciaRhRegistro[]> }
  | { status: "indisponivel" };

const PERSONALIZADO_RE = /^personalizado_[0-9a-f]{32}$/;

export function chaveExigenciaRhPadrao(chave: string): chave is CategoriaDocumentoRh {
  return CATEGORIAS_DOCUMENTO_RH.some((item) => item.id === chave);
}

export function chaveExigenciaRhPersonalizada(chave: string): boolean {
  return PERSONALIZADO_RE.test(chave);
}

export function chaveExigenciaRhValida(chave: string): boolean {
  return chaveExigenciaRhPadrao(chave) || chaveExigenciaRhPersonalizada(chave);
}

export function gerarChaveExigenciaPersonalizada(): string {
  return `personalizado_${crypto.randomUUID().replace(/-/g, "")}`;
}

export function nomeExigenciaRhPadrao(chave: string): string {
  return nomeCategoriaDocumentoRh(chave) ?? chave;
}

export function mapExigenciaRhRow(row: Record<string, unknown>): ExigenciaRhRegistro | null {
  const id = String(row.id ?? "").trim();
  const clienteId = String(row.cliente_id ?? "").trim();
  const colaboradorId = String(row.colaborador_id ?? "").trim();
  const chave = String(row.chave ?? "").trim();
  const nome = String(row.nome ?? "").trim();
  if (!id || !clienteId || !colaboradorId || !chaveExigenciaRhValida(chave) || nome.length < 2) {
    return null;
  }
  return {
    id,
    clienteId,
    colaboradorId,
    chave,
    nome,
    ativa: row.ativa !== false,
    criadoEm: String(row.criado_em ?? ""),
    criadoPor: row.criado_por ? String(row.criado_por) : null,
    atualizadoEm: String(row.atualizado_em ?? ""),
    removidoEm: row.removido_em ? String(row.removido_em) : null,
    removidoPor: row.removido_por ? String(row.removido_por) : null,
    restauradoEm: row.restaurado_em ? String(row.restaurado_em) : null,
    restauradoPor: row.restaurado_por ? String(row.restaurado_por) : null,
  };
}

export function indexarExigenciasPorColaborador(
  linhas: readonly ExigenciaRhRegistro[]
): Map<string, ExigenciaRhRegistro[]> {
  const mapa = new Map<string, ExigenciaRhRegistro[]>();
  for (const linha of linhas) {
    const lista = mapa.get(linha.colaboradorId) ?? [];
    lista.push(linha);
    mapa.set(linha.colaboradorId, lista);
  }
  return mapa;
}

/**
 * Resolve exigências ativas de um colaborador.
 * - null = configuração ausente/falha → não interpretar como completo
 * - [] com config explícita (colaborador presente no mapa com zero ativas) → completo
 */
export function exigenciasAtivasDoColaborador(
  estado: EstadoConfigExigenciasRh,
  colaboradorId: string
): ExigenciaRhAtiva[] | null {
  if (estado.status === "indisponivel") return null;
  if (!estado.porColaborador.has(colaboradorId)) return null;
  const linhas = estado.porColaborador.get(colaboradorId) ?? [];
  return linhas
    .filter((item) => item.ativa)
    .map((item) => ({
      chave: item.chave,
      nome: item.nome,
      padrao: chaveExigenciaRhPadrao(item.chave),
    }))
    .sort((a, b) => {
      const ia = CHAVES_EXIGENCIA_RH_PADRAO.indexOf(a.chave as CategoriaDocumentoRh);
      const ib = CHAVES_EXIGENCIA_RH_PADRAO.indexOf(b.chave as CategoriaDocumentoRh);
      if (ia >= 0 || ib >= 0) {
        if (ia < 0) return 1;
        if (ib < 0) return -1;
        return ia - ib;
      }
      return a.nome.localeCompare(b.nome, "pt-BR") || a.chave.localeCompare(b.chave);
    });
}

export function exigenciaAtendeDocumento(
  chave: string,
  documentos: readonly DocumentoRhPendenciaFonte[]
): boolean {
  const docs = documentos.filter((doc) => {
    if (chaveExigenciaRhPadrao(chave) || chaveExigenciaRhPersonalizada(chave)) {
      const grupo = grupoDocumentoRh({
        categoria: doc.categoria,
        identificacao: doc.identificacao,
      });
      if (chaveExigenciaRhPersonalizada(chave)) {
        return doc.categoria === chave;
      }
      return grupo === chave;
    }
    return false;
  });
  return docs.some(documentoRhAtendeCategoria);
}

/** Pendências só das exigências ativas. null = config indisponível. */
export function chavesPendentesDoColaborador(params: {
  exigencias: readonly ExigenciaRhAtiva[] | null;
  documentos: readonly DocumentoRhPendenciaFonte[];
}): string[] | null {
  if (params.exigencias === null) return null;
  const pendentes: string[] = [];
  for (const exigencia of params.exigencias) {
    if (exigenciaAtendeDocumento(exigencia.chave, params.documentos)) continue;
    pendentes.push(exigencia.chave);
  }
  return pendentes;
}

export function colaboradorDocumentacaoLiberada(params: {
  exigencias: readonly ExigenciaRhAtiva[] | null;
  documentos: readonly DocumentoRhPendenciaFonte[];
}): boolean | null {
  const pendentes = chavesPendentesDoColaborador(params);
  if (pendentes === null) return null;
  return pendentes.length === 0;
}

export function contagemEquipeObraDocumental(params: {
  obraId: string;
  alocacoes: readonly AlocacaoRegistro[];
  hoje: string;
  estadoExigencias: EstadoConfigExigenciasRh;
  documentosPorColaborador: Map<string, DocumentoRhPendenciaFonte[]>;
}): { vinculados: number; liberados: number; aguardando: number } {
  const atuais = params.alocacoes.filter(
    (alocacao) =>
      alocacao.obraId === params.obraId && alocacaoEmAndamento(alocacao, params.hoje)
  );
  const pessoas = Array.from(new Set(atuais.map((item) => item.colaboradorId)));
  let liberados = 0;
  for (const colaboradorId of pessoas) {
    const exigencias = exigenciasAtivasDoColaborador(params.estadoExigencias, colaboradorId);
    const liberado = colaboradorDocumentacaoLiberada({
      exigencias,
      documentos: params.documentosPorColaborador.get(colaboradorId) ?? [],
    });
    if (liberado === true) liberados += 1;
  }
  return {
    vinculados: pessoas.length,
    liberados,
    aguardando: Math.max(0, pessoas.length - liberados),
  };
}

export function seedExigenciasPadraoPayload(params: {
  clienteId: string;
  colaboradorId: string;
  ator: string;
}): Array<{
  cliente_id: string;
  colaborador_id: string;
  chave: string;
  nome: string;
  ativa: boolean;
  criado_por: string;
}> {
  return CATEGORIAS_DOCUMENTO_RH.map((item) => ({
    cliente_id: params.clienteId,
    colaborador_id: params.colaboradorId,
    chave: item.id,
    nome: item.nome,
    ativa: true,
    criado_por: params.ator,
  }));
}
