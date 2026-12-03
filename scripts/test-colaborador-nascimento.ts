import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as XLSX from "xlsx";
import {
  classificarDataNascimento,
  nascimentoImportadoGravavel,
  nascimentosRecuperadosPorLinha,
  resolverNascimentoColaborador,
} from "../lib/colaborador-nascimento";
import {
  CAMPO_IMPORT_NASCIMENTO,
  COLABORADOR_IMPORT_HEADERS,
  MENSAGEM_IMPORT_NASCIMENTO,
  MENSAGEM_IMPORT_NASCIMENTO_FUTURA,
  avaliarImportacaoColaboradores,
  dataNascimentoDaCelula,
  gerarModeloColaboradoresXlsx,
  lerPlanilhaColaboradores,
} from "../lib/colaborador-importacao";

const CPF_A = "39053344705";
const CPF_B = "52998224725";
const EXAME_ANTIGO = "11111111-1111-4111-8111-111111111111";
const EXAME_NOVO = "22222222-2222-4222-8222-222222222222";
const EXAME_SEM = "33333333-3333-4333-8333-333333333333";

const cadastroVence = resolverNascimentoColaborador({
  cadastroIso: "1980-01-02",
  cpf: CPF_A,
  clienteId: "cliente-a",
  exames: [
    {
      id: EXAME_NOVO,
      colaborador_cpf: "390.533.447-05",
      data_agendamento: "2026-11-01",
      data_nascimento: "1999-09-09",
    },
  ],
  participantes: [
    { cliente_id: "cliente-a", cpf: CPF_A, data_nascimento: "1977-07-07" },
    { cliente_id: "cliente-a", cpf: CPF_A, data_nascimento: "1966-06-06" },
  ],
});
assert.deepEqual(cadastroVence, { iso: "1980-01-02", conflito: false });

const doExameRecente = resolverNascimentoColaborador({
  cadastroIso: null,
  cpf: CPF_A,
  exames: [
    {
      id: EXAME_ANTIGO,
      colaborador_cpf: CPF_A,
      data_agendamento: "2020-01-10",
      data_nascimento: "1981-04-04",
    },
    {
      id: EXAME_NOVO,
      colaborador_cpf: `390.533.447-05`,
      data_agendamento: "2024-08-01",
      data_nascimento: "1982-05-06",
    },
    {
      id: EXAME_NOVO,
      colaborador_cpf: CPF_A,
      data_agendamento: "2025-01-01",
      data_nascimento: "2090-01-01",
    },
  ],
});
assert.deepEqual(doExameRecente, { iso: "1982-05-06", conflito: false });

const daCampanha = resolverNascimentoColaborador({
  cadastroIso: null,
  cpf: "390.533.447-05",
  clienteId: "cliente-a",
  exames: [],
  participantes: [
    { cliente_id: "cliente-a", cpf: CPF_A, data_nascimento: "1984-04-04" },
    { cliente_id: "cliente-b", cpf: CPF_A, data_nascimento: "1971-01-01" },
    { cliente_id: "cliente-a", cpf: CPF_B, data_nascimento: "1960-01-01" },
  ],
});
assert.deepEqual(daCampanha, { iso: "1984-04-04", conflito: false });

const campanhasDivergentes = resolverNascimentoColaborador({
  cadastroIso: "",
  cpf: CPF_A,
  clienteId: "cliente-a",
  exames: [
    {
      id: EXAME_ANTIGO,
      colaborador_cpf: CPF_A,
      data_agendamento: "2024-01-01",
      data_nascimento: "1984-04-04",
    },
  ],
  participantes: [
    { cliente_id: "cliente-a", cpf: CPF_A, data_nascimento: "1984-04-04" },
    { cliente_id: "cliente-a", cpf: "390.533.447-05", data_nascimento: "1985-05-05" },
  ],
});
assert.deepEqual(campanhasDivergentes, { iso: null, conflito: true });

const exameDivergeDaCampanha = resolverNascimentoColaborador({
  cpf: CPF_A,
  clienteId: "cliente-a",
  exames: [
    {
      id: EXAME_NOVO,
      colaborador_cpf: CPF_A,
      data_agendamento: "2025-02-02",
      data_nascimento: "1990-01-01",
    },
  ],
  participantes: [
    { cliente_id: "cliente-a", cpf: CPF_A, data_nascimento: "1984-04-04" },
  ],
});
assert.deepEqual(exameDivergeDaCampanha, { iso: null, conflito: true });

