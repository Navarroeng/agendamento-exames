/**
 * Visão gerencial do Dashboard: mesmas regras das telas de origem.
 * Executar: npx tsx scripts/test-dashboard-gerencial.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { usuarioPodeVerDashboardGerencial } from "../lib/dashboard-gerencial-acesso";
import { isValidMonthYearBR, parseMonthYearBRToIsoRange } from "../lib/agendamento-datetime";
import {
  janelaBuscaSemVencimento,
  janelaBuscaVencimento,
} from "../lib/clinica-fechamento";
import {
  LISTAGEM_ANO_INICIO,
  listAnosAteSeguinte,
  listAnosDisponiveis,
  mesReferenciaAtualSaoPaulo,
  resolveMesParaAno,
} from "../lib/listagem-meses";
import {
  anosSeletorGerencial,
  DASHBOARD_GERENCIAL_FONTES,
  hrefsDashboardGerencial,
  orcamentoStatusEmAberto,
  periodoValidoGerencial,
  renovacaoRegistradaNoCliente,
  resumirCarteiraOrcamentos,
  resumirFechadoMes,
  montarResultadoPrevistoMes,
  validarValorContratosAntigos,
  previstoPagarClinicas,
  previstoReceberExames,
  resumirPagamentosAvista,
  type PagamentoAvistaFonte,
  resumirMensalidadesCobrancas,
  resumirPagarClinicas,
  resumirReceberExames,
  prazoVencimentoCurto,
  saldoFaturaExameEmitida,
  textoExibindoVencimentos,
  vencimentoEmDestaque,
  vencimentosNaJanela,
} from "../lib/dashboard-gerencial";
import {
  buildResumoClientesMes,
  buildResumoClinicasMes,
} from "../lib/fatura-mes-resumo";
import {
  formatCelulaQuantidadeEvolucaoMensal,
  formatCelulaValorEvolucaoMensal,
  type GestaoComercialFechamentoRow,
} from "../lib/gestao-comercial";
import type { CobrancaParcela } from "../lib/cobrancas-mensalidades";
import type { ClienteContratoConsulta } from "../lib/cliente-contrato-atual";
import type { AgendamentoWithExames, FaturaRecord } from "../lib/types";

function run(name: string, fn: () => void) {
  fn();
  console.log("OK ", name);
}

function fechamento(
  partial: Partial<GestaoComercialFechamentoRow> &
    Pick<GestaoComercialFechamentoRow, "aprovacaoId" | "aprovadoEm" | "origem" | "valorFechado">
): GestaoComercialFechamentoRow {
  return {
    orcamentoId: partial.orcamentoId ?? partial.aprovacaoId,
    contratoId: partial.contratoId ?? "c1",
    numeroOrcamento: partial.numeroOrcamento ?? "ORC-1",
    numeroContrato: "CTR-1",
    clienteNome: partial.clienteNome ?? "Cliente",
    clienteCnpj: "00000000000191",
    responsavelNoFechamento: "Bruna",
    responsavelAproximado: false,
    quantidadeColaboradores: 10,
    valorOriginalOrcamento: partial.valorFechado,
    valorFinalAprovado: partial.valorFechado,
    valorMensalContratado: null,
    usouValorOriginalFallback: false,
    formaPagamento: "avista",
    pagamentoLabel: "À vista",
    condicaoPagamento: "À vista",
    statusContrato: "ativo",
    statusExibicao: "Ativo",
    statusFinanceiro: null,
    orcamentoStatus: "aprovado",
    ...partial,
  } as GestaoComercialFechamentoRow;
}

function contrato(
  partial: Partial<ClienteContratoConsulta> &
    Pick<ClienteContratoConsulta, "id" | "status" | "data_fim">
): ClienteContratoConsulta {
  return {
    cliente_id: "c1",
    data_inicio: "2025-12-03",
    quantidade_colaboradores: 8,
    valor_contrato: 1200,
    condicao_pagamento: "12 mensalidades",
    tipo_contrato: "anual",
    reajuste_percentual: null,
    observacoes: null,
    numero: "CTR-1",
    boleto_pago: false,
    aprovado_em: "2025-01-01",
    ...partial,
  };
}

function fatura(
  partial: Partial<FaturaRecord> & Pick<FaturaRecord, "id" | "status" | "data_vencimento">
): FaturaRecord {
  return {
    numero: partial.id,
    tipo: "cliente",
    referencia_id: null,
    referencia_nome: "Empresa",
    periodo_inicio: null,
    periodo_fim: null,
    mes_referencia: null,
    data_emissao: partial.data_vencimento,
    valor_total: 100,
    total_exames: 1,
    gerado_por: "Teste",
    pago: false,
    data_pagamento: null,
    observacao_pagamento: null,
    comprovante_pagamento_path: null,
    comprovante_pagamento_nome: null,
    conferido_em: null,
    conferido_por: null,
    fatura_clinica_path: null,
    fatura_clinica_nome: null,
    fatura_clinica_tipo: null,
    fatura_clinica_tamanho: null,
    observacao_conferencia: null,
    conferencia_registrada_em: null,
    fatura_origem_id: null,
    fatura_substituta_id: null,
    ...partial,
  } as FaturaRecord;
}

function agendamento(params: {
  id: string;
  data: string;
  clinica: string;
  custo: number;
}): AgendamentoWithExames {
  return {
    id: params.id,
    cliente_nome: "Empresa A",
    data_agendamento: params.data,
    status: "agendado",
    colaborador: "Colab",
    clinica_nome: params.clinica,
    responsavel: "Resp",
    aso: "Admissional",
    agendamento_exames: [
      {
        id: `${params.id}-e1`,
        agendamento_id: params.id,
        tipo_exame: "Clínico",
        valor_cliente: 0,
        custo_clinica: params.custo,
        incluso_credito_contrato: false,
      },
    ],
  } as AgendamentoWithExames;
}

run("administrador segue isPerfilAdmin e perfil ativo", () => {
  assert.equal(usuarioPodeVerDashboardGerencial("admin", true), true);
  assert.equal(usuarioPodeVerDashboardGerencial("Administrador", true), true);
  assert.equal(usuarioPodeVerDashboardGerencial("ADM", true), true);
  assert.equal(usuarioPodeVerDashboardGerencial("operacional", true), false);
  assert.equal(usuarioPodeVerDashboardGerencial("admin", false), false);
  assert.equal(usuarioPodeVerDashboardGerencial(null, true), false);
});

run("fechado e renovação usam a Gestão Comercial e o valor é parte do total", () => {
  const rows = [
    fechamento({
      aprovacaoId: "novo",
      aprovadoEm: "2026-08-10",
      origem: "google",
      valorFechado: 1400,
      clienteNome: "Novo",
    }),
    fechamento({
      aprovacaoId: "ren",
      orcamentoId: "o-ren",
      contratoId: "c-ren",
      aprovadoEm: "2026-08-18",
      origem: "renovacao",
      valorFechado: 600,
      clienteNome: "Renovado",
      numeroOrcamento: "ORC-REN",
    }),
    fechamento({
      aprovacaoId: "outro-mes",
      aprovadoEm: "2026-07-02",
      origem: "indicacao",
      valorFechado: 900,
    }),
  ];
  const resumo = resumirFechadoMes(rows, [], 2026, 8);
  assert.equal(resumo.fechado.valor, 2000);
  assert.equal(resumo.fechado.mensalidades, 0);
  assert.equal(resumo.fechado.quantidade, 2);
  assert.equal(resumo.fechado.novos, 1);
  assert.equal(resumo.fechado.renovacoes, 1);
  assert.equal(resumo.renovados.quantidade, 1);
  assert.equal(resumo.renovados.valor, 600);
  assert.equal(resumo.renovados.parteDoFechado, true);
  assert.ok((resumo.renovados.valor ?? 0) < resumo.fechado.valor);
  assert.equal(
    resumo.fechado.porOrigem.find((item) => item.label === "Google")?.quantidade,
    1
  );
  assert.equal(
    resumo.fechado.porOrigem.find((item) => item.label === "Renovação")?.quantidade,
    1
  );
  const agosto = resumo.evolucao.serie.find((item) => item.mes === 8);
  const janeiro = resumo.evolucao.serie.find((item) => item.mes === 1);
  assert.equal(agosto?.valorFechado, 2000);
  assert.equal(agosto?.quantidade, 2);
  assert.equal(janeiro?.valorFechado, null);
  assert.equal(formatCelulaValorEvolucaoMensal(janeiro?.valorFechado ?? null), "—");
  assert.equal(formatCelulaQuantidadeEvolucaoMensal(janeiro?.quantidade ?? null), "—");
});

run("mês histórico traz valor e deixa quantidade indisponível", () => {
  const resumo = resumirFechadoMes(
    [],
    [{ ano: 2024, mes: 3, valorFechado: 800, origemDado: "historico_manual" }],
    2024,
    3
  );
  assert.equal(resumo.fechado.valor, 800);
  assert.equal(resumo.fechado.origem, "historico_manual");
  assert.equal(resumo.fechado.quantidade, null);
  assert.equal(resumo.fechado.mensalidades, null);
  assert.equal(resumo.renovados.quantidade, null);
  assert.equal(resumo.renovados.valor, null);
  const marco = resumo.evolucao.serie.find((item) => item.mes === 3);
  assert.equal(marco?.valorFechado, 800);
  assert.equal(marco?.quantidade, null);
  assert.equal(formatCelulaValorEvolucaoMensal(0), "R$ 0,00");
});

run("orçamento revisado entra uma vez e os status finais ficam de fora", () => {
  assert.equal(orcamentoStatusEmAberto("em_elaboracao"), true);
  assert.equal(orcamentoStatusEmAberto("enviado"), true);
  assert.equal(orcamentoStatusEmAberto("em_negociacao"), true);
  assert.equal(orcamentoStatusEmAberto("aprovado"), false);
  assert.equal(orcamentoStatusEmAberto("reprovado"), false);
  assert.equal(orcamentoStatusEmAberto("cancelado"), false);
  assert.equal(orcamentoStatusEmAberto("contrato_encerrado"), false);
  const propostas = [
    {
      id: "vigente",
      status: "em_negociacao",
      valor_total: 500,
      created_at: "2026-12-04T15:00:00.000Z",
    },
    {
      id: "vigente",
      status: "enviado",
      valor_total: 50,
      created_at: "2026-11-01T15:00:00.000Z",
    },
    {
      id: "elaboracao",
      status: "em_elaboracao",
      valor_total: "1000",
      created_at: "2026-12-10T12:00:00.000Z",
    },
    {
      id: "anterior",
      status: "enviado",
      valor_total: 800,
      created_at: "2026-11-20T18:00:00.000Z",
      data_proposta: "2026-12-18",
      updated_at: "2026-12-18T21:00:00.000Z",
    },
    {
      id: "virada",
      status: "em_negociacao",
      valor_total: 70,
      created_at: "2026-12-01T02:30:00.000Z",
    },
    {
      id: "velha",
      status: "cancelado",
      valor_total: 900,
      created_at: "2026-12-02T12:00:00.000Z",
    },
    {
      id: "aprovada",
      status: "aprovado",
      valor_total: 700,
      created_at: "2026-12-03T12:00:00.000Z",
    },
    {
      id: "recusada",
      status: "reprovado",
      valor_total: 300,
      created_at: "2026-12-05T12:00:00.000Z",
    },
    {
      id: "encerrada",
      status: "contrato_encerrado",
      valor_total: 200,
      created_at: "2026-12-06T12:00:00.000Z",
    },
  ];
  const dezembro = resumirCarteiraOrcamentos(propostas, 2026, 12);
  const novembro = resumirCarteiraOrcamentos(propostas, 2026, 11);
  const janeiro = resumirCarteiraOrcamentos(propostas, 2026, 1);
  assert.equal(dezembro.quantidade, 2);
  assert.equal(dezembro.valor, 1500);
  assert.equal(dezembro.rotulo, "Propostas criadas no mês");
  assert.equal(novembro.quantidade, 2);
  assert.equal(novembro.valor, 870);
  assert.equal(janeiro.quantidade, 0);
  assert.equal(janeiro.valor, 0);
  assert.equal(janeiro.mensalidades, 0);
  assert.equal(janeiro.rotulo, "Propostas criadas no mês");
});

run("mensalidades somam o valor mensal vigente de novos, renovações e propostas", () => {
  const rows = [
    fechamento({
      aprovacaoId: "novo",
      contratoId: "c-novo",
      aprovadoEm: "2026-08-10",
      origem: "google",
      valorFechado: 1960,
      valorMensalContratado: 130,
    }),
    fechamento({
      aprovacaoId: "ren",
      contratoId: "c-ren",
      aprovadoEm: "2026-08-18",
      origem: "renovacao",
      valorFechado: 2800,
      valorMensalContratado: 200,
    }),
    fechamento({
      aprovacaoId: "avulso",
      contratoId: "c-avulso",
      aprovadoEm: "2026-08-20",
      origem: "indicacao",
      valorFechado: 450,
      valorMensalContratado: null,
    }),
    fechamento({
      aprovacaoId: "julho",
      contratoId: "c-julho",
      aprovadoEm: "2026-07-04",
      origem: "google",
      valorFechado: 1200,
      valorMensalContratado: 90,
    }),
  ];
  const agosto = resumirFechadoMes(rows, [], 2026, 8);
  const julho = resumirFechadoMes(rows, [], 2026, 7);
  const setembro = resumirFechadoMes(rows, [], 2026, 9);
  assert.equal(agosto.fechado.valor, 5210);
  assert.equal(agosto.fechado.novos, 2);
  assert.equal(agosto.fechado.renovacoes, 1);
  assert.equal(agosto.fechado.mensalidades, 330);
  assert.equal(julho.fechado.mensalidades, 90);
  assert.equal(julho.fechado.valor, 1200);
  assert.equal(setembro.fechado.valor, 0);
  assert.equal(setembro.fechado.mensalidades, 0);

  const propostas = [
    {
      id: "aberta",
      status: "em_negociacao",
      valor_total: 530,
      created_at: "2026-11-08T15:00:00.000Z",
      data_proposta: "2026-12-03",
      updated_at: "2026-12-03T12:00:00.000Z",
      itens: [
        { servico_nome: "Gestão SST - Mensal", valor_total: 180 },
        { servico_nome: "PGR", valor_total: 350 },
      ],
    },
    {
      id: "aberta",
      status: "enviado",
      valor_total: 100,
      created_at: "2026-12-01T12:00:00.000Z",
      itens: [{ servico_nome: "Gestão SST - Mensal", valor_total: 100 }],
    },
    {
      id: "pontual",
      status: "em_elaboracao",
      valor_total: 450,
      created_at: "2026-11-12T12:00:00.000Z",
      itens: [{ servico_nome: "LTCAT", valor_total: 450 }],
    },
    {
      id: "dezembro",
      status: "enviado",
      valor_total: 130,
      created_at: "2026-12-06T12:00:00.000Z",
      itens: [{ servico_nome: "Gestão SST - Mensal", valor_total: 130 }],
    },
  ];
  const novembro = resumirCarteiraOrcamentos(propostas, 2026, 11);
  const dezembro = resumirCarteiraOrcamentos(propostas, 2026, 12);
  const janeiro = resumirCarteiraOrcamentos(propostas, 2026, 1);
  assert.equal(novembro.quantidade, 2);
  assert.equal(novembro.valor, 980);
  assert.equal(novembro.mensalidades, 180);
  assert.equal(dezembro.quantidade, 1);
  assert.equal(dezembro.valor, 130);
  assert.equal(dezembro.mensalidades, 130);
  assert.equal(janeiro.quantidade, 0);
  assert.equal(janeiro.valor, 0);
  assert.equal(janeiro.mensalidades, 0);
});

run("fatura revisada, paga, cancelada e vencida seguem o saldo de exames", () => {
  assert.equal(
    saldoFaturaExameEmitida(
      fatura({ id: "sst", tipo: "clinica", status: "emitida", data_vencimento: "2026-12-10", valor_total: 999 })
    ),
    0
  );
  const saldo = resumirReceberExames(
    [
      fatura({ id: "mes", status: "emitida", data_vencimento: "2026-12-10", valor_total: 100 }),
      fatura({ id: "atraso", status: "vencida", data_vencimento: "2026-11-10", valor_total: 40 }),
      fatura({ id: "paga", status: "emitida", data_vencimento: "2026-12-05", valor_total: 80, pago: true }),
      fatura({ id: "cancelada", status: "cancelada", data_vencimento: "2026-12-08", valor_total: 70 }),
      fatura({ id: "substituida", status: "substituida", data_vencimento: "2026-12-09", valor_total: 90 }),
      fatura({
        id: "vigente",
        status: "emitida",
        data_vencimento: "2026-12-12",
        valor_total: 110,
        fatura_origem_id: "substituida",
      }),
      fatura({ id: "reemitida", status: "reemitida", data_vencimento: "2026-12-01", valor_total: 50 }),
      fatura({ id: "rascunho", status: "rascunho", data_vencimento: "2026-12-02", valor_total: 30 }),
      fatura({ id: "futura", status: "emitida", data_vencimento: "2027-01-05", valor_total: 25 }),
      fatura({ id: "mes", status: "emitida", data_vencimento: "2026-12-10", valor_total: 100 }),
    ],
    2026,
    12
  );
  assert.equal(saldo.valor, 210);
  assert.equal(saldo.quantidade, 2);
  assert.equal(saldo.atrasados, 40);
  assert.equal(saldo.atrasadosQuantidade, 1);
  assert.equal(saldo.valor + saldo.atrasados, 250);
});

run("custos em aberto seguem o mês de vencimento e não somam o atraso", () => {
  const clinicas = [
    {
      id: "mensal",
      nomes: ["Clínica Alpha"],
      fechamentoApuracao: "mes_completo" as const,
      diaFechamento: null,
      diaVencimento: 10,
      vencimentoMes: "mesmo_mes" as const,
      condicaoPagamento: "fechamento_mensal",
    },
    {
      id: "avista",
      nomes: ["Clínica Vista"],
      fechamentoApuracao: "mes_completo" as const,
      diaFechamento: null,
      diaVencimento: 10,
      vencimentoMes: "mesmo_mes" as const,
      condicaoPagamento: "a_vista",
    },
  ];
  const agendamentos = [
    agendamento({ id: "dez", data: "2026-12-05", clinica: "Clínica Alpha", custo: 400 }),
    agendamento({ id: "nov", data: "2026-11-05", clinica: "Clínica Alpha", custo: 250 }),
    agendamento({ id: "vista", data: "2026-12-06", clinica: "Clínica Vista", custo: 999 }),
  ];
  const direto = buildResumoClinicasMes(agendamentos, [], "12/2026", "", {
    porVencimento: true,
    clinicas,
  });
  const painel = resumirPagarClinicas({
    ano: 2026,
    mes: 12,
    agendamentos,
    faturas: [],
    clinicas,
    periodosRegistrados: [],
  });
  assert.equal(painel.valor, direto?.resumo.valorEmAberto);
  assert.equal(painel.valor, 400);
  assert.ok(painel.atrasados >= 250);
  assert.notEqual(painel.valor, painel.valor + painel.atrasados);
});

run("previsto dos cards reutiliza as telas e ignora pagamento", () => {
  const clinicas = [
    {
      id: "mensal",
      nomes: ["Clínica Alpha"],
      fechamentoApuracao: "mes_completo" as const,
      diaFechamento: null,
      diaVencimento: 10,
      vencimentoMes: "mesmo_mes" as const,
      condicaoPagamento: "fechamento_mensal",
    },
  ];
  const examesClinica = [
    agendamento({ id: "dez", data: "2026-12-05", clinica: "Clínica Alpha", custo: 400 }),
    agendamento({ id: "nov", data: "2026-11-05", clinica: "Clínica Alpha", custo: 250 }),
  ];
  const faturaPaga = fatura({
    id: "paga-dez",
    tipo: "clinica",
    status: "emitida",
    data_vencimento: "2026-12-10",
    valor_total: 400,
    pago: true,
    referencia_nome: "Clínica Alpha",
    periodo_inicio: "2026-12-01",
    periodo_fim: "2026-12-31",
  });
  const dezembroClinica = buildResumoClinicasMes(
    examesClinica,
    [faturaPaga],
    "12/2026",
    "",
    { porVencimento: true, anoFechamento: 2026, clinicas }
  );
  const novembroClinica = buildResumoClinicasMes(
    examesClinica,
    [faturaPaga],
    "11/2026",
    "",
    { porVencimento: true, anoFechamento: 2026, clinicas }
  );
  const pagarDezembro = previstoPagarClinicas({
    ano: 2026,
    mes: 12,
    agendamentos: examesClinica,
    faturas: [faturaPaga],
    clinicas,
    periodosRegistrados: [],
  });
  const pagarNovembro = previstoPagarClinicas({
    ano: 2026,
    mes: 11,
    agendamentos: examesClinica,
    faturas: [faturaPaga],
    clinicas,
    periodosRegistrados: [],
  });
  assert.equal(pagarDezembro.valor, dezembroClinica?.resumo.valorPrevisto);
  assert.equal(pagarDezembro.detalhe, "Previsto no mês");
  assert.ok((dezembroClinica?.resumo.valorPrevisto ?? 0) > (dezembroClinica?.resumo.valorEmAberto ?? 0));
  assert.equal(pagarNovembro.valor, novembroClinica?.resumo.valorPrevisto);
  assert.notEqual(pagarDezembro.valor, pagarNovembro.valor);

  const exameNovembro = agendamento({
    id: "ex-nov",
    data: "2026-11-12",
    clinica: "Clínica Alpha",
    custo: 0,
  });
  exameNovembro.cliente_nome = "Empresa Beta";
  exameNovembro.agendamento_exames = [
    {
      id: "ex-nov-e1",
      agendamento_id: "ex-nov",
      tipo_exame: "Clínico",
      valor_cliente: 80,
      custo_clinica: 0,
      incluso_credito_contrato: false,
    },
  ];
  const exameDezembro = agendamento({
    id: "ex-dez",
    data: "2026-12-12",
    clinica: "Clínica Alpha",
    custo: 0,
  });
  exameDezembro.cliente_nome = "Empresa Beta";
  exameDezembro.agendamento_exames = [
    {
      id: "ex-dez-e1",
      agendamento_id: "ex-dez",
      tipo_exame: "Clínico",
      valor_cliente: 120,
      custo_clinica: 0,
      incluso_credito_contrato: false,
    },
  ];
  const faturaExamePaga = fatura({
    id: "exame-paga",
    tipo: "cliente",
    status: "emitida",
    data_vencimento: "2026-12-20",
    valor_total: 80,
    pago: true,
    referencia_nome: "Empresa Beta",
    mes_referencia: "2026-11-01",
  });
  const exames = [exameNovembro, exameDezembro];
  const faturasExame = [faturaExamePaga];
  const origemNovembro = buildResumoClientesMes(exames, faturasExame, "11/2026", "");
  const origemDezembro = buildResumoClientesMes(exames, faturasExame, "12/2026", "");
  const receberDezembro = previstoReceberExames({
    ano: 2026,
    mes: 12,
    agendamentos: exames,
    faturas: faturasExame,
  });
  const receberJaneiro = previstoReceberExames({
    ano: 2027,
    mes: 1,
    agendamentos: exames,
    faturas: faturasExame,
  });
  const receberNovembro = previstoReceberExames({
    ano: 2026,
    mes: 11,
    agendamentos: exames,
    faturas: faturasExame,
  });
  assert.equal(receberDezembro.valor, origemNovembro?.resumo.valorPrevisto);
  assert.equal(receberDezembro.detalhe, "Previsto de exames · Novembro/2026");
  assert.equal(receberJaneiro.valor, origemDezembro?.resumo.valorPrevisto);
  assert.equal(receberJaneiro.detalhe, "Previsto de exames · Dezembro/2026");
  assert.notEqual(receberDezembro.valor, receberJaneiro.valor);
  assert.notEqual(receberNovembro.valor, receberDezembro.valor);
  assert.ok((origemNovembro?.resumo.valorPrevisto ?? 0) > (origemNovembro?.resumo.valorEmAberto ?? 0));
  assert.ok((receberJaneiro.valor ?? 0) > 0);
});

run("vencimentos começam hoje e mantêm renovação já registrada", () => {
  const hoje = "2026-12-03";
  const anterior = contrato({
    id: "anterior",
    cliente_id: "c-jet",
    status: "ativo",
    orcamento_id: "orc-antigo",
    numero: "CTR-ANTIGO",
    data_inicio: "2025-12-20",
    data_fim: "2026-12-20",
  });
  const renovado = contrato({
    id: "novo",
    cliente_id: "c-jet",
    status: "assinado",
    orcamento_id: "orc-novo",
    numero: "CTR-NOVO",
    data_inicio: "2026-12-20",
    data_fim: "2027-12-20",
  });
  const origem = new Map<string, string | null>([
    ["orc-antigo", "indicacao"],
    ["orc-novo", "renovacao"],
  ]);
  const contratos = [
    anterior,
    renovado,
    contrato({ id: "hoje", status: "ativo", data_fim: hoje, cliente_id: "c-hoje" }),
    contrato({ id: "ontem", status: "ativo", data_fim: "2026-12-02" }),
    contrato({ id: "limite30", status: "ativo", data_fim: "2027-01-02", cliente_id: "c-30" }),
    contrato({ id: "dia31", status: "ativo", data_fim: "2027-01-03", cliente_id: "c-31" }),
    contrato({ id: "cancelado", status: "cancelado", data_fim: "2026-12-10" }),
  ];
  const trinta = vencimentosNaJanela({
    contratos,
    origemPorOrcamentoId: origem,
    hojeIso: hoje,
    dias: 30,
    limiteLista: 20,
  });
  const ids30 = trinta.linhas.map((linha) => linha.contratoId);
  assert.ok(ids30.includes("hoje"));
  assert.ok(ids30.includes("anterior"));
  assert.ok(ids30.includes("limite30"));
  assert.equal(ids30.includes("ontem"), false);
  assert.equal(ids30.includes("dia31"), false);
  assert.equal(ids30.includes("cancelado"), false);
  assert.equal(
    trinta.linhas.find((linha) => linha.contratoId === "anterior")?.renovado,
    true
  );
  assert.equal(renovacaoRegistradaNoCliente({
    contratoId: "novo",
    contratos,
    origemPorOrcamentoId: origem,
  }), true);
  const sessenta = vencimentosNaJanela({
    contratos,
    origemPorOrcamentoId: origem,
    hojeIso: hoje,
    dias: 60,
    limiteLista: 20,
  });
  assert.ok(sessenta.linhas.some((linha) => linha.contratoId === "dia31"));
  assert.ok(sessenta.total > trinta.total);
});

run("prazo curto, destaque e lista parcial dos vencimentos", () => {
  const hoje = "2026-12-03";
  assert.equal(prazoVencimentoCurto(hoje, hoje), "Vence hoje");
  assert.equal(prazoVencimentoCurto(hoje, "2026-12-04"), "Em 1 dia");
  assert.equal(prazoVencimentoCurto(hoje, "2026-12-05"), "Em 2 dias");
  assert.equal(vencimentoEmDestaque(hoje, hoje), true);
  assert.equal(vencimentoEmDestaque(hoje, "2026-12-10"), true);
  assert.equal(vencimentoEmDestaque(hoje, "2026-12-11"), false);
  assert.equal(textoExibindoVencimentos(5, 14), "Exibindo 5 de 14 contratos");
  assert.equal(textoExibindoVencimentos(4, 4), null);

  const contratos = Array.from({ length: 6 }, (_, indice) =>
    contrato({
      id: `parcial-${indice}`,
      status: "ativo",
      data_fim: `2026-12-${String(3 + indice).padStart(2, "0")}`,
      cliente_id: `cli-${indice}`,
      numero: `CTR-${indice}`,
    })
  );
  const parcial = vencimentosNaJanela({ contratos, hojeIso: hoje, dias: 30 });
  assert.equal(parcial.total, 6);
  assert.deepEqual(
    parcial.linhas.map((linha) => linha.contratoId),
    ["parcial-0", "parcial-1", "parcial-2", "parcial-3", "parcial-4"]
  );
  assert.equal(
    textoExibindoVencimentos(parcial.linhas.length, parcial.total),
    "Exibindo 5 de 6 contratos"
  );

  const vazio = vencimentosNaJanela({ contratos: [], hojeIso: hoje, dias: 30 });
  assert.equal(vazio.total, 0);
  assert.equal(vazio.linhas.length, 0);

  const distante = contrato({
    id: "distante",
    status: "ativo",
    data_fim: "2027-02-20",
  });
  assert.equal(
    vencimentosNaJanela({ contratos: [distante], hojeIso: hoje, dias: 30 }).total,
    0
  );
  assert.equal(
    vencimentosNaJanela({ contratos: [distante], hojeIso: hoje, dias: 60 }).total,
    0
  );
  assert.equal(
    vencimentosNaJanela({ contratos: [distante], hojeIso: hoje, dias: 90 }).total,
    1
  );
});

function parcelaCobranca(
  partial: Partial<CobrancaParcela> &
    Pick<CobrancaParcela, "id" | "vencimentoIso" | "valor">
): CobrancaParcela {
  return {
    aprovacaoId: "aprov",
    orcamentoId: "orc",
    numeroOrcamento: "ORC-1",
    numeroContrato: "CTR-1",
    empresa: "Empresa",
    cnpj: null,
    numero: 1,
    pagoEmIso: null,
    valorRecebido: null,
    comprovantePath: null,
    comprovanteNome: null,
    situacao: "em_aberto",
    statusOrcamento: "aprovado",
    ...partial,
  };
}

run("mensalidades a receber seguem o vencimento de Cobranças", () => {
  const parcelas = [
    parcelaCobranca({ id: "dez-a", vencimentoIso: "2026-12-10", valor: 3000 }),
    parcelaCobranca({ id: "dez-b", numero: 2, vencimentoIso: "2026-12-20", valor: 2360 }),
    parcelaCobranca({
      id: "primeira",
      numero: 1,
      vencimentoIso: "2026-12-15",
      valor: 130,
      orcamentoId: "orc-nov",
    }),
    parcelaCobranca({
      id: "nov",
      vencimentoIso: "2026-11-10",
      valor: 900,
      orcamentoId: "orc-ant",
    }),
  ];
  const dezembro = resumirMensalidadesCobrancas({
    parcelas,
    ano: 2026,
    mes: 12,
    hojeIso: "2026-12-03",
  });
  const novembro = resumirMensalidadesCobrancas({
    parcelas,
    ano: 2026,
    mes: 11,
    hojeIso: "2026-12-03",
  });
  assert.equal(dezembro.valor, 5360 + 130);
  assert.equal(dezembro.emAberto, 5360 + 130);
  assert.equal(novembro.valor, 900);
  assert.equal(novembro.emAberto, 900);

  const soPrimeira = resumirMensalidadesCobrancas({
    parcelas: [parcelas[2]],
    ano: 2026,
    mes: 11,
    hojeIso: "2026-12-03",
  });
  const primeiraEmDezembro = resumirMensalidadesCobrancas({
    parcelas: [parcelas[2]],
    ano: 2026,
    mes: 12,
    hojeIso: "2026-12-03",
  });
  assert.equal(soPrimeira.valor, 0);
  assert.equal(primeiraEmDezembro.valor, 130);
  assert.equal(primeiraEmDezembro.emAberto, 130);

  const comBaixa = parcelas.map((parcela) =>
    parcela.id === "dez-b"
      ? {
          ...parcela,
          pagoEmIso: "2026-12-18",
          valorRecebido: 2360,
          situacao: "paga" as const,
        }
      : parcela
  );
  const depois = resumirMensalidadesCobrancas({
    parcelas: comBaixa,
    ano: 2026,
    mes: 12,
    hojeIso: "2026-12-20",
  });
  assert.equal(depois.valor, 5360 + 130);
  assert.equal(depois.emAberto, 3000 + 130);

  const print = resumirMensalidadesCobrancas({
    parcelas: parcelas.slice(0, 2),
    ano: 2026,
    mes: 12,
    hojeIso: "2026-12-03",
  });
  assert.equal(print.valor, 5360);
  assert.equal(print.emAberto, 5360);
});

function pagamentoAvista(
  partial: Partial<PagamentoAvistaFonte> & Pick<PagamentoAvistaFonte, "aprovacaoId">
): PagamentoAvistaFonte {
  return {
    boletoPago: true,
    pagoEmIso: "2026-12-10",
    condicaoPagamento: "À vista",
    valorFinal: 1800,
    valorAvista: 1800,
    ...partial,
  };
}

run("resultado previsto soma as fontes e separa o à vista", () => {
  const referencia = montarResultadoPrevistoMes({
    ano: 2026,
    mes: 12,
    exames: 9147,
    mensalidades: 5360,
    custos: 5300.9,
    avista: null,
  });
  assert.equal(referencia.periodo, "Dezembro/2026");
  assert.equal(referencia.entradas, 14507);
  assert.equal(referencia.entradasParcial, true);
  assert.equal(referencia.resultadoExames, 3846.1);
  assert.equal(referencia.resultado, 9206.1);
  assert.equal(referencia.resultadoParcial, true);

  const semPagamento = montarResultadoPrevistoMes({
    ano: 2026,
    mes: 12,
    exames: 9147,
    mensalidades: 5360,
    custos: 5300.9,
    avista: 0,
  });
  assert.equal(semPagamento.avista, 0);
  assert.equal(semPagamento.entradas, 14507);
  assert.equal(semPagamento.entradasParcial, false);
  assert.equal(semPagamento.resultado, 9206.1);
  assert.equal(semPagamento.resultadoParcial, false);

  const janeiro = montarResultadoPrevistoMes({
    ano: 2027,
    mes: 1,
    exames: 4200,
    mensalidades: 800,
    custos: 1000,
    avista: 0,
  });
  assert.equal(janeiro.periodo, "Janeiro/2027");
  assert.equal(janeiro.exames, 4200);
  assert.equal(janeiro.resultadoExames, 3200);
  assert.equal(janeiro.contratosAntigos, 0);

  const antes = montarResultadoPrevistoMes({
    ano: 2026,
    mes: 12,
    exames: 10000,
    mensalidades: 0,
    custos: 869.67,
    avista: 0,
  });
  const comAntigos = montarResultadoPrevistoMes({
    ano: 2026,
    mes: 12,
    exames: 10000,
    mensalidades: 0,
    custos: 869.67,
    avista: 0,
    contratosAntigos: 1000,
  });
  assert.equal(antes.resultado, 9130.33);
  assert.equal(antes.resultadoExames, 9130.33);
  assert.equal(comAntigos.resultado, 10130.33);
  assert.equal(comAntigos.entradas, antes.entradas + 1000);
  assert.equal(comAntigos.resultadoExames, antes.resultadoExames);
  assert.equal(validarValorContratosAntigos(1000).ok && validarValorContratosAntigos(1000).ok ? (validarValorContratosAntigos(1000) as { centavos: number }).centavos : 0, 100000);
  assert.deepEqual(validarValorContratosAntigos(null), { ok: true, centavos: null });
  assert.deepEqual(validarValorContratosAntigos(""), { ok: true, centavos: null });
  assert.equal(validarValorContratosAntigos(-1).ok, false);
  assert.equal(validarValorContratosAntigos("abc").ok, false);
  assert.equal(validarValorContratosAntigos(10.555).ok, false);

  const lancamentos = new Map<string, number>();
  const gravar = (ano: number, mes: number, valor: unknown) => {
    const validado = validarValorContratosAntigos(valor);
    assert.equal(validado.ok, true);
    if (!validado.ok) return;
    const chave = `${ano}-${mes}`;
    if (validado.centavos == null) lancamentos.delete(chave);
    else lancamentos.set(chave, validado.centavos);
  };
  const ler = (ano: number, mes: number) => (lancamentos.get(`${ano}-${mes}`) ?? 0) / 100;
  const resultadoDoMes = (ano: number, mes: number) =>
    montarResultadoPrevistoMes({
      ano,
      mes,
      exames: 10000,
      mensalidades: 0,
      custos: 869.67,
      avista: 0,
      contratosAntigos: ler(ano, mes),
    }).resultado;
  assert.equal(resultadoDoMes(2026, 12), 9130.33);
  gravar(2026, 12, 1000);
  assert.equal(ler(2026, 12), 1000);
  assert.equal(resultadoDoMes(2026, 12), 10130.33);
  gravar(2026, 12, 2500);
  assert.equal(ler(2026, 12), 2500);
  gravar(2026, 11, 400);
  assert.equal(ler(2026, 12), 2500);
  assert.equal(ler(2026, 11), 400);
  gravar(2026, 12, null);
  assert.equal(ler(2026, 12), 0);
  assert.equal(resultadoDoMes(2026, 12), 9130.33);
  assert.equal(ler(2026, 11), 400);

  const dezembro = resumirPagamentosAvista({
    pagamentos: [
      pagamentoAvista({ aprovacaoId: "pago-dezembro" }),
      pagamentoAvista({ aprovacaoId: "pago-dezembro" }),
    ],
    aprovacoesEmCobrancas: new Set(),
    ano: 2026,
    mes: 12,
  });
  const novembro = resumirPagamentosAvista({
    pagamentos: [pagamentoAvista({ aprovacaoId: "pago-dezembro" })],
    aprovacoesEmCobrancas: new Set(),
    ano: 2026,
    mes: 11,
  });
  assert.equal(dezembro, 1800);
  assert.equal(novembro, 0);

  const mensalidadeAvista = resumirPagamentosAvista({
    pagamentos: [
      pagamentoAvista({
        aprovacaoId: "mensal-avista",
        pagoEmIso: "2026-12-18",
        mensalidadePagamento: "avista",
        valorMensal: 500,
        meses: 12,
        valorFinal: 500,
        valorAvista: 5400,
        condicaoPagamento: "À vista",
      }),
    ],
    aprovacoesEmCobrancas: new Set(),
    ano: 2026,
    mes: 12,
  });
  assert.equal(mensalidadeAvista, 5400);

  const duplicado = resumirPagamentosAvista({
    pagamentos: [
      pagamentoAvista({
        aprovacaoId: "ja-cobrado",
        valorFinal: 900,
        valorAvista: 900,
      }),
    ],
    aprovacoesEmCobrancas: new Set(["ja-cobrado"]),
    ano: 2026,
    mes: 12,
  });
  assert.equal(duplicado, 0);

  const indisponivel = resumirPagamentosAvista({
    pagamentos: [
      pagamentoAvista({
        aprovacaoId: "sem-valor",
        valorFinal: null,
        valorAvista: null,
        valorParcela: null,
        valorTotalOrcamento: null,
      }),
    ],
    aprovacoesEmCobrancas: new Set(),
    ano: 2026,
    mes: 12,
  });
  assert.equal(indisponivel, null);

  const semData = resumirPagamentosAvista({
    pagamentos: [pagamentoAvista({ aprovacaoId: "sem-data", pagoEmIso: null })],
    aprovacoesEmCobrancas: new Set(),
    ano: 2026,
    mes: 12,
  });
  assert.equal(semData, null);

  const nenhum = resumirPagamentosAvista({
    pagamentos: [
      pagamentoAvista({ aprovacaoId: "aberto", boletoPago: false }),
      pagamentoAvista({
        aprovacaoId: "parcelado",
        condicaoPagamento: "3x de R$ 400,00",
        quantidadeParcelas: 3,
        valorParcela: 400,
        valorFinal: 1200,
        valorAvista: null,
      }),
    ],
    aprovacoesEmCobrancas: new Set(),
    ano: 2026,
    mes: 12,
  });
  assert.equal(nenhum, 0);
});

run("links usam os filtros que as rotas leem", () => {
  const hrefs = hrefsDashboardGerencial(2026, 12);
  assert.equal(hrefs.fechado, "/gestao-comercial?ano=2026&mes=12");
  assert.equal(hrefs.renovados, "/gestao-comercial?ano=2026&mes=12&tipo=renovacao");
  assert.equal(hrefs.pagar, "/custos-clinicas?mes=12%2F2026");
  assert.equal(hrefs.receber, "/faturas-clientes?mes=11%2F2026");
  assert.equal(hrefs.receberMensalidades, "/cobrancas?ano=2026&mes=12");
  assert.equal(
    hrefsDashboardGerencial(2027, 1).receber,
    "/faturas-clientes?mes=12%2F2026"
  );
  assert.equal(hrefs.orcamentos, "/orcamentos");
  assert.equal(hrefs.vencimentos, "/clientes?aba=vencimentos");
  assert.match(DASHBOARD_GERENCIAL_FONTES.pagar, /Previsto no mês/);
  assert.match(DASHBOARD_GERENCIAL_FONTES.receber, /competência anterior/);
});

run("a rota e a página protegem o administrador e preservam o operacional", () => {
  const raiz = join(process.cwd());
  const page = readFileSync(join(raiz, "components/dashboard/DashboardPage.tsx"), "utf8");
  const api = readFileSync(join(raiz, "services/dashboard-gerencial.server.ts"), "utf8");
  const gerencial = readFileSync(
    join(raiz, "components/dashboard/DashboardGerencialPage.tsx"),
    "utf8"
  );
  assert.match(page, /usuarioPodeVerDashboardGerencial/);
  assert.match(page, /DashboardGerencialPage/);
  assert.match(page, /DashboardSummaryCards/);
  assert.match(page, /DashboardOperacionalPage/);
  assert.match(api, /usuarioPodeVerDashboardGerencial/);
  assert.match(api, /listarFechamentosGestaoComercial/);
  assert.match(api, /previstoPagarClinicas/);
  assert.match(api, /previstoReceberExames/);
  assert.match(api, /listarCobrancasMensalidades/);
  assert.match(api, /resumirMensalidadesCobrancas/);
  assert.match(api, /resumirPagamentosAvista/);
  assert.match(api, /montarResultadoPrevistoMes/);
  assert.match(api, /dashboard_contratos_antigos/);
  assert.match(api, /async function salvarContratosAntigosMes/);
  assert.match(api, /await exigirAdmin\(supabase\)/);
  assert.match(api, /validarValorContratosAntigos/);
  const rotaAntigos = readFileSync(
    join(raiz, "app/api/dashboard/gerencial/contratos-antigos/route.ts"),
    "utf8"
  );
  assert.match(rotaAntigos, /salvarContratosAntigosMes/);
  assert.match(gerencial, /Contratos antigos a receber/);
  assert.match(gerencial, /Editar/);
  assert.match(
    gerencial,
    /grid min-w-0 grid-cols-1 items-start gap-3 lg:grid-cols-5/
  );
  assert.match(gerencial, /lg:col-span-3/);
  assert.match(gerencial, /lg:col-span-2/);
  assert.match(api, /exames: receber\.valor/);
  assert.match(gerencial, /anosSeletorGerencial\(ano\)/);
  assert.match(gerencial, /useState\(inicial\.ano\)/);
  assert.match(gerencial, /useState\(inicial\.mes\)/);
  assert.match(gerencial, /Resultado previsto do mês/);
  assert.match(gerencial, /Faturas de exames/);
  assert.match(gerencial, /Contratos pagos à vista/);
  assert.match(gerencial, /Custos de clínicas/);
  assert.match(gerencial, /Lucro de exames/);
  assert.match(gerencial, /A apurar/);
  assert.match(gerencial, /Entradas/);
  assert.match(gerencial, /Saídas/);
  assert.match(gerencial, /A receber de mensalidades/);
  assert.match(gerencial, /Em aberto:/);
  assert.match(
    gerencial,
    /grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-5/
  );
  assert.match(gerencial, /Ver lista completa/);
  assert.match(gerencial, /A partir de \{formatDateBR\(hoje\)\}/);
  assert.match(gerencial, /href=\{href\}/);
  assert.match(gerencial, />Cliente</);
  assert.match(gerencial, />Vencimento</);
  assert.match(gerencial, />Situação</);
  assert.match(gerencial, /line-clamp-2/);
  assert.match(gerencial, /Renovação registrada/);
  assert.match(gerencial, /prazoVencimentoCurto/);
  assert.match(gerencial, /textoExibindoVencimentos/);
  assert.match(gerencial, /sm:hidden/);
  assert.equal(gerencial.includes("overflow-x-auto"), false);
  assert.match(api, /created_at/);
  assert.match(api, /orcamento_itens\(servico_nome, valor_total\)/);
  assert.match(api, /resumirCarteiraOrcamentos\(/);
  const rota = readFileSync(
    join(raiz, "app/api/dashboard/gerencial/route.ts"),
    "utf8"
  );
  assert.match(rota, /periodoValidoGerencial/);
  const custos = readFileSync(
    join(raiz, "components/faturas/FaturasMesPanel.tsx"),
    "utf8"
  );
  const hook = readFileSync(join(raiz, "hooks/useFaturasPage.ts"), "utf8");
  assert.match(custos, /listAnosAteSeguinte\(LISTAGEM_ANO_INICIO\)/);
  assert.match(custos, /disableFutureMonths=\{variant !== "clinica"\}/);
  assert.match(custos, /showSemVencimentoTab=\{variant === "clinica"\}/);
  assert.match(hook, /allowFutureMonths: pageTipo === "clinica"/);
  assert.match(hook, /mesReferenciaAtualSaoPaulo\(\)/);
  assert.match(hook, /janelaBuscaVencimento/);
  assert.match(hook, /janelaBuscaSemVencimento/);
});

run("2027 entra no filtro e janeiro consulta o período certo", () => {
  const antesDaVirada = new Date("2027-01-01T01:30:00.000Z");
  const depoisDaVirada = new Date("2027-01-01T03:30:00.000Z");
  assert.deepEqual(anosSeletorGerencial(2026, antesDaVirada), [
    2027, 2026, 2025, 2024, 2023, 2022, 2021,
  ]);
  const comHistorico = anosSeletorGerencial(2018, antesDaVirada);
  assert.equal(comHistorico.includes(2018), true);
  assert.equal(comHistorico[0], 2027);
  const aposVirada = anosSeletorGerencial(2027, depoisDaVirada);
  assert.equal(aposVirada.includes(2028), true);
  assert.equal(aposVirada.includes(2022), true);
  assert.equal(aposVirada.includes(2029), false);
  assert.equal(periodoValidoGerencial(2027, 1), true);
  assert.equal(periodoValidoGerencial(2027, 12), true);
  assert.equal(periodoValidoGerencial(2028, 6), true);

  assert.deepEqual(listAnosAteSeguinte(LISTAGEM_ANO_INICIO, antesDaVirada), [
    2026, 2027,
  ]);
  assert.deepEqual(listAnosAteSeguinte(LISTAGEM_ANO_INICIO, depoisDaVirada), [
    2026, 2027, 2028,
  ]);
  assert.equal(mesReferenciaAtualSaoPaulo(antesDaVirada), "12/2026");
  assert.equal(mesReferenciaAtualSaoPaulo(depoisDaVirada), "01/2027");
  assert.deepEqual(listAnosDisponiveis(2026, new Date(2026, 11, 16, 12)), [2026]);
  assert.deepEqual(
    resolveMesParaAno(2027, 12, { allowFutureMonths: true, now: antesDaVirada }),
    { year: 2027, month: 12 }
  );
  assert.deepEqual(
    resolveMesParaAno(2026, 1, { allowFutureMonths: true, now: depoisDaVirada }),
    { year: 2026, month: 1 }
  );
  assert.equal(isValidMonthYearBR("01/2027"), true);
  assert.equal(isValidMonthYearBR("03/2027"), true);
  assert.deepEqual(parseMonthYearBRToIsoRange("01/2027"), {
    inicio: "2027-01-01",
    fim: "2027-01-31",
  });
  assert.deepEqual(janelaBuscaVencimento("01/2027", []), {
    inicio: "2026-11-01",
    fim: "2027-01-31",
  });
  assert.deepEqual(janelaBuscaVencimento("03/2027", []), {
    inicio: "2027-01-01",
    fim: "2027-03-31",
  });
  assert.deepEqual(janelaBuscaSemVencimento(2027, []), {
    inicio: "2026-12-01",
    fim: "2027-12-31",
  });

  const clinicas = [
    {
      id: "alpha",
      nomes: ["Clínica Alpha"],
      fechamentoApuracao: "mes_completo" as const,
      diaFechamento: null,
      diaVencimento: 10,
      vencimentoMes: "mesmo_mes" as const,
      condicaoPagamento: "fechamento_mensal",
    },
  ];
  const examesJaneiro = [
    agendamento({
      id: "jan27",
      data: "2027-01-12",
      clinica: "Clínica Alpha",
      custo: 320,
    }),
  ];
  const opcoes = {
    porVencimento: true as const,
    anoFechamento: 2027,
    clinicas,
  };
  const telaJaneiro = buildResumoClinicasMes(
    examesJaneiro,
    [],
    "01/2027",
    "",
    opcoes
  );
  const cardJaneiro = previstoPagarClinicas({
    ano: 2027,
    mes: 1,
    agendamentos: examesJaneiro,
    faturas: [],
    clinicas,
    periodosRegistrados: [],
  });
  assert.equal(cardJaneiro.detalhe, "Previsto no mês");
  assert.equal(cardJaneiro.valor, telaJaneiro?.resumo.valorPrevisto);
  assert.equal(cardJaneiro.valor, 320);
  assert.equal(
    hrefsDashboardGerencial(2027, 1).pagar,
    "/custos-clinicas?mes=01%2F2027"
  );
  const filtrada = buildResumoClinicasMes(
    examesJaneiro,
    [],
    "01/2027",
    "Outra Clínica",
    opcoes
  );
  assert.equal(filtrada?.rows.length, 0);
  assert.equal(filtrada?.resumo.valorPrevisto, 0);
  const marco = buildResumoClinicasMes(examesJaneiro, [], "03/2027", "", opcoes);
  assert.equal(marco?.resumo.valorPrevisto, 0);
  assert.equal(marco?.rows.length, 0);
  const dezembro = buildResumoClinicasMes(examesJaneiro, [], "12/2026", "", {
    ...opcoes,
    anoFechamento: 2026,
  });
  assert.equal(dezembro?.resumo.valorPrevisto, 0);

  const examesCompetencia = [
    agendamento({
      id: "dez-exame",
      data: "2026-12-12",
      clinica: "Clínica Alpha",
      custo: 0,
    }),
  ];
  examesCompetencia[0].cliente_nome = "Empresa Beta";
  examesCompetencia[0].agendamento_exames = [
    {
      id: "dez-exame-e1",
      agendamento_id: "dez-exame",
      tipo_exame: "Clínico",
      valor_cliente: 90,
      custo_clinica: 0,
      incluso_credito_contrato: false,
    },
  ];
  const receber = previstoReceberExames({
    ano: 2027,
    mes: 1,
    agendamentos: examesCompetencia,
    faturas: [],
  });
  const origemDezembro = buildResumoClientesMes(
    examesCompetencia,
    [],
    "12/2026",
    ""
  );
  assert.equal(receber.detalhe, "Previsto de exames · Dezembro/2026");
  assert.equal(receber.valor, origemDezembro?.resumo.valorPrevisto);
  assert.equal(
    hrefsDashboardGerencial(2027, 1).receber,
    "/faturas-clientes?mes=12%2F2026"
  );

  const fechamentos = [
    fechamento({
      aprovacaoId: "jan27",
      aprovadoEm: "2027-01-08",
      origem: "google",
      valorFechado: 1500,
    }),
    fechamento({
      aprovacaoId: "dez26",
      aprovadoEm: "2026-12-04",
      origem: "google",
      valorFechado: 800,
    }),
  ];
  const janeiro = resumirFechadoMes(fechamentos, [], 2027, 1);
  assert.equal(janeiro.fechado.valor, 1500);
  assert.equal(janeiro.evolucao.serie.length, 12);
  assert.equal(
    janeiro.evolucao.serie.find((item) => item.mes === 1)?.valorFechado,
    1500
  );
  assert.equal(
    janeiro.evolucao.serie.find((item) => item.mes === 3)?.valorFechado,
    null
  );
  const resultado = montarResultadoPrevistoMes({
    ano: 2027,
    mes: 1,
    exames: receber.valor,
    mensalidades: 0,
    custos: cardJaneiro.valor,
    avista: 0,
  });
  assert.equal(resultado.periodo, "Janeiro/2027");
  assert.equal(resultado.exames, receber.valor);
  assert.equal(resultado.custos, 320);
  const volta = resumirFechadoMes(fechamentos, [], 2026, 12);
  assert.equal(volta.fechado.valor, 800);
  assert.equal(
    volta.evolucao.serie.find((item) => item.mes === 12)?.valorFechado,
    800
  );
  assert.equal(
    volta.evolucao.serie.find((item) => item.mes === 1)?.valorFechado,
    null
  );
});

console.log("dashboard gerencial ok");
