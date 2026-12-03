/**
 * Riscos Psicossociais — fluxo pós-Implantação.
 *
 * Entrada automática: Implantação concluída E Pacote completo - SST.
 * Laudo pontual exclusivo (AET / Insalubridade) nunca entra neste fluxo.
 * A 1ª aba "Laudos SST" é automática e deriva do status real de Laudos SST
 * (não é persistida em campo próprio para evitar divergência).
 */

import type { ImplantacaoProcesso } from "@/lib/implantacao-clientes";
import {
  isImplantacaoProntaParaEncaminhamento,
  isLaudosSstConcluido,
  type LaudosSstProcesso,
  type OrcamentoLaudosSstRecord,
} from "@/lib/laudos-sst";
import { isFluxoLaudoPontual } from "@/lib/servico-laudo-pontual";
import { EMPTY_LAUDOS_WORKFLOW } from "@/lib/laudos-sst-etapas";
import { filterByEtapaEntradaMes } from "@/lib/etapa-entrada";
import { LISTAGEM_MES_VAZIO_MSG, type YearMonth } from "@/lib/listagem-meses";
import {
  isListaPresencaEtapaConcluida,
  mapListaPresencaFromTracking,
  resolverEtapaAtualListaPresenca,
  type RiscosListaPresencaDados,
} from "@/lib/riscos-lista-presenca";
import {
  isPesquisaEfetivamenteAberta,
  type RiscosCampanhaRecord,
} from "@/lib/riscos-campanha";
import { isPrazoEncerrado } from "@/lib/riscos-campanha-ciclo";
import {
  resolverCancelamentoProcessoRiscos,
} from "@/lib/riscos-processo-cancelamento";
import {
  isPausaAdministrativaAtiva,
  labelPausaSituacaoRiscos,
  resolverPausaProcessoRiscos,
  type RiscosPausaSituacao,
} from "@/lib/riscos-processo-pausa";
import {
  exigeLaudosSstPorOrigem,
  isOrigemManualCliente,
  normalizeRiscosCampanhaOrigem,
  escolherCampanhaParaProgresso,
  RISCOS_CAMPANHA_ORIGEM,
  type RiscosCampanhaOrigem,
} from "@/lib/riscos-campanha-origem";
import type { RiscosParticipanteStatus } from "@/lib/riscos-campanha-participantes";
import { normalizeSearchText } from "@/lib/text-normalize";
import { isRelatorioEnvioEfetivamenteConfirmado } from "@/lib/riscos-relatorio-envio";

/**
 * Etapas do fluxo na UI (sem a etapa automática de Laudos SST).
 * Progresso é derivado de fatos reais — não de `tracking.etapas_concluidas`.
 * A coluna ETAPA ATUAL não usa `cadastro_colaboradores`/`link_enviado`:
 * após a lista recebida, exibe "Abrir pesquisa" até a pesquisa ser aberta.
 */
export const RISCOS_PSICOSSOCIAIS_ETAPAS_MANUAIS = [
  { id: "lista_presenca", label: "Conferir colaboradores" },
  { id: "cadastro_colaboradores", label: "Cadastro dos Colaboradores" },
  { id: "link_enviado", label: "Link enviado" },
  { id: "aguardando_respostas", label: "Aguardando respostas" },
  { id: "relatorio_gerado", label: "Relatório gerado" },
  { id: "finalizado", label: "Finalizado" },
] as const;

export type RiscosPsicossociaisEtapaManualId =
  (typeof RISCOS_PSICOSSOCIAIS_ETAPAS_MANUAIS)[number]["id"];

/**
 * IDs aceitos em `orcamento_riscos_psicossociais.etapa_atual` (constraint do banco).
 * Mantidos para persistência da lista; o progresso exibido não depende deles.
 */
export const RISCOS_PSICOSSOCIAIS_ETAPAS_PERSISTIDAS = [
  "lista_presenca",
  "cadastro_empresa",
  "envio_qr_code",
  "preenchimento_finalizado",
  "laudo_elaborado",
  "enviado_cliente",
] as const;

export type RiscosPsicossociaisEtapaPersistidaId =
  (typeof RISCOS_PSICOSSOCIAIS_ETAPAS_PERSISTIDAS)[number];

/** Sequência completa na UI (inclui etapa automática dependente de Laudos SST). */
export const RISCOS_PSICOSSOCIAIS_ETAPAS = [
  {
    id: "laudos_sst",
    label: "Aguardando Laudos SST",
    automatica: true as const,
  },
  ...RISCOS_PSICOSSOCIAIS_ETAPAS_MANUAIS.map((e) => ({
    ...e,
    automatica: false as const,
  })),
] as const;

export type RiscosPsicossociaisEtapaId =
  (typeof RISCOS_PSICOSSOCIAIS_ETAPAS)[number]["id"];

/**
 * IDs da coluna ETAPA ATUAL. `lista_presenca` permanece no progresso;
 * na listagem, enquanto não confirmada, a etapa é `conferir_colaboradores`.
 * `cadastro_colaboradores` e `link_enviado` continuam no progresso, mas a
 * listagem unifica os dois em `abrir_pesquisa` até a pesquisa ser aberta.
 * Com 100% de respostas e sem relatório persistido, a etapa atual é
 * `gerar_relatorio` — `finalizado` só após o snapshot em `riscos_relatorios`.
 */
export const RISCOS_PSICOSSOCIAIS_ETAPA_ATUAL_ORDEM = [
  "laudos_sst",
  "conferir_colaboradores",
  "abrir_pesquisa",
  "aguardando_respostas",
  "gerar_relatorio",
  "relatorio_gerado",
  "finalizado",
] as const;

export type RiscosPsicossociaisEtapaAtualId =
  | (typeof RISCOS_PSICOSSOCIAIS_ETAPA_ATUAL_ORDEM)[number]
  | "solicitar_lista_presenca"
  | "lista_presenca_solicitada"
  | "lista_presenca"
  | "cadastro_colaboradores"
  | "link_enviado"
  | "cancelado";

export type RiscosPsicossociaisStatus =
  | "em_andamento"
  | "concluido"
  | "cancelado";

export const RISCOS_PSICOSSOCIAIS_TOTAL_ETAPAS_MANUAIS =
  RISCOS_PSICOSSOCIAIS_ETAPAS_MANUAIS.length;

/** Total no fluxo automático (1 Laudo SST + 5 etapas). */
export const RISCOS_PSICOSSOCIAIS_TOTAL_ETAPAS =
  RISCOS_PSICOSSOCIAIS_ETAPAS.length;

export const RISCOS_PSICOSSOCIAIS_ETAPA_LABELS: Record<
  RiscosPsicossociaisEtapaAtualId,
  string
> = {
  ...(Object.fromEntries(
    RISCOS_PSICOSSOCIAIS_ETAPAS.map((e) => [e.id, e.label])
  ) as Record<RiscosPsicossociaisEtapaId, string>),
  conferir_colaboradores: "Conferir colaboradores",
  solicitar_lista_presenca: "Conferir colaboradores",
  lista_presenca_solicitada: "Conferir colaboradores",
  abrir_pesquisa: "Abrir pesquisa",
  cadastro_colaboradores: "Abrir pesquisa",
  link_enviado: "Abrir pesquisa",
  gerar_relatorio: "Gerar Relatório",
  relatorio_gerado: "Relatório gerado",
  cancelado: "Cancelado",
};

