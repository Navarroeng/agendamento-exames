/** Smoke: etapas derivadas do fluxo Riscos (auto 7 / manual 6). */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildLaudosSstProcesso } from "../lib/laudos-sst";
import type { ImplantacaoProcesso } from "../lib/implantacao-clientes";
import type { RiscosCampanhaRecord } from "../lib/riscos-campanha";
import { RISCOS_CAMPANHA_ORIGEM } from "../lib/riscos-campanha-origem";
import {
  buildRiscosPsicossociaisProcesso,
  isProcessoElegivelRiscosPsicossociais,
  isRiscosEtapaLiberada,
  isRiscosEtapaLiberadaByFluxo,
  isRelatorioFinalGerado,
  withRiscosProgressoAtualizado,
  RISCOS_PSICOSSOCIAIS_ETAPA_LABELS,
  RISCOS_PSICOSSOCIAIS_ETAPAS,
  RISCOS_PSICOSSOCIAIS_TOTAL_ETAPAS,
  RISCOS_PSICOSSOCIAIS_TOTAL_ETAPAS_MANUAIS,
} from "../lib/riscos-psicossociais";

assert.equal(RISCOS_PSICOSSOCIAIS_ETAPAS.length, 7);
assert.equal(RISCOS_PSICOSSOCIAIS_TOTAL_ETAPAS, 7);
assert.equal(RISCOS_PSICOSSOCIAIS_TOTAL_ETAPAS_MANUAIS, 6);
assert.equal(RISCOS_PSICOSSOCIAIS_ETAPAS[0].id, "laudos_sst");
assert.equal(RISCOS_PSICOSSOCIAIS_ETAPAS[0].label, "Aguardando Laudos SST");
assert.equal(RISCOS_PSICOSSOCIAIS_ETAPAS[0].automatica, true);
assert.equal(RISCOS_PSICOSSOCIAIS_ETAPAS[1].id, "lista_presenca");
assert.equal(RISCOS_PSICOSSOCIAIS_ETAPAS[1].label, "Conferir colaboradores");
assert.equal(RISCOS_PSICOSSOCIAIS_ETAPAS[2].id, "cadastro_colaboradores");
assert.equal(RISCOS_PSICOSSOCIAIS_ETAPAS[3].id, "link_enviado");
assert.equal(RISCOS_PSICOSSOCIAIS_ETAPAS[4].id, "aguardando_respostas");
assert.equal(
  RISCOS_PSICOSSOCIAIS_ETAPA_LABELS.aguardando_respostas,
  "Aguardando respostas"
);
assert.equal(RISCOS_PSICOSSOCIAIS_ETAPAS[5].id, "relatorio_gerado");
assert.equal(RISCOS_PSICOSSOCIAIS_ETAPAS[6].id, "finalizado");

const implantacao = {
  orcamento: {
    id: "o1",
    numero: "ORC-2026-0001",
    cliente_nome: "ACME",
    cliente_cnpj: "12.345.678/0001-90",
    responsavel: "BRUNA",
    status: "aprovado",
  },
  etapaAtual: "concluido",
  dataAprovacao: "2026-06-01T12:00:00Z",
  numeroContrato: "CT-1",
  possuiPacoteCompletoSst: true,
} as ImplantacaoProcesso;

assert.equal(isProcessoElegivelRiscosPsicossociais(implantacao), true);

const laudosEmAndamento = buildLaudosSstProcesso(implantacao, {
  orcamento_id: "o1",
  etapa_atual: "epis",
  etapas_concluidas: 2,
  status: "em_andamento",
  entrada_em: "2026-08-12T15:00:00Z",
});

const riscosAguardando = buildRiscosPsicossociaisProcesso(laudosEmAndamento, {
  orcamento_id: "o1",
  etapa_atual: "lista_presenca",
  etapas_concluidas: 0,
  entrada_em: "2026-08-12T15:00:00Z",
});

