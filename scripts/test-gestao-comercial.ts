/** Smoke: Gestão Comercial com histórico mensal anterior ao sistema. */
import assert from "node:assert/strict";
import { montarMensalidadesPrevistas } from "../lib/gestao-comercial-mensalidades";
import {
  buildGestaoComercialDashboard,
  buildEvolucaoAnualGestaoComercial,
  calcComparacaoMes,
  formatCelulaQuantidadeEvolucaoMensal,
  formatCelulaValorEvolucaoMensal,
  formatMensalidadesContratosFechados,
  indexHistoricoMensal,
  isContratoContabilizavel,
  labelPeriodoAteMes,
  montarFechamentoGestaoComercial,
  montarTabelaEvolucaoMensal,
  resolveValorFechado,
  resolveValorMesGestaoComercial,
  type FechamentoGestaoComercialFonte,
  type GestaoComercialFechamentoRow,
  type GestaoComercialHistoricoMensal,
  type GestaoComercialSerieMes,
} from "../lib/gestao-comercial";

const base = (
  partial: Partial<GestaoComercialFechamentoRow>
): GestaoComercialFechamentoRow => ({
  aprovacaoId: partial.aprovacaoId ?? "a1",
  orcamentoId: "o1",
  contratoId: "c1",
  aprovadoEm: partial.aprovadoEm ?? "2026-08-10T12:00:00.000Z",
  numeroOrcamento: "ORC-1",
  numeroContrato: "CTR-1",
  clienteNome: partial.clienteNome ?? "Cliente",
  clienteCnpj: "00000000000191",
  origem: partial.origem ?? "google",
  responsavelNoFechamento: partial.responsavelNoFechamento ?? "Bruna",
  responsavelAproximado: false,
  quantidadeColaboradores: 10,
  valorOriginalOrcamento: partial.valorOriginalOrcamento ?? 1500,
  valorFinalAprovado: partial.valorFinalAprovado ?? 1400,
  valorFechado: partial.valorFechado ?? 1400,
  valorMensalContratado: partial.valorMensalContratado ?? null,
  usouValorOriginalFallback: partial.usouValorOriginalFallback ?? false,
  formaPagamento: partial.formaPagamento ?? "avista",
  pagamentoLabel: partial.pagamentoLabel ?? "À vista",
  condicaoPagamento: "À vista",
  statusContrato: partial.statusContrato ?? "ativo",
  statusExibicao: partial.statusExibicao ?? "Ativo",
  statusFinanceiro: partial.statusFinanceiro ?? null,
  orcamentoStatus: partial.orcamentoStatus ?? "aprovado",
});

const historico: GestaoComercialHistoricoMensal[] = [
  { ano: 2025, mes: 1, valorFechado: 25910, origemDado: "historico_manual" },
  { ano: 2026, mes: 6, valorFechado: 19700, origemDado: "historico_manual" },
  { ano: 2026, mes: 7, valorFechado: 99999, origemDado: "historico_manual" },
];

assert.equal(
  isContratoContabilizavel({ statusContrato: "ativo", orcamentoStatus: "aprovado" }),
  true
);
assert.deepEqual(resolveValorFechado(1400, 1500), {
  valor: 1400,
  usouFallback: false,
});
assert.equal(calcComparacaoMes(1000, 0).tendencia, "sem_base");
assert.equal(calcComparacaoMes(20000, 16000).percentual, 25);

const histMap = indexHistoricoMensal(historico);
const filtersBase = {
  ano: 2026,
  mes: 6,
  periodoInicio: "",
  periodoFim: "",
  responsavel: "",
  origem: "" as const,
  tipo: "" as const,
  statusContrato: "ativos" as const,
  usarPeriodoPersonalizado: false,
};

// 1) Janeiro/2025 histórico
const jan2025 = resolveValorMesGestaoComercial([], filtersBase, 2025, 1, histMap);
assert.equal(jan2025.valorFechado, 25910);
assert.equal(jan2025.origem, "historico_manual");

// 2) Junho/2026 histórico
const jun2026 = resolveValorMesGestaoComercial([], filtersBase, 2026, 6, histMap);
assert.equal(jun2026.valorFechado, 19700);
assert.equal(jun2026.origem, "historico_manual");

// 3) Julho/2026: real prevalece e NÃO soma com histórico 99999
const rowsJul = [
  base({
    aprovacaoId: "j1",
    aprovadoEm: "2026-07-15T10:00:00.000Z",
    valorFechado: 8000,
    statusContrato: "ativo",
  }),
];
const jul2026 = resolveValorMesGestaoComercial(
  rowsJul,
  { ...filtersBase, mes: 7 },
  2026,
  7,
  histMap
);
assert.equal(jul2026.valorFechado, 8000);
assert.equal(jul2026.origem, "sistema");
assert.notEqual(jul2026.valorFechado, 8000 + 99999);