/** Tamanho/forma do badge — só o tom muda por etapa. */
export const RISCOS_ETAPA_BADGE_BASE =
  "inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-extrabold";

/**
 * Variante visual única da coluna ETAPA ATUAL (fundo claro + texto mais escuro).
 * Não altera o cálculo da etapa — apenas a cor do badge.
 */
export const RISCOS_PSICOSSOCIAIS_ETAPA_BADGE_TONE: Record<
  RiscosPsicossociaisEtapaAtualId,
  string
> = {
  laudos_sst: "bg-[#f1f5f9] text-[#475569]",
  conferir_colaboradores: "bg-[#ffedd5] text-[#c2410c]",
  solicitar_lista_presenca: "bg-[#ffedd5] text-[#c2410c]",
  lista_presenca_solicitada: "bg-[#ffedd5] text-[#c2410c]",
  lista_presenca: "bg-[#E8EEFF] text-[#3F51D7]",
  abrir_pesquisa: "bg-[#f3e8ff] text-[#7e22ce]",
  cadastro_colaboradores: "bg-[#f3e8ff] text-[#7e22ce]",
  link_enviado: "bg-[#f3e8ff] text-[#7e22ce]",
  aguardando_respostas: "bg-[#eff6ff] text-[#1d4ed8]",
  gerar_relatorio: "bg-[#fef3c7] text-[#b45309]",
  relatorio_gerado: "bg-[#ede9fe] text-[#6d28d9]",
  finalizado: "bg-brand-green-soft text-brand-green",
  cancelado: "bg-[#fef2f2] text-brand-red",
};

/** Tons do overlay administrativo (não entram na ordem de etapas). */
export const RISCOS_PAUSA_BADGE_TONE: Record<RiscosPausaSituacao, string> = {
  sem_retorno: "bg-[#fde68a] text-[#92400e]",
  adiado_cliente: "bg-[#e2e8f0] text-[#475569]",
};

export function riscosPsicossociaisEtapaAtualBadgeClass(
  etapaAtual: RiscosPsicossociaisEtapaAtualId,
  status: RiscosPsicossociaisStatus,
  pausaSituacao?: RiscosPausaSituacao | null
): string {
  if (
    status !== "cancelado" &&
    etapaAtual !== "cancelado" &&
    isPausaAdministrativaAtiva(pausaSituacao)
  ) {
    return `${RISCOS_ETAPA_BADGE_BASE} ${RISCOS_PAUSA_BADGE_TONE[pausaSituacao]}`;
  }
  const toneKey: RiscosPsicossociaisEtapaAtualId =
    status === "cancelado" || etapaAtual === "cancelado"
      ? "cancelado"
      : status === "concluido" || etapaAtual === "finalizado"
        ? "finalizado"
        : etapaAtual;
  const tone =
    RISCOS_PSICOSSOCIAIS_ETAPA_BADGE_TONE[toneKey] ??
    RISCOS_PSICOSSOCIAIS_ETAPA_BADGE_TONE.aguardando_respostas;
  return `${RISCOS_ETAPA_BADGE_BASE} ${tone}`;
}

/** Tracking persistido: etapas manuais persistíveis (0–6 no banco atual). */
export interface OrcamentoRiscosPsicossociaisRecord {
  orcamento_id: string;
  etapa_atual: RiscosPsicossociaisEtapaPersistidaId;
  etapas_concluidas: number;
  status?: RiscosPsicossociaisStatus | null;
  entrada_em?: string | null;
  concluido_em?: string | null;
  created_at?: string;
  updated_at?: string;
  lista_solicitada?: boolean | null;
  lista_solicitada_em?: string | null;
  lista_solicitada_email?: string | null;
  lista_solicitada_por?: string | null;
  lista_solicitada_registrado_em?: string | null;
  lista_recebida?: boolean | null;
  lista_anexo_path?: string | null;
  lista_anexo_nome?: string | null;
  lista_anexo_tipo?: string | null;
  lista_anexo_tamanho?: number | null;
  lista_recebida_em?: string | null;
  lista_recebida_por?: string | null;
  lista_confirmada?: boolean | null;
  lista_confirmada_em?: string | null;
  lista_confirmada_por?: string | null;
  lista_confirmacao_hash?: string | null;
  cancelado_em?: string | null;
  cancelado_por?: string | null;
  motivo_cancelamento?: string | null;
  pausa_situacao?: RiscosPausaSituacao | string | null;
  pausa_em?: string | null;
  pausa_por?: string | null;
  pausa_observacao?: string | null;
}

export interface RiscosPsicossociaisProcesso {
  /**
   * Chave estável na UI: orçamento.id (fluxo normal) ou campanha.id (manual).
   */
  processoKey: string;
  origem: RiscosCampanhaOrigem;
  /** Laudos SST só existe no fluxo normal. */
  exigeLaudosSst: boolean;
  implantacao: ImplantacaoProcesso;
  laudos: LaudosSstProcesso;
  etapaAtual: RiscosPsicossociaisEtapaAtualId;
  /** Progresso total exibido (0–N), conforme origem. */
  etapasConcluidas: number;
  /** Etapas do fluxo (sem Laudo SST) já concluídas. */
  etapasManuaisConcluidas: number;
  totalEtapas: number;
  progressoLabel: string;
  /** Percentual 0–100 das etapas concluídas. */
  progressoPercentual: number;
  status: RiscosPsicossociaisStatus;
  /** Se a aba automática Laudos SST está concluída (derivado do módulo Laudos). */
  laudosSstConcluido: boolean;
  /** Lista de presença concluída (solicitação + recebimento com anexo). */
  listaPresencaConcluida: boolean;
  listaPresenca: RiscosListaPresencaDados;
  /** Campanha de avaliação vinculada ao processo (se já criada). */
  campanha: RiscosCampanhaRecord | null;
  /** Participantes ativos (não removidos) — base do progresso. */
  participantesCadastrados: number;
  /** Participantes com status operacional Concluído (`respondido`). */
  participantesRespondidos: number;
  /** Relatório final efetivamente gerado (não confundir com campanha encerrada
   * nem com 100% de respostas). Fonte: registro em `riscos_relatorios`.
   */
  relatorioGerado: boolean;
  /** `gerado_em` do relatório atual (grandfather / portal). */
  relatorioGeradoEm: string | null;
  /** Confirmação explícita de envio (`relatorio_enviado_em`). */
  relatorioEnvioConfirmado: boolean;
  relatorioEnviadoEm: string | null;
  /**
   * Data de entrada em Riscos (= entrada simultânea com Laudos, na conclusão
   * da Implantação). Não muda quando Laudos é concluído depois.
   */
  dataEntrada: string | null;
  /** Data real de conclusão do tracking, se existir. */
  concluidoEm: string | null;
  canceladoEm: string | null;
  canceladoPor: string | null;
  motivoCancelamento: string | null;
  /** Overlay administrativo — não altera etapas nem status operacional. */
  pausaSituacao: RiscosPausaSituacao | null;
  pausaEm: string | null;
  pausaPor: string | null;
  pausaObservacao: string | null;
}

