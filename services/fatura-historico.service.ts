import {
  dataAgendamentoIso,
  janelaBuscaFechamento,
  normalizarNomeClinica,
  parseMesReferenciaBR,
  validarAjustePeriodo,
  type ExameVinculoFatura,
  type PeriodoRegistradoClinica,
} from "@/lib/clinica-fechamento";
import { mesReferenciaIsoFromPeriodoInicio } from "@/lib/duplicidade-validations";
import { competenciaIsoFromTexto } from "@/lib/fatura-competencia";
import {
  formatAuditoriaMarcarConferido,
  formatAuditoriaReabrirConferencia,
} from "@/lib/custos-clinicas-conferencia";
import {
  CONFERENCIA_FATURA_OBRIGATORIA_MSG,
} from "@/lib/fatura-conferencia-clinica";
import {
  AUDITORIA_ACOES,
  type AuditoriaUsuarioContext,
} from "@/lib/auditoria";
import { formatCurrency } from "@/lib/money";
import {
  ehItemTreinamento,
  itemFaturaDeTreinamento,
  treinamentoElegivelParaFatura,
  type TreinamentoCompetenciaFatura,
} from "@/lib/treinamento-financeiro";
import { lerPorIdentificadores, lerTodosOsLotes } from "@/lib/consulta-lotes";
import { createClient } from "@/lib/supabase/client";
import {
  FATURA_AGENDAMENTO_NAO_ELEGIVEL_MSG,
  FATURA_SEM_ELEGIVEIS_MSG,
  FATURA_SEM_VALOR_COMPETENCIA_MSG,
  isAgendamentoElegivelFatura,
  isExameFaturavel,
  isValorTotalFaturavel,
} from "@/lib/fatura-elegibilidade";
import {
  isAgendamentoDaClinica,
  resolveClienteFromCatalog,
  type ClienteCatalogItem,
} from "@/lib/fatura-empresa-match";
import {
  COMPROVANTE_OBRIGATORIO_MSG,
  ComprovanteValidationError,
  isComprovantePagamentoDbError,
} from "@/lib/fatura-comprovante";
import {
  buildFaturaItensFromAgendamentos,
  calcTotalFaturaItens,
} from "@/lib/fatura-mappers";
import {
  faturaClienteBloqueiaSalvarAlteracao,
  rebuildItensFaturaClienteFromAgendamentos,
  shouldRebuildFaturaClienteItensFromAgendamentos,
  type FaturaClienteItensSource,
} from "@/lib/fatura-itens-rebuild";
import { mesReferenciaBRFromFatura } from "@/lib/fatura-reemissao";
import { assertFaturaMesDisponivel } from "@/services/duplicidade.service";
import { listarAgendamentosParaFatura } from "@/services/fatura.service";
import {
  deleteComprovantePagamento,
  uploadComprovantePagamento,
} from "@/services/fatura-comprovante.service";
import {
  deleteFaturaClinicaConferencia,
  uploadFaturaClinicaConferencia,
} from "@/services/fatura-conferencia-clinica.service";
import {
  moduloAuditoriaFromFaturaTipo,
  registrarAuditoria,
} from "@/services/auditoria.service";
import type {  FaturaComItens,
  FaturaItemInsert,
  FaturaRecord,
  FaturaStatus,
  FaturaTipo,
} from "@/lib/types";

async function gerarNumeroFatura(tipo: FaturaTipo): Promise<string> {
  const supabase = createClient();
  const prefix = tipo === "cliente" ? "FAT-CLI" : "FAT-CLN";
  const year = new Date().getFullYear();

  const { count, error } = await supabase
    .from("faturas")
    .select("*", { count: "exact", head: true })
    .like("numero", `${prefix}-${year}-%`);

  if (error) throw error;

  const seq = String((count ?? 0) + 1).padStart(5, "0");
  return `${prefix}-${year}-${seq}`;
}

/** Histórico completo de faturas. A tela por competência usa `listarFaturasDaCompetencia`. */
export async function listarFaturas(): Promise<FaturaRecord[]> {
  const supabase = createClient();
  return lerTodosOsLotes(async (from, to) => {
    const { data, error } = await supabase
      .from("faturas")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to);
    if (error) throw error;
    return (data ?? []) as FaturaRecord[];
  });
}

export async function buscarFaturaComItens(
  id: string
): Promise<FaturaComItens | null> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("faturas")
    .select("*, fatura_itens(*)")
    .eq("id", id)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const row = data as FaturaComItens & {
    fatura_itens: FaturaComItens["fatura_itens"];
  };

  row.fatura_itens = (row.fatura_itens ?? []).sort((a, b) =>
    a.data_agendamento.localeCompare(b.data_agendamento)
  );

  return row;
}

interface SalvarFaturaInput {
  faturaId?: string | null;
  tipo: FaturaTipo;
  referencia_nome: string;
  referencia_id?: string | null;
  periodo_inicio: string | null;
  periodo_fim: string | null;
  mes_referencia?: string | null;
  mes_referencia_label?: string | null;
  data_fechamento?: string | null;
  total_agendamentos?: number | null;
  periodo_ajustado?: boolean | null;
  data_vencimento: string;
  valor_total: number;
  total_exames: number;
  status: FaturaStatus;
  gerado_por: string;
  itens: FaturaItemInsert[];
  incluirExames?: boolean;
  incluirTreinamentos?: boolean;
  /** Reemissão: número da fatura substituída de origem. */
  reemitida_de_fatura_numero?: string | null;
  fatura_origem_id?: string | null;
  ignorarFaturaId?: string | null;
}

export interface FaturaAuditOptions {
  auditContext?: AuditoriaUsuarioContext;
}

async function auditarFatura(
  auditOptions: FaturaAuditOptions | undefined,
  input: {
    tipo: FaturaTipo;
    acao: (typeof AUDITORIA_ACOES)[keyof typeof AUDITORIA_ACOES];
    registroId: string;
    registroNome: string;
    descricao: string;
    dadosAntes?: Record<string, unknown> | null;
    dadosDepois?: Record<string, unknown> | null;
  }
): Promise<void> {
  const nome =
    auditOptions?.auditContext?.usuarioNome?.trim() || "Sistema";

  await registrarAuditoria({
    usuarioId: auditOptions?.auditContext?.usuarioId ?? null,
    usuarioNome: nome,
    usuarioEmail: auditOptions?.auditContext?.usuarioEmail ?? "",
    modulo: moduloAuditoriaFromFaturaTipo(input.tipo),
    acao: input.acao,
    registroId: input.registroId,
    registroNome: input.registroNome,
    descricao: input.descricao,
    dadosAntes: input.dadosAntes,
    dadosDepois: input.dadosDepois,
  });
}

