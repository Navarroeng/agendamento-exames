/**
 * Lista de Agendamentos do Portal AgroVias (sem status).
 * Execução: npx tsx scripts/test-portal-agrovias-agendamentos-lista.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  agruparAgendamentosListaPorData,
  carregarMaisGruposAgendamentos,
  clinicaExibicaoAgendamento,
  filtrarAgendamentosListaPortal,
  horarioExibicaoAgendamento,
  montarAgendamentosListaPortal,
  periodoPadraoAgendamentosPortal,
} from "../lib/portal-agrovias-agendamentos-lista";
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
    clinicaNome: parcial.clinicaNome ?? null,
    ...parcial,
  };
}

const pessoas = [
  { id: "c1", nome: "Ana Lima", cpfDigits: "12345678909" },
  { id: "c2", nome: "Bruno Souza", cpfDigits: "98765432100" },
];

const linhas = montarAgendamentosListaPortal({
  pessoas,
  agendamentos: [
    fonte({ id: "a1", colaborador: "Ana Lima", colaboradorCpf: "12345678909", data: "2026-12-14", horario: "09:00", aso: "Admissional", clinicaNome: "Clínica Norte" }),
    fonte({ id: "a2", colaborador: "Bruno Souza", colaboradorCpf: "98765432100", data: "2026-12-14", horario: "14:30", aso: "Periódico" }),
    fonte({ id: "a3", colaborador: "Ana Lima", colaboradorCpf: "12345678909", data: "2026-12-14", horario: "11:00", aso: "Retorno ao trabalho", clinicaNome: "Clínica Sul" }),
    fonte({ id: "a4", colaborador: "Visitante", data: "2027-01-04", horario: "08:00", aso: "Demissional" }),
    fonte({ id: "a5", colaborador: "Histórico", data: "2026-11-01", horario: "10:00", aso: "Periódico" }),
    fonte({ id: "dup", colaborador: "Ana Lima", data: "2026-12-20", horario: "09:00" }),
    fonte({ id: "dup", colaborador: "Ana Lima", data: "2026-12-20", horario: "09:00" }),
    fonte({ id: "cancel", colaborador: "X", data: "2026-12-15", status: "cancelado" }),
  ],
});

assert.equal(linhas.some((item) => item.id === "cancel"), false);
assert.equal(linhas.filter((item) => item.id === "dup").length, 1);
assert.equal(linhas.find((item) => item.id === "a1")?.colaboradorId, "c1");
assert.equal(linhas.find((item) => item.id === "a4")?.colaboradorId, null);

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

const filtradosNome = filtrarAgendamentosListaPortal({
  linhas,
  aba: "proximos",
  hoje: HOJE,
  filtro: { dataInicio: "", dataFim: "", colaboradorId: "", buscaColaborador: "ana", tipoExame: "" },
});
assert.ok(filtradosNome.every((item) => item.colaborador.toLowerCase().includes("ana")));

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
assert.equal(pagina.grupos[0]?.itens.length, 3);
assert.equal(pagina.temMais, true);
assert.equal(pagina.totalItens, 3);

assert.equal(horarioExibicaoAgendamento(null), "Não informado");
assert.equal(horarioExibicaoAgendamento("09:00"), "09h00");
assert.equal(clinicaExibicaoAgendamento(""), "Não informado");
assert.deepEqual(periodoPadraoAgendamentosPortal("proximos", HOJE), {
  dataInicio: "",
  dataFim: "",
});
assert.deepEqual(periodoPadraoAgendamentosPortal("historico", HOJE), {
  dataInicio: "2026-09-15",
  dataFim: "2026-12-13",
});

const ui = readFileSync(join(process.cwd(), "components/portal-agrovias/PortalAgendamentosLista.tsx"), "utf8");
assert.match(ui, /Nenhum próximo agendamento encontrado/);
assert.match(ui, /Nenhum agendamento encontrado no período/);
assert.match(ui, /Ver detalhes/);
assert.doesNotMatch(ui, /Situação/);
assert.doesNotMatch(ui, /Confirmado/);
assert.doesNotMatch(ui, /Atualizado agora/);
assert.doesNotMatch(ui, /status/);

const paginaPortal = readFileSync(join(process.cwd(), "components/portal-agrovias/PortalAgroviasPage.tsx"), "utf8");
assert.match(paginaPortal, /agendamentos/);
assert.match(paginaPortal, /PortalAgendamentosLista/);

const api = readFileSync(join(process.cwd(), "app/api/portal-agrovias/agendamento/route.ts"), "utf8");
assert.match(api, /detalheAgendamentoPortal/);

const servidor = readFileSync(join(process.cwd(), "services/acesso-externo-agrovias.server.ts"), "utf8");
assert.match(servidor, /export async function detalheAgendamentoPortal/);
assert.match(servidor, /\.eq\("cliente_id", clienteId\)/);
assert.match(servidor, /isAgendamentoCancelado/);
assert.doesNotMatch(servidor, /valor_cliente/);
assert.doesNotMatch(servidor, /custo_clinica/);

console.log("portal agrovias agendamentos lista ok");
