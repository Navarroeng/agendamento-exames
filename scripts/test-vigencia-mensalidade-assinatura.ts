/** Vigência da assinatura e primeira mensalidade do mês seguinte. */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { montarDatasMensalidadesPlano } from "../lib/contrato-pagamento";
import {
  getContratoAtual,
  labelClienteContratoStatusExibicao,
} from "../lib/cliente-contrato-mappers";
import type { ClienteContratoConsulta } from "../lib/cliente-contrato-atual";
import {
  parcelaMantemVencimento,
  realinhamentoVigenciaUmMesAposAssinatura,
  vencimentosRealinhados,
} from "../lib/vigencia-mensalidade-assinatura";

const novembro = montarDatasMensalidadesPlano({
  inicioVigenciaIso: "2026-11-11",
  dia: 10,
  quantidade: 12,
});
assert.equal(novembro[0], "2026-12-10");
assert.equal(novembro[11], "2027-11-10");

const dezembro = montarDatasMensalidadesPlano({
  inicioVigenciaIso: "2026-12-11",
  dia: 10,
  quantidade: 12,
});
assert.equal(dezembro[0], "2027-01-10");
assert.equal(dezembro[11], "2027-12-10");

const pesados = realinhamentoVigenciaUmMesAposAssinatura({
  assinaturaIso: "2026-11-11",
  dataInicio: "2026-12-11",
  dataFim: "2027-12-11",
  temAntecessorImediato: false,
});
assert.deepEqual(pesados, {
  inicio: "2026-11-11",
  fim: "2027-11-11",
  inicioDeslocado: "2026-12-11",
  fimDeslocado: "2027-12-11",
});
assert.equal(
  vencimentosRealinhados({
    inicioCorreto: pesados!.inicio,
    dia: 10,
    vencimentoRegra: null,
    quantidade: 12,
  })?.[0],
  "2026-12-10"
);

assert.equal(
  realinhamentoVigenciaUmMesAposAssinatura({
    assinaturaIso: "2026-11-11",
    dataInicio: "2026-12-11",
    dataFim: "2027-12-11",
    temAntecessorImediato: true,
  }),
  null
);

assert.equal(
  realinhamentoVigenciaUmMesAposAssinatura({
    assinaturaIso: "2026-11-11",
    dataInicio: "2027-01-11",
    dataFim: "2028-01-11",
    temAntecessorImediato: false,
  }),
  null
);

assert.equal(
  parcelaMantemVencimento({
    pagoEmIso: "2027-01-10",
    valorRecebido: 100,
    comprovantePath: "comprovantes/1.pdf",
  }),
  true
);
assert.equal(
  parcelaMantemVencimento({
    pagoEmIso: null,
    valorRecebido: null,
    comprovantePath: null,
  }),
  false
);

function contrato(
  partial: Partial<ClienteContratoConsulta> &
    Pick<ClienteContratoConsulta, "id" | "status">
): ClienteContratoConsulta {
  return {
    cliente_id: "c1",
    data_inicio: "2027-01-11",
    data_fim: "2028-01-11",
    quantidade_colaboradores: 1,
    valor_contrato: 1200,
    condicao_pagamento: "12 mensalidades",
    tipo_contrato: "mensal",
    reajuste_percentual: null,
    observacoes: null,
    numero: "CTR-FUTURO",
    numero_orcamento: "ORC-FUTURO",
    orcamento_id: "orc-futuro",
    contrato_assinado_em: "2026-11-11",
    modalidadeOrcamento: "mensalidade",
    mensalidadePagamento: "mensal",
    boleto_pago: false,
    liberado_para_agendamento: false,
    encerrado_em: null,
    ...partial,
  };
}

const futuroLegitimo = contrato({
  id: "futuro",
  status: "assinado",
});
assert.equal(getContratoAtual([futuroLegitimo], "2026-11-30")?.id, "futuro");
assert.equal(
  labelClienteContratoStatusExibicao(futuroLegitimo, "2026-11-30"),
  "Início em 11/01/2027"
);

const sync = readFileSync(
  join(process.cwd(), "services/orcamento-aprovacao.service.ts"),
  "utf8"
);
assert.match(sync, /Preserva vigência já definida/);
assert.match(sync, /if \(!preservarDocumental && !temVigencia\)/);
assert.match(sync, /corrigirVigenciaDeslocadaDaAprovacao/);

const financeiro = readFileSync(
  join(process.cwd(), "components/orcamentos/OrcamentoAprovarModal.tsx"),
  "utf8"
);
assert.match(financeiro, /corrigirVigenciaDeslocadaDaAprovacao/);

console.log("test-vigencia-mensalidade-assinatura: OK");
