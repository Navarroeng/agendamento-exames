/** Renovação da Gestão SST mensal pela variação do quadro. */

import assert from "node:assert/strict";
import fs from "node:fs";
import { jsPDF } from "jspdf";
import { drawContratoPdfDocument } from "../lib/contrato-pdf";
import {
  buildContratoNavarroDocumento,
} from "../lib/contrato-modelo";
import { valorMensalidadeRenovacaoGestaoSst } from "../lib/contrato-navarro";
import {
  MARCADOR_PDF_RENOVACAO_QUADRO,
  nomeArquivoComRenovacaoQuadro,
} from "../lib/contrato-modelo-rotulo";
import { pdfContratoEstaDesatualizado } from "../lib/contrato-documento-revisao";
import {
  EVENTO_FECHAMENTO_CONTRATACAO,
  PARAGRAFOS_CALCULO_RENOVACAO_QUADRO,
  VERSAO_MODELO_AUSENTE_MSG,
  contarColaboradoresAtivosNaData,
  mesclarVersaoModeloGravada,
  resolverRenovacaoQuadro,
  usaRenovacaoPorQuadro,
  valorMensalidadeRenovacaoPorQuadro,
  versaoModeloContratoExigida,
  type RegistroRenovacaoQuadro,
} from "../lib/renovacao-gestao-sst";
import type { OrcamentoAprovacaoRecord } from "../lib/orcamento-aprovacao";
import type { OrcamentoComItens } from "../lib/orcamento-types";
import {
  GESTAO_SST_MENSAL_NOME,
  ORCAMENTO_MODALIDADE_MENSALIDADE,
} from "../lib/orcamento-modalidade";

const CPF_A = "52998224725";
const CPF_B = "39053344705";
const CPF_C = "11144477735";

function run(name: string, fn: () => void) {
  try {
    fn();
    console.log(`OK  ${name}`);
  } catch (err) {
    console.error(`FAIL  ${name}`);
    throw err;
  }
}

function trechoClausula(texto: string, numero: string): string {
  const marcador = `CLÁUSULA ${numero} —`;
  const inicio = texto.indexOf(marcador);
  assert.ok(inicio >= 0, `cláusula ${numero}`);
  const depois = texto.slice(inicio + marcador.length);
  const proxima = depois.search(/\nCLÁUSULA \d+ —/);
  return proxima >= 0
    ? texto.slice(inicio, inicio + marcador.length + proxima)
    : texto.slice(inicio);
}

function orcamento(
  over: Partial<OrcamentoComItens> = {}
): OrcamentoComItens {
  return {
    id: "o-aprendiz",
    numero: "ORC-2026-0333",
    data_proposta: "2026-08-01",
    cliente_id: "c-aprendiz",
    cliente_nome: "APRENDIZ DO FUTURO",
    cliente_cnpj: "12345678000199",
    cliente_endereco: "Rua das Flores, 100, São Paulo/SP",
    cliente_setor: "Educação",
    contato: "Maria",
    email: "contato@aprendiz.example",
    telefone: "(11) 99999-0000",
    responsavel: "AGATHA",
    origem_cliente: "indicacao",
    observacoes: null,
    motivo_cancelamento: null,
    observacao_cancelamento: null,
    cancelado_em: null,
    cancelado_por: null,
    desconto_percentual: 0,
    forma_pagamento: null,
    quantidade_parcelas: null,
    validade_proposta: null,
    subtotal: 450,
    status: "aprovado",
    assinatura_status: "nao_aplicavel",
    assinatura_token: null,
    aceite_em: null,
    aceite_ip: null,
    aceite_usuario_nome: null,
    link_aceite_expira_em: null,
    created_at: "",
    updated_at: "",
    modalidade: ORCAMENTO_MODALIDADE_MENSALIDADE,
    valor_total: 450,
    orcamento_itens: [
      {
        id: "i1",
        orcamento_id: "o-aprendiz",
        servico_id: "s1",
        servico_nome: GESTAO_SST_MENSAL_NOME,
        quantidade: 10,
        valor_unitario: 450,
        valor_total: 450,
        ordem: 0,
      },
    ],
    ...over,
  };
}