assert.equal(riscosAguardando.etapaAtual, "laudos_sst");
assert.equal(
  RISCOS_PSICOSSOCIAIS_ETAPA_LABELS[riscosAguardando.etapaAtual],
  "Aguardando Laudos SST"
);
assert.equal(riscosAguardando.laudosSstConcluido, false);
assert.equal(riscosAguardando.etapasConcluidas, 0);
assert.equal(riscosAguardando.progressoLabel, "0 de 7");
assert.equal(riscosAguardando.progressoPercentual, 0);
assert.equal(riscosAguardando.dataEntrada, "2026-08-12T15:00:00Z");
assert.equal(isRiscosEtapaLiberadaByFluxo(riscosAguardando, "laudos_sst"), true);
assert.equal(isRiscosEtapaLiberadaByFluxo(riscosAguardando, "lista_presenca"), false);
assert.equal(
  isRiscosEtapaLiberadaByFluxo(riscosAguardando, "cadastro_colaboradores"),
  false
);
assert.equal(isRiscosEtapaLiberada(riscosAguardando, "laudos_sst"), true);
assert.equal(isRiscosEtapaLiberada(riscosAguardando, "lista_presenca"), false);
assert.equal(
  isRiscosEtapaLiberada(riscosAguardando, "cadastro_colaboradores"),
  false
);

const laudosConcluido = buildLaudosSstProcesso(implantacao, {
  orcamento_id: "o1",
  etapa_atual: "envio_cliente",
  etapas_concluidas: 6,
  status: "concluido",
  entrada_em: "2026-08-12T15:00:00Z",
  concluido_em: "2026-09-20T10:00:00Z",
});
assert.equal(laudosConcluido.status, "concluido");

const riscosLiberado = buildRiscosPsicossociaisProcesso(laudosConcluido, {
  orcamento_id: "o1",
  etapa_atual: "lista_presenca",
  etapas_concluidas: 0,
  entrada_em: "2026-08-12T15:00:00Z",
});

assert.equal(riscosLiberado.laudosSstConcluido, true);
assert.equal(riscosLiberado.etapaAtual, "conferir_colaboradores");
assert.equal(
  RISCOS_PSICOSSOCIAIS_ETAPA_LABELS[riscosLiberado.etapaAtual],
  "Conferir colaboradores"
);
assert.equal(riscosLiberado.etapasConcluidas, 1);
assert.equal(riscosLiberado.progressoLabel, "1 de 7");
assert.equal(riscosLiberado.progressoPercentual, 14);
// Conclusão de Laudos NÃO altera o mês/data de entrada em Riscos.
assert.equal(riscosLiberado.dataEntrada, "2026-08-12T15:00:00Z");
assert.equal(isRiscosEtapaLiberadaByFluxo(riscosLiberado, "lista_presenca"), true);
assert.equal(
  isRiscosEtapaLiberadaByFluxo(riscosLiberado, "cadastro_colaboradores"),
  false
);
assert.equal(
  isRiscosEtapaLiberada(riscosLiberado, "cadastro_colaboradores"),
  false
);

const listaTracking = {
  orcamento_id: "o1",
  etapa_atual: "cadastro_empresa" as const,
  etapas_concluidas: 2,
  entrada_em: "2026-08-12T15:00:00Z",
  lista_solicitada: true,
  lista_solicitada_em: "2026-08-10",
  lista_solicitada_email: "cliente@empresa.com.br",
  lista_recebida: true,
  lista_anexo_path: "o1/lista.pdf",
};

const riscosComLista = buildRiscosPsicossociaisProcesso(
  laudosConcluido,
  listaTracking
);
assert.equal(riscosComLista.etapaAtual, "abrir_pesquisa");
assert.equal(
  RISCOS_PSICOSSOCIAIS_ETAPA_LABELS[riscosComLista.etapaAtual],
  "Abrir pesquisa"
);
assert.equal(riscosComLista.progressoLabel, "2 de 7");
assert.equal(
  isRiscosEtapaLiberadaByFluxo(riscosComLista, "cadastro_colaboradores"),
  true
);

