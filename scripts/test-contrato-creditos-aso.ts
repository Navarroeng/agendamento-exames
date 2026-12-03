/** Smoke: créditos ASO em aberto — progresso, zero seletivo e fatura. */

import assert from "node:assert/strict";
import { buildContratoAgendamentoContagem } from "../lib/contrato-agendamentos";
import {
  applyValoresCreditoContratoNosExames,
  applyValoresCreditoContratoNosExamesPayload,
  complementarZeradoIndevidoPeloCredito,
  creditoContaNoProgresso,
  exameEhCobertoPeloCredito,
  examesCobertosPeloCreditoContrato,
  isCreditoUtilizavel,
  MOTIVO_ASO_INCLUSO_CONTRATO,
} from "../lib/contrato-creditos-aso";
import { buildFaturaItensFromAgendamentos } from "../lib/fatura-mappers";
import {
  assertExamesValorClientePermitido,
  VALOR_CLIENTE_ZERO_BLOQUEADO_MSG,
} from "../lib/agendamento-clinico-zero-demissional";
import {
  getAgendamentoValidationMessage,
  isAgendamentoCompleto,
} from "../lib/validate-agendamento";
import { isExameFaturavel } from "../lib/fatura-elegibilidade";
import { buildImplantacaoProcesso } from "../lib/implantacao-clientes";
import { isAgendamentosEtapaConcluida } from "../lib/orcamento-etapas";
import type { OrcamentoRecord } from "../lib/orcamento-types";
import type {
  AgendamentoFormValues,
  AgendamentoWithExames,
  ExameFormItem,
} from "../lib/types";

// Caso 8 previstos, 3 agendados, 3 futuros — ainda sem confirmar ASOs
const casoAntes = buildContratoAgendamentoContagem(8, 6, 0, {
  agendados: 3,
  programadosFuturos: 3,
  emAberto: 0,
});
assert.equal(casoAntes.pendentesDefinicao, 2);
assert.equal(casoAntes.emAberto, 0);
assert.equal(casoAntes.comprometidos, 6);
assert.equal(casoAntes.percentual, 75);
assert.equal(
  casoAntes.mensagem,
  "Faltam definir 2 vagas para atingir a quantidade prevista no contrato."
);
assert.ok(casoAntes.mensagemComplemento?.includes("ASOs em aberto"));

// Confirmar 2 ASOs em aberto
const casoDepois = buildContratoAgendamentoContagem(8, 8, 0, {
  agendados: 3,
  programadosFuturos: 3,
  emAberto: 2,
});
assert.equal(casoDepois.pendentesDefinicao, 0);
assert.equal(casoDepois.emAberto, 2);
assert.equal(casoDepois.comprometidos, 8);
assert.equal(casoDepois.percentual, 100);
assert.equal(
  casoDepois.mensagem,
  "A quantidade prevista do contrato foi totalmente classificada."
);
assert.ok(casoDepois.mensagemComplemento?.includes("2 ASOs disponíveis"));

// Confirmar somente 1
const casoParcial = buildContratoAgendamentoContagem(8, 7, 0, {
  agendados: 3,
  programadosFuturos: 3,
  emAberto: 1,
});
assert.equal(casoParcial.pendentesDefinicao, 1);
assert.equal(casoParcial.emAberto, 1);
assert.equal(casoParcial.comprometidos, 7);
assert.equal(casoParcial.percentual, 88);

// Remover 1 ASO em aberto → volta para pendentes
const casoRemovido = buildContratoAgendamentoContagem(8, 7, 0, {
  agendados: 3,
  programadosFuturos: 3,
  emAberto: 1,
});
assert.equal(casoRemovido.pendentesDefinicao, 1);

// Utilizar 1 ASO em agendamento: agendados sobe, em aberto desce, comprometidos igual
const casoUsado = buildContratoAgendamentoContagem(8, 8, 0, {
  agendados: 4,
  programadosFuturos: 3,
  emAberto: 1,
});
assert.equal(casoUsado.agendados, 4);
assert.equal(casoUsado.emAberto, 1);
assert.equal(casoUsado.comprometidos, 8);
assert.equal(casoUsado.pendentesDefinicao, 0);
assert.equal(casoUsado.percentual, 100);

// --- Contagem: 1 ag + 1 futuro + 1 aberto = 3 / 100%
const c = buildContratoAgendamentoContagem(3, 3, 0, {
  agendados: 1,
  programadosFuturos: 1,
  emAberto: 1,
});
assert.equal(c.previstos, 3);
assert.equal(c.agendados, 1);
assert.equal(c.programadosFuturos, 1);
assert.equal(c.emAberto, 1);
assert.equal(c.comprometidos, 3);
assert.equal(c.percentual, 100);
assert.equal(c.concluido, true);
assert.equal(c.pendentesDefinicao, 0);

