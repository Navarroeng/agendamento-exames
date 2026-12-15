/**
 * Inbox interno Navarro: documentos recebidos do Portal AgroVias.
 * Conferência ≠ liberação documental.
 */

import { formatarDataHoraRh } from "@/lib/documentos-rh";

export type SituacaoDocsClienteRecebido = "pendente" | "conferido" | "invalidado";
export type MotivoInvalidacaoDocsCliente = "substituido" | "removido";
export type AbaDocsClienteRecebidos = "nao_conferidos" | "conferidos";

export type DocsClienteRecebidoFonte = {
  id: string;
  documentoId: string;
  colaboradorId: string;
  colaboradorNome: string;
  identificacao: string;
  categoria: string | null;
  arquivoPath: string;
  arquivoVersao: string;
  recebidoEm: string;
  enviadoPorNome: string;
  situacao: SituacaoDocsClienteRecebido;
  conferidoEm: string | null;
  conferidoPorNome: string | null;
  invalidadoEm: string | null;
  invalidadoMotivo: MotivoInvalidacaoDocsCliente | null;
  arquivoDisponivel: boolean;
};

export type DocsClienteRecebidoLinha = {
  id: string;
  documentoId: string;
  colaborador: string;
  documento: string;
  recebidoEm: string;
  recebidoEmLabel: string;
  enviadoPor: string;
  situacao: SituacaoDocsClienteRecebido;
  conferidoEmLabel: string | null;
  conferidoPor: string | null;
  invalidadoMotivo: MotivoInvalidacaoDocsCliente | null;
  arquivoDisponivel: boolean;
  acionavel: boolean;
};

export const AVISO_CONFERENCIA_DOCUMENTAL =
  "A conferência não altera a liberação documental.";

export const VAZIO_NAO_CONFERIDOS = "Nenhum novo documento para conferir.";

export function rotuloRecebidoEm(iso: string | null | undefined): string {
  const bruto = String(iso ?? "").trim();
  if (!bruto) return "Não informado";
  const data = new Date(bruto);
  if (Number.isNaN(data.getTime())) return "Não informado";
  return formatarDataHoraRh(bruto);
}

function textoComparavel(valor: string): string {
  return valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim()
    .replace(/\s+/g, " ");
}

export function montarLinhaDocsClienteRecebido(
  fonte: DocsClienteRecebidoFonte
): DocsClienteRecebidoLinha {
  const acionavel = fonte.situacao === "pendente" && fonte.arquivoDisponivel;
  return {
    id: fonte.id,
    documentoId: fonte.documentoId,
    colaborador: fonte.colaboradorNome.trim() || "Colaborador",
    documento: fonte.identificacao.trim() || "Documento",
    recebidoEm: fonte.recebidoEm,
    recebidoEmLabel: rotuloRecebidoEm(fonte.recebidoEm),
    enviadoPor: fonte.enviadoPorNome.trim() || "Não informado",
    situacao: fonte.situacao,
    conferidoEmLabel: fonte.conferidoEm ? rotuloRecebidoEm(fonte.conferidoEm) : null,
    conferidoPor: fonte.conferidoPorNome?.trim() || null,
    invalidadoMotivo: fonte.invalidadoMotivo,
    arquivoDisponivel: fonte.arquivoDisponivel,
    acionavel,
  };
}

export function filtrarDocsClienteRecebidos(params: {
  linhas: readonly DocsClienteRecebidoLinha[];
  aba: AbaDocsClienteRecebidos;
  busca?: string | null;
}): DocsClienteRecebidoLinha[] {
  const termo = textoComparavel(String(params.busca ?? ""));
  return params.linhas.filter((linha) => {
    if (params.aba === "nao_conferidos") {
      if (linha.situacao !== "pendente") return false;
    } else if (linha.situacao !== "conferido" && linha.situacao !== "invalidado") {
      return false;
    }
    if (!termo) return true;
    return (
      textoComparavel(linha.colaborador).includes(termo) ||
      textoComparavel(linha.documento).includes(termo) ||
      textoComparavel(linha.enviadoPor).includes(termo)
    );
  });
}

export function ordenarDocsClienteRecebidos(
  linhas: readonly DocsClienteRecebidoLinha[]
): DocsClienteRecebidoLinha[] {
  return [...linhas].sort((a, b) => {
    const ta = Date.parse(a.recebidoEm) || 0;
    const tb = Date.parse(b.recebidoEm) || 0;
    if (tb !== ta) return tb - ta;
    return a.id.localeCompare(b.id);
  });
}

export function paginarDocsClienteRecebidos(params: {
  linhas: readonly DocsClienteRecebidoLinha[];
  pagina: number;
  porPagina: number;
}): { itens: DocsClienteRecebidoLinha[]; total: number; pagina: number; temMais: boolean } {
  const porPagina = Math.max(1, Math.min(50, Math.floor(params.porPagina) || 20));
  const pagina = Math.max(1, Math.floor(params.pagina) || 1);
  const inicio = (pagina - 1) * porPagina;
  const itens = params.linhas.slice(inicio, inicio + porPagina);
  return {
    itens,
    total: params.linhas.length,
    pagina,
    temMais: inicio + itens.length < params.linhas.length,
  };
}

export function rotuloInvalidacao(
  motivo: MotivoInvalidacaoDocsCliente | null | undefined
): string | null {
  if (motivo === "substituido") return "Versão substituída";
  if (motivo === "removido") return "Arquivo removido";
  return null;
}

/** Contagem do card: só pendências acionáveis; falha de fonte → null (não zero). */
export function contagemPendentesDocsCliente(
  total: number | null | undefined
): number | null {
  if (total == null || !Number.isFinite(total) || total < 0) return null;
  return Math.floor(total);
}