async function validarItensFaturaElegiveis(
  itens: FaturaItemInsert[]
): Promise<FaturaItemInsert[]> {
  if (itens.length === 0) {
    throw new Error(FATURA_SEM_ELEGIVEIS_MSG);
  }

  const treinamentos = itens.filter((item) => ehItemTreinamento(item));
  const exames = itens.filter((item) => !ehItemTreinamento(item));
  if (exames.some((item) => !item.agendamento_id)) {
    throw new Error(FATURA_AGENDAMENTO_NAO_ELEGIVEL_MSG);
  }
  if (treinamentos.some((item) => !item.treinamento_id || Number(item.valor_total) < 1)) {
    throw new Error("Há treinamento pendente sem valor definido para esta fatura.");
  }
  if (exames.length === 0) {
    return treinamentos;
  }

  const ids = Array.from(new Set(exames.map((item) => item.agendamento_id!)));
  const supabase = createClient();

  const data = await lerPorIdentificadores(ids, async (grupo, from, to) => {
    const { data: page, error } = await supabase
      .from("agendamentos")
      .select("id, status")
      .in("id", grupo)
      .order("id", { ascending: true })
      .range(from, to);
    if (error) throw error;
    return page ?? [];
  });

  const statusById = new Map(
    (data ?? []).map((row) => [row.id as string, row.status as string])
  );

  const hasInvalid = ids.some(
    (id) => !isAgendamentoElegivelFatura(statusById.get(id))
  );

  if (hasInvalid || statusById.size !== ids.length) {
    throw new Error(FATURA_AGENDAMENTO_NAO_ELEGIVEL_MSG);
  }

  const itensFaturaveis = exames.filter((item) =>
    isExameFaturavel({
      status: statusById.get(item.agendamento_id!),
      valor: Number(item.valor_unitario),
    })
  );

  if (itensFaturaveis.length === 0 && treinamentos.length === 0) {
    throw new Error(FATURA_SEM_VALOR_COMPETENCIA_MSG);
  }

  return [...itensFaturaveis, ...treinamentos];
}

async function listarClientesCatalogFatura(): Promise<ClienteCatalogItem[]> {
  const supabase = createClient();
  return lerTodosOsLotes(async (from, to) => {
    const { data, error } = await supabase
      .from("clientes")
      .select("id, nome, cnpj")
      .order("nome", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to);
    if (error) throw error;
    return (data ?? []) as ClienteCatalogItem[];
  });
}

export async function listarTreinamentosCompetenciaFatura(
  inicio: string,
  fim: string,
  clienteId?: string
): Promise<TreinamentoCompetenciaFatura[]> {
  const params = new URLSearchParams({
    inicio: inicio.slice(0, 10),
    fim: fim.slice(0, 10),
  });
  if (clienteId) params.set("clienteId", clienteId);
  const resposta = await fetch(`/api/faturas/treinamentos-competencia?${params.toString()}`, {
    credentials: "same-origin",
    cache: "no-store",
  });
  const corpo = (await resposta.json().catch(() => null)) as {
    error?: string;
    treinamentos?: TreinamentoCompetenciaFatura[];
  } | null;
  if (!resposta.ok) {
    throw new Error(corpo?.error || "Não foi possível consultar os treinamentos desta competência.");
  }
  return Array.isArray(corpo?.treinamentos) ? corpo.treinamentos : [];
}

async function listarItensTreinamentoPendentes(
  clienteId: string,
  inicio: string,
  fim: string,
  clienteNome: string
): Promise<FaturaItemInsert[]> {
  const periodo = { inicio, fim };
  const treinamentos = await listarTreinamentosCompetenciaFatura(inicio, fim, clienteId);
  return treinamentos
    .filter((row) => treinamentoElegivelParaFatura(row, periodo))
    .map((row) =>
      itemFaturaDeTreinamento({
        treinamentoId: row.id,
        dataRealizacao: row.dataRealizacao || inicio,
        colaboradorNome: row.colaboradorNome,
        clienteNome: row.clienteNome || clienteNome,
        codigoNr: row.codigoNr,
        nomeTreinamento: row.nomeTreinamento,
        valorCentavos: row.valorCentavos ?? 0,
      })
    );
}

/** Busca agendamentos atuais e reconstrói itens oficiais da fatura cliente. */
export async function obterItensFaturaClienteAtualizados(
  fatura: FaturaClienteItensSource,
  opcoes?: { incluirExames?: boolean; incluirTreinamentos?: boolean }
): Promise<FaturaItemInsert[]> {
  const mesBR = mesReferenciaBRFromFatura(fatura);
  if (!mesBR) return [];

  const [agendamentos, catalog] = await Promise.all([
    listarAgendamentosParaFatura(),
    listarClientesCatalogFatura(),
  ]);

  const referenciaId =
    fatura.referencia_id ||
    resolveClienteFromCatalog(catalog, fatura.referencia_nome)?.id ||
    null;

  const exames =
    opcoes?.incluirExames === false
      ? []
      : rebuildItensFaturaClienteFromAgendamentos(
          { ...fatura, referencia_id: referenciaId },
          agendamentos,
          catalog
        );

  const inicio = fatura.periodo_inicio?.slice(0, 10) ?? null;
  const fimInformado = fatura.periodo_fim?.slice(0, 10);
  const fim = fimInformado || (inicio ? fimDoMes(inicio) : null);
  const treinamentos =
    opcoes?.incluirTreinamentos === false || !referenciaId || !inicio || !fim
      ? []
      : await listarItensTreinamentoPendentes(
          referenciaId,
          inicio,
          fim,
          fatura.referencia_nome
        );

  return [...exames, ...treinamentos].sort((a, b) => {
    const data = a.data_agendamento.localeCompare(b.data_agendamento);
    if (data !== 0) return data;
    return a.colaborador.localeCompare(b.colaborador);
  });
}

function fimDoMes(inicio: string): string {
  const [ano, mes] = inicio.slice(0, 10).split("-").map(Number);
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return `${ano}-${String(mes).padStart(2, "0")}-${String(ultimo).padStart(2, "0")}`;
}

async function tentarSalvarFaturaClienteAtomica(
  supabase: ReturnType<typeof createClient>,
  payload: {
    faturaId: string | null;
    numero: string | null;
    referencia_nome: string;
    referencia_id: string | null;
    periodo_inicio: string | null;
    periodo_fim: string | null;
    mes_referencia: string | null;
    data_vencimento: string;
    status: string;
    gerado_por: string;
    itens: FaturaItemInsert[];
    fatura_origem_id: string | null;
  }
): Promise<string | "FALLBACK"> {
  const { data, error } = await supabase.rpc("salvar_fatura_cliente_atomica", {
    p: {
      fatura_id: payload.faturaId,
      numero: payload.numero,
      referencia_nome: payload.referencia_nome,
      referencia_id: payload.referencia_id,
      periodo_inicio: payload.periodo_inicio,
      periodo_fim: payload.periodo_fim,
      mes_referencia: payload.mes_referencia,
      data_vencimento: payload.data_vencimento,
      status: payload.status,
      gerado_por: payload.gerado_por,
      fatura_origem_id: payload.fatura_origem_id,
      itens: payload.itens,
    },
  });
  if (!error && data) return String(data);
  const ausente =
    Boolean(error) &&
    /salvar_fatura_cliente_atomica|schema cache|PGRST202|Could not find the function/i.test(
      error?.message ?? ""
    );
  if (ausente && !payload.itens.some((item) => ehItemTreinamento(item))) {
    return "FALLBACK";
  }
  throw new Error(
    error?.message ||
      "Não foi possível emitir a fatura. Nada foi gravado de forma parcial."
  );
}