export type RiscosProgressoParticipanteInput = {
  status: RiscosParticipanteStatus | string;
};

export type BuildRiscosProcessoOpts = {
  origem?: RiscosCampanhaOrigem;
  /** Status dos participantes ativos (sem removidos). */
  participantes?: readonly RiscosProgressoParticipanteInput[];
  /** Fallback quando a lista completa não é recarregada. */
  participantesCadastrados?: number;
  participantesRespondidos?: number;
  /** Relatório final gerado — default false até existir geração real. */
  relatorioGerado?: boolean;
  relatorioGeradoEm?: string | null;
  relatorioEnviadoEm?: string | null;
};

export interface RiscosPsicossociaisFilters {
  busca: string;
  responsavel: string;
}

export const EMPTY_RISCOS_PSICOSSOCIAIS_FILTERS: RiscosPsicossociaisFilters = {
  busca: "",
  responsavel: "",
};

export function isRiscosPsicossociaisEtapaManualId(
  value: string
): value is RiscosPsicossociaisEtapaManualId {
  return RISCOS_PSICOSSOCIAIS_ETAPAS_MANUAIS.some((e) => e.id === value);
}

export function isRiscosPsicossociaisEtapaPersistidaId(
  value: string
): value is RiscosPsicossociaisEtapaPersistidaId {
  return (RISCOS_PSICOSSOCIAIS_ETAPAS_PERSISTIDAS as readonly string[]).includes(
    value
  );
}

export function isRiscosPsicossociaisEtapaAtualId(
  value: string
): value is RiscosPsicossociaisEtapaAtualId {
  return (
    (RISCOS_PSICOSSOCIAIS_ETAPA_ATUAL_ORDEM as readonly string[]).includes(
      value
    ) ||
    value === "lista_presenca" ||
    value === "solicitar_lista_presenca" ||
    value === "lista_presenca_solicitada" ||
    value === "cadastro_colaboradores" ||
    value === "link_enviado" ||
    value === "cancelado"
  );
}

export function isRiscosPsicossociaisEtapaId(
  value: string
): value is RiscosPsicossociaisEtapaId {
  return RISCOS_PSICOSSOCIAIS_ETAPAS.some((e) => e.id === value);
}

export function isEtapaListaPresencaListagem(
  etapaId: string | null | undefined
): boolean {
  return (
    etapaId === "lista_presenca" ||
    etapaId === "conferir_colaboradores" ||
    etapaId === "solicitar_lista_presenca" ||
    etapaId === "lista_presenca_solicitada"
  );
}

export function isEtapaAbrirPesquisaListagem(
  etapaId: string | null | undefined
): boolean {
  return (
    etapaId === "abrir_pesquisa" ||
    etapaId === "cadastro_colaboradores" ||
    etapaId === "link_enviado"
  );
}

/** Destaca na barra de progresso a etapa correspondente à ETAPA ATUAL. */
export function isEtapaBarraProgressoAtual(
  etapaId: string,
  etapaAtual: RiscosPsicossociaisEtapaAtualId,
  etapaIndex: number,
  etapasConcluidas: number
): boolean {
  if (etapaId === "lista_presenca" && isEtapaListaPresencaListagem(etapaAtual)) {
    return true;
  }
  if (isEtapaAbrirPesquisaListagem(etapaAtual)) {
    return (
      (etapaId === "cadastro_colaboradores" || etapaId === "link_enviado") &&
      etapaIndex === etapasConcluidas
    );
  }
  if (etapaAtual === "gerar_relatorio") {
    return etapaId === "relatorio_gerado";
  }
  if (etapaAtual === "relatorio_gerado") {
    return etapaId === "relatorio_gerado";
  }
  return etapaId === etapaAtual;
}

export function labelEtapaAtualProcessoRiscos(
  processo: Pick<RiscosPsicossociaisProcesso, "status" | "etapaAtual"> & {
    campanha?: RiscosPsicossociaisProcesso["campanha"];
    pausaSituacao?: RiscosPsicossociaisProcesso["pausaSituacao"];
  }
): string {
  if (processo.status === "cancelado" || processo.etapaAtual === "cancelado") {
    return RISCOS_PSICOSSOCIAIS_ETAPA_LABELS.cancelado;
  }
  if (isPausaAdministrativaAtiva(processo.pausaSituacao)) {
    return labelPausaSituacaoRiscos(processo.pausaSituacao);
  }
  if (processo.status === "concluido" || processo.etapaAtual === "finalizado") {
    return RISCOS_PSICOSSOCIAIS_ETAPA_LABELS.finalizado;
  }
  if (processo.etapaAtual === "relatorio_gerado") {
    return RISCOS_PSICOSSOCIAIS_ETAPA_LABELS.relatorio_gerado;
  }
  const base = RISCOS_PSICOSSOCIAIS_ETAPA_LABELS[processo.etapaAtual];
  if (
    processo.etapaAtual === "aguardando_respostas" &&
    isPrazoEncerrado(processo.campanha)
  ) {
    return "Aguardando respostas — prazo encerrado";
  }
  return base;
}

export function isRiscosEtapaAutomatica(
  etapaId: RiscosPsicossociaisEtapaId
): boolean {
  return etapaId === "laudos_sst";
}

/** Etapas exibidas / contadas conforme a origem do processo. */
export function getEtapasRiscosPorOrigem(
  origem: RiscosCampanhaOrigem | string | null | undefined
): readonly (typeof RISCOS_PSICOSSOCIAIS_ETAPAS)[number][] {
  if (exigeLaudosSstPorOrigem(origem)) {
    return RISCOS_PSICOSSOCIAIS_ETAPAS;
  }
  return RISCOS_PSICOSSOCIAIS_ETAPAS.filter((e) => e.id !== "laudos_sst");
}

export function getTotalEtapasRiscosPorOrigem(
  origem: RiscosCampanhaOrigem | string | null | undefined
): number {
  return getEtapasRiscosPorOrigem(origem).length;
}

/**
 * Posição da etapa atual na sequência da coluna ETAPA ATUAL.
 * `lista_presenca` e os ids antigos de solicitação contam como "Conferir colaboradores".
 * Cadastro/link enviado legado contam como "Abrir pesquisa".
 */
export function indiceEtapaAtualRiscos(
  etapaId: RiscosPsicossociaisEtapaAtualId | string | null | undefined
): number {
  const id =
    etapaId === "lista_presenca" ||
    etapaId === "solicitar_lista_presenca" ||
    etapaId === "lista_presenca_solicitada"
      ? "conferir_colaboradores"
      : isEtapaAbrirPesquisaListagem(etapaId)
        ? "abrir_pesquisa"
        : etapaId;
  return RISCOS_PSICOSSOCIAIS_ETAPA_ATUAL_ORDEM.findIndex((e) => e === id);
}

