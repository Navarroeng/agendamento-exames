/** Contatos do Resumo e do contrato: cadastro atual, sem fallback antigo. */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  aplicarContatosClienteNoOrcamento,
  contatosDoCadastroCliente,
  contatosExibidosNoOrcamento,
  orcamentoComContatosParaExibicao,
  orcamentoComContatosParaGeracao,
} from "../lib/contato-cliente-orcamento";
import { buildContratoNavarroDocumento } from "../lib/contrato-modelo";
import type { OrcamentoAprovacaoRecord } from "../lib/orcamento-aprovacao";
import type { OrcamentoComItens } from "../lib/orcamento-types";

const antigo = {
  email: "clinicameta.sp@gmail.com",
  telefone: "11940014090",
};

assert.deepEqual(
  contatosDoCadastroCliente({
    email: "vendas@metametais.ind.br",
    telefone: "11932779103",
  }),
  {
    email: "vendas@metametais.ind.br",
    telefone: "11932779103",
  }
);
assert.deepEqual(
  contatosDoCadastroCliente({ email: "  ", telefone: null }),
  { email: null, telefone: null }
);

const atualizado = aplicarContatosClienteNoOrcamento(antigo, {
  email: "vendas@metametais.ind.br",
  telefone: "11932779103",
});
assert.equal(atualizado.email, "vendas@metametais.ind.br");
assert.equal(atualizado.telefone, "11932779103");

const vazioIntencional = aplicarContatosClienteNoOrcamento(antigo, {
  email: null,
  telefone: null,
});
assert.equal(vazioIntencional.email, null);
assert.equal(vazioIntencional.telefone, null);

assert.deepEqual(
  contatosExibidosNoOrcamento({
    clienteId: "cli-1",
    estado: {
      status: "pronto",
      clienteId: "cli-1",
      contatos: {
        email: "vendas@metametais.ind.br",
        telefone: "11932779103",
      },
    },
    orcamentoEmail: antigo.email,
    orcamentoTelefone: antigo.telefone,
  }),
  {
    email: "vendas@metametais.ind.br",
    telefone: "11932779103",
  }
);

assert.deepEqual(
  contatosExibidosNoOrcamento({
    clienteId: "cli-1",
    estado: { status: "carregando", clienteId: "cli-1" },
    orcamentoEmail: antigo.email,
    orcamentoTelefone: antigo.telefone,
  }),
  { email: null, telefone: null },
  "enquanto carrega, não reaparece o contato antigo do orçamento"
);

assert.deepEqual(
  contatosExibidosNoOrcamento({
    clienteId: "cli-1",
    estado: { status: "indisponivel", clienteId: "cli-1" },
    orcamentoEmail: antigo.email,
    orcamentoTelefone: antigo.telefone,
  }),
  { email: null, telefone: null },
  "falha na leitura também não reaproveita o contato antigo"
);

assert.deepEqual(
  contatosExibidosNoOrcamento({
    clienteId: null,
    estado: { status: "sem-vinculo" },
    orcamentoEmail: antigo.email,
    orcamentoTelefone: antigo.telefone,
  }),
  {
    email: antigo.email,
    telefone: antigo.telefone,
  },
  "sem cliente vinculado, permanece o contato do orçamento"
);

const exibicao = orcamentoComContatosParaExibicao(
  { ...antigo, cliente_nome: "META METAIS" },
  "cli-1",
  {
    status: "pronto",
    clienteId: "cli-1",
    contatos: { email: "novo@empresa.com", telefone: "11999990000" },
  }
);
assert.equal(exibicao.email, "novo@empresa.com");
assert.equal(exibicao.telefone, "11999990000");
assert.equal(exibicao.cliente_nome, "META METAIS");

const geracao = orcamentoComContatosParaGeracao(
  antigo,
  "cli-1",
  contatosDoCadastroCliente({
    email: "vendas@metametais.ind.br",
    telefone: "11932779103",
  })
);
assert.equal(geracao.email, "vendas@metametais.ind.br");
assert.equal(geracao.telefone, "11932779103");