export async function salvarFatura(
  input: SalvarFaturaInput,
  auditOptions?: FaturaAuditOptions
): Promise<FaturaComItens> {
  if (input.tipo === "clinica" && input.status === "emitida") {
    throw new Error(
      "Os custos da clínica devem ser conferidos pelo modal de conferência."
    );
  }

  const mesReferencia =
    input.mes_referencia ??
    mesReferenciaIsoFromPeriodoInicio(input.periodo_inicio);

  let existing: FaturaComItens | null = null;
  if (input.faturaId) {
    existing = await buscarFaturaComItens(input.faturaId);
    if (!existing) throw new Error("Fatura não encontrada.");
    if (
      existing.status === "cancelada" ||
      existing.status === "substituida" ||
      existing.status === "reemitida"
    ) {
      throw new Error(
        "Fatura cancelada, reemitida ou substituída não pode ser alterada."
      );
    }
    if (existing.status === "necessita_reemissao") {
      throw new Error(
        "Fatura que necessita reemissão não pode ser editada. Reemitir a fatura."
      );
    }
    if (faturaClienteBloqueiaSalvarAlteracao(existing)) {
      throw new Error(
        "Fatura emitida ou vencida não pode ser alterada. Reabra a emissão antes de editar."
      );
    }
  }

  let itensInput = input.itens;
  if (
    shouldRebuildFaturaClienteItensFromAgendamentos(
      {
        tipo: input.tipo,
        status: input.status,
        faturaId: input.faturaId,
      },
      existing
    )
  ) {
    const source: FaturaClienteItensSource & { periodo_fim?: string | null } = {
      ...(existing ?? {
        referencia_nome: input.referencia_nome,
        referencia_id: input.referencia_id ?? null,
        mes_referencia: mesReferencia,
        periodo_inicio: input.periodo_inicio,
      }),
      periodo_fim: existing?.periodo_fim ?? input.periodo_fim,
    };
    itensInput = await obterItensFaturaClienteAtualizados(source, {
      incluirExames: input.incluirExames,
      incluirTreinamentos: input.incluirTreinamentos,
    });
  }

  const itens = await validarItensFaturaElegiveis(itensInput);
  const valorTotal = itens.reduce(
    (sum, item) => sum + Number(item.valor_total),
    0
  );
  if (input.tipo === "cliente" && !isValorTotalFaturavel(valorTotal)) {
    throw new Error(FATURA_SEM_VALOR_COMPETENCIA_MSG);
  }
  const totalExames = itens.length;

  if (mesReferencia) {
    await assertFaturaMesDisponivel({
      tipo: input.tipo,
      referenciaNome: input.referencia_nome,
      referenciaId: input.referencia_id,
      mesReferenciaIso: mesReferencia,
      ignorarFaturaId: input.ignorarFaturaId ?? input.faturaId,
    });
  }

  const supabase = createClient();

  if (
    input.tipo === "cliente" &&
    (input.status === "rascunho" || input.status === "emitida")
  ) {
    const numero = input.faturaId ? null : await gerarNumeroFatura("cliente");
    const atomica = await tentarSalvarFaturaClienteAtomica(supabase, {
      faturaId: input.faturaId ?? null,
      numero,
      referencia_nome: input.referencia_nome,
      referencia_id: input.referencia_id ?? null,
      periodo_inicio: input.periodo_inicio,
      periodo_fim: input.periodo_fim,
      mes_referencia: mesReferencia,
      data_vencimento: input.data_vencimento,
      status: input.status,
      gerado_por: input.gerado_por,
      itens,
      fatura_origem_id: input.fatura_origem_id ?? null,
    });
    if (atomica !== "FALLBACK") {
      const saved = await buscarFaturaComItens(atomica);
      if (!saved) throw new Error("Erro ao carregar fatura criada.");
      const usuario =
        auditOptions?.auditContext?.usuarioNome?.trim() || input.gerado_por;
      const acao =
        input.status === "emitida"
          ? AUDITORIA_ACOES.fatura_emitida
          : AUDITORIA_ACOES.fatura_criada;
      await auditarFatura(auditOptions, {
        tipo: "cliente",
        acao,
        registroId: saved.id,
        registroNome: saved.numero,
        descricao: `${usuario} ${input.status === "emitida" ? "emitiu" : "salvou"} a fatura ${saved.numero} da empresa ${saved.referencia_nome} (${formatCurrency(saved.valor_total)}).`,
        dadosDepois: { valor_total: saved.valor_total, status: saved.status },
      });
      return saved;
    }
  }

  if (input.faturaId) {
    if (!existing) throw new Error("Fatura não encontrada.");
    const payload: Record<string, unknown> = {
      tipo: input.tipo,
      referencia_nome: input.referencia_nome,
      referencia_id: input.referencia_id ?? null,
      periodo_inicio: input.periodo_inicio,
      periodo_fim: input.periodo_fim,
      mes_referencia: mesReferencia,
      data_vencimento: input.data_vencimento,
      valor_total: valorTotal,
      total_exames: totalExames,
      status: input.status,
      gerado_por: input.gerado_por,
    };
    if (input.tipo === "clinica") {
      payload.data_fechamento =
        input.data_fechamento ?? input.periodo_fim ?? null;
      payload.total_agendamentos =
        input.total_agendamentos ??
        new Set(itens.map((item) => item.agendamento_id).filter(Boolean)).size;
      if (input.periodo_ajustado != null) {
        payload.periodo_ajustado = input.periodo_ajustado;
      }
    }

    if (input.status === "emitida" && !existing.data_emissao) {
      payload.data_emissao = new Date().toISOString();
    }

    const { error: updateError } = await supabase
      .from("faturas")
      .update(payload)
      .eq("id", input.faturaId);

    if (updateError) throw updateError;

    const { error: deleteError } = await supabase
      .from("fatura_itens")
      .delete()
      .eq("fatura_id", input.faturaId);

    if (deleteError) throw deleteError;

    const { error: insertError } = await supabase.from("fatura_itens").insert(
      itens.map((item) => ({
        ...item,
        fatura_id: input.faturaId,
      }))
    );

    if (insertError) throw insertError;

    const updated = await buscarFaturaComItens(input.faturaId);
    if (!updated) throw new Error("Erro ao recarregar fatura.");

    const usuario =
      auditOptions?.auditContext?.usuarioNome?.trim() || input.gerado_por;

    const acaoAtualizacao = input.status === "emitida" && existing.status !== "emitida"
      ? AUDITORIA_ACOES.fatura_emitida
      : AUDITORIA_ACOES.fatura_recalculada;

    await auditarFatura(auditOptions, {
      tipo: input.tipo,
      acao: acaoAtualizacao,
      registroId: updated.id,
      registroNome: updated.numero,
      descricao:
        acaoAtualizacao === AUDITORIA_ACOES.fatura_emitida
          ? `${usuario} emitiu a fatura ${updated.numero} da empresa ${updated.referencia_nome} no valor de ${formatCurrency(updated.valor_total)}.`
          : `${usuario} recalculou e atualizou a fatura ${updated.numero} da empresa ${updated.referencia_nome} (${formatCurrency(updated.valor_total)}).`,
      dadosAntes: {
        valor_total: existing.valor_total,
        status: existing.status,
      },
      dadosDepois: {
        valor_total: updated.valor_total,
        status: updated.status,
      },
    });

    return updated;
  }

  const numero = await gerarNumeroFatura(input.tipo);

  const insertPayload: Record<string, unknown> = {
    numero,
    tipo: input.tipo,
    referencia_nome: input.referencia_nome,
    referencia_id: input.referencia_id ?? null,
    periodo_inicio: input.periodo_inicio,
    periodo_fim: input.periodo_fim,
    mes_referencia: mesReferencia,
    data_vencimento: input.data_vencimento,
    valor_total: valorTotal,
    total_exames: totalExames,
    status: input.status,
    gerado_por: input.gerado_por,
    data_emissao: input.status === "emitida" ? new Date().toISOString() : null,
    fatura_origem_id: input.fatura_origem_id ?? null,
  };
  if (input.tipo === "clinica") {
    insertPayload.data_fechamento =
      input.data_fechamento ?? input.periodo_fim ?? null;
    insertPayload.total_agendamentos =
      input.total_agendamentos ??
      new Set(itens.map((item) => item.agendamento_id).filter(Boolean)).size;
    if (input.periodo_ajustado != null) {
      insertPayload.periodo_ajustado = input.periodo_ajustado;
    }
  }

  const { data: fatura, error: faturaError } = await supabase
    .from("faturas")
    .insert(insertPayload)
    .select("*")
    .single();

  if (faturaError) throw faturaError;

  const { error: itensError } = await supabase.from("fatura_itens").insert(
    itens.map((item) => ({
      ...item,
      fatura_id: fatura.id,
    }))
  );

  if (itensError) throw itensError;

  const created = await buscarFaturaComItens(fatura.id);
  if (!created) throw new Error("Erro ao carregar fatura criada.");

  const usuario =
    auditOptions?.auditContext?.usuarioNome?.trim() || input.gerado_por;

  if (input.reemitida_de_fatura_numero?.trim()) {
    const mesLabel =
      input.mes_referencia_label?.trim() ||
      input.mes_referencia?.trim() ||
      "—";

    await auditarFatura(auditOptions, {
      tipo: input.tipo,
      acao: AUDITORIA_ACOES.fatura_reemitida,
      registroId: created.id,
      registroNome: created.numero,
      descricao:
        `${usuario} emitiu a fatura ${created.numero} para ${created.referencia_nome} ` +
        `em substituição à fatura ${input.reemitida_de_fatura_numero?.trim() ?? "—"} ` +
        `(marcada como reemitida). Mês de referência: ${mesLabel}.`,
    });
  } else {
    const acaoCriacao =
      input.status === "emitida"
        ? AUDITORIA_ACOES.fatura_emitida
        : AUDITORIA_ACOES.fatura_criada;
    await auditarFatura(auditOptions, {
      tipo: input.tipo,
      acao: acaoCriacao,
      registroId: created.id,
      registroNome: created.numero,
      descricao: `${usuario} ${input.status === "emitida" ? "emitiu" : "criou"} a fatura ${created.numero} da empresa ${created.referencia_nome} (${formatCurrency(created.valor_total)}).`,
      dadosDepois: {
        valor_total: created.valor_total,
        status: created.status,
      },
    });
  }

  return created;
}

