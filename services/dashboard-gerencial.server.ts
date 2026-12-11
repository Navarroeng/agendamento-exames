import "server-only";

import {
  parseMonthYearBRToIsoRange,
  todayIsoSaoPaulo,
} from "@/lib/agendamento-datetime";
import { usuarioPodeVerDashboardGerencial } from "@/lib/dashboard-gerencial-acesso";
import {
  hrefsDashboardGerencial,
  mesesAtrasadosClinica,
  periodoValidoGerencial,
  renovacaoRegistradaNoCliente,
  renovacoesDoMes,
  resumirCarteiraOrcamentos,
  resumirFechadoMes,
  previstoPagarClinicas,
  montarResultadoPrevistoMes,
  previstoReceberExames,
  resumirMensalidadesCobrancas,
  resumirPagamentosAvista,
  validarValorContratosAntigos,
  type PagamentoAvistaFonte,
  resumirJanelasVencimento,
  type DashboardGerencialPayload,
  type RelacionadoRenovacao,
} from "@/lib/dashboard-gerencial";
import { addCalendarDaysIso } from "@/lib/dashboard/month-bounds";
import {
  addDiasIso,
  janelaBuscaVencimento,
  mesAnterior,
  mesReferenciaBR,
  type ClinicaCicloConfig,
  type PeriodoRegistradoClinica,
} from "@/lib/clinica-fechamento";
import { lerTodosOsLotes } from "@/lib/consulta-lotes";
import { competenciaIsoFromTexto } from "@/lib/fatura-competencia";
import { receitaTreinamentosCentavos } from "@/lib/treinamento-financeiro";
import {
  FATURA_STATUS_ELEGIVEIS,
  filterAgendamentosElegiveisFatura,
} from "@/lib/fatura-elegibilidade";
import type { ItemResumoCustoClinica } from "@/lib/fatura-mes-resumo";
import { createClient } from "@/lib/supabase/server";
import type { ClienteContratoConsulta } from "@/lib/cliente-contrato-atual";
import type { AgendamentoWithExames, FaturaRecord } from "@/lib/types";
import { listarCobrancasMensalidades } from "@/services/cobrancas.service";
import { complementarContratosComCobranca } from "@/services/cliente-contrato.service";
import {
  GestaoComercialForbiddenError,
  listarFechamentosGestaoComercial,
  listarHistoricoMensalGestaoComercial,
} from "@/services/gestao-comercial.service";
import type { SupabaseClient } from "@supabase/supabase-js";

const STATUS_PERIODO_ATIVO = ["rascunho", "emitida", "vencida"] as const;

const AGENDAMENTOS_SELECT = `
  *,
  agendamento_exames (
    id,
    agendamento_id,
    tipo_exame,
    valor_cliente,
    custo_clinica,
    incluso_credito_contrato
  )
`;

export class DashboardGerencialAuthError extends Error {
  status: 401 | 403;

  constructor(status: 401 | 403, message: string) {
    super(message);
    this.name = "DashboardGerencialAuthError";
    this.status = status;
  }
}

export class DashboardGerencialValorError extends Error {
  status: 400 | 503;

  constructor(message: string, status: 400 | 503 = 400) {
    super(message);
    this.name = "DashboardGerencialValorError";
    this.status = status;
  }
}

function contratosAntigosIndisponivel(error: {
  code?: string;
  message?: string;
} | null): boolean {
  if (!error) return false;
  const code = String(error.code ?? "");
  const message = String(error.message ?? "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    message.includes("dashboard_contratos_antigos") ||
    message.includes("schema cache")
  );
}

async function exigirAdmin(
  supabase: SupabaseClient
): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new DashboardGerencialAuthError(401, "Não autenticado.");
  }

  const { data: perfil, error } = await supabase
    .from("perfis_usuarios")
    .select("perfil, ativo")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) throw error;
  if (
    !perfil ||
    !usuarioPodeVerDashboardGerencial(perfil.perfil, perfil.ativo)
  ) {
    throw new DashboardGerencialAuthError(
      403,
      "Acesso restrito a administradores."
    );
  }
}