// Após uso do crédito: 2 ag + 1 futuro + 0 aberto = 3
const depois = buildContratoAgendamentoContagem(3, 3, 0, {
  agendados: 2,
  programadosFuturos: 1,
  emAberto: 0,
});
assert.equal(depois.comprometidos, 3);
assert.equal(depois.concluido, true);

assert.equal(creditoContaNoProgresso("disponivel"), true);
assert.equal(creditoContaNoProgresso("utilizado"), false);
assert.equal(creditoContaNoProgresso("removido"), false);

assert.equal(
  isCreditoUtilizavel(
    { status: "disponivel", valido_ate: "2027-07-31" },
    "2026-08-06"
  ),
  true
);
assert.equal(
  isCreditoUtilizavel(
    { status: "disponivel", valido_ate: "2026-07-31" },
    "2026-08-06"
  ),
  false
);

// Zero seletivo: somente Clínico; cargo/complementares permanecem cobráveis
const exams: ExameFormItem[] = [
  {
    id: "1",
    exame_id: "a",
    tipo_exame: "Clínico",
    valor_cliente: "100,00",
    custo_clinica: "40,00",
    lucro: "60,00",
    aviso: "",
    precoAutomatico: true,
  },
  {
    id: "2",
    exame_id: "b",
    tipo_exame: "Audiometria",
    valor_cliente: "33,00",
    custo_clinica: "21,00",
    lucro: "12,00",
    aviso: "",
    precoAutomatico: true,
  },
  {
    id: "3",
    exame_id: "c",
    tipo_exame: "Hemograma",
    valor_cliente: "80,00",
    custo_clinica: "30,00",
    lucro: "50,00",
    aviso: "",
    precoAutomatico: false,
  },
];

assert.equal(exameEhCobertoPeloCredito("Clínico"), true);
assert.equal(exameEhCobertoPeloCredito("Audiometria"), false);

const cobertos = examesCobertosPeloCreditoContrato(exams);
assert.ok(cobertos.has("clinico"));
assert.ok(!cobertos.has("audiometria"));
assert.ok(!cobertos.has("hemograma"));

const aplicados = applyValoresCreditoContratoNosExames(exams);
assert.equal(aplicados[0].valor_cliente, "0,00");
assert.equal(aplicados[0].motivo_valor_zero, MOTIVO_ASO_INCLUSO_CONTRATO);
assert.equal(aplicados[0].custo_clinica, "40,00");
assert.equal(aplicados[1].valor_cliente, "33,00");
assert.equal(aplicados[1].custo_clinica, "21,00");
assert.equal(aplicados[2].valor_cliente, "80,00");

const payload = applyValoresCreditoContratoNosExamesPayload(
  exams.map((e) => ({
    tipo_exame: e.tipo_exame,
    valor_cliente: Number(String(e.valor_cliente).replace(",", ".")),
    custo_clinica: Number(String(e.custo_clinica).replace(",", ".")),
    motivo_valor_zero: null as string | null,
    incluso_credito_contrato: false,
  }))
);
assert.equal(payload[0].valor_cliente, 0);
assert.equal(payload[0].motivo_valor_zero, MOTIVO_ASO_INCLUSO_CONTRATO);
assert.equal(payload[0].incluso_credito_contrato, true);
assert.equal(payload[0].custo_clinica, 40);
assert.equal(payload[1].valor_cliente, 33);
assert.equal(payload[1].incluso_credito_contrato, false);
assert.equal(payload[2].valor_cliente, 80);
assert.equal(payload[2].incluso_credito_contrato, false);

assert.equal(
  isExameFaturavel({
    status: "agendado",
    valor: 0,
    inclusoCreditoContrato: true,
  }),
  false
);
assert.equal(
  isExameFaturavel({
    status: "agendado",
    valor: 80,
    inclusoCreditoContrato: false,
  }),
  true
);

// Implantação conclui com 1+1+1
const orcamento = {
  id: "o1",
  numero: "ORC-2026-0015",
  status: "aprovado",
  cliente_nome: "J FERREIRA",
  responsavel: "Admin",
} as OrcamentoRecord;

const processo = buildImplantacaoProcesso({
  orcamento,
  aprovacao: {
    quantidade_colaboradores: 3,
    visita_tecnica_necessaria: false,
    visita_tecnica_salva_em: "2026-08-01",
  } as never,
  contrato: {
    id: "c1",
    numero: "CTR-2026-0015",
    quantidade_colaboradores: 3,
    status: "ativo",
  } as never,
  agendamentosRealizados: 1,
  examesProgramadosFuturos: 1,
  asosContratuaisEmAberto: 1,
});
assert.equal(processo.agendamentosRealizados, 3);
assert.equal(processo.asosContratuaisEmAberto, 1);
assert.equal(
  isAgendamentosEtapaConcluida(processo.aprovacao, {
    quantidadeContratada: 3,
    agendamentosRealizados: 3,
  }),
  true
);