function aprovacao(
  over: Partial<OrcamentoAprovacaoRecord> = {}
): OrcamentoAprovacaoRecord {
  return {
    id: "ap-aprendiz",
    orcamento_id: "o-aprendiz",
    quantidade_colaboradores: 33,
    valor_final: 375,
    condicao_pagamento: "12 mensalidades",
    quantidade_parcelas: 12,
    valor_parcela: 375,
    desconto_percentual: 0,
    valor_avista: null,
    observacoes: null,
    aprovado_por: "Ágatha",
    aprovado_em: "2026-09-01T12:00:00.000Z",
    contrato_enviado: false,
    contrato_enviado_em: null,
    contrato_assinado: false,
    contrato_assinado_em: null,
    observacao_contrato: null,
    boleto_vencimento: null,
    boleto_pago: false,
    boleto_pago_em: null,
    comprovante_path: null,
    comprovante_nome: null,
    comprovante_tipo: null,
    comprovante_tamanho: null,
    observacao_pagamento: null,
    created_at: "",
    updated_at: "",
    mensalidade_pagamento: "mensal",
    mensalidade_valor_mensal: 375,
    mensalidade_meses: 12,
    mensalidade_renovacao_automatica: true,
    contrato_modelo_versao: 3,
    ...over,
  };
}

function documento(
  over: Partial<OrcamentoAprovacaoRecord> = {}
) {
  return buildContratoNavarroDocumento({
    orcamento: orcamento(),
    aprovacao: aprovacao(over),
    dataContrato: "2026-09-01",
    vigenciaInicio: "2026-09-01",
    vigenciaFim: "2027-09-01",
    diaVencimentoMensalidade: 10,
  });
}

const INICIOS = ["2026-09-01", "2027-09-01", "2028-09-01"];

run("modelo 1 e 2 não mudam de regra pela data", () => {
  assert.equal(EVENTO_FECHAMENTO_CONTRATACAO, "orcamento_aprovado");
  assert.equal(usaRenovacaoPorQuadro(1), false);
  assert.equal(usaRenovacaoPorQuadro(2), false);
  assert.equal(usaRenovacaoPorQuadro(null), false);
  assert.equal(usaRenovacaoPorQuadro(3), true);
  assert.equal(valorMensalidadeRenovacaoGestaoSst(34), 460);
  assert.equal(valorMensalidadeRenovacaoGestaoSst(1), 130);
});

run("Aprendiz do Futuro: 375 para 33 renova por 10 reais por colaborador", () => {
  assert.equal(
    valorMensalidadeRenovacaoPorQuadro({
      mensalidadeReferencia: 375,
      colaboradoresReferencia: 33,
      colaboradoresAtivos: 32,
    }),
    365
  );
  assert.equal(
    valorMensalidadeRenovacaoPorQuadro({
      mensalidadeReferencia: 375,
      colaboradoresReferencia: 33,
      colaboradoresAtivos: 33,
    }),
    375
  );
  assert.equal(
    valorMensalidadeRenovacaoPorQuadro({
      mensalidadeReferencia: 375,
      colaboradoresReferencia: 33,
      colaboradoresAtivos: 34,
    }),
    385
  );
});