/** Cadastro concluído quando há pelo menos 1 participante ativo na campanha atual. */
export function isCadastroColaboradoresConcluido(input: {
  participantesCadastrados: number;
  /** @deprecated Ignorado — regra atual não usa quantidade prevista. */
  quantidadePrevista?: number | null | undefined;
}): boolean {
  return Math.max(0, Number(input.participantesCadastrados) || 0) >= 1;
}

/** Link enviado (progresso): pesquisa efetivamente aberta (ou já encerrada). */
export function isLinkEnviadoConcluido(
  campanhaStatus: string | null | undefined
): boolean {
  return isPesquisaEfetivamenteAberta(campanhaStatus);
}

/**
 * Aguardando respostas: concluída somente quando TODOS os participantes
 * ativos estão Concluído (`respondido`). Pendente ou Iniciado mantém a etapa.
 */
export function isAguardandoRespostasConcluido(input: {
  participantesCadastrados: number;
  participantesRespondidos: number;
}): boolean {
  if (input.participantesCadastrados < 1) return false;
  return input.participantesRespondidos >= input.participantesCadastrados;
}

/** @deprecated Use `isAguardandoRespostasConcluido`. */
export function isQuestionarioFinalizadoConcluido(input: {
  participantesCadastrados: number;
  participantesRespondidos: number;
}): boolean {
  return isAguardandoRespostasConcluido(input);
}

/**
 * Fato persistido de relatório final (tabela `riscos_relatorios`).
 * Não usa 100% de respostas, campanha encerrada nem clique no botão.
 */
export function isRelatorioFinalGerado(input: {
  existeRegistro?: boolean | null;
  relatorioId?: string | null;
  geradoEm?: string | null;
  status?: string | null;
}): boolean {
  if (input.existeRegistro === true) return true;
  if ((input.relatorioId ?? "").trim()) return true;
  if ((input.geradoEm ?? "").trim()) return true;
  const status = (input.status ?? "").trim().toLowerCase();
  return status === "gerado";
}

export function contarParticipantesParaProgresso(
  participantes: readonly RiscosProgressoParticipanteInput[] | null | undefined
): { cadastrados: number; respondidos: number } {
  if (!participantes?.length) {
    return { cadastrados: 0, respondidos: 0 };
  }
  let cadastrados = 0;
  let respondidos = 0;
  for (const p of participantes) {
    const status = String(p.status ?? "");
    if (status === "removido") continue;
    cadastrados += 1;
    if (status === "respondido") respondidos += 1;
  }
  return { cadastrados, respondidos };
}

function resolveContagemParticipantes(opts?: BuildRiscosProcessoOpts): {
  cadastrados: number;
  respondidos: number;
} {
  if (opts?.participantes) {
    return contarParticipantesParaProgresso(opts.participantes);
  }
  return {
    cadastrados: Math.max(0, Number(opts?.participantesCadastrados) || 0),
    respondidos: Math.max(0, Number(opts?.participantesRespondidos) || 0),
  };
}

/**
 * Calcula etapa atual e progresso a partir dos fatos do processo
 * (sem usar `tracking.etapas_concluidas` / `tracking.etapa_atual`).
 */
export function calcularProgressoEtapasRiscos(input: {
  origem: RiscosCampanhaOrigem | string | null | undefined;
  laudosSstConcluido: boolean;
  listaPresencaConcluida: boolean;
  listaPresenca?: RiscosListaPresencaDados | null;
  quantidadePrevista: number | null | undefined;
  participantesCadastrados: number;
  participantesRespondidos: number;
  campanhaStatus: RiscosCampanhaRecord["status"] | string | null | undefined;
  relatorioGerado: boolean;
  relatorioGeradoEm?: string | null;
  relatorioEnviadoEm?: string | null;
}): {
  etapaAtual: RiscosPsicossociaisEtapaAtualId;
  etapasConcluidas: number;
  etapasManuaisConcluidas: number;
  totalEtapas: number;
  progressoLabel: string;
  progressoPercentual: number;
  status: RiscosPsicossociaisStatus;
} {
  const exigeLaudos = exigeLaudosSstPorOrigem(input.origem);
  const etapas = getEtapasRiscosPorOrigem(input.origem);
  const totalEtapas = etapas.length;

  const cadastroOk = isCadastroColaboradoresConcluido({
    participantesCadastrados: input.participantesCadastrados,
  });
  const linkOk = isLinkEnviadoConcluido(input.campanhaStatus);
  const aguardandoOk = isAguardandoRespostasConcluido({
    participantesCadastrados: input.participantesCadastrados,
    participantesRespondidos: input.participantesRespondidos,
  });
  const relatorioOk = isRelatorioFinalGerado({
    existeRegistro: input.relatorioGerado === true,
    geradoEm: input.relatorioGeradoEm,
  });
  const envioConfirmadoOk = isRelatorioEnvioEfetivamenteConfirmado({
    relatorioGerado: relatorioOk,
    relatorioGeradoEm: input.relatorioGeradoEm,
    relatorioEnviadoEm: input.relatorioEnviadoEm,
  });

  const concluidaPorId: Record<RiscosPsicossociaisEtapaId, boolean> = {
    laudos_sst: !exigeLaudos || input.laudosSstConcluido,
    lista_presenca:
      input.listaPresencaConcluida ||
      isPesquisaEfetivamenteAberta(input.campanhaStatus),
    cadastro_colaboradores: cadastroOk,
    link_enviado: linkOk,
    aguardando_respostas: aguardandoOk,
    relatorio_gerado: relatorioOk,
    finalizado: envioConfirmadoOk,
  };

  let etapasConcluidas = 0;
  let etapaAtual: RiscosPsicossociaisEtapaAtualId =
    etapas[0]?.id ?? "conferir_colaboradores";

  for (const etapa of etapas) {
    if (concluidaPorId[etapa.id]) {
      etapasConcluidas += 1;
      continue;
    }
    etapaAtual = etapa.id;
    break;
  }

  if (etapasConcluidas >= totalEtapas) {
    etapaAtual = "finalizado";
    etapasConcluidas = totalEtapas;
  } else if (etapaAtual === "finalizado" || etapaAtual === "relatorio_gerado") {
    etapaAtual = relatorioOk ? "relatorio_gerado" : "gerar_relatorio";
  } else if (etapaAtual === "lista_presenca") {
    etapaAtual = resolverEtapaAtualListaPresenca(input.listaPresenca);
  } else if (
    etapaAtual === "cadastro_colaboradores" ||
    etapaAtual === "link_enviado"
  ) {
    etapaAtual = "abrir_pesquisa";
  }

  const etapasManuaisConcluidas = exigeLaudos
    ? Math.max(0, etapasConcluidas - (concluidaPorId.laudos_sst ? 1 : 0))
    : etapasConcluidas;

  const progressoPercentual =
    totalEtapas > 0
      ? Math.round((etapasConcluidas / totalEtapas) * 100)
      : 0;

  return {
    etapaAtual,
    etapasConcluidas,
    etapasManuaisConcluidas,
    totalEtapas,
    progressoLabel: `${etapasConcluidas} de ${totalEtapas}`,
    progressoPercentual,
    status: etapasConcluidas >= totalEtapas ? "concluido" : "em_andamento",
  };
}