const andreExames = applyValoresCreditoContratoNosExames([
  {
    id: "c",
    exame_id: "clinico",
    tipo_exame: "Clínico",
    valor_cliente: "100,00",
    custo_clinica: "32,00",
    lucro: "68,00",
    aviso: "",
    precoAutomatico: false,
    clinicoValorManual: true,
  },
  {
    id: "a",
    exame_id: "audio",
    tipo_exame: "Audiometria",
    valor_cliente: "33,00",
    custo_clinica: "21,00",
    lucro: "12,00",
    aviso: "",
    precoAutomatico: true,
  },
]);
assert.equal(andreExames[0].valor_cliente, "0,00");
assert.equal(andreExames[1].valor_cliente, "33,00");
assert.equal(
  complementarZeradoIndevidoPeloCredito({
    tipo_exame: "Audiometria",
    valor_cliente: "0,00",
    motivo_valor_zero: MOTIVO_ASO_INCLUSO_CONTRATO,
  }),
  true
);
assert.equal(
  complementarZeradoIndevidoPeloCredito(andreExames[1]),
  false
);

assert.doesNotThrow(() =>
  assertExamesValorClientePermitido("Demissional", [
    {
      tipo_exame: "Clínico",
      valor_cliente: 0,
      custo_clinica: 32,
      motivo_valor_zero: MOTIVO_ASO_INCLUSO_CONTRATO,
    },
    {
      tipo_exame: "Audiometria",
      valor_cliente: 33,
      custo_clinica: 21,
    },
  ])
);

assert.throws(
  () =>
    assertExamesValorClientePermitido("Demissional", [
      {
        tipo_exame: "Audiometria",
        valor_cliente: 0,
        custo_clinica: 21,
        motivo_valor_zero: MOTIVO_ASO_INCLUSO_CONTRATO,
      },
    ]),
  (err: unknown) =>
    err instanceof Error && err.message === VALOR_CLIENTE_ZERO_BLOQUEADO_MSG
);

const formAndre: AgendamentoFormValues = {
  data_agendamento: "24/08/2026",
  horario: "09:00",
  cliente_nome: "D MARTINEZ COMERCIO DE CORANTES LTDA",
  colaborador: "ANDRÉ FERREIRA DA SILVA",
  colaborador_cpf: "529.982.247-25",
  data_nascimento: "",
  aso: "Demissional",
  clinica_nome: "Clínica A",
  responsavel: "Maria",
  observacoes: "",
  aso_enviado_clinica: "Não",
  data_aso_enviado_clinica: "",
  aso_assinado: "Não",
  data_aso_assinado: "",
  aso_enviado_cliente: "Não",
  data_aso_enviado_cliente: "",
  numero_matricula: "",
  envio_esocial: "Não",
  data_envio_esocial: "",
  esocial_recibo: "",
};
assert.equal(
  getAgendamentoValidationMessage(formAndre, andreExames, "cargo-1"),
  null
);
assert.equal(isAgendamentoCompleto(formAndre, andreExames, "cargo-1"), true);

const andreAgendamento = {
  id: "andre",
  cliente_nome: "D MARTINEZ COMERCIO DE CORANTES LTDA",
  data_agendamento: "2026-08-24",
  status: "agendado",
  colaborador: "ANDRÉ FERREIRA DA SILVA",
  clinica_nome: "Clínica A",
  responsavel: "Maria",
  aso: "Demissional",
  agendamento_exames: [
    {
      id: "andre-c",
      agendamento_id: "andre",
      tipo_exame: "Clínico",
      valor_cliente: 0,
      custo_clinica: 32,
      incluso_credito_contrato: true,
    },
    {
      id: "andre-a",
      agendamento_id: "andre",
      tipo_exame: "Audiometria",
      valor_cliente: 33,
      custo_clinica: 21,
      incluso_credito_contrato: false,
    },
  ],
} as AgendamentoWithExames;

const faturaClienteAndre = buildFaturaItensFromAgendamentos(
  [andreAgendamento],
  "cliente"
);
assert.equal(faturaClienteAndre.length, 1);
assert.equal(faturaClienteAndre[0].exame_nome, "Audiometria");
assert.equal(faturaClienteAndre[0].valor_unitario, 33);

const custoClinicaAndre = buildFaturaItensFromAgendamentos(
  [andreAgendamento],
  "clinica"
);
assert.equal(custoClinicaAndre.length, 2);
assert.equal(
  custoClinicaAndre.reduce((sum, item) => sum + Number(item.valor_total), 0),
  53
);

console.log("test-contrato-creditos-aso: OK");