run("duas renovações sucessivas voltam ao valor quando o quadro volta", () => {
  const primeira = resolverRenovacaoQuadro({
    vigenciaInicio: "2027-09-01",
    iniciosConhecidos: INICIOS,
    mensalidadeContratada: 375,
    colaboradoresContratados: 33,
    registros: [],
    colaboradoresAtivos: 34,
  });
  assert.ok(primeira?.gravar);
  assert.equal(primeira?.valorMensal, 385);
  assert.equal(primeira?.gravar?.colaboradores, 34);
  assert.equal(primeira?.gravar?.colaboradoresReferencia, 33);
  assert.equal(primeira?.gravar?.mensalidadeReferencia, 375);

  const registro: RegistroRenovacaoQuadro = {
    vigenciaInicio: "2027-09-01",
    valorMensal: primeira!.valorMensal,
    colaboradores: primeira!.gravar!.colaboradores,
  };
  const segunda = resolverRenovacaoQuadro({
    vigenciaInicio: "2028-09-01",
    iniciosConhecidos: INICIOS,
    mensalidadeContratada: 375,
    colaboradoresContratados: 33,
    registros: [registro],
    colaboradoresAtivos: 33,
  });
  assert.equal(segunda?.valorMensal, 375);
  assert.equal(segunda?.gravar?.colaboradoresReferencia, 34);
  assert.equal(segunda?.gravar?.mensalidadeReferencia, 385);
});

run("reexecução da mesma vigência não aplica o ajuste de novo", () => {
  const registro: RegistroRenovacaoQuadro = {
    vigenciaInicio: "2027-09-01",
    valorMensal: 385,
    colaboradores: 34,
  };
  const deNovo = resolverRenovacaoQuadro({
    vigenciaInicio: "2027-09-01",
    iniciosConhecidos: INICIOS,
    mensalidadeContratada: 375,
    colaboradoresContratados: 33,
    registros: [registro],
    colaboradoresAtivos: 40,
  });
  assert.equal(deNovo?.valorMensal, 385);
  assert.equal(deNovo?.gravar, null);
});

run("renovação seguinte espera a apuração da vigência anterior", () => {
  assert.equal(
    resolverRenovacaoQuadro({
      vigenciaInicio: "2028-09-01",
      iniciosConhecidos: INICIOS,
      mensalidadeContratada: 375,
      colaboradoresContratados: 33,
      registros: [],
      colaboradoresAtivos: 33,
    }),
    null
  );
});

run("vigência inicial não é recalculada", () => {
  assert.equal(
    resolverRenovacaoQuadro({
      vigenciaInicio: "2026-09-01",
      iniciosConhecidos: INICIOS,
      mensalidadeContratada: 375,
      colaboradoresContratados: 33,
      registros: [],
      colaboradoresAtivos: 40,
    }),
    null
  );
});

run("quadro na data usa admissão e desligamento, não evento posterior", () => {
  const movimentos = [CPF_A, CPF_B, CPF_C].map((cpf, indice) => ({
    id: `cad-${indice}`,
    tipo: "cadastro",
    cpf_digits: cpf,
    colaborador_nome: `PESSOA ${indice + 1}`,
    cargo_nome: "ANALISTA",
    data_evento: "2026-01-10",
  }));
  const fontes = {
    vagas: [],
    agendamentos: [
      {
        id: "ex-futuro",
        colaborador: "PESSOA FUTURA",
        colaborador_cpf: "15350946056",
        cargo_nome: "AUXILIAR",
        aso: "Admissional",
        status: "agendado",
        data_agendamento: "2027-10-01",
      },
    ],
    movimentacoes: [
      ...movimentos,
      {
        id: "sai-antes",
        tipo: "desligamento_admin",
        cpf_digits: CPF_C,
        colaborador_nome: "PESSOA 3",
        data_evento: "2027-08-01",
      },
      {
        id: "sai-depois",
        tipo: "desligamento_admin",
        cpf_digits: CPF_B,
        colaborador_nome: "PESSOA 2",
        data_evento: "2027-10-15",
      },
    ],
  };
  assert.equal(contarColaboradoresAtivosNaData(fontes, "2027-09-01"), 2);
  assert.equal(
    contarColaboradoresAtivosNaData(
      {
        ...fontes,
        movimentacoes: movimentos,
      },
      "2027-09-01"
    ),
    3
  );
});