/**
 * Encaminhamento automático da Implantação para Riscos:
 * implantação pronta (concluída ou treinamento agendado) e Pacote completo - SST.
 * Não acompanha a liberação antecipada de Laudos SST após a visita.
 * Inclusão manual (`origem = manual_cliente`) não usa esta função.
 */
export function isProcessoElegivelRiscosPsicossociais(
  implantacao: ImplantacaoProcesso
): boolean {
  if (isFluxoLaudoPontual(implantacao.fluxoImplantacao)) return false;
  if (!isImplantacaoProntaParaEncaminhamento(implantacao)) return false;
  return Boolean(implantacao.possuiPacoteCompletoSst);
}

/** Tracking automático com trabalho real (não só lista_presenca vazia). */
export function riscosTrackingTemTrabalhoReal(
  tracking: OrcamentoRiscosPsicossociaisRecord | null | undefined
): boolean {
  if (!tracking) return false;
  if (tracking.status === "concluido" || tracking.status === "cancelado") {
    return true;
  }
  if (Number(tracking.etapas_concluidas) > 0) return true;
  const etapa = (tracking.etapa_atual ?? "").trim();
  if (etapa && etapa !== "lista_presenca") return true;
  if (tracking.lista_solicitada === true) return true;
  if (tracking.lista_recebida === true) return true;
  if ((tracking.lista_anexo_path ?? "").trim()) return true;
  return false;
}

export function isProcessoVisivelRiscosAutomatico(
  implantacao: ImplantacaoProcesso,
  tracking: OrcamentoRiscosPsicossociaisRecord | null | undefined,
  temCampanha?: boolean
): boolean {
  if (tracking?.status === "cancelado") return true;
  if (isProcessoElegivelRiscosPsicossociais(implantacao)) return true;
  if (
    implantacao.orcamento.status === "cancelado" ||
    implantacao.orcamento.status === "contrato_encerrado" ||
    implantacao.etapaAtual === "contrato_encerrado" ||
    implantacao.etapaAtual === "treinamento_cancelado"
  ) {
    return false;
  }
  if (temCampanha) return true;
  return riscosTrackingTemTrabalhoReal(tracking);
}

/** @deprecated Use isProcessoElegivelRiscosPsicossociais(implantacao). */
export function isProcessoElegivelRiscosPsicossociaisPorLaudos(
  laudos: LaudosSstProcesso,
  trackingLaudos: OrcamentoLaudosSstRecord | null
): boolean {
  if (isFluxoLaudoPontual(laudos.implantacao.fluxoImplantacao)) return false;
  if (laudos.laudoPontualKind) return false;
  if (laudos.status === "concluido") return true;
  return isLaudosSstConcluido(trackingLaudos);
}

/**
 * Liberação sequencial das etapas:
 * Laudos SST (quando a origem exige) → Lista de Presença → Cadastro e demais.
 * Inclusão manual (`exigeLaudosSst === false`) não espera Laudos SST.
 */
export function isRiscosEtapaLiberadaByFluxo(
  processo: Pick<
    RiscosPsicossociaisProcesso,
    | "laudosSstConcluido"
    | "listaPresencaConcluida"
    | "exigeLaudosSst"
    | "status"
    | "etapaAtual"
  >,
  etapaId: RiscosPsicossociaisEtapaId
): boolean {
  if (processo.status === "cancelado" || processo.etapaAtual === "cancelado") {
    return false;
  }
  if (etapaId === "laudos_sst") return true;
  const exigeLaudos = processo.exigeLaudosSst !== false;
  if (exigeLaudos && !processo.laudosSstConcluido) {
    return false;
  }
  if (etapaId === "lista_presenca") return true;
  return processo.listaPresencaConcluida;
}

/** Mesma regra de `isRiscosEtapaLiberadaByFluxo` (fluxo de produção). */
export function isRiscosEtapaLiberada(
  processo: Pick<
    RiscosPsicossociaisProcesso,
    | "laudosSstConcluido"
    | "listaPresencaConcluida"
    | "exigeLaudosSst"
    | "status"
    | "etapaAtual"
  >,
  etapaId: RiscosPsicossociaisEtapaId
): boolean {
  return isRiscosEtapaLiberadaByFluxo(processo, etapaId);
}

export function mensagemBloqueioEtapaRiscos(
  processo: Pick<
    RiscosPsicossociaisProcesso,
    | "laudosSstConcluido"
    | "listaPresencaConcluida"
    | "exigeLaudosSst"
    | "status"
    | "etapaAtual"
  >,
  etapaId: RiscosPsicossociaisEtapaId
): string | null {
  if (processo.status === "cancelado" || processo.etapaAtual === "cancelado") {
    return "Processo cancelado. O histórico permanece disponível somente para consulta.";
  }
  if (isRiscosEtapaLiberada(processo, etapaId)) return null;
  const exigeLaudos = processo.exigeLaudosSst !== false;
  if (exigeLaudos && !processo.laudosSstConcluido) {
    return "Aguardando finalização do processo de Laudos SST.";
  }
  return "Confirme a lista de colaboradores da pesquisa antes de continuar.";
}

export function aplicarEstadoCanceladoProcesso(
  processo: RiscosPsicossociaisProcesso,
  cancelamento: {
    canceladoEm: string | null;
    canceladoPor: string | null;
    motivoCancelamento: string | null;
  },
  campanha?: RiscosCampanhaRecord | null
): RiscosPsicossociaisProcesso {
  return {
    ...processo,
    campanha: campanha === undefined ? processo.campanha : campanha,
    status: "cancelado",
    etapaAtual: "cancelado",
    canceladoEm: cancelamento.canceladoEm,
    canceladoPor: cancelamento.canceladoPor,
    motivoCancelamento: cancelamento.motivoCancelamento,
    pausaSituacao: null,
    pausaEm: null,
    pausaPor: null,
    pausaObservacao: null,
  };
}

