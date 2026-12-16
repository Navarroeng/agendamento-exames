import {
  selecionarContratoAtual,
  type ClienteContratoConsulta,
} from "@/lib/cliente-contrato-atual";
import {
  aplicarAssinaturaAbaContrato,
  escolherAprovacaoVigente,
} from "@/lib/cliente-contrato-inicio";
import { centavosSalvosParaReais } from "@/lib/contrato-navarro";
import { versaoModeloContratoGravada } from "@/lib/renovacao-gestao-sst";
import { lerPorIdentificadores, lerTodosOsLotes } from "@/lib/consulta-lotes";
import { createClient } from "@/lib/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ParcelaMensalidadeRegistrada } from "@/lib/mensalidade-parcelas";
import type {
  ClienteContratoInsert,
  ClienteContratoRecord,
  ClienteContratoStatus,
} from "@/lib/types";
import { assertPodeEncerrarContrato } from "@/services/contrato-permissoes.service";

async function lerPorColuna<T>(
  ids: string[],
  buscar: (
    grupo: string[],
    from: number,
    to: number
  ) => PromiseLike<{
    data: T[] | null;
    error: { message?: string; code?: string } | null;
  }>
): Promise<{ data: T[]; error: { message?: string; code?: string } | null }> {
  try {
    const data = await lerPorIdentificadores(ids, async (grupo, from, to) => {
      const resposta = await buscar(grupo, from, to);
      if (resposta.error) throw resposta.error;
      return resposta.data ?? [];
    });
    return { data, error: null };
  } catch (error) {
    return { data: [], error: error as { message?: string; code?: string } };
  }
}

export async function listarTodosContratos(): Promise<ClienteContratoRecord[]> {
  const supabase = createClient();
  return lerTodosOsLotes(async (from, to) => {
    const { data, error } = await supabase
      .from("cliente_contratos")
      .select("*")
      .order("data_fim", { ascending: true, nullsFirst: false })
      .order("id", { ascending: true })
      .range(from, to);
    if (error) throw error;
    return (data ?? []) as ClienteContratoRecord[];
  });
}