const outroClienteNaoEntra = nascimentosRecuperadosPorLinha(
  [{ id: CPF_A, cpfDigits: CPF_A, historicoAgendamentoId: null }],
  [
    {
      id: EXAME_NOVO,
      colaborador_cpf: CPF_B,
      data_agendamento: "2024-01-01",
      data_nascimento: "1970-01-01",
    },
  ]
);
assert.equal(outroClienteNaoEntra.has(CPF_A), false);

const semCpfSoOVinculado = nascimentosRecuperadosPorLinha(
  [
    {
      id: `semcpf:ag:${EXAME_SEM}`,
      cpfDigits: "",
      historicoAgendamentoId: EXAME_SEM,
    },
    {
      id: `semcpf:ag:${EXAME_ANTIGO}`,
      cpfDigits: "",
      historicoAgendamentoId: EXAME_ANTIGO,
    },
  ],
  [
    {
      id: EXAME_SEM,
      colaborador_cpf: null,
      data_agendamento: "2023-02-02",
      data_nascimento: "1991-07-07",
    },
    {
      id: EXAME_ANTIGO,
      colaborador_cpf: null,
      data_agendamento: "2024-02-02",
      data_nascimento: "1992-08-08",
    },
  ]
);
assert.equal(semCpfSoOVinculado.get(`semcpf:ag:${EXAME_SEM}`)?.iso, "1991-07-07");
assert.equal(semCpfSoOVinculado.get(`semcpf:ag:${EXAME_ANTIGO}`)?.iso, "1992-08-08");

const semVinculo = resolverNascimentoColaborador({
  cpf: "",
  agendamentoId: null,
  exames: [
    {
      id: EXAME_NOVO,
      colaborador_cpf: null,
      data_agendamento: "2024-01-01",
      data_nascimento: "1990-01-01",
    },
  ],
});
assert.deepEqual(semVinculo, { iso: null, conflito: false });

assert.equal(nascimentoImportadoGravavel(""), null);
assert.equal(nascimentoImportadoGravavel(null), null);
assert.equal(nascimentoImportadoGravavel("15/05/1990"), "1990-05-15");
assert.deepEqual(classificarDataNascimento("31/02/1990"), { situacao: "invalida" });
assert.deepEqual(classificarDataNascimento("01/01/2090"), { situacao: "futura" });

const serial = Math.round(
  (Date.UTC(1990, 4, 15) - Date.UTC(1899, 11, 30)) / 86400000
);
assert.deepEqual(dataNascimentoDaCelula(serial), {
  iso: "1990-05-15",
  situacao: "valida",
});
assert.deepEqual(dataNascimentoDaCelula(new Date(Date.UTC(1988, 11, 25))), {
  iso: "1988-12-25",
  situacao: "valida",
});
assert.deepEqual(dataNascimentoDaCelula(new Date(1988, 11, 25)), {
  iso: "1988-12-25",
  situacao: "valida",
});
assert.deepEqual(dataNascimentoDaCelula("15/05/1990"), {
  iso: "1990-05-15",
  situacao: "valida",
});
assert.deepEqual(dataNascimentoDaCelula(""), { iso: null, situacao: "vazia" });
assert.equal(dataNascimentoDaCelula("01/01/2090").situacao, "futura");
assert.equal(dataNascimentoDaCelula("31/02/1990").situacao, "invalida");

const modelo = XLSX.read(gerarModeloColaboradoresXlsx(), {
  type: "array",
  cellNF: true,
});
const aba = modelo.Sheets.Colaboradores;
assert.equal(aba.A1?.v, "Nome");
assert.equal(aba.E1?.v, "Data de nascimento");
assert.equal(aba.E2?.z, "dd/mm/yyyy");
assert.ok(COLABORADOR_IMPORT_HEADERS.includes("Data de nascimento"));

const novo = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(
  novo,
  XLSX.utils.aoa_to_sheet([
    [...COLABORADOR_IMPORT_HEADERS],
    ["MARIA SILVA", CPF_A, "ANALISTA", "01/03/2024", "15/05/1990"],
    ["VAZIO", CPF_B, "AUXILIAR", "", ""],
    ["FUTURA", CPF_A, "AUXILIAR", "", "01/01/2090"],
    ["INVALIDA", CPF_B, "AUXILIAR", "", "31/02/1990"],
    ["EXCEL", CPF_A, "AUXILIAR", "", serial],
  ]),
  "Colaboradores"
);
const lido = lerPlanilhaColaboradores(
  XLSX.write(novo, { type: "array", bookType: "xlsx" }) as ArrayBuffer
);
assert.equal(lido.ok, true);
if (!lido.ok) throw new Error("planilha nova");
assert.equal(lido.linhas[0].dataNascimento, "1990-05-15");
assert.equal(lido.linhas[1].dataNascimento, "");
assert.equal(lido.linhas[4].dataNascimento, "1990-05-15");