function janelaCustos(params: {
  ano: number;
  mes: number;
  faturas: FaturaRecord[];
  periodos: { inicio: string | null; fim: string | null }[];
}): { inicio: string; fim: string } {
  const meses = [
    { ano: params.ano, mes: params.mes },
    ...mesesAtrasadosClinica({
      ano: params.ano,
      mes: params.mes,
      faturas: params.faturas,
    }),
  ];
  let inicio = "";
  let fim = "";
  for (const mes of meses) {
    const janela = janelaBuscaVencimento(
      mesReferenciaBR(mes.ano, mes.mes),
      params.periodos
    );
    if (!janela) continue;
    if (!inicio || janela.inicio < inicio) inicio = janela.inicio;
    if (!fim || janela.fim > fim) fim = janela.fim;
  }
  if (!inicio || !fim) {
    const atual = janelaBuscaVencimento(
      mesReferenciaBR(params.ano, params.mes),
      params.periodos
    );
    if (!atual) throw new Error("Mês de vencimento inválido.");
    return atual;
  }
  return { inicio, fim };
}

export async function carregarDashboardGerencial(
  ano: number,
  mes: number
): Promise<DashboardGerencialPayload> {
  if (!periodoValidoGerencial(ano, mes)) {
    throw new Error("Mês inválido.");
  }

  const supabase = createClient();
  try {
    await exigirAdmin(supabase);
  } catch (error) {
    if (error instanceof GestaoComercialForbiddenError) {
      throw new DashboardGerencialAuthError(
        403,
        "Acesso restrito a administradores."
      );
    }
    throw error;
  }

  const hoje = todayIsoSaoPaulo();
  const fimJanela = addCalendarDaysIso(hoje, 90);

  const [fechamentos, historico, orcamentos, faturas, clinicas, clientes, periodos, parcelasMensalidade, pagamentosAvista, contratosAntigosCentavos] =
    await Promise.all([
      listarFechamentosGestaoComercial(supabase),
      listarHistoricoMensalGestaoComercial(supabase),
      lerTodosOsLotes(async (from, to) => {
        const { data, error } = await supabase
          .from("orcamentos")
          .select(
            "id, status, valor_total, created_at, orcamento_itens(servico_nome, valor_total)"
          )
          .order("id", { ascending: true })
          .range(from, to);
        if (error) throw error;
        return (data ?? []) as {
          id: string;
          status: string;
          valor_total: number | string | null;
          created_at: string | null;
          orcamento_itens: {
            servico_nome: string | null;
            valor_total: number | string | null;
          }[] | null;
        }[];
      }),
      lerTodosOsLotes(async (from, to) => {
        const { data, error } = await supabase
          .from("faturas")
          .select("*")
          .order("id", { ascending: true })
          .range(from, to);
        if (error) throw error;
        return (data ?? []) as FaturaRecord[];
      }),
      lerTodosOsLotes(async (from, to) => {
        const { data, error } = await supabase
          .from("clinicas")
          .select(
            "id, nome_fantasia, razao_social, fechamento_apuracao, dia_fechamento, dia_vencimento_fatura, vencimento_mes, condicao_pagamento"
          )
          .order("id", { ascending: true })
          .range(from, to);
        if (error) throw error;
        return data ?? [];
      }),
      lerTodosOsLotes(async (from, to) => {
        const { data, error } = await supabase
          .from("clientes")
          .select("id, nome, cnpj")
          .order("id", { ascending: true })
          .range(from, to);
        if (error) throw error;
        return (data ?? []) as {
          id: string;
          nome: string | null;
          cnpj: string | null;
        }[];
      }),
      listarPeriodos(supabase),
      listarCobrancasMensalidades(supabase),
      listarPagamentosAvista(supabase),
      lerContratosAntigosCentavos(supabase, ano, mes),
    ]);

  const faturasUnicas = dedupe(faturas);
  const faturasClinica = faturasUnicas.filter((fatura) => fatura.tipo === "clinica");
  const janelaClinicas = janelaCustos({
    ano,
    mes,
    faturas: faturasClinica,
    periodos,
  });
  const competencia = mesAnterior(ano, mes);
  const rangeExames = parseMonthYearBRToIsoRange(
    mesReferenciaBR(competencia.ano, competencia.mes)
  );
  const janela = {
    inicio:
      rangeExames && rangeExames.inicio < janelaClinicas.inicio
        ? rangeExames.inicio
        : janelaClinicas.inicio,
    fim:
      rangeExames && rangeExames.fim > janelaClinicas.fim
        ? rangeExames.fim
        : janelaClinicas.fim,
  };
  const fimExclusivo = addDiasIso(janela.fim, 1);

  const [agendamentos, itens] = await Promise.all([
    lerTodosOsLotes(async (from, to) => {
      const { data, error } = await supabase
        .from("agendamentos")
        .select(AGENDAMENTOS_SELECT)
        .in("status", [...FATURA_STATUS_ELEGIVEIS])
        .gte("data_agendamento", janela.inicio)
        .lt("data_agendamento", fimExclusivo)
        .order("data_agendamento", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to);
      if (error) throw error;
      return (data ?? []) as AgendamentoWithExames[];
    }),
    listarItensCusto(supabase, janela.inicio, janela.fim),
  ]);

  const ciclos: ClinicaCicloConfig[] = clinicas.map((clinica) => ({
    id: String(clinica.id),
    nomes: [clinica.nome_fantasia, clinica.razao_social].filter(
      (nome): nome is string => Boolean(nome && String(nome).trim())
    ),
    fechamentoApuracao: clinica.fechamento_apuracao ?? null,
    diaFechamento: clinica.dia_fechamento ?? null,
    diaVencimento: clinica.dia_vencimento_fatura ?? null,
    vencimentoMes: clinica.vencimento_mes ?? null,
    condicaoPagamento: clinica.condicao_pagamento ?? null,
  }));

  const comercial = resumirFechadoMes(fechamentos, historico, ano, mes);
  const contratos = await contratosDaVisao(supabase, hoje, fimJanela, fechamentos, historico, ano, mes);
  const origem = await origensPorOrcamento(
    supabase,
    contratos.map((contrato) => contrato.orcamento_id)
  );
  const enriquecidos = await complementarContratosComCobranca(contratos, supabase);
  const nomes = await nomesPorCliente(
    supabase,
    enriquecidos.map((contrato) => contrato.cliente_id)
  );

  const pagar = previstoPagarClinicas({
    ano,
    mes,
    agendamentos: filterAgendamentosElegiveisFatura(agendamentos),
    faturas: faturasUnicas,
    clinicas: ciclos,
    periodosRegistrados: periodos,
    itensPorFatura: itens,
  });
  const receber = previstoReceberExames({
    ano,
    mes,
    agendamentos: filterAgendamentosElegiveisFatura(agendamentos),
    faturas: faturasUnicas,
    clientes: clientes.map((cliente) => ({
      id: String(cliente.id),
      nome: cliente.nome ?? "",
      cnpj: cliente.cnpj ?? "",
    })),
  });
  const receberTreinamentos = await receitaTreinamentosDoMes(
    supabase,
    rangeExames
  );
  const receberMensalidades = resumirMensalidadesCobrancas({
    parcelas: parcelasMensalidade,
    ano,
    mes,
    hojeIso: hoje,
  });
  const renovacoes = renovacoesDoMes(fechamentos, historico, ano, mes);
  const relacionados = relacionadosRenovacao(renovacoes, enriquecidos, origem);

  return {
    ano,
    mes,
    hoje,
    fechado: comercial.fechado,
    orcamentos: resumirCarteiraOrcamentos(
      orcamentos.map((orcamento) => ({
        id: orcamento.id,
        status: orcamento.status,
        valor_total: orcamento.valor_total,
        created_at: orcamento.created_at,
        itens: orcamento.orcamento_itens ?? [],
      })),
      ano,
      mes
    ),
    pagar,
    receber,
    receberMensalidades,
    resultado: montarResultadoPrevistoMes({
      ano,
      mes,
      exames: receber.valor,
      treinamentos: receberTreinamentos,
      mensalidades: receberMensalidades.valor,
      custos: pagar.valor,
      avista: resumirPagamentosAvista({
        pagamentos: pagamentosAvista,
        aprovacoesEmCobrancas: new Set(
          parcelasMensalidade.map((parcela) => parcela.aprovacaoId)
        ),
        ano,
        mes,
      }),
      contratosAntigos: contratosAntigosCentavos / 100,
    }),
    renovados: {
      ...comercial.renovados,
      relacionados,
    },
    evolucao: comercial.evolucao,
    vencimentos: resumirJanelasVencimento({
      contratos: enriquecidos,
      origemPorOrcamentoId: origem,
      hojeIso: hoje,
      nomesPorClienteId: nomes,
    }),
    hrefs: hrefsDashboardGerencial(ano, mes),
  };
}