// 4) Comparação junho x julho
const dashJul = buildGestaoComercialDashboard(
  rowsJul,
  { ...filtersBase, mes: 7 },
  historico
);
assert.equal(dashJul.valorFechado, 8000);
assert.equal(dashJul.comparacao.valorAnterior, 19700);
assert.equal(dashJul.comparacao.diferenca, 8000 - 19700);
assert.equal(dashJul.comparacao.origemAnterior, "historico_manual");
assert.equal(dashJul.comparacao.origemAtual, "sistema");

// 5) Mês histórico: cards sem detalhes
const dashJun = buildGestaoComercialDashboard([], filtersBase, historico);
assert.equal(dashJun.valorFechado, 19700);
assert.equal(dashJun.indicadoresDetalhadosDisponiveis, false);
assert.equal(dashJun.contratosFechados, 0);
assert.equal(dashJun.rows.length, 0);
assert.ok(dashJun.mensagemDetalhesIndisponiveis);

// 6) Série 2026: jun histórico, jul real
const serieJun = dashJul.serieMensalAno.find((s) => s.mes === 6);
const serieJul = dashJul.serieMensalAno.find((s) => s.mes === 7);
assert.equal(serieJun?.origem, "historico_manual");
assert.equal(serieJun?.valorFechado, 19700);
assert.equal(serieJul?.origem, "sistema");
assert.equal(serieJul?.valorFechado, 8000);

// 7) Prioridade real vs histórico no mesmo mês
const conflito = resolveValorMesGestaoComercial(
  [
    base({
      aprovacaoId: "c1",
      aprovadoEm: "2026-06-10T10:00:00.000Z",
      valorFechado: 500,
    }),
  ],
  filtersBase,
  2026,
  6,
  histMap
);
assert.equal(conflito.valorFechado, 500);
assert.equal(conflito.origem, "sistema");

// 8) Total anual sem duplicidade
assert.ok(dashJul.totalAnualValor >= 19700 + 8000 - 0.01);

// Regressão: ativos excluem encerrados
const rows: GestaoComercialFechamentoRow[] = [
  base({
    aprovacaoId: "1",
    aprovadoEm: "2026-08-05T10:00:00.000Z",
    valorFechado: 1400,
    origem: "google",
    statusContrato: "ativo",
  }),
  base({
    aprovacaoId: "2",
    aprovadoEm: "2026-08-12T10:00:00.000Z",
    valorFechado: 2000,
    origem: "renovacao",
    statusContrato: "encerrado",
  }),
  base({
    aprovacaoId: "3",
    aprovadoEm: "2026-07-20T10:00:00.000Z",
    valorFechado: 1000,
    origem: "indicacao",
    statusContrato: "ativo",
  }),
];

const dashAtivos = buildGestaoComercialDashboard(
  rows,
  {
    ...filtersBase,
    mes: 8,
  },
  historico
);

assert.equal(dashAtivos.contratosFechados, 1, "só o ativo");
assert.equal(dashAtivos.valorFechado, 1400);
assert.equal(dashAtivos.indicadoresDetalhadosDisponiveis, true);
assert.equal(dashAtivos.novosClientes, 1);
assert.equal(dashAtivos.renovacoes, 0);
assert.equal(dashAtivos.contratosEncerrados, 1, "card separado");
assert.equal(dashAtivos.ticketMedio, 1400);

const ago = dashAtivos.serieMensalAno.find((s) => s.mes === 8);
assert.ok(ago);
assert.equal(ago!.valorFechado, 1400);
assert.equal(ago!.quantidade, 1);

// 9) Histórico 2023/2024: evolução e comparação sem contratos fictícios
const historicoCompleto: GestaoComercialHistoricoMensal[] = [
  ...historico,
  { ano: 2023, mes: 1, valorFechado: 32480.5, origemDado: "historico_manual" },
  { ano: 2023, mes: 3, valorFechado: 46910, origemDado: "historico_manual" },
  { ano: 2024, mes: 1, valorFechado: 18455, origemDado: "historico_manual" },
  { ano: 2024, mes: 4, valorFechado: 43835, origemDado: "historico_manual" },
];
const dash2024 = buildGestaoComercialDashboard(
  [],
  { ...filtersBase, ano: 2024, mes: 1 },
  historicoCompleto
);
assert.equal(dash2024.valorFechado, 18455);
assert.equal(dash2024.origemValorPeriodo, "historico_manual");
assert.equal(dash2024.indicadoresDetalhadosDisponiveis, false);
assert.equal(dash2024.rows.length, 0);
assert.equal(dash2024.anoComparacaoA, 2023);
assert.equal(dash2024.anoComparacaoB, 2024);
const janCmp = dash2024.serieComparacaoAnual.find((s) => s.mes === 1);
assert.equal(janCmp?.valorAnoA, 32480.5);
assert.equal(janCmp?.valorAnoB, 18455);
assert.equal(janCmp?.origemAnoA, "historico_manual");
assert.equal(janCmp?.origemAnoB, "historico_manual");
const serieMar2023 = dash2024.serieMensalAno.find((s) => s.mes === 1);
assert.equal(serieMar2023?.valorFechado, 18455);