const campanhaPrep: RiscosCampanhaRecord = {
  id: "c1",
  orcamento_id: "o1",
  cliente_id: null,
  cnpj: "12345678000190",
  empresa_nome: "ACME",
  data_inicio: "2026-08-01",
  data_encerramento: "2026-08-31",
  quantidade_prevista: 2,
  status: "em_preparacao",
  codigo_publico: "ABC123",
  codigo_acesso_exibicao: "XXXX",
  origem: RISCOS_CAMPANHA_ORIGEM.orcamento,
  responsavel: "BRUNA",
  observacoes: null,
  criado_por: null,
  logo_url: null,
  logo_storage_path: null,
  logo_origem: null,
  logo_nome: null,
  logo_tipo: null,
  logo_tamanho: null,
};

const riscosCadastro = buildRiscosPsicossociaisProcesso(
  laudosConcluido,
  listaTracking,
  campanhaPrep,
  {
    participantes: [{ status: "pendente" }],
  }
);
assert.equal(riscosCadastro.etapaAtual, "abrir_pesquisa");
assert.equal(
  RISCOS_PSICOSSOCIAIS_ETAPA_LABELS[riscosCadastro.etapaAtual],
  "Abrir pesquisa"
);
assert.equal(riscosCadastro.progressoLabel, "3 de 7");

const campanhaAberta = { ...campanhaPrep, status: "aberta" as const };
const riscosLink = buildRiscosPsicossociaisProcesso(
  laudosConcluido,
  listaTracking,
  campanhaAberta,
  {
    participantes: [{ status: "pendente" }, { status: "iniciado" }],
  }
);
assert.equal(riscosLink.etapaAtual, "aguardando_respostas");
assert.equal(riscosLink.progressoLabel, "4 de 7");
assert.equal(
  RISCOS_PSICOSSOCIAIS_ETAPA_LABELS[riscosLink.etapaAtual],
  "Aguardando respostas"
);

const riscosQuestionario = buildRiscosPsicossociaisProcesso(
  laudosConcluido,
  listaTracking,
  campanhaAberta,
  {
    participantes: [{ status: "respondido" }, { status: "respondido" }],
  }
);
assert.equal(riscosQuestionario.etapaAtual, "gerar_relatorio");
assert.equal(
  RISCOS_PSICOSSOCIAIS_ETAPA_LABELS[riscosQuestionario.etapaAtual],
  "Gerar Relatório"
);
assert.equal(riscosQuestionario.progressoLabel, "5 de 7");
assert.equal(riscosQuestionario.progressoPercentual, 71);
assert.equal(riscosQuestionario.status, "em_andamento");
assert.notEqual(riscosQuestionario.etapaAtual, "finalizado");

const riscosFinal = buildRiscosPsicossociaisProcesso(
  laudosConcluido,
  listaTracking,
  { ...campanhaAberta, status: "encerrada" },
  {
    participantes: [{ status: "respondido" }, { status: "respondido" }],
    relatorioGerado: true,
  }
);
assert.equal(riscosFinal.etapaAtual, "relatorio_gerado");
assert.equal(riscosFinal.progressoLabel, "6 de 7");
assert.equal(riscosFinal.progressoPercentual, 86);
assert.equal(riscosFinal.status, "em_andamento");

// Encerrada sozinha NÃO finaliza o processo.
const riscosEncerradaSemRelatorio = buildRiscosPsicossociaisProcesso(
  laudosConcluido,
  listaTracking,
  { ...campanhaAberta, status: "encerrada" },
  {
    participantes: [{ status: "respondido" }, { status: "respondido" }],
    relatorioGerado: false,
  }
);
assert.equal(riscosEncerradaSemRelatorio.status, "em_andamento");
assert.equal(riscosEncerradaSemRelatorio.etapaAtual, "gerar_relatorio");
assert.equal(riscosEncerradaSemRelatorio.progressoLabel, "5 de 7");
assert.notEqual(riscosEncerradaSemRelatorio.etapaAtual, "finalizado");