export function buildRiscosPsicossociaisProcesso(
  laudos: LaudosSstProcesso,
  tracking: OrcamentoRiscosPsicossociaisRecord | null,
  campanha: RiscosCampanhaRecord | null = null,
  opts?: BuildRiscosProcessoOpts
): RiscosPsicossociaisProcesso {
  const origem = normalizeRiscosCampanhaOrigem(
    opts?.origem ?? campanha?.origem ?? RISCOS_CAMPANHA_ORIGEM.orcamento
  );
  const exigeLaudosSst = exigeLaudosSstPorOrigem(origem);
  const cancelamento = resolverCancelamentoProcessoRiscos({
    tracking,
    campanha,
    origem,
  });
  /** Cancelada nunca entra no progresso — salvo processo já cancelado (consulta). */
  const campanhaAtiva = escolherCampanhaParaProgresso([campanha]);
  const campanhaExibida = cancelamento.cancelado
    ? campanhaAtiva ?? campanha
    : campanhaAtiva;

  const laudosSstConcluido = exigeLaudosSst
    ? laudos.status === "concluido"
    : true;
  const listaPresenca = mapListaPresencaFromTracking(tracking);
  const listaPresencaConcluida = isListaPresencaEtapaConcluida(listaPresenca);

  const { cadastrados, respondidos } = campanhaExibida
    ? resolveContagemParticipantes(opts)
    : { cadastrados: 0, respondidos: 0 };
  const relatorioGerado = campanhaExibida
    ? isRelatorioFinalGerado({
        existeRegistro: opts?.relatorioGerado === true,
        geradoEm: opts?.relatorioGeradoEm,
      })
    : false;
  const relatorioGeradoEm = campanhaExibida
    ? opts?.relatorioGeradoEm ?? null
    : null;
  const relatorioEnviadoEm = campanhaExibida
    ? opts?.relatorioEnviadoEm ?? null
    : null;
  const relatorioEnvioConfirmado = isRelatorioEnvioEfetivamenteConfirmado({
    relatorioGerado,
    relatorioGeradoEm,
    relatorioEnviadoEm,
  });

  const progresso = calcularProgressoEtapasRiscos({
    origem,
    laudosSstConcluido,
    listaPresencaConcluida,
    listaPresenca,
    quantidadePrevista: campanhaExibida?.quantidade_prevista ?? null,
    participantesCadastrados: cadastrados,
    participantesRespondidos: respondidos,
    campanhaStatus: campanhaAtiva?.status ?? null,
    relatorioGerado,
    relatorioGeradoEm,
    relatorioEnviadoEm,
  });

  const processo: RiscosPsicossociaisProcesso = {
    processoKey: laudos.implantacao.orcamento.id,
    origem,
    exigeLaudosSst,
    implantacao: laudos.implantacao,
    laudos,
    etapaAtual: progresso.etapaAtual,
    etapasConcluidas: progresso.etapasConcluidas,
    etapasManuaisConcluidas: progresso.etapasManuaisConcluidas,
    totalEtapas: progresso.totalEtapas,
    progressoLabel: progresso.progressoLabel,
    progressoPercentual: progresso.progressoPercentual,
    status: progresso.status,
    laudosSstConcluido,
    listaPresencaConcluida,
    listaPresenca,
    campanha: campanhaExibida,
    participantesCadastrados: cadastrados,
    participantesRespondidos: respondidos,
    relatorioGerado,
    relatorioGeradoEm,
    relatorioEnvioConfirmado,
    relatorioEnviadoEm,
    dataEntrada: tracking?.entrada_em ?? laudos.dataEntrada ?? null,
    concluidoEm: tracking?.concluido_em ?? null,
    canceladoEm: cancelamento.canceladoEm,
    canceladoPor: cancelamento.canceladoPor,
    motivoCancelamento: cancelamento.motivoCancelamento,
    pausaSituacao: null,
    pausaEm: null,
    pausaPor: null,
    pausaObservacao: null,
  };

  if (cancelamento.cancelado) {
    return aplicarEstadoCanceladoProcesso(
      processo,
      cancelamento,
      campanhaExibida
    );
  }
  return aplicarEstadoPausaAdministrativaProcesso(
    processo,
    resolverPausaProcessoRiscos(tracking)
  );
}

export function aplicarEstadoPausaAdministrativaProcesso(
  processo: RiscosPsicossociaisProcesso,
  pausa: {
    pausaSituacao: RiscosPausaSituacao | null;
    pausaEm: string | null;
    pausaPor: string | null;
    pausaObservacao: string | null;
  }
): RiscosPsicossociaisProcesso {
  if (!isPausaAdministrativaAtiva(pausa.pausaSituacao)) {
    return {
      ...processo,
      pausaSituacao: null,
      pausaEm: null,
      pausaPor: null,
      pausaObservacao: null,
    };
  }
  return {
    ...processo,
    pausaSituacao: pausa.pausaSituacao,
    pausaEm: pausa.pausaEm,
    pausaPor: pausa.pausaPor,
    pausaObservacao: pausa.pausaObservacao,
  };
}

/** Recalcula etapa/progresso mantendo o restante do processo. */
export function withRiscosProgressoAtualizado(
  processo: RiscosPsicossociaisProcesso,
  patch?: {
    campanha?: RiscosCampanhaRecord | null;
    participantes?: readonly RiscosProgressoParticipanteInput[];
    relatorioGerado?: boolean;
    relatorioGeradoEm?: string | null;
    relatorioEnviadoEm?: string | null;
  }
): RiscosPsicossociaisProcesso {
  const campanhaRaw =
    patch && "campanha" in patch ? patch.campanha ?? null : processo.campanha;
  const campanhaAtiva = escolherCampanhaParaProgresso([campanhaRaw]);
  const processoJaCancelado =
    processo.status === "cancelado" || processo.etapaAtual === "cancelado";
  const campanha = processoJaCancelado
    ? campanhaAtiva ?? campanhaRaw
    : campanhaAtiva;
  const contagem = patch?.participantes
    ? contarParticipantesParaProgresso(patch.participantes)
    : {
        cadastrados: processo.participantesCadastrados,
        respondidos: processo.participantesRespondidos,
      };
  const relatorioGerado =
    patch?.relatorioGerado !== undefined
      ? patch.relatorioGerado
      : processo.relatorioGerado;
  const relatorioGeradoEm =
    patch?.relatorioGeradoEm !== undefined
      ? patch.relatorioGeradoEm
      : processo.relatorioGeradoEm;
  const relatorioEnviadoEm =
    patch?.relatorioEnviadoEm !== undefined
      ? patch.relatorioEnviadoEm
      : processo.relatorioEnviadoEm;

  const relatorioEnvioConfirmado = isRelatorioEnvioEfetivamenteConfirmado({
    relatorioGerado,
    relatorioGeradoEm,
    relatorioEnviadoEm,
  });

  const progresso = calcularProgressoEtapasRiscos({
    origem: processo.origem,
    laudosSstConcluido: processo.laudosSstConcluido,
    listaPresencaConcluida: processo.listaPresencaConcluida,
    listaPresenca: processo.listaPresenca,
    quantidadePrevista: campanha?.quantidade_prevista ?? null,
    participantesCadastrados: contagem.cadastrados,
    participantesRespondidos: contagem.respondidos,
    campanhaStatus: campanhaAtiva?.status ?? null,
    relatorioGerado,
    relatorioGeradoEm,
    relatorioEnviadoEm,
  });

  const next: RiscosPsicossociaisProcesso = {
    ...processo,
    campanha,
    participantesCadastrados: contagem.cadastrados,
    participantesRespondidos: contagem.respondidos,
    relatorioGerado,
    relatorioGeradoEm,
    relatorioEnvioConfirmado,
    relatorioEnviadoEm,
    etapaAtual: progresso.etapaAtual,
    etapasConcluidas: progresso.etapasConcluidas,
    etapasManuaisConcluidas: progresso.etapasManuaisConcluidas,
    totalEtapas: progresso.totalEtapas,
    progressoLabel: progresso.progressoLabel,
    progressoPercentual: progresso.progressoPercentual,
    status: progresso.status,
  };

  if (processoJaCancelado) {
    return aplicarEstadoCanceladoProcesso(
      next,
      {
        canceladoEm: processo.canceladoEm,
        canceladoPor: processo.canceladoPor,
        motivoCancelamento: processo.motivoCancelamento,
      },
      campanha
    );
  }
  return aplicarEstadoPausaAdministrativaProcesso(next, {
    pausaSituacao: processo.pausaSituacao ?? null,
    pausaEm: processo.pausaEm ?? null,
    pausaPor: processo.pausaPor ?? null,
    pausaObservacao: processo.pausaObservacao ?? null,
  });
}