const dash2026Cmp = buildGestaoComercialDashboard(
  rowsJul,
  { ...filtersBase, mes: 7 },
  historicoCompleto
);
assert.equal(dash2026Cmp.anoComparacaoA, 2025);
assert.equal(dash2026Cmp.anoComparacaoB, 2026);

// 10) Evolução anual executiva

const seedAnual: GestaoComercialHistoricoMensal[] = [
  // 2023
  ...[32480.5, 37766, 46910, 8200, 9655, 11240, 10070, 17095, 6075, 15775, 15985, 19120].map(
    (v, i) => ({
      ano: 2023,
      mes: i + 1,
      valorFechado: v,
      origemDado: "historico_manual" as const,
    })
  ),
  // 2024
  ...[18455, 22746, 16390, 43835, 9790, 6125, 19645, 22020, 11589, 20000, 8500, 17370].map(
    (v, i) => ({
      ano: 2024,
      mes: i + 1,
      valorFechado: v,
      origemDado: "historico_manual" as const,
    })
  ),
  // 2025
  ...[25910, 25646, 16980, 36785, 23300, 20300, 33600, 39150, 26900, 25400, 29295, 40000].map(
    (v, i) => ({
      ano: 2025,
      mes: i + 1,
      valorFechado: v,
      origemDado: "historico_manual" as const,
    })
  ),
  // 2026 jan-jun
  ...[40900, 37426, 26070, 56550, 18525, 19700].map((v, i) => ({
    ano: 2026,
    mes: i + 1,
    valorFechado: v,
    origemDado: "historico_manual" as const,
  })),
];

const nowAgo = new Date(Date.UTC(2026, 7, 6)); // 6 ago 2026
const evo = buildEvolucaoAnualGestaoComercial(
  [],
  filtersBase,
  seedAnual,
  nowAgo
);
assert.deepEqual(evo.anosDisponiveis, [2023, 2024, 2025, 2026]);
assert.equal(evo.melhorAnoCompleto?.ano, 2025);
assert.equal(evo.melhorAnoCompleto?.valor, 343266);
assert.equal(evo.crescimentoUltimosCompletos?.anoRecente, 2025);
assert.equal(evo.crescimentoUltimosCompletos?.anoAnterior, 2024);

const p2023 = evo.pontosAnuais.find((p) => p.ano === 2023)!;
const p2024 = evo.pontosAnuais.find((p) => p.ano === 2024)!;
const p2025 = evo.pontosAnuais.find((p) => p.ano === 2025)!;
const p2026 = evo.pontosAnuais.find((p) => p.ano === 2026)!;
assert.equal(p2023.parcial, false);
assert.equal(p2024.parcial, false);
assert.equal(p2025.parcial, false);
assert.equal(p2026.parcial, true);
assert.equal(p2023.valorTotal, 230371.5);
assert.equal(p2024.valorTotal, 216465);
assert.equal(p2025.valorTotal, 343266);
assert.equal(p2026.valorTotal, 199171); // só até jun no seed; sem jul/ago históricos
assert.equal(p2026.mesAte, 6);
assert.equal(p2026.periodoLabel, labelPeriodoAteMes(6));

// Comparação mesmo período: jan-jun 2026 vs jan-jun 2025
const janJun2025 = 25910 + 25646 + 16980 + 36785 + 23300 + 20300;
assert.equal(evo.anoAtualVsMesmoPeriodo?.mesAte, 6);
assert.equal(evo.anoAtualVsMesmoPeriodo?.valorAtual, 199171);
assert.equal(evo.anoAtualVsMesmoPeriodo?.valorAnterior, janJun2025);

// Acumulado: fev 2025 = jan+fev
const fev2025 = evo.acumuladoMensal.find((m) => m.mes === 2)!;
assert.equal(fev2025.porAno[2025], 25910 + 25646);
// Meses futuros de 2026 = null
const set2026 = evo.acumuladoMensal.find((m) => m.mes === 9)!;
assert.equal(set2026.porAno[2026], null);
assert.ok(set2026.porAno[2025] != null);

function fonte(
  partial: Partial<FechamentoGestaoComercialFonte> &
    Pick<FechamentoGestaoComercialFonte, "aprovacaoId">
): FechamentoGestaoComercialFonte {
  return {
    orcamentoId: partial.aprovacaoId,
    aprovadoEm: "2026-10-14T15:00:00.000Z",
    numeroOrcamento: "ORC-2026-0075",
    clienteNome: "Cliente",
    clienteCnpj: "45724418000180",
    origem: "google",
    responsavelNoFechamento: "Bruna",
    responsavelAproximado: false,
    quantidadeColaboradores: 8,
    orcamentoStatus: "aprovado",
    ...partial,
  };
}