const riscosSemTracking = buildRiscosPsicossociaisProcesso(
  laudosEmAndamento,
  null
);
assert.equal(riscosSemTracking.etapaAtual, "laudos_sst");
assert.equal(riscosSemTracking.dataEntrada, "2026-08-12T15:00:00Z");

// Lista recebida + campanha existente (código/link) SEM abrir ≠ Aguardando respostas.
const campanhaComCodigoPrep = {
  ...campanhaPrep,
  codigo_publico: "XYZ999",
  codigo_acesso_exibicao: "ABCD",
};
const riscosListaRecebidaSemAbrir = buildRiscosPsicossociaisProcesso(
  laudosConcluido,
  listaTracking,
  campanhaComCodigoPrep,
  { participantes: [{ status: "pendente" }, { status: "pendente" }] }
);
assert.equal(riscosListaRecebidaSemAbrir.etapaAtual, "abrir_pesquisa");
assert.equal(
  RISCOS_PSICOSSOCIAIS_ETAPA_LABELS[riscosListaRecebidaSemAbrir.etapaAtual],
  "Abrir pesquisa"
);
assert.notEqual(riscosListaRecebidaSemAbrir.etapaAtual, "aguardando_respostas");
assert.equal(riscosListaRecebidaSemAbrir.progressoLabel, "3 de 7");

// Pesquisa aberta + respostas parciais permanece em Aguardando respostas.
const riscosRespostasParciais = buildRiscosPsicossociaisProcesso(
  laudosConcluido,
  listaTracking,
  campanhaAberta,
  {
    participantes: [{ status: "respondido" }, { status: "pendente" }],
  }
);
assert.equal(riscosRespostasParciais.etapaAtual, "aguardando_respostas");
assert.equal(
  RISCOS_PSICOSSOCIAIS_ETAPA_LABELS[riscosRespostasParciais.etapaAtual],
  "Aguardando respostas"
);
assert.equal(riscosRespostasParciais.progressoLabel, "4 de 7");

assert.equal(isRelatorioFinalGerado({ existeRegistro: false }), false);
assert.equal(isRelatorioFinalGerado({ existeRegistro: true }), true);
assert.equal(isRelatorioFinalGerado({ geradoEm: "2026-08-21T12:00:00Z" }), true);
assert.equal(isRelatorioFinalGerado({ relatorioId: "rel-1" }), true);
assert.equal(isRelatorioFinalGerado({ status: "gerado" }), true);
assert.equal(isRelatorioFinalGerado({ status: "rascunho" }), false);

const riscosAposFalhaGeracao = withRiscosProgressoAtualizado(riscosQuestionario, {
  relatorioGerado: false,
});
assert.equal(riscosAposFalhaGeracao.etapaAtual, "gerar_relatorio");
assert.equal(riscosAposFalhaGeracao.progressoLabel, "5 de 7");
assert.equal(riscosAposFalhaGeracao.status, "em_andamento");

const riscosAposSucessoGeracao = withRiscosProgressoAtualizado(
  riscosQuestionario,
  { relatorioGerado: true }
);
assert.equal(riscosAposSucessoGeracao.etapaAtual, "relatorio_gerado");
assert.equal(riscosAposSucessoGeracao.progressoLabel, "6 de 7");
assert.equal(riscosAposSucessoGeracao.progressoPercentual, 86);
assert.equal(riscosAposSucessoGeracao.status, "em_andamento");

const painelCards = readFileSync(
  join(__dirname, "../components/riscos-psicossociais/RiscosPainelCards.tsx"),
  "utf8"
);
assert.match(painelCards, /dl className="grid grid-cols-2/);
assert.match(painelCards, />\s*Status\s*</);
assert.match(painelCards, />\s*Período\s*</);
assert.doesNotMatch(painelCards, /Responsável/);
assert.doesNotMatch(painelCards, /orcamento\.responsavel/);

console.log("test-riscos-psicossociais: OK");