export interface ReemitirFaturaClienteInput {
  faturaCanceladaId: string;
  periodo_inicio: string | null;
  periodo_fim: string | null;
  mes_referencia: string | null;
  mes_referencia_label: string;
  data_vencimento: string;
  gerado_por: string;
  itens: FaturaItemInsert[];
}

export async function marcarFaturaClienteNecessitaReemissao(
  faturaId: string,
  auditOptions?: FaturaAuditOptions,
  context?: {
    agendamentoId?: string;
    cliente?: string;
    colaborador?: string;
    motivo?: string;
  }
): Promise<boolean> {
  const existing = await buscarFaturaComItens(faturaId);
  if (!existing || existing.tipo !== "cliente") return false;
  if (
    existing.status !== "emitida" &&
    existing.status !== "necessita_reemissao"
  ) {
    return false;
  }
  if (existing.status === "necessita_reemissao") return true;

  const supabase = createClient();
  const { error } = await supabase
    .from("faturas")
    .update({ status: "necessita_reemissao" })
    .eq("id", faturaId)
    .eq("status", "emitida");

  if (error) throw error;

  const usuario =
    auditOptions?.auditContext?.usuarioNome?.trim() || "Sistema";

  await auditarFatura(auditOptions, {
    tipo: "cliente",
    acao: AUDITORIA_ACOES.fatura_necessita_reemissao,
    registroId: existing.id,
    registroNome: existing.numero,
    descricao:
      `${usuario} alterou a fatura ${existing.numero} para "Necessita reemissão". ` +
      `Cliente: ${context?.cliente ?? existing.referencia_nome}.` +
      (context?.colaborador
        ? ` Colaborador afetado: ${context.colaborador}.`
        : "") +
      (context?.motivo ? ` Motivo: ${context.motivo.trim()}.` : ""),
  });

  return true;
}

export async function sincronizarFaturasClienteNecessitaReemissao(
  faturaIds: string[],
  auditOptions?: FaturaAuditOptions
): Promise<number> {
  let atualizadas = 0;
  for (const id of faturaIds) {
    const ok = await marcarFaturaClienteNecessitaReemissao(id, auditOptions);
    if (ok) atualizadas += 1;
  }
  return atualizadas;
}

export async function obterFaturasClienteIdsPorAgendamento(
  agendamentoId: string
): Promise<string[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("fatura_itens")
    .select("fatura_id, faturas ( id, tipo, status )")
    .eq("agendamento_id", agendamentoId);

  if (error) throw error;

  const ids = new Set<string>();
  for (const row of data ?? []) {
    const faturas = Array.isArray(row.faturas)
      ? row.faturas
      : row.faturas
        ? [row.faturas]
        : [];
    for (const fatura of faturas) {
      const f = fatura as Pick<FaturaRecord, "id" | "tipo" | "status">;
      if (
        f.tipo === "cliente" &&
        (f.status === "emitida" ||
          f.status === "vencida" ||
          f.status === "necessita_reemissao")
      ) {
        ids.add(f.id);
      }
    }
  }

  return Array.from(ids);
}

export async function reemitirFaturaClienteCancelada(
  input: ReemitirFaturaClienteInput,
  auditOptions?: FaturaAuditOptions
): Promise<FaturaComItens> {
  return reemitirFaturaCliente(input, auditOptions);
}