const jet = montarFechamentoGestaoComercial(
  fonte({
    aprovacaoId: "jet",
    numeroOrcamento: "ORC-2026-0075",
    clienteNome: "JET SERVICE BOMBAS",
    modalidade: "mensalidade",
    mensalidadePagamento: "mensal",
    valorMensal: 170,
    valorMensalOriginal: 170,
    meses: 12,
    condicaoPagamento: "12 mensalidades",
    valorFinal: 170,
    valorTotalOrcamento: 170,
    quantidadeParcelas: null,
    valorParcela: null,
    contrato: {
      id: "ctr-43",
      numero: "CTR-2026-0043",
      status: "aguardando_pagamento",
      dataInicio: "2026-10-14",
      dataFim: "2027-10-14",
      tipoContrato: "anual",
      condicaoPagamento: "12 mensalidades",
      contratoAssinadoEm: "2026-10-14",
      boletoPago: false,
    },
  }),
  "2026-10-15"
);
assert.equal(jet.valorOriginalOrcamento, 2040);
assert.equal(jet.valorFinalAprovado, 2040);
assert.equal(jet.valorFechado, 2040);
assert.equal(jet.pagamentoLabel, "Mensal — 12x de R$ 170,00");
assert.equal(jet.formaPagamento, "parcelado");
assert.notEqual(jet.formaPagamento, "avista");
assert.equal(jet.statusContrato, "aguardando_pagamento");
assert.equal(jet.statusExibicao, "Ativo");
assert.equal(jet.statusFinanceiro, "Pendente");
assert.notEqual(jet.statusExibicao, "Aguardando pagamento");
assert.equal(jet.valorMensalContratado, 170);

function contratoOutubro(
  partial: Partial<FechamentoGestaoComercialFonte> &
    Pick<FechamentoGestaoComercialFonte, "aprovacaoId">
) {
  return montarFechamentoGestaoComercial(
    fonte({
      aprovadoEm: "2026-10-05T12:00:00.000Z",
      modalidade: "mensalidade",
      mensalidadePagamento: "mensal",
      valorMensal: 130,
      valorMensalOriginal: 130,
      meses: 12,
      condicaoPagamento: "12 mensalidades",
      valorFinal: 130,
      valorTotalOrcamento: 130,
      contrato: {
        id: partial.aprovacaoId,
        numero: partial.aprovacaoId,
        status: "ativo",
        dataInicio: "2026-10-05",
        dataFim: "2027-10-05",
        tipoContrato: "anual",
        condicaoPagamento: "12 mensalidades",
        contratoAssinadoEm: "2026-10-05",
        boletoPago: false,
      },
      ...partial,
    }),
    "2026-10-15"
  );
}

const mensalA = contratoOutubro({ aprovacaoId: "mensal-a" });
const mensalB = contratoOutubro({
  aprovacaoId: "mensal-b",
  valorPontual: 200,
  valorBruto: 1760,
});
const pontualFechado = contratoOutubro({
  aprovacaoId: "pontual-outubro",
  modalidade: "pontual",
  mensalidadePagamento: null,
  valorMensal: null,
  valorMensalOriginal: null,
  meses: null,
  condicaoPagamento: "À vista",
  valorPontual: null,
  valorFinal: 900,
  valorTotalOrcamento: 900,
  quantidadeParcelas: 1,
  valorParcela: 900,
});
assert.equal(mensalA.valorMensalContratado, 130);
assert.equal(mensalA.valorFechado, 1560);
assert.equal(mensalB.valorMensalContratado, 130);
assert.equal(mensalB.valorFechado, 1760);
assert.equal(pontualFechado.valorMensalContratado, null);
assert.equal(pontualFechado.valorFechado, 900);
const pontualParcelado = contratoOutubro({
  aprovacaoId: "pontual-parcelado",
  modalidade: "pontual",
  mensalidadePagamento: null,
  valorMensal: null,
  meses: 6,
  condicaoPagamento: "6x de R$ 150,00",
  valorFinal: 900,
  valorTotalOrcamento: 900,
  quantidadeParcelas: 6,
  valorParcela: 150,
});
assert.equal(pontualParcelado.valorMensalContratado, null);
const mensalAvista = contratoOutubro({
  aprovacaoId: "mensal-avista",
  mensalidadePagamento: "avista",
  condicaoPagamento: "À vista",
  valorMensal: 130,
  valorAvista: 1400,
  valorFinal: 1400,
  descontoValor: 160,
});
assert.equal(mensalAvista.valorMensalContratado, 130);
assert.notEqual(mensalAvista.valorMensalContratado, mensalAvista.valorFechado);

const filtrosOutubro = {
  ...filtersBase,
  mes: 10,
};
const fechadosOutubro = buildGestaoComercialDashboard(
  [mensalA, mensalB, pontualFechado],
  filtrosOutubro,
  []
);
assert.equal(fechadosOutubro.mensalidadesContratosFechados, 260);
assert.equal(
  formatMensalidadesContratosFechados(
    fechadosOutubro.mensalidadesContratosFechados ?? 0
  ),
  "R$ 260,00/mês"
);
assert.equal(fechadosOutubro.valorFechado, 1560 + 1760 + 900);
assert.notEqual(
  fechadosOutubro.mensalidadesContratosFechados,
  fechadosOutubro.valorFechado / 12
);

