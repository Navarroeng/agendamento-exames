/**
 * ASOs liberados no portal AgroVias = publicações em gestao_plataforma_asos_publicados.
 * “Liberado” = disponibilizado ao cliente pela Navarro (não aptidão nem liberação de obra).
 */

import { formatDateIsoToBR } from "@/lib/agendamento-datetime";

export type AsoLiberadoFonte = {
  id: string;
  agendamentoId: string;
  arquivoNome: string;
  /** ISO completo ou data; null se ausente. */
  publicadoEm: string | null;
};

export type AgendamentoAsoLiberadoFonte = {
  id: string;
  colaborador: string;
  aso: string;
  data: string | null;
  status: string | null;
};

export type AsoLiberadoLinha = {
  id: string;
  agendamentoId: string;
  colaborador: string;
  tipoExame: string;
  liberadoEm: string | null;
  liberadoEmLabel: string;
  nomeDownload: string;
};

export type PeriodoLiberacaoAso = "todas" | "30" | "90" | "ano";

export const PERIODOS_LIBERACAO_ASO: { id: PeriodoLiberacaoAso; label: string }[] = [
  { id: "todas", label: "Todas as datas" },
  { id: "30", label: "Últimos 30 dias" },
  { id: "90", label: "Últimos 90 dias" },
  { id: "ano", label: "Este ano" },
];

function textoComparavel(valor: string): string {
  return valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim()
    .replace(/\s+/g, " ");
}

function dataIsoCalendario(valor: string | null | undefined): string | null {
  const texto = String(valor ?? "").trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(texto) ? texto : null;
}

function instantePublicacao(valor: string | null | undefined): number {
  const bruto = String(valor ?? "").trim();
  if (!bruto) return 0;
  const ms = Date.parse(bruto);
  return Number.isFinite(ms) ? ms : 0;
}

/** Mantém só a publicação mais recente por agendamento (substituição sem coluna vigente). */
export function deduplicarAsosPorAgendamento(
  publicados: readonly AsoLiberadoFonte[]
): AsoLiberadoFonte[] {
  const porAgendamento = new Map<string, AsoLiberadoFonte>();
  for (const item of publicados) {
    const chave = item.agendamentoId.trim();
    if (!chave) continue;
    const atual = porAgendamento.get(chave);
    if (!atual || instantePublicacao(item.publicadoEm) >= instantePublicacao(atual.publicadoEm)) {
      porAgendamento.set(chave, item);
    }
  }
  return Array.from(porAgendamento.values());
}

export function rotuloLiberadoEm(publicadoEm: string | null | undefined): string {
  const dia = dataIsoCalendario(publicadoEm);
  if (!dia) return "Não informado";
  return formatDateIsoToBR(dia);
}

export function nomeAmigavelAsoLiberado(params: {
  colaborador: string;
  tipoExame: string;
  liberadoEm: string | null;
}): string {
  const colaborador = params.colaborador.trim() || "Colaborador";
  const exame = params.tipoExame.trim() || "Exame";
  const data = dataIsoCalendario(params.liberadoEm);
  const dataParte = data ? formatDateIsoToBR(data).replace(/\//g, "-") : "sem-data";
  const base = `ASO - ${colaborador} - ${exame} - ${dataParte}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  return `${base || "ASO"}.pdf`;
}

export function asoNoPeriodo(
  liberadoEm: string | null,
  periodo: PeriodoLiberacaoAso,
  hojeIso: string
): boolean {
  if (periodo === "todas") return true;
  const dia = dataIsoCalendario(liberadoEm);
  if (!dia) return false;
  if (periodo === "ano") return dia.slice(0, 4) === hojeIso.slice(0, 4);
  const hoje = new Date(`${hojeIso}T12:00:00`);
  const liberacao = new Date(`${dia}T12:00:00`);
  if (!Number.isFinite(hoje.getTime()) || !Number.isFinite(liberacao.getTime())) return false;
  const dias = periodo === "30" ? 30 : 90;
  const limite = new Date(hoje);
  limite.setDate(limite.getDate() - dias);
  return liberacao >= limite && liberacao <= hoje;
}

export function montarLinhasAsosLiberados(params: {
  publicados: readonly AsoLiberadoFonte[];
  agendamentos: readonly AgendamentoAsoLiberadoFonte[];
}): AsoLiberadoLinha[] {
  const porId = new Map(
    params.agendamentos.map((item) => [item.id, item] as const)
  );
  const vigentes = deduplicarAsosPorAgendamento(params.publicados);
  const linhas: AsoLiberadoLinha[] = [];
  for (const publicado of vigentes) {
    const agendamento = porId.get(publicado.agendamentoId);
    if (!agendamento) continue;
    const status = String(agendamento.status ?? "")
      .trim()
      .toLocaleLowerCase("pt-BR")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    if (status === "cancelado") continue;
    const colaborador = agendamento.colaborador.trim() || "Colaborador";
    const tipoExame = agendamento.aso.trim() || "Exame";
    const liberadoEm = dataIsoCalendario(publicado.publicadoEm);
    linhas.push({
      id: publicado.id,
      agendamentoId: publicado.agendamentoId,
      colaborador,
      tipoExame,
      liberadoEm,
      liberadoEmLabel: rotuloLiberadoEm(publicado.publicadoEm),
      nomeDownload: nomeAmigavelAsoLiberado({
        colaborador,
        tipoExame,
        liberadoEm,
      }),
    });
  }
  linhas.sort((a, b) => {
    const ta = instantePublicacao(a.liberadoEm);
    const tb = instantePublicacao(b.liberadoEm);
    if (tb !== ta) return tb - ta;
    return a.colaborador.localeCompare(b.colaborador, "pt-BR") || a.id.localeCompare(b.id);
  });
  return linhas;
}

export function filtrarLinhasAsosLiberados(params: {
  linhas: readonly AsoLiberadoLinha[];
  busca: string;
  periodo: PeriodoLiberacaoAso;
  hoje: string;
}): AsoLiberadoLinha[] {
  const termo = textoComparavel(params.busca);
  return params.linhas.filter((linha) => {
    if (!asoNoPeriodo(linha.liberadoEm, params.periodo, params.hoje)) return false;
    if (!termo) return true;
    return (
      textoComparavel(linha.colaborador).includes(termo) ||
      textoComparavel(linha.tipoExame).includes(termo)
    );
  });
}

export function paginarLinhasAsosLiberados(params: {
  linhas: readonly AsoLiberadoLinha[];
  pagina: number;
  porPagina: number;
}): { itens: AsoLiberadoLinha[]; total: number; pagina: number; temMais: boolean } {
  const porPagina = Math.max(1, Math.floor(params.porPagina) || 20);
  const total = params.linhas.length;
  const maxPagina = Math.max(1, Math.ceil(total / porPagina) || 1);
  const pagina = Math.min(Math.max(1, Math.floor(params.pagina) || 1), maxPagina);
  const inicio = (pagina - 1) * porPagina;
  return {
    itens: params.linhas.slice(inicio, inicio + porPagina),
    total,
    pagina,
    temMais: inicio + porPagina < total,
  };
}