export async function reemitirFaturaCliente(
  input: ReemitirFaturaClienteInput,
  auditOptions?: FaturaAuditOptions
): Promise<FaturaComItens> {
  const existente = await buscarFaturaComItens(input.faturaCanceladaId);
  if (!existente) throw new Error("Fatura não encontrada.");
  if (existente.tipo !== "cliente") {
    throw new Error("Reemissão disponível apenas para faturas de clientes.");
  }

  if (existente.status === "emitida") {
    await marcarFaturaClienteNecessitaReemissao(
      input.faturaCanceladaId,
      auditOptions
    );
  }

  const statusAtual =
    existente.status === "emitida"
      ? ("necessita_reemissao" as FaturaStatus)
      : existente.status;

  if (statusAtual !== "necessita_reemissao" && statusAtual !== "cancelada") {
    throw new Error(
      "Somente faturas que necessitam reemissão ou canceladas podem ser reemitidas."
    );
  }

  const valorTotal = input.itens.reduce(
    (sum, item) => sum + Number(item.valor_total),
    0
  );
  if (!isValorTotalFaturavel(valorTotal)) {
    throw new Error(FATURA_SEM_VALOR_COMPETENCIA_MSG);
  }

  const nova = await salvarFatura(
    {
      tipo: "cliente",
      referencia_nome: existente.referencia_nome,
      referencia_id: existente.referencia_id,
      periodo_inicio: input.periodo_inicio,
      periodo_fim: input.periodo_fim,
      mes_referencia: input.mes_referencia,
      mes_referencia_label: input.mes_referencia_label,
      data_vencimento: input.data_vencimento,
      valor_total: valorTotal,
      total_exames: input.itens.length,
      status: "emitida",
      gerado_por: input.gerado_por,
      itens: input.itens,
      reemitida_de_fatura_numero: existente.numero,
      fatura_origem_id: existente.id,
      ignorarFaturaId: existente.id,
    },
    auditOptions
  );

  if (statusAtual === "necessita_reemissao") {
    const supabase = createClient();
    const { error } = await supabase
      .from("faturas")
      .update({
        status: "reemitida",
        fatura_substituta_id: nova.id,
      })
      .eq("id", existente.id)
      .eq("status", "necessita_reemissao");

    if (error) throw error;

    const usuario =
      auditOptions?.auditContext?.usuarioNome?.trim() || input.gerado_por;

    await auditarFatura(auditOptions, {
      tipo: "cliente",
      acao: AUDITORIA_ACOES.fatura_marcada_reemitida,
      registroId: existente.id,
      registroNome: existente.numero,
      descricao:
        `${usuario} marcou a fatura ${existente.numero} como reemitida. ` +
        `Nova fatura emitida: ${nova.numero}.`,
    });
  }

  return nova;
}

export interface MarcarConferenciaCustosClinicaInput {
  faturaId?: string | null;
  referencia_nome: string;
  referencia_id?: string | null;
  periodo_inicio: string | null;
  periodo_fim: string | null;
  mes_referencia?: string | null;
  data_fechamento?: string | null;
  periodo_ajustado?: boolean | null;
  data_vencimento: string;
  gerado_por: string;
  itens: FaturaItemInsert[];
  conferido_em: string;
  observacao_conferencia?: string | null;
  faturaFile?: File | null;
}

export async function marcarConferenciaCustosClinica(
  input: MarcarConferenciaCustosClinicaInput,
  auditOptions?: FaturaAuditOptions
): Promise<FaturaComItens> {
  if (!input.conferido_em?.trim()) {
    throw new Error("Informe a data da conferência.");
  }

  const existing = input.faturaId
    ? await buscarFaturaComItens(input.faturaId)
    : null;

  if (existing && existing.tipo !== "clinica") {
    throw new Error("Conferência disponível apenas para custos de clínicas.");
  }
  if (existing && existing.status !== "rascunho") {
    throw new Error("Somente custos abertos para conferência podem ser conferidos.");
  }

  const valorTotal = input.itens.reduce(
    (sum, item) => sum + Number(item.valor_total),
    0
  );

  const rascunho = await salvarFatura(
    {
      faturaId: input.faturaId,
      tipo: "clinica",
      referencia_nome: input.referencia_nome,
      referencia_id: input.referencia_id ?? existing?.referencia_id ?? null,
      periodo_inicio: input.periodo_inicio,
      periodo_fim: input.periodo_fim,
      mes_referencia:
        input.mes_referencia ?? existing?.mes_referencia ?? undefined,
      data_fechamento:
        input.data_fechamento ??
        existing?.data_fechamento ??
        input.periodo_fim,
      periodo_ajustado: input.periodo_ajustado ?? existing?.periodo_ajustado,
      data_vencimento: input.data_vencimento,
      valor_total: valorTotal,
      total_exames: input.itens.length,
      status: "rascunho",
      gerado_por: input.gerado_por,
      itens: input.itens,
    },
    auditOptions
  );

  let faturaPath = existing?.fatura_clinica_path?.trim() || null;
  let faturaNome = existing?.fatura_clinica_nome?.trim() || null;
  let faturaTipo = existing?.fatura_clinica_tipo?.trim() || null;
  let faturaTamanho = existing?.fatura_clinica_tamanho ?? null;
  const previousPath = faturaPath;

  if (input.faturaFile) {
    const uploaded = await uploadFaturaClinicaConferencia(
      rascunho.id,
      input.faturaFile
    );
    faturaPath = uploaded.path;
    faturaNome = uploaded.nome;
    faturaTipo = uploaded.tipo;
    faturaTamanho = uploaded.tamanho;
  }

  if (!faturaPath) {
    throw new Error(CONFERENCIA_FATURA_OBRIGATORIA_MSG);
  }

  const usuario =
    auditOptions?.auditContext?.usuarioNome?.trim() || input.gerado_por;
  const agora = new Date().toISOString();

  const supabase = createClient();
  const agendamentosConferidos = new Set(
    input.itens.map((item) => item.agendamento_id).filter(Boolean)
  );
  const { error } = await supabase
    .from("faturas")
    .update({
      status: "emitida",
      data_emissao: existing?.data_emissao ?? agora,
      valor_total: valorTotal,
      total_exames: input.itens.length,
      total_agendamentos: agendamentosConferidos.size,
      data_fechamento:
        rascunho.data_fechamento ??
        existing?.data_fechamento ??
        input.periodo_fim,
      conferido_em: input.conferido_em,
      conferido_por: usuario,
      fatura_clinica_path: faturaPath,
      fatura_clinica_nome: faturaNome,
      fatura_clinica_tipo: faturaTipo,
      fatura_clinica_tamanho: faturaTamanho,
      observacao_conferencia: input.observacao_conferencia?.trim() || null,
      conferencia_registrada_em: agora,
    })
    .eq("id", rascunho.id)
    .eq("tipo", "clinica");

  if (error) {
    if (input.faturaFile && faturaPath) {
      await deleteFaturaClinicaConferencia(faturaPath).catch(() => undefined);
    }
    throw error;
  }

  if (
    input.faturaFile &&
    previousPath &&
    previousPath !== faturaPath
  ) {
    await deleteFaturaClinicaConferencia(previousPath).catch(() => undefined);
  }

  const updated = await buscarFaturaComItens(rascunho.id);
  if (!updated) throw new Error("Erro ao recarregar custos conferidos.");

  await auditarFatura(auditOptions, {
    tipo: "clinica",
    acao: AUDITORIA_ACOES.custo_clinica_marcado_conferido,
    registroId: updated.id,
    registroNome: updated.numero,
    descricao: formatAuditoriaMarcarConferido(usuario, updated.referencia_nome),
  });

  return updated;
}