const duplicado = contratoOutubro({
  aprovacaoId: "mensal-a-2",
  aprovadoEm: "2026-10-20T12:00:00.000Z",
  contrato: {
    id: "mensal-a",
    numero: "mensal-a",
    status: "ativo",
    dataInicio: "2026-10-05",
    dataFim: "2027-10-05",
    tipoContrato: "anual",
    condicaoPagamento: "12 mensalidades",
    contratoAssinadoEm: "2026-10-05",
    boletoPago: false,
  },
});
const comDuplicata = buildGestaoComercialDashboard(
  [mensalA, duplicado],
  filtrosOutubro,
  []
);
assert.equal(comDuplicata.mensalidadesContratosFechados, 130);

const mensalTarde = contratoOutubro({
  aprovacaoId: "mensal-tarde",
  aprovadoEm: "2026-10-20T12:00:00.000Z",
  responsavelNoFechamento: "Ana",
});
const periodoCurto = buildGestaoComercialDashboard(
  [mensalA, mensalTarde],
  {
    ...filtrosOutubro,
    usarPeriodoPersonalizado: true,
    periodoInicio: "2026-10-01",
    periodoFim: "2026-10-10",
  },
  []
);
assert.equal(periodoCurto.mensalidadesContratosFechados, 130);
const soAna = buildGestaoComercialDashboard(
  [mensalA, mensalTarde],
  { ...filtrosOutubro, responsavel: "Ana" },
  []
);
assert.equal(soAna.mensalidadesContratosFechados, 130);
assert.equal(soAna.valorFechado, mensalTarde.valorFechado);
assert.equal(soAna.detalhesIndicadores.aprovados.length, 1);
assert.equal(soAna.detalhesIndicadores.aprovados[0].aprovacaoId, "mensal-tarde");
assert.equal(periodoCurto.detalhesIndicadores.aprovados.length, 1);
assert.equal(periodoCurto.detalhesIndicadores.aprovados[0].aprovacaoId, "mensal-a");
assert.equal(periodoCurto.detalhesIndicadores.ticket.length, 1);
assert.deepEqual(
  periodoCurto.detalhesIndicadores.valorFechado.map((row) => row.aprovacaoId).sort(),
  ["mensal-a", "mensal-tarde"]
);
assert.equal(
  periodoCurto.detalhesIndicadores.valorFechado.reduce(
    (soma, row) => soma + row.valorFechado,
    0
  ),
  periodoCurto.valorFechado
);

const encerradoOutubro = contratoOutubro({
  aprovacaoId: "encerrado-outubro",
  origem: "renovacao",
  orcamentoId: "",
  numeroOrcamento: "",
  contrato: {
    id: "ctr-encerrado",
    numero: "CTR-ENC",
    status: "encerrado",
    dataInicio: "2026-10-05",
    dataFim: "2027-10-05",
    tipoContrato: "anual",
    condicaoPagamento: "12 mensalidades",
    contratoAssinadoEm: "2026-10-05",
    boletoPago: false,
  },
});
const renovadoOutubro = contratoOutubro({
  aprovacaoId: "renovado-outubro",
  origem: "renovacao",
  orcamentoId: "orc-renovado",
  numeroOrcamento: "ORC-REN",
});
const painelOutubro = buildGestaoComercialDashboard(
  [mensalA, renovadoOutubro, encerradoOutubro],
  filtrosOutubro,
  []
);
assert.equal(painelOutubro.contratosFechados, 2);
assert.equal(painelOutubro.novosClientes, 1);
assert.equal(painelOutubro.renovacoes, 1);
assert.equal(painelOutubro.contratosEncerrados, 1);
assert.equal(painelOutubro.detalhesIndicadores.aprovados.length, 2);
assert.equal(painelOutubro.detalhesIndicadores.novos.length, 1);
assert.equal(painelOutubro.detalhesIndicadores.novos[0].aprovacaoId, "mensal-a");
assert.equal(painelOutubro.detalhesIndicadores.renovacoes.length, 1);
assert.equal(
  painelOutubro.detalhesIndicadores.renovacoes[0].aprovacaoId,
  "renovado-outubro"
);
assert.equal(painelOutubro.detalhesIndicadores.ticket.length, 2);
assert.equal(painelOutubro.detalhesIndicadores.encerrados.length, 1);
assert.equal(painelOutubro.detalhesIndicadores.encerrados[0].orcamentoId, "");
assert.equal(
  painelOutubro.detalhesIndicadores.valorFechado.reduce(
    (soma, row) => soma + row.valorFechado,
    0
  ),
  painelOutubro.valorFechado
);
const vazioNovembro = buildGestaoComercialDashboard(
  [mensalA],
  { ...filtrosOutubro, mes: 11 },
  []
);
assert.equal(vazioNovembro.contratosFechados, 0);
assert.equal(vazioNovembro.detalhesIndicadores.aprovados.length, 0);
assert.equal(vazioNovembro.detalhesIndicadores.valorFechado.length, 0);