/**
 * Monta processo de lista a partir de campanha manual (sem orçamento/contrato).
 * Usa stub mínimo de implantação apenas para reutilizar a UI existente.
 */
export function buildRiscosProcessoManualCliente(input: {
  campanha: RiscosCampanhaRecord;
  tracking: OrcamentoRiscosPsicossociaisRecord | null;
  participantes?: readonly RiscosProgressoParticipanteInput[];
  relatorioGerado?: boolean;
  relatorioGeradoEm?: string | null;
  relatorioEnviadoEm?: string | null;
}): RiscosPsicossociaisProcesso {
  const { campanha } = input;
  const origem = RISCOS_CAMPANHA_ORIGEM.manual_cliente;
  const agora = campanha.created_at ?? new Date().toISOString();
  const empresa = campanha.empresa_nome;
  const cnpj = campanha.cnpj;
  const responsavel = campanha.responsavel?.trim() || "—";

  const orcamentoStub = {
    id: `manual:${campanha.id}`,
    numero: "",
    data_proposta: agora.slice(0, 10),
    cliente_id: campanha.cliente_id,
    cliente_nome: empresa,
    cliente_cnpj: cnpj,
    cliente_endereco: null,
    cliente_setor: null,
    contato: null,
    email: null,
    telefone: null,
    responsavel,
    origem_cliente: null,
    observacoes: campanha.observacoes,
    motivo_cancelamento: null,
    observacao_cancelamento: null,
    cancelado_em: null,
    cancelado_por: null,
    desconto_percentual: 0,
    forma_pagamento: null,
    validade_proposta: null,
    subtotal: 0,
    valor_total: 0,
    status: "aprovado" as const,
    assinatura_status: "nao_aplicavel" as const,
    assinatura_token: null,
    aceite_em: null,
    aceite_ip: null,
    aceite_usuario_nome: null,
    link_aceite_expira_em: null,
    created_at: agora,
    updated_at: agora,
  };

  const implantacaoStub: ImplantacaoProcesso = {
    orcamento: orcamentoStub,
    aprovacao: null,
    contrato: null,
    etapaAtual: "concluido",
    etapasConcluidas: 0,
    totalEtapas: 0,
    progressoLabel: "—",
    agendamentoLiberado: false,
    agendamentoLabel: "Bloqueado",
    dataAprovacao: null,
    numeroContrato: null,
    ativo: true,
    quantidadeContratada: campanha.quantidade_prevista,
    agendamentosRealizados: 0,
    examesProgramadosFuturos: 0,
    asosContratuaisEmAberto: 0,
    agendamentosIniciaisDispensados: false,
    concluidoComExamesFuturos: false,
    fluxoImplantacao: "padrao",
    treinamento: null,
    etapasOperacionais: [],
  };

  const laudosStub: LaudosSstProcesso = {
    implantacao: implantacaoStub,
    etapaAtual: "envio_cliente",
    etapasConcluidas: 0,
    totalEtapas: 0,
    progressoLabel: "—",
    status: "concluido",
    dataEntrada: input.tracking?.entrada_em ?? campanha.created_at ?? null,
    concluidoEm: null,
    dataConclusaoImplantacao: null,
    workflow: { ...EMPTY_LAUDOS_WORKFLOW },
    tracking: null,
    laudoPontualKind: null,
    etapaAtualLabel: "Concluído",
  };

  const processo = buildRiscosPsicossociaisProcesso(
    laudosStub,
    input.tracking,
    campanha,
    {
      origem,
      participantes: input.participantes,
      relatorioGerado: input.relatorioGerado,
      relatorioGeradoEm: input.relatorioGeradoEm,
      relatorioEnviadoEm: input.relatorioEnviadoEm,
    }
  );

  return {
    ...processo,
    processoKey: campanha.id,
  };
}

export function filterRiscosPsicossociaisProcessos(
  processos: RiscosPsicossociaisProcesso[],
  filters: RiscosPsicossociaisFilters
): RiscosPsicossociaisProcesso[] {
  const busca = normalizeSearchText(filters.busca);
  const buscaDigits = filters.busca.replace(/\D/g, "");

  return processos.filter((p) => {
    const { orcamento } = p.implantacao;
    const responsavel =
      p.campanha?.responsavel?.trim() || orcamento.responsavel || "";

    if (filters.responsavel && responsavel !== filters.responsavel) {
      return false;
    }

    if (!busca && !buscaDigits) return true;

    const haystack = [
      orcamento.numero,
      p.implantacao.numeroContrato ?? "",
      orcamento.cliente_nome,
      orcamento.cliente_cnpj ?? "",
      responsavel,
      isOrigemManualCliente(p.origem) ? "Inclusão manual" : "",
      p.status === "cancelado" || p.etapaAtual === "cancelado"
        ? "Cancelado"
        : isPausaAdministrativaAtiva(p.pausaSituacao)
        ? labelPausaSituacaoRiscos(p.pausaSituacao)
        : p.status === "concluido"
        ? "Concluído"
        : RISCOS_PSICOSSOCIAIS_ETAPA_LABELS[p.etapaAtual],
    ].join(" ");

    if (busca && normalizeSearchText(haystack).includes(busca)) return true;
    if (
      buscaDigits &&
      (orcamento.cliente_cnpj ?? "").replace(/\D/g, "").includes(buscaDigits)
    ) {
      return true;
    }
    return false;
  });
}

export function filterRiscosPsicossociaisProcessosPorMes(
  processos: RiscosPsicossociaisProcesso[],
  mes: YearMonth
): RiscosPsicossociaisProcesso[] {
  return filterByEtapaEntradaMes(processos, (p) => p.dataEntrada, mes);
}

export const RISCOS_PSICOSSOCIAIS_MES_VAZIO_MSG = LISTAGEM_MES_VAZIO_MSG;

export function sortRiscosPsicossociaisProcessos(
  processos: RiscosPsicossociaisProcesso[]
): RiscosPsicossociaisProcesso[] {
  return [...processos].sort((a, b) => {
    const da = a.dataEntrada ?? "";
    const db = b.dataEntrada ?? "";
    if (da !== db) return db.localeCompare(da);
    return compareNomeProcessoRiscos(a, b);
  });
}

/** Filtro da listagem: multi-seleção Aberto / Relatório gerado / pausas / Concluído / Cancelado. */
export type RiscosPsicossociaisListagemStatus =
  | "aberto"
  | "relatorio_gerado"
  | "sem_retorno"
  | "adiado_cliente"
  | "concluido"
  | "cancelado";