run("cláusula 7 nova substitui só o cálculo e preserva o restante", () => {
  const doc = documento();
  const clausula7 = trechoClausula(doc.texto, "7");
  for (const paragrafo of PARAGRAFOS_CALCULO_RENOVACAO_QUADRO) {
    assert.ok(clausula7.includes(paragrafo), paragrafo.slice(0, 40));
  }
  const ordem = [
    "automaticamente renovado",
    "Na primeira renovação, serão utilizados como referência",
    "No início de cada nova vigência, será apurado",
    "O valor apurado será aplicado a partir do início da nova vigência",
    "desistência imotivada",
    "No pagamento mensal, permanecem devidas as mensalidades",
    "legislação aplicável",
    "mediante comunicação escrita",
    "inadimplência superior a 10 (dez) dias",
  ];
  let cursor = -1;
  for (const trecho of ordem) {
    const indice = clausula7.indexOf(trecho);
    assert.ok(indice > cursor, trecho);
    cursor = indice;
  }
  assert.doesNotMatch(clausula7, /Para zero ou um colaborador/);
  assert.doesNotMatch(clausula7, /R\$ 130,00/);
  assert.doesNotMatch(clausula7, /R\$ 10,00 por colaborador/);
  assert.doesNotMatch(doc.texto, /boleto bancário/);
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  drawContratoPdfDocument(pdf, doc, null);
  assert.ok(pdf.getNumberOfPages() >= 2);
});

run("cláusula 4 usa o valor negociado e a quantidade contratada, com desconto", () => {
  const mensal = documento();
  const clausula4 = trechoClausula(mensal.texto, "4");
  assert.match(clausula4, /R\$ 375,00 \(trezentos e setenta e cinco reais\)/);
  assert.match(clausula4, /33 \(trinta e três\) colaboradores/);
  assert.doesNotMatch(clausula4, /R\$ 450,00/);
  assert.doesNotMatch(clausula4, /10 \(dez\) colaboradores/);

  const comDesconto = documento({
    mensalidade_pagamento: "avista",
    valor_final: 4000,
    valor_avista: 4000,
    mensalidade_valor_mensal: 375,
    mensalidade_valor_bruto: 4500,
    mensalidade_desconto_valor: 500,
    quantidade_colaboradores: 33,
  });
  const clausulaDesconto = trechoClausula(comDesconto.texto, "4");
  assert.match(
    clausulaDesconto,
    /valor mensal de referência é de R\$ 375,00 \(trezentos e setenta e cinco reais\)/
  );
  assert.match(clausulaDesconto, /33 \(trinta e três\) colaboradores/);
  assert.match(clausulaDesconto, /desconto de R\$ 500,00/);
  assert.doesNotMatch(
    clausulaDesconto,
    /valor mensal de referência é de R\$ 4\.000,00/
  );
  assert.doesNotMatch(clausulaDesconto, /R\$ 450,00/);
});

run("contrato antigo da TODAH mantém fórmula e texto", () => {
  const antigo = documento({
    contrato_modelo_versao: 2,
    quantidade_colaboradores: 34,
    valor_final: 200,
    mensalidade_valor_mensal: 200,
  });
  const clausula7 = trechoClausula(antigo.texto, "7");
  assert.match(clausula7, /R\$ 130,00/);
  assert.match(clausula7, /Para zero ou um colaborador/);
  assert.match(clausula7, /R\$ 10,00 por colaborador/);
  assert.doesNotMatch(
    clausula7,
    /Na primeira renovação, serão utilizados como referência/
  );
  assert.equal(valorMensalidadeRenovacaoGestaoSst(34), 460);
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  drawContratoPdfDocument(pdf, antigo, null);
  const bruto = Buffer.from(pdf.output("arraybuffer")).toString("latin1");
  assert.ok(bruto.includes("130,00") || bruto.includes("130.00"));
  assert.equal(pdf.getNumberOfPages() >= 2, true);
});