const primeiraNoMesSeguinte = montarFechamentoGestaoComercial(
  fonte({
    aprovacaoId: "vence-novembro",
    aprovadoEm: "2026-10-14T15:00:00.000Z",
    modalidade: "mensalidade",
    mensalidadePagamento: "mensal",
    valorMensal: 170,
    valorMensalOriginal: 170,
    meses: 12,
    condicaoPagamento: "12 mensalidades",
    valorFinal: 170,
    valorTotalOrcamento: 170,
    contrato: {
      id: "ctr-vence-novembro",
      numero: "CTR-VENCE",
      status: "ativo",
      dataInicio: "2026-10-14",
      dataFim: "2027-10-14",
      tipoContrato: "anual",
      condicaoPagamento: "12 mensalidades",
      contratoAssinadoEm: "2026-10-14",
      boletoPago: false,
    },
  }),
  "2026-10-15"
);
const cardOutubro = buildGestaoComercialDashboard(
  [primeiraNoMesSeguinte],
  filtrosOutubro,
  []
);
assert.equal(cardOutubro.valorFechado, 2040);
assert.equal(cardOutubro.mensalidadesContratosFechados, 170);
const previstasOutubro = montarMensalidadesPrevistas(
  [
    {
      aprovacaoId: "vence-novembro",
      clienteNome: "Cliente",
      numeroOrcamento: "ORC-2026-0075",
      modalidade: "mensalidade",
      mensalidadePagamento: "mensal",
      diaVencimento: 10,
      valorMensal: 170,
      valorFinal: 2040,
      vigencias: [
        {
          inicio: "2026-10-14",
          fim: "2027-10-14",
          numeroContrato: "CTR-VENCE",
        },
      ],
      parcelasRegistradas: [],
    },
  ],
  { tipo: "mes", ano: 2026, mes: 10 },
  "2026-11-01"
);
assert.equal(previstasOutubro.valor, 0);
assert.equal(previstasOutubro.contratosComParcela, 0);
const previstasNovembro = montarMensalidadesPrevistas(
  [
    {
      aprovacaoId: "vence-novembro",
      orcamentoId: "orc-vence",
      clienteNome: "Cliente",
      numeroOrcamento: "ORC-2026-0075",
      modalidade: "mensalidade",
      mensalidadePagamento: "mensal",
      diaVencimento: 10,
      valorMensal: 170,
      valorFinal: 2040,
      vigencias: [
        {
          inicio: "2026-10-14",
          fim: "2027-10-14",
          numeroContrato: "CTR-VENCE",
        },
      ],
      parcelasRegistradas: [],
    },
  ],
  { tipo: "mes", ano: 2026, mes: 11 },
  "2026-11-01"
);
const parcelaNovembro = previstasNovembro.linhas.find((linha) => linha.compoeTotal);
assert.equal(previstasNovembro.valor, 170);
assert.equal(parcelaNovembro?.numeroOrcamento, "ORC-2026-0075");
assert.equal(parcelaNovembro?.orcamentoId, "orc-vence");
assert.equal(parcelaNovembro?.valor, 170);
assert.ok(parcelaNovembro?.vencimentoIso);

const jetSemCamposNovos = montarFechamentoGestaoComercial(
  fonte({
    aprovacaoId: "jet-antigo",
    modalidade: "mensalidade",
    mensalidadePagamento: null,
    condicaoPagamento: "12 mensalidades",
    valorFinal: 170,
    valorTotalOrcamento: 170,
    quantidadeParcelas: null,
    valorParcela: null,
  }),
  "2026-10-15"
);
assert.equal(jetSemCamposNovos.valorFechado, 2040);
assert.equal(jetSemCamposNovos.pagamentoLabel, "Mensal — 12x de R$ 170,00");
assert.equal(jetSemCamposNovos.formaPagamento, "parcelado");

const mensalSemPrazo = montarFechamentoGestaoComercial(
  fonte({
    aprovacaoId: "sem-prazo",
    modalidade: "mensalidade",
    mensalidadePagamento: null,
    condicaoPagamento: null,
    meses: null,
    valorFinal: 170,
    valorTotalOrcamento: 170,
    quantidadeParcelas: null,
    valorParcela: null,
  })
);
assert.equal(mensalSemPrazo.valorFechado, 170);
assert.equal(mensalSemPrazo.pagamentoLabel, "Mensal");
assert.notEqual(mensalSemPrazo.formaPagamento, "avista");