const previaNova = avaliarImportacaoColaboradores({
  linhas: lido.linhas,
  cpfsDaEmpresa: [CPF_B],
});
assert.equal(previaNova.podeConfirmar, false);
const futura = previaNova.erros.find((erro) => erro.linha === 4);
const invalida = previaNova.erros.find((erro) => erro.linha === 5);
assert.equal(futura?.campo, CAMPO_IMPORT_NASCIMENTO);
assert.equal(futura?.motivo, MENSAGEM_IMPORT_NASCIMENTO_FUTURA);
assert.equal(invalida?.campo, CAMPO_IMPORT_NASCIMENTO);
assert.equal(invalida?.motivo, MENSAGEM_IMPORT_NASCIMENTO);

const soValidas = avaliarImportacaoColaboradores({
  linhas: lido.linhas.filter((linha) => linha.linha === 2 || linha.linha === 3),
  cpfsDaEmpresa: [CPF_B],
});
assert.equal(soValidas.podeConfirmar, true);
assert.equal(soValidas.novos[0]?.dataNascimento, "1990-05-15");
assert.equal(soValidas.existentes[0]?.cpf, CPF_B);
assert.equal(soValidas.existentes[0]?.dataNascimento, "");
assert.equal(nascimentoImportadoGravavel(soValidas.existentes[0]?.dataNascimento), null);

const antiga = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(
  antiga,
  XLSX.utils.aoa_to_sheet([
    ["Nome", "CPF", "Cargo", "Data de admissão"],
    ["MARIA SILVA", CPF_A, "ANALISTA", "01/03/2024"],
  ]),
  "Colaboradores"
);
const lidaAntiga = lerPlanilhaColaboradores(
  XLSX.write(antiga, { type: "array", bookType: "xlsx" }) as ArrayBuffer
);
assert.equal(lidaAntiga.ok, true);
if (!lidaAntiga.ok) throw new Error("planilha antiga");
assert.equal(lidaAntiga.linhas[0].dataAdmissao, "2024-03-01");
assert.equal(lidaAntiga.linhas[0].dataNascimento, "");
const previaAntiga = avaliarImportacaoColaboradores({
  linhas: lidaAntiga.linhas,
  cpfsDaEmpresa: [CPF_A],
});
assert.equal(previaAntiga.podeConfirmar, true);
assert.equal(previaAntiga.existentes[0]?.dataNascimento, "");

const ui = readFileSync(
  join(process.cwd(), "components/clientes/ClienteColaboradoresSection.tsx"),
  "utf8"
);
const cabecalho = ui.slice(ui.indexOf("<thead"), ui.indexOf("</thead>"));
assert.ok(cabecalho.indexOf("CPF") < cabecalho.indexOf("Nascimento"));
assert.ok(cabecalho.indexOf("Nascimento") < cabecalho.indexOf("Cargo"));
assert.match(ui, /Adicionar colaborador/);
assert.match(ui, /Data de nascimento/);
assert.match(ui, /placeholder="DD\/MM\/AAAA"/);

const consulta = readFileSync(
  join(process.cwd(), "services/colaborador-nascimento.server.ts"),
  "utf8"
);
assert.match(consulta, /\.eq\("cliente_id", id\)/);
assert.match(consulta, /aso_retido/);
assert.match(consulta, /riscos_campanha_participantes/);
assert.match(consulta, /removido_em/);

const formulario = readFileSync(
  join(process.cwd(), "components/agendamentos/AgendamentoForm.tsx"),
  "utf8"
);
const payload = readFileSync(
  join(process.cwd(), "hooks/useAgendamentoForm.ts"),
  "utf8"
);
const pagina = readFileSync(
  join(process.cwd(), "hooks/useAgendamentosPage.ts"),
  "utf8"
);
assert.match(formulario, /Data de nascimento/);
assert.match(payload, /data_nascimento: parseDataNascimentoBr/);
assert.match(pagina, /cliente_colaboradores/);
assert.match(pagina, /setFieldIfEmpty\("data_nascimento"/);

const lista = readFileSync(
  join(process.cwd(), "lib/lista-colaboradores-contrato.ts"),
  "utf8"
);
assert.doesNotMatch(lista, /lerPlanilhaColaboradores/);

console.log("test-colaborador-nascimento: ok");