export async function listarContratosPorCliente(
  clienteId: string
): Promise<ClienteContratoRecord[]> {
  const supabase = createClient();

  const { data, error } = await supabase
    .from("cliente_contratos")
    .select("*")
    .eq("cliente_id", clienteId)
    .order("aprovado_em", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .order("data_inicio", { ascending: false });

  if (error) throw error;
  return (data ?? []) as ClienteContratoRecord[];
}

function isoData(value: string | null | undefined): string | null {
  const texto = (value ?? "").trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(texto) ? texto : null;
}

/**
 * Anexa modalidade, forma de pagamento e parcelas da mesma contratação.
 * Não cria outra linha de contrato e não altera o registro antigo.
 */
export async function complementarContratosComCobranca(
  contratos: ClienteContratoRecord[],
  supabase: SupabaseClient = createClient()
): Promise<ClienteContratoConsulta[]> {
  const orcamentoIds = Array.from(
    new Set(
      contratos
        .map((contrato) => contrato.orcamento_id?.trim())
        .filter((id): id is string => Boolean(id))
    )
  );
  if (orcamentoIds.length === 0) return contratos;

  const selectAprovacaoBase =
    "id, orcamento_id, quantidade_colaboradores, contrato_assinado, contrato_assinado_em, revertida_em, created_at, mensalidade_pagamento, mensalidade_dia_vencimento, mensalidade_valor_mensal, mensalidade_exame_avulso_centavos, procuracao_status";
  const selectComRenovacao = `${selectAprovacaoBase}, mensalidade_renovacao_automatica`;
  const selectCompleto = `${selectComRenovacao}, mensalidade_vencimento_regra, contrato_modelo_versao, mensalidade_exame_demissional_centavos`;
  const [orcamentosRes, aprovacoesPrimeira] = await Promise.all([
    lerPorColuna(orcamentoIds, (grupo, from, to) =>
      supabase
        .from("orcamentos")
        .select("id, modalidade")
        .in("id", grupo)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    lerPorColuna(orcamentoIds, (grupo, from, to) =>
      supabase
        .from("orcamento_aprovacoes")
        .select(selectCompleto)
        .in("orcamento_id", grupo)
        .order("id", { ascending: true })
        .range(from, to)
    ),
  ]);
  if (orcamentosRes.error) throw orcamentosRes.error;
  const erroPrimeira = aprovacoesPrimeira.error?.message ?? "";
  const faltaColunaNova =
    Boolean(aprovacoesPrimeira.error) &&
    /mensalidade_vencimento_regra|contrato_modelo_versao|mensalidade_exame_demissional_centavos|schema cache|42703/i.test(
      erroPrimeira
    );
  const aprovacoesRenovacao = faltaColunaNova
    ? await lerPorColuna(orcamentoIds, (grupo, from, to) =>
        supabase
          .from("orcamento_aprovacoes")
          .select(selectComRenovacao)
          .in("orcamento_id", grupo)
          .order("id", { ascending: true })
          .range(from, to)
      )
    : aprovacoesPrimeira;
  const faltaColunaRenovacao =
    Boolean(aprovacoesRenovacao.error) &&
    /mensalidade_renovacao_automatica|schema cache|42703/i.test(
      aprovacoesRenovacao.error?.message ?? ""
    );
  const aprovacoesRes = faltaColunaRenovacao
    ? await lerPorColuna(orcamentoIds, (grupo, from, to) =>
        supabase
          .from("orcamento_aprovacoes")
          .select(selectAprovacaoBase)
          .in("orcamento_id", grupo)
          .order("id", { ascending: true })
          .range(from, to)
      )
    : aprovacoesRenovacao;
  if (aprovacoesRes.error) throw aprovacoesRes.error;

  const modalidadePorOrcamento = new Map<string, string | null>();
  for (const row of orcamentosRes.data ?? []) {
    modalidadePorOrcamento.set(
      String(row.id),
      (row.modalidade as string | null) ?? null
    );
  }

  type AprovacaoCobranca = {
    id: string;
    orcamento_id: string;
    contrato_assinado: boolean | null;
    contrato_assinado_em: string | null;
    revertida_em?: string | null;
    created_at?: string | null;
    mensalidade_pagamento: string | null;
    mensalidade_dia_vencimento: number | null;
    mensalidade_valor_mensal: number | null;
    mensalidade_exame_avulso_centavos: number | null;
    mensalidade_exame_demissional_centavos?: number | null;
    mensalidade_vencimento_regra?: string | null;
    contrato_modelo_versao?: number | null;
    mensalidade_renovacao_automatica?: boolean | null;
    quantidade_colaboradores?: number | null;
    procuracao_status?: string | null;
  };
  const aprovacoesPorOrcamento = new Map<string, AprovacaoCobranca[]>();
  for (const row of (aprovacoesRes.data ?? []) as AprovacaoCobranca[]) {
    const lista = aprovacoesPorOrcamento.get(row.orcamento_id) ?? [];
    lista.push(row);
    aprovacoesPorOrcamento.set(row.orcamento_id, lista);
  }
  const aprovacaoPorOrcamento = new Map<string, AprovacaoCobranca>();
  for (const [orcamentoId, rows] of Array.from(aprovacoesPorOrcamento.entries())) {
    const vigente = escolherAprovacaoVigente(rows);
    if (vigente) aprovacaoPorOrcamento.set(orcamentoId, vigente);
  }

  const aprovacaoIds = Array.from(aprovacaoPorOrcamento.values()).map(
    (row) => row.id
  );
  const parcelasPorAprovacao = new Map<string, ParcelaMensalidadeRegistrada[]>();
  if (aprovacaoIds.length > 0) {
    const parcelasRes = await lerPorColuna(aprovacaoIds, (grupo, from, to) =>
      supabase
        .from("orcamento_mensalidade_parcelas")
        .select(
          "aprovacao_id, vigencia_inicio, vigencia_fim, numero, vencimento, valor, pago_em"
        )
        .in("aprovacao_id", grupo)
        .order("id", { ascending: true })
        .range(from, to)
    );
    if (
      parcelasRes.error &&
      parcelasRes.error.code !== "42P01" &&
      parcelasRes.error.code !== "PGRST205"
    ) {
      throw parcelasRes.error;
    }
    for (const row of parcelasRes.data ?? []) {
      const aprovacaoId = String(row.aprovacao_id);
      const lista = parcelasPorAprovacao.get(aprovacaoId) ?? [];
      lista.push({
        vigenciaInicio: isoData(String(row.vigencia_inicio ?? "")) ?? "",
        vigenciaFim: isoData(
          row.vigencia_fim == null ? null : String(row.vigencia_fim)
        ),
        numero: Number(row.numero),
        vencimentoIso: isoData(String(row.vencimento ?? "")) ?? "",
        valor: Number(row.valor),
        pagoEmIso: isoData(row.pago_em == null ? null : String(row.pago_em)),
      });
      parcelasPorAprovacao.set(aprovacaoId, lista);
    }
  }

  return contratos.map((contrato) => {
    const orcamentoId = contrato.orcamento_id?.trim();
    if (!orcamentoId) return contrato;
    const aprovacao = aprovacaoPorOrcamento.get(orcamentoId);
    const consulta: ClienteContratoConsulta = {
      ...contrato,
      modalidadeOrcamento: modalidadePorOrcamento.get(orcamentoId) ?? null,
      contrato_assinado: aprovacao?.contrato_assinado ?? null,
      mensalidadePagamento: aprovacao?.mensalidade_pagamento ?? null,
      mensalidadeDiaVencimento: aprovacao?.mensalidade_dia_vencimento ?? null,
      mensalidadeVencimentoRegra:
        aprovacao?.mensalidade_vencimento_regra ?? null,
      contratoModeloVersao: versaoModeloContratoGravada(
        aprovacao?.contrato_modelo_versao
      ),
      exameAdmissionalReais: centavosSalvosParaReais(
        aprovacao?.mensalidade_exame_avulso_centavos
      ),
      exameDemissionalReais: centavosSalvosParaReais(
        aprovacao?.mensalidade_exame_demissional_centavos
      ),
      renovacaoAutomatica:
        aprovacao?.mensalidade_renovacao_automatica === true
          ? true
          : aprovacao?.mensalidade_renovacao_automatica === false
            ? false
            : null,
      quantidadeColaboradoresOrcamento:
        aprovacao?.quantidade_colaboradores == null
          ? null
          : Number(aprovacao.quantidade_colaboradores),
      procuracaoStatus: aprovacao?.procuracao_status ?? "pendente",
      parcelasMensalidade: aprovacao
        ? (parcelasPorAprovacao.get(aprovacao.id) ?? [])
        : [],
    };
    return aplicarAssinaturaAbaContrato(consulta, {
      consultaConcluida: true,
      aprovacao: aprovacao
        ? { contrato_assinado_em: aprovacao.contrato_assinado_em }
        : null,
    });
  });
}

/**
 * Lê só a data de assinatura da aba Contrato.
 * Usada quando o complemento da cobrança falha, para não exibir a cópia do vínculo.
 */
export async function anexarAssinaturaAbaContrato(
  contratos: ClienteContratoRecord[]
): Promise<ClienteContratoConsulta[]> {
  const orcamentoIds = Array.from(
    new Set(
      contratos
        .map((contrato) => contrato.orcamento_id?.trim())
        .filter((id): id is string => Boolean(id))
    )
  );
  if (orcamentoIds.length === 0) return contratos;

  const supabase = createClient();
  const { data, error } = await lerPorColuna(orcamentoIds, (grupo, from, to) =>
    supabase
      .from("orcamento_aprovacoes")
      .select("orcamento_id, contrato_assinado_em, revertida_em, created_at")
      .in("orcamento_id", grupo)
      .order("id", { ascending: true })
      .range(from, to)
  );
  if (error) throw error;

  const porOrcamento = new Map<
    string,
    Array<{
      contrato_assinado_em: string | null;
      revertida_em: string | null;
      created_at: string | null;
    }>
  >();
  for (const row of data ?? []) {
    const orcamentoId = String(row.orcamento_id ?? "");
    if (!orcamentoId) continue;
    const lista = porOrcamento.get(orcamentoId) ?? [];
    lista.push({
      contrato_assinado_em:
        row.contrato_assinado_em == null
          ? null
          : String(row.contrato_assinado_em),
      revertida_em: row.revertida_em == null ? null : String(row.revertida_em),
      created_at: row.created_at == null ? null : String(row.created_at),
    });
    porOrcamento.set(orcamentoId, lista);
  }

  return contratos.map((contrato) => {
    const orcamentoId = contrato.orcamento_id?.trim();
    if (!orcamentoId) return contrato;
    return aplicarAssinaturaAbaContrato(contrato, {
      consultaConcluida: true,
      aprovacao: escolherAprovacaoVigente(porOrcamento.get(orcamentoId) ?? []),
    });
  });
}

export async function buscarContratoAtivo(
  clienteId: string
): Promise<ClienteContratoRecord | null> {
  const supabase = createClient();

  const { data, error } = await supabase
    .from("cliente_contratos")
    .select("*")
    .eq("cliente_id", clienteId)
    .eq("status", "ativo")
    .maybeSingle();

  if (error) throw error;
  return (data as ClienteContratoRecord | null) ?? null;
}

async function encerrarContratosAtivos(
  clienteId: string,
  dataFim: string,
  excludeId?: string
): Promise<void> {
  const supabase = createClient();

  let query = supabase
    .from("cliente_contratos")
    .update({
      status: "encerrado" satisfies ClienteContratoStatus,
      data_fim: dataFim,
    })
    .eq("cliente_id", clienteId)
    .eq("status", "ativo");

  if (excludeId) {
    query = query.neq("id", excludeId);
  }

  const { error } = await query;
  if (error) throw error;
}

export async function criarContrato(
  payload: ClienteContratoInsert
): Promise<ClienteContratoRecord> {
  const supabase = createClient();

  if (payload.status === "ativo") {
    await encerrarContratosAtivos(payload.cliente_id, payload.data_inicio);
  }

  const { data, error } = await supabase
    .from("cliente_contratos")
    .insert(payload)
    .select("*")
    .single();

  if (error) throw error;
  return data as ClienteContratoRecord;
}

export async function atualizarContrato(
  id: string,
  payload: Omit<ClienteContratoInsert, "cliente_id">
): Promise<ClienteContratoRecord> {
  const supabase = createClient();

  const { data: existing, error: fetchError } = await supabase
    .from("cliente_contratos")
    .select("cliente_id, status")
    .eq("id", id)
    .single();

  if (fetchError) throw fetchError;

  if (payload.status === "ativo" && existing.status !== "ativo") {
    await encerrarContratosAtivos(
      existing.cliente_id as string,
      payload.data_inicio,
      id
    );
  }

  const { data, error } = await supabase
    .from("cliente_contratos")
    .update(payload)
    .eq("id", id)
    .select("*")
    .single();

  if (error) throw error;
  return data as ClienteContratoRecord;
}

export async function encerrarContrato(
  id: string,
  opts?: {
    dataFim?: string;
    motivo?: string;
    encerradoPor?: string;
    /** Se true, sobrescreve data_fim (legado). Default: preserva vigência prevista. */
    alterarDataFim?: boolean;
  }
): Promise<ClienteContratoRecord> {
  await assertPodeEncerrarContrato();

  const supabase = createClient();
  const agora = new Date().toISOString();
  const update: Record<string, unknown> = {
    status: "encerrado" satisfies ClienteContratoStatus,
    encerrado_em: agora,
    liberado_para_agendamento: false,
  };
  if (opts?.encerradoPor?.trim()) {
    update.encerrado_por = opts.encerradoPor.trim();
  }
  if (opts?.motivo?.trim()) {
    update.motivo_encerramento = opts.motivo.trim();
  }
  if (opts?.alterarDataFim && opts.dataFim) {
    update.data_fim = opts.dataFim;
  }

  const { data, error } = await supabase
    .from("cliente_contratos")
    .update(update)
    .eq("id", id)
    .select("*")
    .single();

  if (error) throw error;
  const record = data as ClienteContratoRecord;

  const { error: recomputeError } = await supabase.rpc(
    "recompute_cliente_disponivel_agendamento",
    { p_cliente_id: record.cliente_id }
  );
  if (recomputeError) {
    console.warn(
      "recompute disponibilidade após encerrar contrato:",
      recomputeError.message
    );
  }

  return record;
}

export async function buscarContratoPorOrcamentoId(
  orcamentoId: string
): Promise<ClienteContratoRecord | null> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("cliente_contratos")
    .select("*")
    .eq("orcamento_id", orcamentoId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data as ClienteContratoRecord | null) ?? null;
}

/** Renovação do contrato SST atual de cada cliente. Null quando não há evidência. */
export async function mapearRenovacaoAtualDosClientes(
  clienteIds: string[]
): Promise<Record<string, boolean | null>> {
  const ids = Array.from(
    new Set(clienteIds.map((id) => id.trim()).filter(Boolean))
  );
  const mapa: Record<string, boolean | null> = {};
  for (const id of ids) mapa[id] = null;
  if (ids.length === 0) return mapa;

  const supabase = createClient();
  const { data, error } = await lerPorColuna(ids, (grupo, from, to) =>
    supabase
      .from("cliente_contratos")
      .select("*")
      .in("cliente_id", grupo)
      .order("id", { ascending: true })
      .range(from, to)
  );
  if (error) throw error;

  const contratos = await complementarContratosComCobranca(
    (data ?? []) as ClienteContratoRecord[]
  );
  const porCliente = new Map<string, ClienteContratoConsulta[]>();
  for (const contrato of contratos) {
    const lista = porCliente.get(contrato.cliente_id) ?? [];
    lista.push(contrato);
    porCliente.set(contrato.cliente_id, lista);
  }
  for (const id of ids) {
    const atual = selecionarContratoAtual(porCliente.get(id) ?? []);
    mapa[id] =
      atual?.renovacaoAutomatica === true
        ? true
        : atual?.renovacaoAutomatica === false
          ? false
          : null;
  }
  return mapa;
}
