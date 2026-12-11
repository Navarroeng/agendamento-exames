/**
 * Regras puras da cobrança de treinamentos na fatura de clientes.
 * Executar: npx tsx scripts/test-treinamento-financeiro.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { montarResultadoPrevistoMes } from "../lib/dashboard-gerencial";
import {
  composicaoFatura,
  COLABORADOR_NAO_IDENTIFICADO,
  decidirFinanceiroNovoTreinamento,
  decidirRevisaoTreinamentoAntigo,
  exibirSituacaoFinanceira,
  nomeColaboradorTreinamento,
  posicaoMenuAcoes,
  resumirValoresListagem,
  rotuloValorTreinamento,
  itemFaturaDeTreinamento,
  precoCatalogoDefinido,
  separarItensFatura,
  treinamentoElegivelParaFatura,
  treinamentoVisivelNaListagem,
  reaisTextoParaCentavos,
  receitaTreinamentosCentavos,
  reservarTreinamentos,
  rotuloServicoTreinamento,
  subtotaisFatura,
  tituloFaturaCliente,
  treinoVoltaParaPendencia,
} from "../lib/treinamento-financeiro";

function run(nome: string, fn: () => void) {
  fn();
  console.log("ok", nome);
}

run("preço ausente ou zero não vira cobrança", () => {
  assert.equal(precoCatalogoDefinido(null), false);
  assert.equal(precoCatalogoDefinido(0), false);
  assert.equal(precoCatalogoDefinido(99), false);
  assert.equal(precoCatalogoDefinido(100), true);
  assert.equal(reaisTextoParaCentavos(""), null);
  assert.equal(reaisTextoParaCentavos("0"), null);
  assert.equal(reaisTextoParaCentavos("200,00"), 20000);
});

run("novo treinamento congela o catálogo e exige valor quando não há preço", () => {
  const catalogo = decidirFinanceiroNovoTreinamento({
    precoCatalogoCentavos: 20000,
    semCobranca: false,
    podeAjustarValor: false,
    usuarioNome: "Operacional",
  });
  assert.equal(catalogo.ok, true);
  if (!catalogo.ok) return;
  assert.equal(catalogo.patch.situacao_financeira, "pendente");
  assert.equal(catalogo.patch.valor_cobrado_centavos, 20000);
  assert.equal(catalogo.patch.valor_ajustado_por, null);

  const semPreco = decidirFinanceiroNovoTreinamento({
    precoCatalogoCentavos: 0,
    semCobranca: false,
    podeAjustarValor: false,
    usuarioNome: "Operacional",
  });
  assert.equal(semPreco.ok, false);

  const ajusteNegado = decidirFinanceiroNovoTreinamento({
    precoCatalogoCentavos: 20000,
    semCobranca: false,
    valorInformadoCentavos: 15000,
    podeAjustarValor: false,
    usuarioNome: "Operacional",
  });
  assert.equal(ajusteNegado.ok, false);

  const ajuste = decidirFinanceiroNovoTreinamento({
    precoCatalogoCentavos: 20000,
    semCobranca: false,
    valorInformadoCentavos: 15000,
    podeAjustarValor: true,
    usuarioNome: "Admin",
  });
  assert.equal(ajuste.ok, true);
  if (!ajuste.ok) return;
  assert.equal(ajuste.patch.valor_catalogo_centavos, 20000);
  assert.equal(ajuste.patch.valor_cobrado_centavos, 15000);
  assert.equal(ajuste.patch.valor_ajustado_por, "Admin");

  const cortesia = decidirFinanceiroNovoTreinamento({
    precoCatalogoCentavos: 20000,
    semCobranca: true,
    motivoSemCobranca: "Incluído em contrato",
    podeAjustarValor: false,
    usuarioNome: "Operacional",
  });
  assert.equal(cortesia.ok, true);
  if (!cortesia.ok) return;
  assert.equal(cortesia.patch.situacao_financeira, "sem_cobranca");
  assert.equal(cortesia.patch.valor_cobrado_centavos, null);
});

run("registro antigo não herda o preço atual do catálogo", () => {
  const liberar = decidirRevisaoTreinamentoAntigo({
    situacaoAtual: "a_revisar",
    faturaAtivaId: null,
    acao: "liberar",
    usuarioNome: "Admin",
  });
  assert.equal(liberar.ok, false);

  const comValor = decidirRevisaoTreinamentoAntigo({
    situacaoAtual: "a_revisar",
    faturaAtivaId: null,
    acao: "liberar",
    valorCentavos: 18000,
    usuarioNome: "Admin",
  });
  assert.equal(comValor.ok, true);
  if (!comValor.ok) return;
  assert.equal(comValor.patch.valor_catalogo_centavos, null);
  assert.equal(comValor.patch.valor_cobrado_centavos, 18000);

  const jaCobrado = decidirRevisaoTreinamentoAntigo({
    situacaoAtual: "a_revisar",
    faturaAtivaId: null,
    acao: "ja_cobrado",
    motivo: "Cobrado na fatura de março",
    usuarioNome: "Admin",
  });
  assert.equal(jaCobrado.ok, true);
  if (!jaCobrado.ok) return;
  assert.equal(jaCobrado.patch.situacao_financeira, "cobrado_anteriormente");

  const faturado = decidirRevisaoTreinamentoAntigo({
    situacaoAtual: "pendente",
    faturaAtivaId: "fatura-1",
    acao: "liberar",
    valorCentavos: 18000,
    usuarioNome: "Admin",
  });
  assert.equal(faturado.ok, false);
});

run("situação de pagamento vem da fatura", () => {
  assert.equal(
    exibirSituacaoFinanceira({
      situacao: "pendente",
      faturaAtivaId: null,
      faturaStatus: null,
      faturaPaga: false,
    }),
    "pendente"
  );
  assert.equal(
    exibirSituacaoFinanceira({
      situacao: "pendente",
      faturaAtivaId: "f1",
      faturaStatus: "emitida",
      faturaPaga: false,
    }),
    "faturado"
  );
  assert.equal(
    exibirSituacaoFinanceira({
      situacao: "pendente",
      faturaAtivaId: "f1",
      faturaStatus: "emitida",
      faturaPaga: true,
    }),
    "pago"
  );
  assert.equal(
    exibirSituacaoFinanceira({
      situacao: "a_revisar",
      faturaAtivaId: null,
      faturaStatus: null,
      faturaPaga: false,
    }),
    "a_revisar"
  );
  assert.equal(
    exibirSituacaoFinanceira({
      situacao: "sem_cobranca",
      faturaAtivaId: null,
      faturaStatus: null,
      faturaPaga: false,
    }),
    "sem_cobranca"
  );
  assert.equal(
    exibirSituacaoFinanceira({
      situacao: "cancelado",
      faturaAtivaId: null,
      faturaStatus: null,
      faturaPaga: false,
    }),
    "cancelado"
  );
});

run("fatura mista soma cada serviço uma vez", () => {
  const exame = {
    agendamento_id: null,
    tipo_item: "exame" as const,
    data_agendamento: "2026-12-11",
    colaborador: "Francisco Oliveira",
    cliente_nome: "Empresa Exemplo",
    clinica_nome: "Clínica Exemplo",
    tipo_aso: "Periódico",
    exame_nome: "Exame clínico",
    valor_unitario: 50,
    quantidade: 1,
    valor_total: 50,
  };
  const treinamento = itemFaturaDeTreinamento({
    treinamentoId: "t1",
    dataRealizacao: "2026-12-11",
    colaboradorNome: "Francisco Oliveira",
    clienteNome: "Empresa Exemplo",
    codigoNr: "NR06",
    nomeTreinamento: "Equipamento de Proteção Individual (EPI)",
    valorCentavos: 20000,
  });
  assert.equal(
    treinamento.exame_nome,
    "NR06 — Equipamento de Proteção Individual (EPI)"
  );
  assert.equal(treinamento.agendamento_id, null);
  const partes = subtotaisFatura([exame, treinamento]);
  assert.equal(partes.exames, 50);
  assert.equal(partes.treinamentos, 200);
  assert.equal(partes.total, 250);
  assert.equal(composicaoFatura([exame, treinamento]), "mista");
  assert.equal(tituloFaturaCliente("mista"), "FATURA DE EXAMES E TREINAMENTOS");
  assert.equal(rotuloServicoTreinamento({ codigoNr: "NR06", nomeTreinamento: "EPI" }), "NR06 — EPI");
});

run("reserva concorrente não fatura o mesmo treinamento duas vezes", () => {
  const estado = [{ id: "t1", situacao: "pendente" as const, faturaAtivaId: null }];
  const primeira = reservarTreinamentos({ solicitados: ["t1"], estado });
  assert.equal(primeira.ok, true);
  const segunda = reservarTreinamentos({ solicitados: ["t1"], estado });
  assert.equal(segunda.ok, false);
  const repetido = reservarTreinamentos({
    solicitados: ["t2", "t2"],
    estado: [{ id: "t2", situacao: "pendente", faturaAtivaId: null }],
  });
  assert.equal(repetido.ok, false);
});

run("cancelamento devolve só treinamento vigente e pendente", () => {
  assert.equal(treinoVoltaParaPendencia({ situacao: "pendente", vigente: true }), true);
  assert.equal(treinoVoltaParaPendencia({ situacao: "sem_cobranca", vigente: true }), false);
  assert.equal(treinoVoltaParaPendencia({ situacao: "cancelado", vigente: true }), false);
  assert.equal(treinoVoltaParaPendencia({ situacao: "pendente", vigente: false }), false);
});

run("receita de treinamentos entra no resultado e não no lucro de exames", () => {
  const sem = montarResultadoPrevistoMes({
    ano: 2026,
    mes: 12,
    exames: 100,
    mensalidades: 0,
    custos: 40,
    avista: 0,
  });
  const com = montarResultadoPrevistoMes({
    ano: 2026,
    mes: 12,
    exames: 100,
    treinamentos: 200,
    mensalidades: 0,
    custos: 40,
    avista: 0,
  });
  assert.equal(com.resultadoExames, sem.resultadoExames);
  assert.equal(com.exames, 100);
  assert.equal(com.treinamentos, 200);
  assert.equal(com.entradas, sem.entradas + 200);
  assert.equal(com.resultado, sem.resultado + 200);
  assert.equal(
    receitaTreinamentosCentavos({
      pendentes: [{ id: "t1", valorCentavos: 20000 }],
      faturados: [{ treinamentoId: "t1", valorCentavos: 20000 }],
    }),
    20000
  );
});

run("migration reserva o treinamento na mesma transação da fatura", () => {
  const sql = readFileSync(
    "supabase/migrations/181_treinamentos_faturamento.sql",
    "utf8"
  );
  assert.match(sql, /fatura_ativa_id is null/);
  assert.match(sql, /v_claimed <> cardinality\(v_ids\)/);
  assert.match(sql, /situacao_financeira = 'pendente'/);
  assert.match(sql, /a_revisar/);
  assert.match(sql, /on delete restrict/i);
});

run("nome do colaborador usa o ID exato e o filtro enxerga o mesmo texto", () => {
  const cadastro = new Map<string, string>([
    ["52998224725", "Francisco Oliveira da Silva"],
    ["111", "Ana"],
  ]);
  assert.equal(
    nomeColaboradorTreinamento({
      nomeGravado: "",
      colaboradorId: "52998224725",
      nomePorId: cadastro,
    }),
    "Francisco Oliveira da Silva"
  );
  assert.equal(
    nomeColaboradorTreinamento({
      nomeGravado: "Maria Souza",
      colaboradorId: "52998224725",
      nomePorId: cadastro,
    }),
    "Maria Souza"
  );
  assert.equal(
    nomeColaboradorTreinamento({
      nomeGravado: "",
      colaboradorId: "5299822472",
      nomePorId: cadastro,
      nomeNoSnapshot: "",
    }),
    COLABORADOR_NAO_IDENTIFICADO
  );
  const exibido = nomeColaboradorTreinamento({
    nomeGravado: null,
    colaboradorId: "outro",
    nomePorId: cadastro,
    nomeNoSnapshot: "Pedro Alves",
  });
  assert.equal(exibido, "Pedro Alves");
  assert.equal(exibido.toLocaleLowerCase("pt-BR").includes("pedro"), true);
});

run("sugestão de preço não entra no total nem vira cobrança", () => {
  const antigo = rotuloValorTreinamento({
    situacao: "a_revisar",
    valorCentavos: null,
    sugestaoCentavos: 20000,
  });
  assert.equal(antigo.texto, "Sugestão: R$ 200,00");
  assert.equal(antigo.entraNoTotal, false);
  assert.equal(
    rotuloValorTreinamento({ situacao: "a_revisar", valorCentavos: null, sugestaoCentavos: 0 }).texto,
    "A definir"
  );
  assert.equal(
    rotuloValorTreinamento({ situacao: "sem_cobranca", valorCentavos: null }).texto,
    "Sem cobrança"
  );
  const novo = rotuloValorTreinamento({
    situacao: "pendente",
    valorCentavos: 18000,
    sugestaoCentavos: 20000,
  });
  assert.equal(novo.texto, "R$ 180,00");
  assert.equal(novo.entraNoTotal, true);
  const resumo = resumirValoresListagem([
    { situacao: "a_revisar", valorCentavos: null },
    { situacao: "pendente", valorCentavos: 18000 },
    { situacao: "sem_cobranca", valorCentavos: null },
  ]);
  assert.equal(resumo.valorCentavos, 18000);
  assert.equal(resumo.aRevisar, 1);
});

run("menu de ações cabe em tela estreita", () => {
  const estreita = posicaoMenuAcoes({
    top: 40,
    right: 310,
    bottom: 68,
    larguraViewport: 320,
    alturaViewport: 640,
  });
  assert.ok(estreita.left >= 8);
  assert.ok(estreita.left + 176 <= 320 - 8);
  const baixa = posicaoMenuAcoes({
    top: 560,
    right: 300,
    bottom: 588,
    larguraViewport: 320,
    alturaViewport: 640,
  });
  assert.ok(baixa.top + 148 <= 640);
});

run("elegibilidade da fatura é a mesma para mês, prévia e emissão", () => {
  const periodo = { inicio: "2026-12-01", fim: "2026-12-31" };
  const base = {
    situacao: "pendente" as const,
    vigente: true,
    faturaAtivaId: null,
    valorCentavos: 20000,
    dataRealizacao: "2026-12-11",
  };
  assert.equal(treinamentoElegivelParaFatura(base, periodo), true);
  assert.equal(
    treinamentoElegivelParaFatura({ ...base, situacao: "a_revisar" }, periodo),
    false
  );
  assert.equal(
    treinamentoElegivelParaFatura({ ...base, situacao: "sem_cobranca", valorCentavos: null }, periodo),
    false
  );
  assert.equal(
    treinamentoElegivelParaFatura({ ...base, faturaAtivaId: "fatura-1" }, periodo),
    false
  );
  assert.equal(
    treinamentoElegivelParaFatura({ ...base, valorCentavos: null }, periodo),
    false
  );
  assert.equal(
    treinamentoElegivelParaFatura(
      { ...base, dataRealizacao: "2026-12-01T02:00:00.000Z" },
      periodo
    ),
    false
  );
  assert.equal(
    treinamentoElegivelParaFatura(
      { ...base, dataRealizacao: "2026-12-11T15:00:00.000Z" },
      periodo
    ),
    true
  );
  const exame = {
    agendamento_id: null,
    tipo_item: "exame" as const,
    data_agendamento: "2026-12-11",
    colaborador: "Francisco Oliveira",
    cliente_nome: "Agrovias",
    clinica_nome: "",
    tipo_aso: "Periódico",
    exame_nome: "Clínico",
    valor_unitario: 50,
    quantidade: 1,
    valor_total: 50,
  };
  const treinamento = itemFaturaDeTreinamento({
    treinamentoId: "nr06",
    dataRealizacao: "2026-12-11",
    colaboradorNome: "Francisco Oliveira",
    clienteNome: "Agrovias",
    codigoNr: "NR06",
    nomeTreinamento: "EPI",
    valorCentavos: 20000,
  });
  assert.equal(separarItensFatura([exame, treinamento]).exames.length, 1);
  assert.equal(separarItensFatura([exame, treinamento]).treinamentos.length, 1);
  assert.equal(separarItensFatura([exame]).treinamentos.length, 0);
  assert.equal(separarItensFatura([treinamento]).exames.length, 0);
  assert.equal(separarItensFatura([exame, treinamento]).treinamentos[0]?.colaborador, "Francisco Oliveira");
  assert.equal(
    itemFaturaDeTreinamento({
      ...{
        treinamentoId: "sem-nome",
        dataRealizacao: "2026-12-11",
        colaboradorNome: " ",
        clienteNome: "Agrovias",
        nomeTreinamento: "EPI",
        valorCentavos: 20000,
      },
    }).colaborador,
    COLABORADOR_NAO_IDENTIFICADO
  );
  const consulta = readFileSync("services/fatura-historico.service.ts", "utf8");
  const mes = readFileSync("lib/fatura-mes-resumo.ts", "utf8");
  assert.match(consulta, /treinamentoElegivelParaFatura/);
  assert.match(mes, /treinamentoElegivelParaFatura/);
  assert.match(mes, /treinamentoContaNoResumoDaFatura/);
});

run("NR06 removida some da listagem, da contagem e do total com Todas", () => {
  const francisco = {
    vigente: false,
    situacao: "cancelado" as const,
    valorCentavos: 20000,
  };
  const pendente = { vigente: true, situacao: "pendente" as const, valorCentavos: 20000 };
  const registros = [
    francisco,
    pendente,
    { vigente: true, situacao: "cancelado" as const, valorCentavos: 15000 },
    { vigente: false, situacao: "a_revisar" as const, valorCentavos: 20000 },
    { vigente: true, situacao: "sem_cobranca" as const, valorCentavos: null },
  ];
  const visiveis = registros.filter((item) => treinamentoVisivelNaListagem(item));
  assert.equal(visiveis.length, 2);
  assert.equal(visiveis.some((item) => item.situacao === "cancelado"), false);
  assert.equal(resumirValoresListagem(visiveis).valorCentavos, 20000);
  assert.equal(
    treinamentoElegivelParaFatura(
      {
        situacao: "cancelado",
        vigente: false,
        faturaAtivaId: null,
        valorCentavos: 20000,
        dataRealizacao: "2026-12-11",
      },
      { inicio: "2026-12-01", fim: "2026-12-31" }
    ),
    false
  );
  const pagina = readFileSync("components/treinamentos/TreinamentosPage.tsx", "utf8");
  assert.doesNotMatch(pagina, /id: "cancelado"/);
  assert.match(readFileSync("services/treinamentos.server.ts", "utf8"), /treinamentoVisivelNaListagem/);
});

console.log("test-treinamento-financeiro: ok");