export async function reabrirConferenciaCustosClinica(
  id: string,
  auditOptions?: FaturaAuditOptions
): Promise<void> {
  const existing = await buscarFaturaComItens(id);
  if (!existing) throw new Error("Registro de custos não encontrado.");
  if (existing.tipo !== "clinica") {
    throw new Error("Reabrir conferência disponível apenas para custos de clínicas.");
  }
  if (existing.status !== "emitida") {
    throw new Error("Somente custos conferidos podem ser reabertos.");
  }

  const supabase = createClient();
  const { error } = await supabase
    .from("faturas")
    .update({
      status: "rascunho",
      data_emissao: null,
    })
    .eq("id", id)
    .eq("tipo", "clinica")
    .eq("status", "emitida");

  if (error) throw error;

  const usuario =
    auditOptions?.auditContext?.usuarioNome?.trim() || "Sistema";

  await auditarFatura(auditOptions, {
    tipo: "clinica",
    acao: AUDITORIA_ACOES.custo_clinica_conferencia_reaberta,
    registroId: existing.id,
    registroNome: existing.numero,
    descricao: formatAuditoriaReabrirConferencia(
      usuario,
      existing.referencia_nome
    ),
  });
}

const STATUS_PERIODO_ATIVO = ["rascunho", "emitida", "vencida"] as const;

function erroUnicoFechamento(error: { code?: string; message?: string }): boolean {
  return error.code === "23505" || error.code === "23P01";
}

export async function listarPeriodosCustosClinicaAtivos(): Promise<
  PeriodoRegistradoClinica[]
> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("faturas")
    .select(
      "id, numero, referencia_id, referencia_nome, mes_referencia, periodo_inicio, periodo_fim, status"
    )
    .eq("tipo", "clinica")
    .in("status", [...STATUS_PERIODO_ATIVO])
    .not("periodo_inicio", "is", null)
    .not("periodo_fim", "is", null);

  if (error) throw error;
  return (data ?? []).map((row) => ({
    faturaId: row.id as string,
    numero: (row.numero as string | null) ?? null,
    referenciaId: (row.referencia_id as string | null) ?? null,
    referenciaNome: String(row.referencia_nome ?? ""),
    mesReferencia: competenciaIsoFromTexto(row.mes_referencia as string | null),
    inicio: String(row.periodo_inicio).split("T")[0],
    fim: String(row.periodo_fim).split("T")[0],
    status: String(row.status),
  }));
}

export async function listarItensCustosClinica(params: {
  inicio: string;
  fim: string;
  faturaIds?: string[];
}): Promise<ExameVinculoFatura[]> {
  const supabase = createClient();
  const pageSize = 1000;
  const vistos = new Set<string>();
  const itens: ExameVinculoFatura[] = [];

  function guardar(pagina: Record<string, unknown>[]) {
    for (const row of pagina) {
      const id = String(row.id);
      if (vistos.has(id)) continue;
      vistos.add(id);
      const fatura = row.faturas as
        | { numero?: string | null }
        | { numero?: string | null }[]
        | null;
      const numero = Array.isArray(fatura) ? fatura[0]?.numero : fatura?.numero;
      itens.push({
        faturaId: String(row.fatura_id),
        agendamentoId: (row.agendamento_id as string | null) ?? null,
        exameNome: String(row.exame_nome ?? ""),
        data: String(row.data_agendamento ?? "").split("T")[0],
        numero: numero ?? null,
      });
    }
  }

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("fatura_itens")
      .select(
        "id, fatura_id, agendamento_id, exame_nome, data_agendamento, faturas!inner(numero, tipo, status)"
      )
      .eq("faturas.tipo", "clinica")
      .in("faturas.status", [...STATUS_PERIODO_ATIVO])
      .gte("data_agendamento", params.inicio)
      .lte("data_agendamento", params.fim)
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw error;
    const pagina = (data ?? []) as Record<string, unknown>[];
    guardar(pagina);
    if (pagina.length < pageSize) break;
  }

  const ids = (params.faturaIds ?? []).filter(Boolean);
  if (ids.length > 0) {
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await supabase
        .from("fatura_itens")
        .select(
          "id, fatura_id, agendamento_id, exame_nome, data_agendamento, faturas!inner(numero, tipo, status)"
        )
        .eq("faturas.tipo", "clinica")
        .in("faturas.status", [...STATUS_PERIODO_ATIVO])
        .in("fatura_id", ids)
        .order("id", { ascending: true })
        .range(from, from + pageSize - 1);
      if (error) throw error;
      const pagina = (data ?? []) as Record<string, unknown>[];
      guardar(pagina);
      if (pagina.length < pageSize) break;
    }
  }
  return itens;
}

export interface AjustarPeriodoCustosInput {
  faturaId?: string | null;
  clinicaId?: string | null;
  referenciaNome: string;
  mesFechamento: string;
  periodoInicio: string;
  periodoFim: string;
  dataFechamento: string;
  dataVencimento: string;
  motivo: string;
  geradoPor: string;
  config: {
    fechamentoApuracao: "mes_completo" | "dia_especifico" | null;
    diaFechamento: number | null;
  } | null;
}