run("versão 3 sem renovação automática também usa o cálculo por quadro", () => {
  const sem = documento({
    mensalidade_renovacao_automatica: false,
    mensalidade_pagamento: "avista",
    valor_final: 4000,
    valor_avista: 4000,
    mensalidade_valor_mensal: 375,
    mensalidade_valor_bruto: 4500,
    mensalidade_desconto_valor: 500,
  });
  const clausula4 = trechoClausula(sem.texto, "4");
  const clausula7 = trechoClausula(sem.texto, "7");
  assert.match(clausula4, /R\$ 375,00 \(trezentos e setenta e cinco reais\)/);
  assert.match(clausula4, /33 \(trinta e três\) colaboradores/);
  assert.match(clausula7, /sem renovação automática/);
  assert.doesNotMatch(clausula7, /automaticamente renovado/);
  for (const paragrafo of PARAGRAFOS_CALCULO_RENOVACAO_QUADRO) {
    assert.ok(clausula7.includes(paragrafo), paragrafo.slice(0, 48));
  }
  assert.doesNotMatch(clausula7, /informados pela CONTRATANTE/);
  assert.doesNotMatch(clausula7, /R\$ 130,00/);
  assert.doesNotMatch(clausula7, /Para zero ou um colaborador/);
});

run("migration carimba o modelo 3 só no insert da aprovação", () => {
  const sql = fs.readFileSync(
    "supabase/migrations/188_renovacao_gestao_sst_quadro.sql",
    "utf8"
  );
  assert.match(sql, /new\.contrato_modelo_versao := 3/);
  assert.match(sql, /before insert on public\.orcamento_aprovacoes/i);
  assert.match(sql, /orcamento_aprovado/);
  assert.doesNotMatch(sql, /proposta_modelo_versao/);
  assert.doesNotMatch(
    sql,
    /before update on public\.orcamento_aprovacoes/i
  );
  assert.doesNotMatch(
    sql,
    /update\s+public\.orcamento_aprovacoes[\s\S]{0,200}contrato_modelo_versao\s*=\s*3/i
  );
  assert.match(
    sql,
    /before update on public\.mensalidade_renovacao_vigencias/i
  );
  assert.match(sql, /mensalidade_renovacao_vigencias_unica/);
  assert.match(sql, /A vigência renovada já foi apurada/);
});

function pdfLatin1(doc: ReturnType<typeof documento>): string {
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  drawContratoPdfDocument(pdf, doc, null);
  return Buffer.from(pdf.output("arraybuffer")).toString("latin1");
}

run("PDF fictício da versão 3 traz a cláusula 4 negociada e a cláusula 7 nova", () => {
  const doc = documento({
    contrato_modelo_versao: "3" as unknown as number,
  });
  const clausula4 = trechoClausula(doc.texto, "4");
  const clausula7 = trechoClausula(doc.texto, "7");
  assert.equal(doc.contratoModeloVersao, 3);
  assert.match(clausula4, /R\$ 375,00 \(trezentos e setenta e cinco reais\)/);
  assert.match(clausula4, /33 \(trinta e três\) colaboradores/);
  assert.match(clausula7, /acréscimo ou redução de R\$ 10,00|acrescida de R\$ 10,00/);
  assert.match(clausula7, /R\$ 10,00 \(dez reais\) por colaborador/);
  assert.match(
    clausula7,
    /admissões e nos desligamentos\./
  );
  assert.doesNotMatch(clausula7, /informados pela CONTRATANTE/);
  assert.doesNotMatch(clausula7, /R\$ 130,00/);
  const bruto = pdfLatin1(doc);
  assert.ok(bruto.includes("375,00"), "PDF sem 375,00");
  assert.ok(bruto.includes("10,00"), "PDF sem 10,00");
  assert.ok(
    bruto.includes("primeira renova") || bruto.includes("Na primeira"),
    "PDF sem o trecho da primeira renovação"
  );
  assert.equal(bruto.includes("informados pela CONTRATANTE"), false);
  assert.equal(
    nomeArquivoComRenovacaoQuadro(
      "Contrato APRENDIZ modelo-gestao-sst-2.pdf",
      doc.contratoModeloVersao
    ).includes(MARCADOR_PDF_RENOVACAO_QUADRO),
    true
  );
});