const avistaComDesconto = montarFechamentoGestaoComercial(
  fonte({
    aprovacaoId: "avista",
    aprovadoEm: "2026-10-16T12:00:00.000Z",
    numeroOrcamento: "ORC-2026-0080",
    clienteNome: "Pagamento antecipado",
    responsavelNoFechamento: "Ana",
    modalidade: "mensalidade",
    mensalidadePagamento: "avista",
    valorMensal: 170,
    valorMensalOriginal: 170,
    meses: 12,
    condicaoPagamento: "À vista",
    valorBruto: 2040,
    descontoValor: 204,
    valorAvista: 1836,
    valorFinal: 170,
    valorTotalOrcamento: 170,
    quantidadeParcelas: 1,
    valorParcela: 1836,
    contrato: {
      id: "ctr-avista",
      numero: "CTR-2026-0080",
      status: "assinado",
      dataInicio: "2026-10-16",
      dataFim: "2027-10-16",
      tipoContrato: "mensal",
      condicaoPagamento: "À vista",
      contratoAssinadoEm: "2026-10-16",
      boletoPago: false,
    },
  }),
  "2026-10-15"
);
assert.equal(avistaComDesconto.valorOriginalOrcamento, 2040);
assert.equal(avistaComDesconto.valorFinalAprovado, 1836);
assert.equal(avistaComDesconto.valorFechado, 1836);
assert.equal(avistaComDesconto.pagamentoLabel, "À vista");
assert.equal(avistaComDesconto.formaPagamento, "avista");
assert.notEqual(avistaComDesconto.valorFechado, 170);

const avistaSemBruto = montarFechamentoGestaoComercial(
  fonte({
    aprovacaoId: "avista-calc",
    modalidade: "mensalidade",
    mensalidadePagamento: "avista",
    valorMensal: 170,
    meses: 12,
    condicaoPagamento: "À vista",
    valorAvista: 1836,
    valorFinal: 170,
    valorTotalOrcamento: 170,
    quantidadeParcelas: 1,
    valorParcela: 1836,
  })
);
assert.equal(avistaSemBruto.valorOriginalOrcamento, 2040);
assert.equal(avistaSemBruto.valorFechado, 1836);

const pontual = montarFechamentoGestaoComercial(
  fonte({
    aprovacaoId: "pontual",
    aprovadoEm: "2026-10-18T12:00:00.000Z",
    numeroOrcamento: "ORC-2026-0090",
    clienteNome: "Laudo pontual",
    responsavelNoFechamento: "Ana",
    modalidade: "pontual",
    condicaoPagamento: "2x de R$ 450,00",
    valorFinal: 900,
    valorTotalOrcamento: 1000,
    quantidadeParcelas: 2,
    valorParcela: 450,
    contrato: {
      id: "ctr-pontual",
      numero: "CTR-2026-0090",
      status: "aguardando_pagamento",
      dataInicio: "2026-10-18",
      dataFim: "2027-10-18",
      tipoContrato: "avulso",
      condicaoPagamento: "2x de R$ 450,00",
      boletoPago: false,
    },
  }),
  "2026-10-15"
);
assert.equal(pontual.valorOriginalOrcamento, 1000);
assert.equal(pontual.valorFinalAprovado, 900);
assert.equal(pontual.valorFechado, 900);
assert.equal(pontual.pagamentoLabel, "2x de R$ 450,00");
assert.equal(pontual.formaPagamento, "parcelado");
assert.notEqual(pontual.valorFechado, 1800);
assert.equal(pontual.statusExibicao, "Aguardando pagamento");
assert.equal(pontual.statusFinanceiro, null);

const encerrado = montarFechamentoGestaoComercial(
  fonte({
    aprovacaoId: "encerrado",
    modalidade: "mensalidade",
    mensalidadePagamento: "mensal",
    valorMensal: 170,
    meses: 12,
    condicaoPagamento: "12 mensalidades",
    valorFinal: 170,
    valorTotalOrcamento: 170,
    contrato: {
      id: "ctr-enc",
      numero: "CTR-ENC",
      status: "encerrado",
      dataInicio: "2026-10-01",
      dataFim: "2027-10-01",
      tipoContrato: "mensal",
      condicaoPagamento: "12 mensalidades",
    },
  }),
  "2026-10-15"
);
assert.equal(encerrado.valorFechado, 2040);
assert.equal(encerrado.statusExibicao, "Encerrado");

const dashOutubro = buildGestaoComercialDashboard(
  [jet, avistaComDesconto, pontual, encerrado],
  {
    ano: 2026,
    mes: 10,
    periodoInicio: "",
    periodoFim: "",
    responsavel: "",
    origem: "",
    tipo: "",
    statusContrato: "ativos",
    usarPeriodoPersonalizado: false,
  }
);
const somaTabela = dashOutubro.rows.reduce((s, row) => s + row.valorFechado, 0);
assert.equal(dashOutubro.rows.length, 3);
assert.equal(somaTabela, 2040 + 1836 + 900);
assert.equal(dashOutubro.valorFechado, somaTabela);
assert.equal(dashOutubro.ticketMedio, somaTabela / 3);
assert.equal(dashOutubro.pagamento.avistaQtd, 1);
assert.equal(dashOutubro.pagamento.avistaValor, 1836);
assert.equal(dashOutubro.pagamento.parceladoQtd, 2);
assert.equal(dashOutubro.pagamento.parceladoValor, 2040 + 900);
assert.equal(
  dashOutubro.pagamento.avistaValor + dashOutubro.pagamento.parceladoValor,
  dashOutubro.valorFechado
);
const outubro = dashOutubro.serieMensalAno.find((mes) => mes.mes === 10);
assert.equal(outubro?.valorFechado, somaTabela);
const bruna = dashOutubro.porResponsavel.find((item) => item.chave === "Bruna");
const ana = dashOutubro.porResponsavel.find((item) => item.chave === "Ana");
assert.equal(bruna?.quantidade, 1);
assert.equal(bruna?.valorFechado, 2040);
assert.equal(ana?.quantidade, 2);
assert.equal(ana?.valorFechado, 1836 + 900);
assert.equal(
  (bruna?.valorFechado ?? 0) + (ana?.valorFechado ?? 0),
  dashOutubro.valorFechado
);