export async function ajustarPeriodoCustosClinica(
  input: AjustarPeriodoCustosInput,
  auditOptions?: FaturaAuditOptions
): Promise<FaturaComItens> {
  const mes = parseMesReferenciaBR(input.mesFechamento);
  if (!mes) throw new Error("Mês de fechamento inválido.");

  const existente = input.faturaId
    ? await buscarFaturaComItens(input.faturaId)
    : null;
  if (input.faturaId && !existente) {
    throw new Error("Registro de custos não encontrado.");
  }
  if (existente && existente.tipo !== "clinica") {
    throw new Error("Ajuste de período disponível apenas para custos de clínicas.");
  }
  if (existente && existente.status !== "rascunho") {
    throw new Error(
      "Somente um fechamento aberto para conferência pode ter o período ajustado."
    );
  }
  if (existente?.pago) {
    throw new Error(
      "Fechamento com pagamento registrado não pode ter o período alterado por este caminho."
    );
  }

  const periodos = await listarPeriodosCustosClinicaAtivos();
  const janela = janelaBuscaFechamento(input.mesFechamento, [
    { inicio: input.periodoInicio, fim: input.periodoFim },
    ...periodos,
  ]);
  const agendamentos = janela
    ? await listarAgendamentosParaFatura({ inicio: janela.inicio, fim: janela.fim })
    : [];
  const daClinica = agendamentos.filter((ag) =>
    isAgendamentoDaClinica(ag.clinica_nome, input.referenciaNome)
  );
  const noPeriodo = daClinica.filter((ag) => {
    const data = dataAgendamentoIso(ag.data_agendamento);
    return data >= input.periodoInicio && data <= input.periodoFim;
  });
  const itens = buildFaturaItensFromAgendamentos(noPeriodo, "clinica");
  const examesNovos: ExameVinculoFatura[] = itens.map((item) => ({
    faturaId: existente?.id ?? "",
    agendamentoId: item.agendamento_id,
    exameNome: item.exame_nome,
    data: item.data_agendamento,
    numero: existente?.numero ?? null,
  }));
  const idsOutros = periodos
    .filter((periodo) => periodo.faturaId !== existente?.id)
    .map((periodo) => periodo.faturaId);
  const vinculados = await listarItensCustosClinica({
    inicio: input.periodoInicio,
    fim: input.periodoFim,
    faturaIds: idsOutros,
  });
  const conflito = validarAjustePeriodo({
    inicio: input.periodoInicio,
    fim: input.periodoFim,
    motivo: input.motivo,
    mesFechamento: input.mesFechamento,
    faturaIdAtual: existente?.id,
    clinicaId: input.clinicaId ?? existente?.referencia_id,
    referenciaNome: input.referenciaNome,
    config: input.config,
    periodos,
    examesNovos,
    examesVinculados: vinculados,
  });
  if (conflito) throw new Error(conflito);
  if (itens.length === 0) {
    throw new Error("Não há exames elegíveis no período informado.");
  }

  const anteriorInicio = existente?.periodo_inicio;
  const anteriorFim = existente?.periodo_fim;
  let salva: FaturaComItens;
  try {
    salva = await salvarFatura(
      {
        faturaId: existente?.id,
        tipo: "clinica",
        referencia_nome: input.referenciaNome,
        referencia_id: input.clinicaId ?? existente?.referencia_id ?? null,
        periodo_inicio: input.periodoInicio,
        periodo_fim: input.periodoFim,
        mes_referencia: mes.iso,
        data_fechamento: input.dataFechamento,
        data_vencimento: input.dataVencimento,
        periodo_ajustado: true,
        valor_total: 0,
        total_exames: itens.length,
        status: "rascunho",
        gerado_por: input.geradoPor,
        itens,
      },
      auditOptions
    );
  } catch (err) {
    const code =
      err && typeof err === "object" && "code" in err
        ? String((err as { code?: string }).code)
        : "";
    if (erroUnicoFechamento({ code })) {
      throw new Error(
        "Já existe um fechamento desta clínica nesta competência."
      );
    }
    throw err;
  }

  const usuario =
    auditOptions?.auditContext?.usuarioNome?.trim() || input.geradoPor;
  const nomeKey = normalizarNomeClinica(input.referenciaNome);
  await auditarFatura(auditOptions, {
    tipo: "clinica",
    acao: AUDITORIA_ACOES.custo_clinica_periodo_ajustado,
    registroId: salva.id,
    registroNome: salva.numero,
    descricao:
      `${usuario} ajustou o período dos custos da clínica ${input.referenciaNome.trim()} ` +
      `no fechamento ${input.mesFechamento}. ` +
      `Período anterior: ${anteriorInicio ? dataAgendamentoIso(anteriorInicio) : "não registrado"} a ${anteriorFim ? dataAgendamentoIso(anteriorFim) : "não registrado"}. ` +
      `Novo período: ${input.periodoInicio} a ${input.periodoFim}. Motivo: ${input.motivo.trim()}.`,
    dadosAntes: {
      periodo_inicio: anteriorInicio ?? null,
      periodo_fim: anteriorFim ?? null,
      clinica: nomeKey,
    },
    dadosDepois: {
      periodo_inicio: input.periodoInicio,
      periodo_fim: input.periodoFim,
      motivo: input.motivo.trim(),
    },
  });

  return salva;
}

/**
 * Cancela a emissão de uma fatura de cliente: reabre para emissão (rascunho),
 * mantém o registro/período/vínculos e recalcula itens pelos agendamentos atuais.
 * Não exclui e não marca como cancelada.
 */
export async function reabrirEmissaoFaturaCliente(
  id: string,
  auditOptions?: FaturaAuditOptions
): Promise<FaturaComItens> {
  const existing = await buscarFaturaComItens(id);
  if (!existing) throw new Error("Fatura não encontrada.");
  if (existing.tipo !== "cliente") {
    throw new Error("Reabrir emissão disponível apenas para faturas de clientes.");
  }
  if (existing.status !== "emitida" && existing.status !== "vencida") {
    throw new Error(
      "Somente faturas emitidas (ou vencidas) podem ter a emissão cancelada."
    );
  }

  const comprovantePath =
    existing.comprovante_pagamento_path?.trim() || null;
  const temTreinamento = (existing.fatura_itens ?? []).some((item) =>
    ehItemTreinamento(item)
  );

  const supabase = createClient();
  const { error: liberarErro } = await supabase.rpc("liberar_treinamentos_fatura", {
    p_fatura_id: id,
    p_motivo: "fatura_reaberta",
  });
  const rpcAusente =
    Boolean(liberarErro) &&
    /liberar_treinamentos_fatura|schema cache|PGRST202|Could not find the function/i.test(
      liberarErro?.message ?? ""
    );
  if (liberarErro && (!rpcAusente || temTreinamento)) {
    throw new Error(liberarErro.message);
  }

  const itens = mesReferenciaBRFromFatura(existing)
    ? await obterItensFaturaClienteAtualizados(existing)
    : [];
  const valorTotal = calcTotalFaturaItens(itens);

  if (rpcAusente) {
    const { error } = await supabase
      .from("faturas")
      .update({
        status: "rascunho",
        data_emissao: null,
        pago: false,
        data_pagamento: null,
        observacao_pagamento: null,
        comprovante_pagamento_path: null,
        comprovante_pagamento_nome: null,
        valor_total: valorTotal,
        total_exames: itens.length,
      })
      .eq("id", id)
      .eq("tipo", "cliente")
      .in("status", ["emitida", "vencida"]);
    if (error) throw error;
    const { error: deleteError } = await supabase
      .from("fatura_itens")
      .delete()
      .eq("fatura_id", id);
    if (deleteError) throw deleteError;
  } else {
    const { error } = await supabase
      .from("faturas")
      .update({ valor_total: valorTotal, total_exames: itens.length })
      .eq("id", id);
    if (error) throw error;
  }

  if (itens.length > 0) {
    const { error: insertError } = await supabase.from("fatura_itens").insert(
      itens.map((item) => ({
        ...item,
        fatura_id: id,
      }))
    );
    if (insertError) throw insertError;
  }

  if (comprovantePath) {
    await deleteComprovantePagamento(comprovantePath).catch(() => undefined);
  }

  const updated = await buscarFaturaComItens(id);
  if (!updated) throw new Error("Erro ao recarregar fatura reaberta.");

  const usuario =
    auditOptions?.auditContext?.usuarioNome?.trim() || "Sistema";

  await auditarFatura(auditOptions, {
    tipo: "cliente",
    acao: AUDITORIA_ACOES.fatura_emissao_reaberta,
    registroId: updated.id,
    registroNome: updated.numero,
    descricao:
      `${usuario} cancelou a emissão da fatura ${updated.numero} ` +
      `(${updated.referencia_nome}) e reabriu para emissão.`,
  });

  return updated;
}

/**
 * Ação "Cancelar" na UI de faturas de clientes (emitida/vencida) = reabrir emissão.
 * Demais casos (legado) ainda marcam como cancelada.
 */