export const RISCOS_PSICOSSOCIAIS_LISTAGEM_STATUS_OPTIONS: Array<{
  value: RiscosPsicossociaisListagemStatus;
  label: string;
}> = [
  { value: "aberto", label: "Aberto" },
  { value: "relatorio_gerado", label: "Relatório gerado" },
  { value: "sem_retorno", label: "Sem retorno" },
  { value: "adiado_cliente", label: "Adiado pelo cliente" },
  { value: "concluido", label: "Concluído" },
  { value: "cancelado", label: "Cancelado" },
];

export const DEFAULT_RISCOS_LISTAGEM_STATUS: RiscosPsicossociaisListagemStatus[] =
  ["aberto", "relatorio_gerado"];

export function classificarStatusListagemRiscos(
  processo: Pick<
    RiscosPsicossociaisProcesso,
    | "status"
    | "etapaAtual"
    | "etapasConcluidas"
    | "totalEtapas"
    | "progressoPercentual"
    | "relatorioGerado"
    | "pausaSituacao"
  >
): RiscosPsicossociaisListagemStatus {
  if (isRiscosProcessoListagemCancelado(processo)) return "cancelado";
  if (processo.pausaSituacao === "sem_retorno") return "sem_retorno";
  if (processo.pausaSituacao === "adiado_cliente") return "adiado_cliente";
  if (isRiscosProcessoListagemConcluido(processo)) return "concluido";
  if (isRiscosProcessoListagemRelatorioGerado(processo)) {
    return "relatorio_gerado";
  }
  return "aberto";
}

export function isRiscosProcessoListagemRelatorioGerado(
  processo: Pick<
    RiscosPsicossociaisProcesso,
    "status" | "etapaAtual" | "relatorioGerado"
  >
): boolean {
  if (isRiscosProcessoListagemCancelado(processo)) return false;
  if (processo.etapaAtual === "relatorio_gerado") return true;
  if (
    processo.relatorioGerado &&
    processo.etapaAtual !== "finalizado" &&
    processo.status !== "concluido"
  ) {
    return true;
  }
  return false;
}

export function isRiscosProcessoListagemCancelado(
  processo: Pick<RiscosPsicossociaisProcesso, "status" | "etapaAtual">
): boolean {
  return processo.status === "cancelado" || processo.etapaAtual === "cancelado";
}

export function isRiscosProcessoListagemConcluido(
  processo: Pick<
    RiscosPsicossociaisProcesso,
    | "status"
    | "etapaAtual"
    | "etapasConcluidas"
    | "totalEtapas"
    | "progressoPercentual"
  >
): boolean {
  if (isRiscosProcessoListagemCancelado(processo)) return false;
  if (processo.etapaAtual === "gerar_relatorio") return false;
  if (processo.etapaAtual === "relatorio_gerado") return false;
  if (processo.status === "concluido") return true;
  if (processo.etapaAtual === "finalizado") return true;
  if (
    processo.totalEtapas > 0 &&
    processo.etapasConcluidas >= processo.totalEtapas
  ) {
    return true;
  }
  return processo.progressoPercentual >= 100;
}

export function filterRiscosPsicossociaisProcessosPorStatus(
  processos: RiscosPsicossociaisProcesso[],
  statuses: readonly RiscosPsicossociaisListagemStatus[]
): RiscosPsicossociaisProcesso[] {
  const set = new Set(statuses);
  if (set.size === 0) return [];
  return processos.filter((p) => set.has(classificarStatusListagemRiscos(p)));
}

export function resolverOrdenacaoListagemRiscos(
  statuses: readonly RiscosPsicossociaisListagemStatus[]
): RiscosPsicossociaisListagemStatus {
  if (statuses.length === 1) return statuses[0] ?? "aberto";
  if (statuses.length > 0 && statuses.every((s) => s === "concluido")) {
    return "concluido";
  }
  if (statuses.length > 0 && statuses.every((s) => s === "cancelado")) {
    return "cancelado";
  }
  return "aberto";
}

export function toggleRiscosListagemStatusFiltro(
  current: readonly RiscosPsicossociaisListagemStatus[],
  value: RiscosPsicossociaisListagemStatus
): RiscosPsicossociaisListagemStatus[] {
  const set = new Set(current);
  if (set.has(value)) set.delete(value);
  else set.add(value);
  return RISCOS_PSICOSSOCIAIS_LISTAGEM_STATUS_OPTIONS.map((o) => o.value).filter(
    (id) => set.has(id)
  );
}

export function labelRiscosListagemStatusFiltro(
  statuses: readonly RiscosPsicossociaisListagemStatus[]
): string {
  if (statuses.length === 0) return "Nenhum selecionado";
  const labels = RISCOS_PSICOSSOCIAIS_LISTAGEM_STATUS_OPTIONS.filter((o) =>
    statuses.includes(o.value)
  ).map((o) => o.label);
  return labels.join(", ");
}

export function isRiscosListagemStatusMarcado(
  statuses: readonly RiscosPsicossociaisListagemStatus[],
  value: RiscosPsicossociaisListagemStatus
): boolean {
  return statuses.includes(value);
}

function compareNomeProcessoRiscos(
  a: RiscosPsicossociaisProcesso,
  b: RiscosPsicossociaisProcesso
): number {
  const na =
    a.implantacao.orcamento.cliente_nome ||
    a.implantacao.orcamento.numero ||
    a.processoKey;
  const nb =
    b.implantacao.orcamento.cliente_nome ||
    b.implantacao.orcamento.numero ||
    b.processoKey;
  return na.localeCompare(nb, "pt-BR");
}

/**
 * Aberto: percentual DESC, índice da etapa atual DESC, data de entrada ASC.
 * Concluído / Cancelado: data do evento DESC se existir; senão dataEntrada DESC.
 */
export function sortRiscosPsicossociaisProcessosListagem(
  processos: RiscosPsicossociaisProcesso[],
  status: RiscosPsicossociaisListagemStatus
): RiscosPsicossociaisProcesso[] {
  return [...processos].sort((a, b) => {
    if (status === "aberto") {
      const pa = a.progressoPercentual ?? 0;
      const pb = b.progressoPercentual ?? 0;
      if (pa !== pb) return pb - pa;
      const ia = indiceEtapaAtualRiscos(a.etapaAtual);
      const ib = indiceEtapaAtualRiscos(b.etapaAtual);
      if (ia !== ib) return ib - ia;
      const da = a.dataEntrada ?? "";
      const db = b.dataEntrada ?? "";
      if (da !== db) return da.localeCompare(db);
      return compareNomeProcessoRiscos(a, b);
    }

    const ca =
      status === "cancelado"
        ? a.canceladoEm || a.dataEntrada || ""
        : a.concluidoEm || a.dataEntrada || "";
    const cb =
      status === "cancelado"
        ? b.canceladoEm || b.dataEntrada || ""
        : b.concluidoEm || b.dataEntrada || "";
    if (ca !== cb) return cb.localeCompare(ca);
    return compareNomeProcessoRiscos(a, b);
  });
}