// Tabela da evolução mensal = mesma série do gráfico e do tooltip.
const tabelaJul = montarTabelaEvolucaoMensal(dashJul.serieMensalAno);
assert.equal(tabelaJul.linhas.length, 12);
assert.equal(tabelaJul.totalValor, dashJul.totalAnualValor);
assert.equal(tabelaJul.quantidadeParcial, true);
assert.equal(tabelaJul.linhas[0]?.label, "Janeiro");
assert.equal(tabelaJul.linhas[11]?.label, "Dezembro");
for (const point of dashJul.serieMensalAno) {
  const linha = tabelaJul.linhas[point.mes - 1];
  assert.equal(linha?.valorFechado, point.valorFechado);
  assert.equal(linha?.quantidade, point.quantidade);
  assert.equal(linha?.label, point.label);
  if (point.origem === "historico_manual") {
    assert.equal(linha?.historicoAnterior, true);
    assert.equal(linha?.quantidade, null);
    assert.equal(formatCelulaQuantidadeEvolucaoMensal(linha?.quantidade ?? null), "—");
    assert.equal(
      formatCelulaValorEvolucaoMensal(linha?.valorFechado ?? null),
      `R$ ${point.valorFechado!.toLocaleString("pt-BR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`
    );
  }
  if (point.origem === "sistema") {
    assert.equal(
      formatCelulaQuantidadeEvolucaoMensal(linha?.quantidade ?? null),
      String(point.quantidade ?? 0)
    );
  }
}
const junTabela = tabelaJul.linhas[5];
assert.equal(junTabela?.historicoAnterior, true);
assert.equal(junTabela?.valorFechado, 19700);
assert.equal(junTabela?.quantidade, null);
const julTabela = tabelaJul.linhas[6];
assert.equal(julTabela?.historicoAnterior, false);
assert.equal(julTabela?.quantidade, 1);
assert.equal(julTabela?.valorFechado, 8000);
assert.equal(tabelaJul.totalQuantidade, 1);

const tabela2024 = montarTabelaEvolucaoMensal(dash2024.serieMensalAno);
assert.equal(tabela2024.linhas.length, 12);
assert.equal(tabela2024.totalValor, dash2024.totalAnualValor);
assert.equal(tabela2024.totalQuantidade, null);
assert.equal(tabela2024.quantidadeParcial, true);
assert.equal(tabela2024.linhas[0]?.valorFechado, 18455);
assert.equal(tabela2024.linhas[0]?.quantidade, null);
assert.equal(formatCelulaQuantidadeEvolucaoMensal(tabela2024.linhas[0]?.quantidade ?? null), "—");

const serieZero: GestaoComercialSerieMes[] = [
  {
    mes: 1,
    label: "Janeiro",
    valorFechado: 0,
    quantidade: 0,
    ticketMedio: 0,
    origem: "sistema",
  },
  {
    mes: 2,
    label: "Fevereiro",
    valorFechado: null,
    quantidade: null,
    ticketMedio: null,
    origem: null,
  },
];
const tabelaZero = montarTabelaEvolucaoMensal(serieZero);
assert.equal(tabelaZero.linhas.length, 12);
assert.equal(tabelaZero.linhas[0]?.valorFechado, 0);
assert.equal(tabelaZero.linhas[0]?.quantidade, 0);
assert.equal(formatCelulaValorEvolucaoMensal(0), "R$ 0,00");
assert.equal(formatCelulaQuantidadeEvolucaoMensal(0), "0");
assert.equal(formatCelulaValorEvolucaoMensal(null), "—");
assert.equal(formatCelulaQuantidadeEvolucaoMensal(null), "—");
assert.equal(tabelaZero.linhas[1]?.valorFechado, null);
assert.equal(tabelaZero.linhas[1]?.quantidade, null);
assert.equal(tabelaZero.totalValor, 0);
assert.equal(tabelaZero.totalQuantidade, 0);
assert.equal(tabelaZero.quantidadeParcial, false);
assert.equal(tabelaZero.linhas[10]?.valorFechado, null);

console.log("test-gestao-comercial: OK");