export async function cancelarFatura(
  id: string,
  auditOptions?: FaturaAuditOptions
): Promise<void> {
  const existing = await buscarFaturaComItens(id);
  if (!existing) throw new Error("Fatura não encontrada.");

  if (
    existing.tipo === "cliente" &&
    (existing.status === "emitida" || existing.status === "vencida")
  ) {
    await reabrirEmissaoFaturaCliente(id, auditOptions);
    return;
  }

  const supabase = createClient();
  const temTreinamento = (existing.fatura_itens ?? []).some((item) =>
    ehItemTreinamento(item)
  );
  if (temTreinamento) {
    const { error: liberarErro } = await supabase.rpc("liberar_treinamentos_fatura", {
      p_fatura_id: id,
      p_motivo: "fatura_cancelada",
    });
    if (liberarErro) throw new Error(liberarErro.message);
  }
  const { error } = await supabase
    .from("faturas")
    .update({ status: "cancelada" })
    .eq("id", id)
    .neq("status", "cancelada");

  if (error) throw error;

  await auditarFatura(auditOptions, {
    tipo: existing.tipo,
    acao: AUDITORIA_ACOES.cancelamento,
    registroId: existing.id,
    registroNome: existing.numero,
    descricao: `${auditOptions?.auditContext?.usuarioNome ?? "Sistema"} cancelou a fatura ${existing.numero} (${existing.referencia_nome}).`,
  });
}

export interface FaturaPagamentoInput {
  data_pagamento: string;
  observacao_pagamento: string | null;
  comprovanteFile?: File | null;
}

function assertComprovanteInformado(file: File | null | undefined): asserts file is File {
  if (!file) {
    throw new ComprovanteValidationError(COMPROVANTE_OBRIGATORIO_MSG);
  }
}

export async function registrarPagamentoFatura(
  id: string,
  input: FaturaPagamentoInput,
  auditOptions?: FaturaAuditOptions
): Promise<void> {
  assertComprovanteInformado(input.comprovanteFile);

  const existing = await buscarFaturaComItens(id);
  const uploaded = await uploadComprovantePagamento(id, input.comprovanteFile);

  const supabase = createClient();
  const { error } = await supabase
    .from("faturas")
    .update({
      pago: true,
      data_pagamento: input.data_pagamento,
      observacao_pagamento: input.observacao_pagamento?.trim() || null,
      comprovante_pagamento_path: uploaded.path,
      comprovante_pagamento_nome: uploaded.nome,
    })
    .eq("id", id)
    .in("status", ["emitida", "vencida"]);

  if (error) {
    await deleteComprovantePagamento(uploaded.path).catch(() => undefined);
    if (isComprovantePagamentoDbError(error)) {
      throw new ComprovanteValidationError(COMPROVANTE_OBRIGATORIO_MSG);
    }
    throw error;
  }

  if (existing) {
    const usuarioNome = auditOptions?.auditContext?.usuarioNome ?? "Sistema";
    const valorFmt = formatCurrency(existing.valor_total);
    await auditarFatura(auditOptions, {
      tipo: existing.tipo,
      acao: AUDITORIA_ACOES.fatura_pagamento_registrado,
      registroId: existing.id,
      registroNome: existing.numero,
      descricao: `${usuarioNome} registrou o pagamento da fatura ${existing.numero} da empresa ${existing.referencia_nome} no valor de ${valorFmt}.`,
      dadosDepois: {
        valor: existing.valor_total,
        data_pagamento: input.data_pagamento,
      },
    });
  }
}

export async function atualizarPagamentoFatura(
  id: string,
  input: FaturaPagamentoInput,
  comprovanteAtualPath: string | null,
  auditOptions?: FaturaAuditOptions
): Promise<void> {
  const existing = await buscarFaturaComItens(id);

  let comprovantePath = comprovanteAtualPath?.trim() || null;
  let comprovanteNome = existing?.comprovante_pagamento_nome ?? null;
  let uploadedPath: string | null = null;
  const previousPath = comprovantePath;

  if (input.comprovanteFile) {
    const uploaded = await uploadComprovantePagamento(id, input.comprovanteFile);
    uploadedPath = uploaded.path;
    comprovantePath = uploaded.path;
    comprovanteNome = uploaded.nome;
  }

  if (!comprovantePath) {
    throw new ComprovanteValidationError(COMPROVANTE_OBRIGATORIO_MSG);
  }

  const supabase = createClient();
  const { error } = await supabase
    .from("faturas")
    .update({
      pago: true,
      data_pagamento: input.data_pagamento,
      observacao_pagamento: input.observacao_pagamento?.trim() || null,
      comprovante_pagamento_path: comprovantePath,
      comprovante_pagamento_nome: comprovanteNome,
    })
    .eq("id", id)
    .in("status", ["emitida", "vencida"]);

  if (error) {
    if (uploadedPath) {
      await deleteComprovantePagamento(uploadedPath).catch(() => undefined);
    }
    if (isComprovantePagamentoDbError(error)) {
      throw new ComprovanteValidationError(COMPROVANTE_OBRIGATORIO_MSG);
    }
    throw error;
  }

  if (uploadedPath && previousPath && previousPath !== uploadedPath) {
    await deleteComprovantePagamento(previousPath).catch(() => undefined);
  }

  if (existing) {
    const usuarioNome = auditOptions?.auditContext?.usuarioNome ?? "Sistema";
    const valorFmt = formatCurrency(existing.valor_total);
    await auditarFatura(auditOptions, {
      tipo: existing.tipo,
      acao: AUDITORIA_ACOES.fatura_pagamento_atualizado,
      registroId: existing.id,
      registroNome: existing.numero,
      descricao: `${usuarioNome} atualizou o registro de pagamento da fatura ${existing.numero} da empresa ${existing.referencia_nome} (${valorFmt}).`,
      dadosDepois: {
        valor: existing.valor_total,
        data_pagamento: input.data_pagamento,
      },
    });
  }
}

export async function marcarFaturaPendente(
  id: string,
  auditOptions?: FaturaAuditOptions
): Promise<void> {
  const existing = await buscarFaturaComItens(id);
  const comprovantePath = existing?.comprovante_pagamento_path?.trim() || null;

  const supabase = createClient();
  const { error } = await supabase
    .from("faturas")
    .update({
      pago: false,
      data_pagamento: null,
      observacao_pagamento: null,
      comprovante_pagamento_path: null,
      comprovante_pagamento_nome: null,
    })
    .eq("id", id)
    .in("status", ["emitida", "vencida"]);

  if (error) throw error;

  if (comprovantePath) {
    await deleteComprovantePagamento(comprovantePath).catch(() => undefined);
  }

  if (existing) {
    const usuarioNome = auditOptions?.auditContext?.usuarioNome ?? "Sistema";
    await auditarFatura(auditOptions, {
      tipo: existing.tipo,
      acao: AUDITORIA_ACOES.fatura_pagamento_revertido,
      registroId: existing.id,
      registroNome: existing.numero,
      descricao: `${usuarioNome} reverteu o pagamento da fatura ${existing.numero} da empresa ${existing.referencia_nome} para pendente.`,
    });
  }
}