export async function salvarContratosAntigosMes(
  ano: number,
  mes: number,
  valor: unknown
): Promise<{ valor: number | null }> {
  const supabase = createClient();
  await exigirAdmin(supabase);
  if (!periodoValidoGerencial(ano, mes)) {
    throw new DashboardGerencialValorError("Informe um mês e ano válidos.");
  }
  const validado = validarValorContratosAntigos(valor);
  if (!validado.ok) throw new DashboardGerencialValorError(validado.mensagem);
  if (validado.centavos == null) {
    const { error } = await supabase
      .from("dashboard_contratos_antigos")
      .delete()
      .eq("ano", ano)
      .eq("mes", mes);
    if (error) throw erroContratosAntigos(error);
    return { valor: null };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { error } = await supabase.from("dashboard_contratos_antigos").upsert(
    {
      ano,
      mes,
      valor_centavos: validado.centavos,
      atualizado_em: new Date().toISOString(),
      atualizado_por: user?.id ?? null,
    },
    { onConflict: "ano,mes" }
  );
  if (error) throw erroContratosAntigos(error);
  return { valor: validado.centavos / 100 };
}

function erroContratosAntigos(error: { code?: string; message?: string }) {
  if (!contratosAntigosIndisponivel(error)) return error;
  return new DashboardGerencialValorError(
    "O lançamento de contratos antigos ainda não está disponível. Aplique a atualização do banco.",
    503
  );
}

async function lerContratosAntigosCentavos(
  supabase: SupabaseClient,
  ano: number,
  mes: number
): Promise<number> {
  const { data, error } = await supabase
    .from("dashboard_contratos_antigos")
    .select("valor_centavos")
    .eq("ano", ano)
    .eq("mes", mes)
    .maybeSingle();
  if (error) {
    if (contratosAntigosIndisponivel(error)) {
      console.error("[dashboard contratos antigos] tabela ausente", error);
      return 0;
    }
    throw error;
  }
  const centavos = Number(data?.valor_centavos ?? 0);
  return Number.isFinite(centavos) && centavos > 0 ? Math.round(centavos) : 0;
}

const SELECT_PAGAMENTO_AVISTA = `
  id,
  boleto_pago,
  boleto_pago_em,
  valor_final,
  valor_avista,
  valor_parcela,
  quantidade_parcelas,
  condicao_pagamento,
  mensalidade_pagamento,
  mensalidade_valor_mensal,
  mensalidade_meses,
  mensalidade_valor_bruto,
  mensalidade_valor_pontual,
  mensalidade_desconto_valor,
  revertida_em,
  orcamentos!inner (
    modalidade,
    valor_total
  )
`;

type OrcamentoAvistaJoin = {
  modalidade: string | null;
  valor_total: number | string | null;
};

function orcamentoDoJoin(
  valor: OrcamentoAvistaJoin | OrcamentoAvistaJoin[] | null
): OrcamentoAvistaJoin | null {
  if (Array.isArray(valor)) return valor[0] ?? null;
  return valor;
}

function numeroOuNulo(valor: number | string | null | undefined): number | null {
  if (valor == null || valor === "") return null;
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : null;
}

async function listarPagamentosAvista(
  supabase: SupabaseClient
): Promise<PagamentoAvistaFonte[]> {
  const rows = await lerTodosOsLotes(async (from, to) => {
    const { data, error } = await supabase
      .from("orcamento_aprovacoes")
      .select(SELECT_PAGAMENTO_AVISTA)
      .order("id", { ascending: true })
      .range(from, to);
    if (error) throw error;
    return (data ?? []) as {
      id: string;
      boleto_pago: boolean | null;
      boleto_pago_em: string | null;
      valor_final: number | string | null;
      valor_avista: number | string | null;
      valor_parcela: number | string | null;
      quantidade_parcelas: number | null;
      condicao_pagamento: string | null;
      mensalidade_pagamento: string | null;
      mensalidade_valor_mensal: number | string | null;
      mensalidade_meses: number | null;
      mensalidade_valor_bruto: number | string | null;
      mensalidade_valor_pontual: number | string | null;
      mensalidade_desconto_valor: number | string | null;
      revertida_em: string | null;
      orcamentos: OrcamentoAvistaJoin | OrcamentoAvistaJoin[] | null;
    }[];
  });
  return rows.flatMap((row) => {
    if (row.revertida_em) return [];
    const orcamento = orcamentoDoJoin(row.orcamentos);
    return [
      {
        aprovacaoId: row.id,
        boletoPago: row.boleto_pago === true,
        pagoEmIso: row.boleto_pago_em,
        modalidade: orcamento?.modalidade ?? null,
        mensalidadePagamento: row.mensalidade_pagamento,
        valorMensal: numeroOuNulo(row.mensalidade_valor_mensal),
        meses: row.mensalidade_meses,
        condicaoPagamento: row.condicao_pagamento,
        valorBruto: numeroOuNulo(row.mensalidade_valor_bruto),
        valorPontual: numeroOuNulo(row.mensalidade_valor_pontual),
        descontoValor: numeroOuNulo(row.mensalidade_desconto_valor),
        valorAvista: numeroOuNulo(row.valor_avista),
        valorFinal: numeroOuNulo(row.valor_final),
        valorTotalOrcamento: numeroOuNulo(orcamento?.valor_total),
        quantidadeParcelas: row.quantidade_parcelas,
        valorParcela: numeroOuNulo(row.valor_parcela),
      },
    ];
  });
}

function dedupe(faturas: FaturaRecord[]): FaturaRecord[] {
  const vistas = new Set<string>();
  const unicas: FaturaRecord[] = [];
  for (const fatura of faturas) {
    if (vistas.has(fatura.id)) continue;
    vistas.add(fatura.id);
    unicas.push(fatura);
  }
  return unicas;
}

async function listarPeriodos(
  supabase: SupabaseClient
): Promise<PeriodoRegistradoClinica[]> {
  const rows = await lerTodosOsLotes(async (from, to) => {
    const { data, error } = await supabase
      .from("faturas")
      .select(
        "id, numero, referencia_id, referencia_nome, mes_referencia, periodo_inicio, periodo_fim, status"
      )
      .eq("tipo", "clinica")
      .in("status", [...STATUS_PERIODO_ATIVO])
      .not("periodo_inicio", "is", null)
      .not("periodo_fim", "is", null)
      .order("id", { ascending: true })
      .range(from, to);
    if (error) throw error;
    return data ?? [];
  });

  return rows.map((row) => ({
    faturaId: String(row.id),
    numero: (row.numero as string | null) ?? null,
    referenciaId: (row.referencia_id as string | null) ?? null,
    referenciaNome: String(row.referencia_nome ?? ""),
    mesReferencia: competenciaIsoFromTexto(row.mes_referencia as string | null),
    inicio: String(row.periodo_inicio).split("T")[0],
    fim: String(row.periodo_fim).split("T")[0],
    status: String(row.status),
  }));
}

async function listarItensCusto(
  supabase: SupabaseClient,
  inicio: string,
  fim: string
): Promise<Map<string, ItemResumoCustoClinica[]>> {
  const rows = await lerTodosOsLotes(async (from, to) => {
    const { data, error } = await supabase
      .from("fatura_itens")
      .select(
        "id, fatura_id, agendamento_id, exame_nome, data_agendamento, faturas!inner(tipo, status)"
      )
      .eq("faturas.tipo", "clinica")
      .in("faturas.status", [...STATUS_PERIODO_ATIVO])
      .gte("data_agendamento", inicio)
      .lte("data_agendamento", fim)
      .order("id", { ascending: true })
      .range(from, to);
    if (error) throw error;
    return data ?? [];
  });

  const mapa = new Map<string, ItemResumoCustoClinica[]>();
  const vistos = new Set<string>();
  for (const row of rows) {
    const id = String(row.id);
    if (vistos.has(id)) continue;
    vistos.add(id);
    const faturaId = String(row.fatura_id);
    const lista = mapa.get(faturaId) ?? [];
    lista.push({
      faturaId,
      agendamentoId: (row.agendamento_id as string | null) ?? null,
      exameNome: String(row.exame_nome ?? ""),
      valorTotal: 0,
      data: String(row.data_agendamento ?? "").split("T")[0],
    });
    mapa.set(faturaId, lista);
  }
  return mapa;
}

async function contratosDaVisao(
  supabase: SupabaseClient,
  hoje: string,
  fimJanela: string,
  fechamentos: Awaited<ReturnType<typeof listarFechamentosGestaoComercial>>,
  historico: Awaited<ReturnType<typeof listarHistoricoMensalGestaoComercial>>,
  ano: number,
  mes: number
): Promise<ClienteContratoConsulta[]> {
  const daJanela = await lerTodosOsLotes(async (from, to) => {
    const { data, error } = await supabase
      .from("cliente_contratos")
      .select("*")
      .gte("data_fim", hoje)
      .lte("data_fim", fimJanela)
      .order("id", { ascending: true })
      .range(from, to);
    if (error) throw error;
    return (data ?? []) as ClienteContratoConsulta[];
  });

  const renovacoes = renovacoesDoMes(fechamentos, historico, ano, mes);
  const idsRenovacao = renovacoes
    .map((row) => row.contratoId?.trim() ?? "")
    .filter(Boolean);
  const daRenovacao = await contratosPorIds(supabase, idsRenovacao);
  const clienteIds = Array.from(
    new Set(
      [...daJanela, ...daRenovacao]
        .map((contrato) => contrato.cliente_id)
        .filter(Boolean)
    )
  );
  const dosClientes = await contratosPorCliente(supabase, clienteIds);
  const porId = new Map<string, ClienteContratoConsulta>();
  for (const contrato of [...daJanela, ...daRenovacao, ...dosClientes]) {
    porId.set(contrato.id, contrato);
  }
  return Array.from(porId.values());
}

async function contratosPorIds(
  supabase: SupabaseClient,
  ids: string[]
): Promise<ClienteContratoConsulta[]> {
  if (ids.length === 0) return [];
  const rows: ClienteContratoConsulta[] = [];
  for (let index = 0; index < ids.length; index += 80) {
    const grupo = ids.slice(index, index + 80);
    const lote = await lerTodosOsLotes(async (from, to) => {
      const { data, error } = await supabase
        .from("cliente_contratos")
        .select("*")
        .in("id", grupo)
        .order("id", { ascending: true })
        .range(from, to);
      if (error) throw error;
      return (data ?? []) as ClienteContratoConsulta[];
    });
    rows.push(...lote);
  }
  return rows;
}

async function contratosPorCliente(
  supabase: SupabaseClient,
  ids: string[]
): Promise<ClienteContratoConsulta[]> {
  if (ids.length === 0) return [];
  const rows: ClienteContratoConsulta[] = [];
  for (let index = 0; index < ids.length; index += 80) {
    const grupo = ids.slice(index, index + 80);
    const lote = await lerTodosOsLotes(async (from, to) => {
      const { data, error } = await supabase
        .from("cliente_contratos")
        .select("*")
        .in("cliente_id", grupo)
        .order("id", { ascending: true })
        .range(from, to);
      if (error) throw error;
      return (data ?? []) as ClienteContratoConsulta[];
    });
    rows.push(...lote);
  }
  return rows;
}

async function origensPorOrcamento(
  supabase: SupabaseClient,
  orcamentoIds: (string | null | undefined)[]
): Promise<Map<string, string | null>> {
  const ids = Array.from(
    new Set(
      orcamentoIds
        .map((id) => id?.trim() ?? "")
        .filter(Boolean)
    )
  );
  const origem = new Map<string, string | null>();
  for (let index = 0; index < ids.length; index += 80) {
    const grupo = ids.slice(index, index + 80);
    const { data, error } = await supabase
      .from("orcamentos")
      .select("id, origem_cliente")
      .in("id", grupo);
    if (error) throw error;
    for (const row of data ?? []) {
      origem.set(String(row.id), (row.origem_cliente as string | null) ?? null);
    }
  }
  return origem;
}

async function nomesPorCliente(
  supabase: SupabaseClient,
  clienteIds: string[]
): Promise<Map<string, string>> {
  const ids = Array.from(new Set(clienteIds.filter(Boolean)));
  const nomes = new Map<string, string>();
  for (let index = 0; index < ids.length; index += 80) {
    const grupo = ids.slice(index, index + 80);
    const { data, error } = await supabase
      .from("clientes")
      .select("id, nome")
      .in("id", grupo);
    if (error) throw error;
    for (const row of data ?? []) {
      nomes.set(String(row.id), String(row.nome ?? ""));
    }
  }
  return nomes;
}

async function receitaTreinamentosDoMes(
  supabase: { from: (table: string) => any },
  range: { inicio: string; fim: string } | null
): Promise<number> {
  if (!range) return 0;
  try {
    const pendentesQuery = supabase
      .from("gestao_plataforma_treinamentos")
      .select("id, valor_cobrado_centavos")
      .eq("vigente", true)
      .eq("situacao_financeira", "pendente")
      .is("fatura_ativa_id", null)
      .gte("data_inicio", range.inicio)
      .lte("data_inicio", range.fim);
    const pendentesRes = (await pendentesQuery) as {
      data: { id: string; valor_cobrado_centavos: number | null }[] | null;
      error: { message?: string } | null;
    };
    if (pendentesRes.error) {
      const msg = pendentesRes.error.message ?? "";
      if (/situacao_financeira|valor_cobrado_centavos|fatura_ativa_id/.test(msg)) return 0;
      throw new Error(msg);
    }
    const itensQuery = supabase
      .from("fatura_itens")
      .select("treinamento_id, valor_total, faturas!inner(status, periodo_inicio, tipo)")
      .eq("tipo_item", "treinamento")
      .eq("faturas.tipo", "cliente")
      .in("faturas.status", ["emitida", "vencida", "necessita_reemissao"])
      .gte("faturas.periodo_inicio", range.inicio)
      .lte("faturas.periodo_inicio", range.fim);
    const itensRes = (await itensQuery) as {
      data: { treinamento_id: string | null; valor_total: number | null }[] | null;
      error: { message?: string } | null;
    };
    if (itensRes.error) {
      const msg = itensRes.error.message ?? "";
      if (/tipo_item|treinamento_id/.test(msg)) return 0;
      throw new Error(msg);
    }
    const cents = receitaTreinamentosCentavos({
      pendentes: (pendentesRes.data ?? []).map((row) => ({
        id: row.id,
        valorCentavos: Number(row.valor_cobrado_centavos) || 0,
      })),
      faturados: (itensRes.data ?? []).map((row) => ({
        treinamentoId: row.treinamento_id ?? "",
        valorCentavos: Math.round(Number(row.valor_total) * 100),
      })),
    });
    return cents / 100;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/situacao_financeira|tipo_item|treinamento_id|valor_cobrado/.test(msg)) return 0;
    throw err;
  }
}

function relacionadosRenovacao(
  renovacoes: Awaited<ReturnType<typeof listarFechamentosGestaoComercial>>,
  contratos: ClienteContratoConsulta[],
  origem: Map<string, string | null>
): RelacionadoRenovacao[] {
  const porContrato = new Map(contratos.map((contrato) => [contrato.id, contrato]));
  return renovacoes.slice(0, 3).map((row) => {
    const contrato = row.contratoId ? porContrato.get(row.contratoId) : undefined;
    const clienteId = contrato?.cliente_id ?? null;
    const registrada = renovacaoRegistradaNoCliente({
      contratoId: row.contratoId,
      contratos,
      origemPorOrcamentoId: origem,
    });
    return {
      orcamentoId: row.orcamentoId,
      contratoId: row.contratoId,
      clienteId,
      clienteNome: row.clienteNome,
      numeroOrcamento: row.numeroOrcamento,
      renovacaoRegistrada: registrada,
      hrefOrcamento: `/orcamentos?numero=${encodeURIComponent(row.numeroOrcamento)}`,
      hrefCliente: clienteId
        ? `/clientes?aba=vencimentos&cliente=${encodeURIComponent(clienteId)}`
        : null,
    };
  });
}
