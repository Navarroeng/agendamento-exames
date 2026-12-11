import assert from "node:assert/strict";
import {
  anexarNascimentoCadastro,
  aplicarNascimentoNasLinhas,
  dataNascimentoIso,
  mensagemDataNascimento,
  resolverVinculoNascimento,
} from "../lib/agendamento-nascimento";

const CPF_A = "52998224725";
const CPF_B = "39053344705";

assert.equal(
  mensagemDataNascimento("", { obrigatoria: true }),
  "Informe a data de nascimento."
);
assert.equal(mensagemDataNascimento("", { obrigatoria: false }), null);
assert.equal(
  mensagemDataNascimento("31/02/1990"),
  "Informe uma data de nascimento válida no formato DD/MM/AAAA."
);
assert.equal(
  mensagemDataNascimento("01/01/2090"),
  "A data de nascimento não pode ser futura."
);
assert.equal(mensagemDataNascimento("02/03/1991"), null);
assert.deepEqual(dataNascimentoIso("02/03/1991"), {
  iso: "1991-03-02",
  erro: null,
});
assert.equal(dataNascimentoIso("1991-03-02").iso, "1991-03-02");

const linhas = [
  { id: CPF_A, cpfDigits: CPF_A, cadastroId: "cad-a" },
  { id: CPF_B, cpfDigits: CPF_B, cadastroId: "cad-b" },
];

assert.equal(
  resolverVinculoNascimento({ cpf: "529.982.247-25", linhas })?.vinculo,
  CPF_A
);
assert.equal(
  resolverVinculoNascimento({ cpf: CPF_B, linhas })?.cadastroId,
  "cad-b"
);
assert.equal(
  resolverVinculoNascimento({
    agendamentoId: "ag-1",
    linhas: [],
  })?.vinculo,
  "semcpf:ag:ag-1"
);
assert.equal(
  resolverVinculoNascimento({ linhas: [{ id: "x" }] }),
  null
);

const fichas = [
  { cpfVinculo: CPF_A, dataNascimento: "1980-01-15" },
  { cpfVinculo: CPF_B, cpfCadastro: CPF_B, dataNascimento: "1985-05-20" },
];
const anexadas = anexarNascimentoCadastro(
  [
    { id: CPF_A, cpfDigits: CPF_A, dataNascimento: null },
    { id: CPF_B, cpfDigits: CPF_B, dataNascimento: null },
    { id: "outra", cpfDigits: "11144477735", dataNascimento: null },
  ],
  fichas
);
assert.equal(anexadas[0]?.dataNascimento, "1980-01-15");
assert.equal(anexadas[1]?.dataNascimento, "1985-05-20");
assert.equal(anexadas[2]?.dataNascimento, null);

const aplicado = aplicarNascimentoNasLinhas(anexadas, {
  cpf: CPF_A,
  dataNascimento: "04/04/1981",
});
assert.equal(aplicado.atualizou, true);
assert.equal(aplicado.linhas[0]?.dataNascimento, "1981-04-04");
assert.equal(aplicado.linhas[1]?.dataNascimento, "1985-05-20");
assert.equal(aplicado.linhas[2]?.dataNascimento, null);

const outraEmpresa = aplicarNascimentoNasLinhas(
  [{ id: CPF_B, cpfDigits: CPF_B, dataNascimento: "1985-05-20" }],
  { cpf: CPF_A, dataNascimento: "04/04/1981" }
);
assert.equal(outraEmpresa.atualizou, false);
assert.equal(outraEmpresa.linhas[0]?.dataNascimento, "1985-05-20");

console.log("test-agendamento-nascimento: ok");
