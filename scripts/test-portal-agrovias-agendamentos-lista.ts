/**
 * Lista de Agendamentos do Portal AgroVias (sem status; Local = bairro · cidade).
 * Execução: npx tsx scripts/test-portal-agrovias-agendamentos-lista.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  agruparAgendamentosListaPorData,
  carregarMaisGruposAgendamentos,
  filtrarAgendamentosListaPortal,
  horarioExibicaoAgendamento,
  localExibicaoAgendamento,
  montarAgendamentosListaPortal,
  periodoPadraoAgendamentosPortal,
} from "../lib/portal-agrovias-agendamentos-lista";
import { localAtendimentoPortal } from "../lib/portal-agrovias-agendamentos";
import type { AgendamentoFontePortal } from "../lib/portal-agrovias-consulta";

const HOJE = "2026-12-14";

function fonte(
  parcial: Partial<AgendamentoFontePortal> & Pick<AgendamentoFontePortal, "id" | "data">
): AgendamentoFontePortal {
  return {
    colaborador: parcial.colaborador ?? "Pessoa",
    colaboradorCpf: parcial.colaboradorCpf ?? null,
    aso: parcial.aso ?? "Periódico",
    status: parcial.status ?? "agendado",
    horario: parcial.horario ?? null,
    clinicaId: parcial.clinicaId ?? null,
    clinicaNome: parcial.clinicaNome ?? null,
    ...parcial,
  };
}

assert.equal(localAtendimentoPortal({ bairro: "Tatuapé", cidade: "São Paulo" }), "Tatuapé · São Paulo");
assert.equal(localAtendimentoPortal({ bairro: "Tatuapé", cidade: null }), "Tatuapé");
assert.equal(localAtendimentoPortal({ bairro: null, cidade: "Campinas" }), "Campinas");
assert.equal(localAtendimentoPortal(null), "Local não informado");

const pessoas = [
  { id: "c1", nome: "Ana Lima", cpfDigits: "12345678909" },
  { id: "c2", nome: "Bruno Souza", cpfDigits: "98765432100" },
];

const enderecosPorNome = new Map([
  ["Clínica Norte", { bairro: "Tatuapé", cidade: "São Paulo", rua: "Rua A", numero: "10" }],
  ["Clínica Sul", { bairro: "Centro", cidade: null }],
]);
const enderecosPorId = new Map([
  ["cli-1", { bairro: null, cidade: "Osasco" }],
]);

const linhas = montarAgendamentosListaPortal({
  pessoas,
  enderecosPorNome,
  enderecosPorId,
  agendamentos: [
    fonte({
      id: "a1",
      colaborador: "Ana Lima",
      colaboradorCpf: "12345678909",
      data: "2026-12-14",
      horario: "09:00",
      aso: "Admissional",
      clinicaNome: "Clínica Norte",
    }),
    fonte({
      id: "a2",
      colaborador: "Bruno Souza",
      colaboradorCpf: "98765432100",
      data: "2026-12-14",
      horario: "14:30",
      aso: "Periódico",
      clinicaId: "cli-1",
      clinicaNome: "Qualquer",
    }),
    fonte({
      id: "a3",
      colaborador: "Ana Lima",
      colaboradorCpf: "12345678909",
      data: "2026-12-14",
      horario: "11:00",
      aso: "Retorno ao trabalho",
      clinicaNome: "Clínica Sul",
    }),
    fonte({ id: "a4", colaborador: "Visitante", data: "2027-01-04", horario: "08:00", aso: "Demissional" }),
    fonte({ id: "a5", colaborador: "Histórico", data: "2026-11-01", horario: "10:00", aso: "Periódico" }),
    fonte({ id: "dup", colaborador: "Ana Lima", data: "2026-12-20", horario: "09:00" }),
    fonte({ id: "dup", colaborador: "Ana Lima", data: "2026-12-20", horario: "09:00" }),
    fonte({ id: "cancel", colaborador: "X", data: "2026-12-15", status: "cancelado" }),
  ],
});

assert.equal(linhas.some((item) => item.id === "cancel"), false);
assert.equal(linhas.filter((item) => item.id === "dup").length, 1);
assert.equal(linhas.find((item) => item.id === "a1")?.local, "Tatuapé · São Paulo");
assert.equal(linhas.find((item) => item.id === "a2")?.local, "Osasco");
assert.equal(linhas.find((item) => item.id === "a3")?.local, "Centro");
assert.equal(linhas.find((item) => item.id === "a4")?.local, "Local não informado");
assert.equal(linhas.some((item) => /cl[ií]nica/i.test(item.local)), false);

const proximos = filtrarAgendamentosListaPortal({
  linhas,
  aba: "proximos",
  hoje: HOJE,
  filtro: { dataInicio: "", dataFim: "", colaboradorId: "", buscaColaborador: "", tipoExame: "" },
});
assert.deepEqual(
  proximos.map((item) => item.id),
  ["a1", "a3", "a2", "dup", "a4"]
);

const historico = filtrarAgendamentosListaPortal({
  linhas,
  aba: "historico",
  hoje: HOJE,
  filtro: { dataInicio: "2026-10-01", dataFim: "2026-12-13", colaboradorId: "", buscaColaborador: "", tipoExame: "" },
});
assert.deepEqual(
  historico.map((item) => item.id),
  ["a5"]
);

const filtradosTipo = filtrarAgendamentosListaPortal({
  linhas,
  aba: "proximos",
  hoje: HOJE,
  filtro: { dataInicio: "", dataFim: "", colaboradorId: "", buscaColaborador: "", tipoExame: "Periódico" },
});
assert.deepEqual(
  filtradosTipo.map((item) => item.id),
  ["a2", "dup"]
);

const grupos = agruparAgendamentosListaPorData(proximos, "proximos");
assert.deepEqual(
  grupos.map((grupo) => [grupo.data, grupo.itens.map((item) => item.id)]),
  [
    ["2026-12-14", ["a1", "a3", "a2"]],
    ["2026-12-20", ["dup"]],
    ["2027-01-04", ["a4"]],
  ]
);

const pagina = carregarMaisGruposAgendamentos(grupos, 0, 1);
assert.equal(pagina.grupos.length, 1);
assert.equal(pagina.temMais, true);

assert.equal(horarioExibicaoAgendamento(null), "Não informado");
assert.equal(horarioExibicaoAgendamento("09:00"), "09h00");
assert.equal(localExibicaoAgendamento(""), "Local não informado");
assert.deepEqual(periodoPadraoAgendamentosPortal("proximos", HOJE), {
  dataInicio: "",
  dataFim: "",
});
assert.deepEqual(periodoPadraoAgendamentosPortal("historico", HOJE), {
  dataInicio: "2026-09-15",
  dataFim: "2026-12-13",
});

const ui = readFileSync(join(process.cwd(), "components/portal-agrovias/PortalAgendamentosLista.tsx"), "utf8");
assert.match(ui, />Local</);
assert.match(ui, /Local de atendimento/);
assert.match(ui, /Copiar endereço/);
assert.match(ui, /Orientações e preparo/);
assert.match(ui, /size="wide"/);
assert.doesNotMatch(ui, /Clínica/);
assert.doesNotMatch(ui, /Confirmado/);
assert.doesNotMatch(ui, /detalhe\.clinica/);

const servidor = readFileSync(join(process.cwd(), "services/acesso-externo-agrovias.server.ts"), "utf8");
assert.match(servidor, /carregarEnderecosClinicasPortal/);
assert.match(servidor, /clinica_id/);
assert.doesNotMatch(
  servidor.slice(servidor.indexOf("export async function detalheAgendamentoPortal")),
  /clinica: clinicaNome/
);

console.log("portal agrovias agendamentos lista ok");
