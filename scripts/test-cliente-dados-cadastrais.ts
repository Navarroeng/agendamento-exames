import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CLIENTE_CNPJ_DUPLICADO_MSG } from "../lib/cliente-cnpj";
import {
  CLIENTE_DADO_NAO_INFORMADO,
  CLIENTE_EMAIL_INVALIDO_MSG,
  camposCadastraisParaCliente,
  completarDadosCadastraisCliente,
  exibirDadoCadastral,
  validarFormularioDadosCliente,
  type OrcamentoDadosCadastraisFonte,
} from "../lib/cliente-dados-cadastrais";

const FIRENZE = {
  nome: "ALUMINIO FIRENZE",
  cnpj: "45.693.950/0001-87",
  setor: null,
  contato: null,
  endereco: null,
  email: null,
  telefone: null,
};

function orcamento(
  partial: Partial<OrcamentoDadosCadastraisFonte> & { id: string }
): OrcamentoDadosCadastraisFonte {
  return {
    status: "aprovado",
    numero: partial.numero ?? partial.id,
    ...partial,
  };
}

const firenze = completarDadosCadastraisCliente(FIRENZE, [
  orcamento({
    id: "antigo",
    numero: "ORC-2025-0001",
    aprovado_em: "2025-01-10T12:00:00.000Z",
    cliente_setor: "METALURGIA",
    contato: "OUTRO CONTATO",
    cliente_endereco: "Rua antiga, 1",
    email: "antigo@aluminiofirenze.com.br",
    telefone: "(11) 1111-1111",
  }),
  orcamento({
    id: "orc-2026-0063",
    numero: "ORC-2026-0063",
    aprovado_em: "2026-06-03T15:00:00.000Z",
    cliente_setor: "FABRICA DE PANELAS",
    contato: "PATRÍCIA",
    cliente_endereco: "Av Henry Ford, 440 - Parque da Mooca - SP",
    email: "dpessoal@aluminiofirenze.com.br",
    telefone: "",
  }),
  orcamento({
    id: "rascunho",
    numero: "ORC-2026-0099",
    status: "em_elaboracao",
    aprovado_em: "2026-12-01T15:00:00.000Z",
    cliente_setor: "NAO USAR",
    email: "nao-usar@example.com",
  }),
]);

assert.equal(firenze.nome, "ALUMINIO FIRENZE");
assert.equal(firenze.cnpj, "45.693.950/0001-87");
assert.equal(firenze.setor, "FABRICA DE PANELAS");
assert.equal(firenze.contato, "PATRÍCIA");
assert.equal(
  firenze.endereco,
  "Av Henry Ford, 440 - Parque da Mooca - SP"
);
assert.equal(firenze.email, "dpessoal@aluminiofirenze.com.br");
assert.equal(firenze.telefone, "(11) 1111-1111");

const preservado = completarDadosCadastraisCliente(
  {
    ...FIRENZE,
    setor: "Cadastro próprio",
    email: "cadastro@empresa.com",
  },
  [
    orcamento({
      id: "novo",
      numero: "ORC-2026-0063",
      aprovado_em: "2026-06-03T15:00:00.000Z",
      cliente_setor: "FABRICA DE PANELAS",
      email: "dpessoal@aluminiofirenze.com.br",
      contato: "PATRÍCIA",
    }),
  ]
);
assert.equal(preservado.setor, "Cadastro próprio");
assert.equal(preservado.email, "cadastro@empresa.com");
assert.equal(preservado.contato, "PATRÍCIA");

assert.equal(exibirDadoCadastral("  "), CLIENTE_DADO_NAO_INFORMADO);
assert.equal(exibirDadoCadastral("PATRÍCIA"), "PATRÍCIA");

const invalido = validarFormularioDadosCliente({
  nome: " ",
  cnpj: "45.693.950/0001",
  setor: "A".repeat(31),
  email: "dpessoal",
});
assert.equal(invalido.email, CLIENTE_EMAIL_INVALIDO_MSG);
assert.ok(invalido.nome);
assert.ok(invalido.cnpj);
assert.ok(invalido.setor);
assert.deepEqual(
  validarFormularioDadosCliente({
    nome: "ALUMINIO FIRENZE",
    cnpj: "45.693.950/0001-87",
    setor: "FABRICA DE PANELAS",
    email: "dpessoal@aluminiofirenze.com.br",
  }),
  {}
);

const gravacao = camposCadastraisParaCliente({
  nome: " aluminio firenze ",
  cnpj: "45.693.950/0001-87",
  setor: "fabrica de panelas",
  contato: "patrícia",
  endereco: " Av Henry Ford, 440 ",
  email: " ",
  telefone: "(11) 9999-0000",
});
assert.equal(gravacao.nome, "ALUMINIO FIRENZE");
assert.equal(gravacao.setor, "FABRICA DE PANELAS");
assert.equal(gravacao.contato, "PATRÍCIA");
assert.equal(gravacao.endereco, "Av Henry Ford, 440");
assert.equal(gravacao.email, null);
assert.equal(gravacao.telefone, "(11) 9999-0000");
assert.equal(
  Object.prototype.hasOwnProperty.call(gravacao, "origem_cliente"),
  false
);

const modal = readFileSync("components/modals/ClienteViewModal.tsx", "utf8");
assert.match(modal, /Setor \/ atividade/);
assert.match(modal, /Nome do contato/);
assert.match(modal, /Endereço completo/);
assert.match(modal, /CLIENTE_DADO_NAO_INFORMADO/);
assert.match(
  readFileSync("lib/cliente-dados-cadastrais.ts", "utf8"),
  /Não informado/
);
assert.match(modal, /grid-cols-1 gap-4 md:grid-cols-2/);
assert.match(modal, /md:col-span-2/);
assert.match(modal, /atualizarCliente/);
assert.match(modal, /role="alert"/);
assert.doesNotMatch(modal, /Origem do cliente|Criado por|Responsável atual/);
assert.doesNotMatch(modal, /from\("orcamentos"\)/);

const servico = readFileSync(
  "services/cliente-dados-cadastrais.service.ts",
  "utf8"
);
assert.match(servico, /\.eq\("cliente_id", id\)/);
assert.match(servico, /\.eq\("status", "aprovado"\)/);
assert.match(servico, /orcamento_aprovacoes/);
assert.doesNotMatch(servico, /\.update\(|\.insert\(|\.delete\(/);

const orcamentoForm = readFileSync("hooks/useOrcamentoForm.ts", "utf8");
assert.match(orcamentoForm, /cliente_endereco: cliente\.endereco \?\? ""/);
assert.match(orcamentoForm, /cliente_setor: \(cliente\.setor \?\? ""\)\.slice\(0, 30\)/);
assert.match(orcamentoForm, /contato: cliente\.contato \?\? ""/);
assert.match(orcamentoForm, /email: cliente\.email \?\? ""/);
assert.match(orcamentoForm, /telefone: cliente\.telefone \?\? ""/);
assert.match(orcamentoForm, /cliente_endereco: orcamento\.cliente_endereco \?\? ""/);

const cnpj = readFileSync("lib/cliente-cnpj.ts", "utf8");
assert.match(cnpj, new RegExp(CLIENTE_CNPJ_DUPLICADO_MSG.replace(/[.*]/g, "\\$&")));

console.log("test-cliente-dados-cadastrais: ok");