run("a versão gravada vence a cópia da tela, e ausência não vira modelo 1", () => {
  const memoria = aprovacao({ contrato_modelo_versao: 1 });
  const mesclada = mesclarVersaoModeloGravada(memoria, {
    contrato_modelo_versao: "3",
  });
  assert.equal(mesclada.contrato_modelo_versao, 3);
  const doc = buildContratoNavarroDocumento({
    orcamento: orcamento(),
    aprovacao: mesclada,
    dataContrato: "2026-09-01",
    diaVencimentoMensalidade: 10,
  });
  const clausula7 = trechoClausula(doc.texto, "7");
  assert.match(clausula7, /Na primeira renovação, serão utilizados como referência/);
  assert.doesNotMatch(clausula7, /informados pela CONTRATANTE/);
  assert.equal(versaoModeloContratoExigida(3), 3);
  assert.equal(versaoModeloContratoExigida(" 2 "), 2);
  assert.throws(
    () => versaoModeloContratoExigida(null),
    new RegExp(VERSAO_MODELO_AUSENTE_MSG.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  );
  assert.throws(() => mesclarVersaoModeloGravada(memoria, {}), /não foi lida/);
});

run("PDF assinado permanece; arquivo sem a marca da versão 3 fica desatualizado", () => {
  const antigo = {
    condicoes_revisao: 1,
    arquivo_nome: "contrato modelo-gestao-sst-2.pdf",
    storage_path: "aprovacoes/ap/contrato.pdf",
  };
  assert.equal(
    pdfContratoEstaDesatualizado(antigo, {
      condicoes_revisao: 1,
      contrato_modelo_versao: 3,
      contrato_assinado: true,
    }),
    false
  );
  assert.equal(
    pdfContratoEstaDesatualizado(antigo, {
      condicoes_revisao: 1,
      contrato_modelo_versao: "3",
    }),
    true
  );
  assert.equal(
    pdfContratoEstaDesatualizado(
      {
        ...antigo,
        arquivo_nome: `contrato ${MARCADOR_PDF_RENOVACAO_QUADRO}.pdf`,
      },
      { condicoes_revisao: 1, contrato_modelo_versao: 3 }
    ),
    false
  );
  assert.equal(
    pdfContratoEstaDesatualizado(
      { condicoes_revisao: 1, arquivo_nome: "contrato.pdf" },
      { condicoes_revisao: 1, contrato_modelo_versao: 2 }
    ),
    false
  );
});

run("reaprovação não reescreve a versão nem apaga o PDF histórico", () => {
  const sql = fs.readFileSync(
    "supabase/migrations/148_servico_pgr.sql",
    "utf8"
  );
  const inicio = sql.indexOf(
    "function public.aprovar_orcamento_integrar_cliente("
  );
  const corpo = sql.slice(inicio, sql.indexOf("$function$;", inicio));
  assert.ok(inicio > 0);
  assert.doesNotMatch(corpo, /contrato_modelo_versao/);
  assert.doesNotMatch(corpo, /delete from public\.orcamento_contrato_documentos/);
  assert.doesNotMatch(corpo, /sem_validade_em\s*=\s*null/);
  const reverter = fs.readFileSync(
    "supabase/migrations/146_reverter_aprovacao_contrato_nao_assinado.sql",
    "utf8"
  );
  assert.match(reverter, /sem_validade_em = now\(\)/);
  assert.doesNotMatch(
    reverter,
    /delete from public\.orcamento_contrato_documentos/
  );
  const painel = fs.readFileSync(
    "components/orcamentos/OrcamentoContratoGerarPanel.tsx",
    "utf8"
  );
  assert.match(painel, /mesclarVersaoModeloGravada/);
  assert.match(painel, /buscarAprovacaoPorOrcamentoId/);
  assert.match(painel, /nomeArquivoComRenovacaoQuadro/);
});