const geracaoSemCadastro = orcamentoComContatosParaGeracao(antigo, "cli-1", null);
assert.equal(geracaoSemCadastro.email, null);
assert.equal(geracaoSemCadastro.telefone, null);

const geracaoSemVinculo = orcamentoComContatosParaGeracao(antigo, null, null);
assert.equal(geracaoSemVinculo.email, antigo.email);
assert.equal(geracaoSemVinculo.telefone, antigo.telefone);

const modal = readFileSync(
  join(process.cwd(), "components/orcamentos/OrcamentoAprovarModal.tsx"),
  "utf8"
);
assert.match(modal, /useContatosClienteOrcamento/);
assert.match(modal, /orcamentoComContatosParaExibicao/);
assert.match(modal, /registrarCadastroSalvo/);
assert.match(modal, /clienteIdVinculado=\{clienteIdVinculado/);

const painel = readFileSync(
  join(process.cwd(), "components/orcamentos/OrcamentoContratoGerarPanel.tsx"),
  "utf8"
);
assert.match(painel, /orcamentoParaGeracaoPdf/);
assert.match(painel, /buscarClientePorId/);
assert.match(painel, /orcamentoComContatosParaGeracao/);
assert.match(painel, /clienteIdVinculado/);

const view = readFileSync(
  join(process.cwd(), "components/orcamentos/OrcamentoViewModal.tsx"),
  "utf8"
);
assert.match(view, /useContatosClienteOrcamento/);
assert.match(view, /orcamentoComContatosParaExibicao/);

const orcamentoPdf = {
  id: "o1",
  numero: "ORC-2026-0115",
  data_proposta: "2026-12-01",
  cliente_id: "cli-1",
  cliente_nome: "META METAIS",
  cliente_cnpj: "34505612000158",
  cliente_endereco: "Rua A",
  cliente_setor: null,
  contato: null,
  email: "clinicameta.sp@gmail.com",
  telefone: "11940014090",
  responsavel: "Agatha",
  origem_cliente: null,
  modalidade: "mensalidade",
  valor_total: 350,
  subtotal: 350,
  desconto_percentual: 0,
  valor_avista: null,
  quantidade_parcelas: null,
  forma_pagamento: null,
  observacoes: null,
  status: "aprovado",
  created_at: "",
  updated_at: "",
  orcamento_itens: [
    {
      id: "i1",
      orcamento_id: "o1",
      servico_id: "s1",
      servico_nome: "Gestão Completa SST - Mensal",
      quantidade: 10,
      valor_unitario: 350,
      valor_total: 350,
      ordem: 0,
    },
  ],
} as OrcamentoComItens;
const aprovacaoPdf = {
  id: "ap1",
  orcamento_id: "o1",
  quantidade_colaboradores: 10,
  valor_final: 350,
  condicao_pagamento: "12 mensalidades",
  quantidade_parcelas: null,
  valor_parcela: null,
  desconto_percentual: 0,
  valor_avista: null,
  observacoes: null,
  aprovado_por: "A",
  aprovado_em: "2026-12-01T12:00:00.000Z",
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
  mensalidade_dia_vencimento: 10,
  mensalidade_renovacao_automatica: true,
  condicoes_revisao: 1,
} as OrcamentoAprovacaoRecord;
const docAtual = buildContratoNavarroDocumento({
  orcamento: orcamentoComContatosParaGeracao(
    orcamentoPdf,
    "cli-1",
    contatosDoCadastroCliente({
      email: "vendas@metametais.ind.br",
      telefone: "11932779103",
    })
  ),
  aprovacao: aprovacaoPdf,
  dataContrato: "2026-12-08",
  diaVencimentoMensalidade: 10,
});
assert.match(docAtual.texto, /vendas@metametais\.ind\.br/);
assert.match(docAtual.texto, /11932779103/);
assert.doesNotMatch(docAtual.texto, /clinicameta\.sp@gmail\.com/);
assert.doesNotMatch(docAtual.texto, /11940014090/);

console.log("test-contato-cliente-orcamento: OK");
