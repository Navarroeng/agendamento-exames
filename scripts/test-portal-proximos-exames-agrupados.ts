import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  agruparExamesVisaoPorData,
  limitarGruposExamesVisao,
  partesDataCalendarioIso,
  rotuloCabecalhoGrupoExame,
  type ExameVisao,
} from "../lib/portal-agrovias-visao";

function exame(parcial: Partial<ExameVisao> & Pick<ExameVisao, "id" | "data">): ExameVisao {
  return {
    colaborador: parcial.colaborador ?? "Pessoa",
    colaboradorId: parcial.colaboradorId ?? "c1",
    tipoExame: parcial.tipoExame ?? "Periódico",
    situacao: parcial.situacao ?? "Agendado",
    horario: parcial.horario ?? null,
    ...parcial,
  };
}

assert.deepEqual(partesDataCalendarioIso("2026-12-14"), {
  ano: 2026,
  mes: 12,
  dia: 14,
  diaSemana: 1,
});
assert.equal(partesDataCalendarioIso("2026-12-32"), null);
assert.deepEqual(rotuloCabecalhoGrupoExame("2026-01-01"), {
  dia: "1",
  mesAno: "janeiro 2026",
  diaSemana: "Quinta-feira",
});

const grupos = agruparExamesVisaoPorData([
  exame({ id: "a", data: "2026-12-15", colaborador: "Bruno", horario: "10:00" }),
  exame({ id: "b", data: "2026-12-09", colaborador: "Ana", horario: "14:00" }),
  exame({ id: "c", data: "2026-12-09", colaborador: "Ana", horario: "09:00", tipoExame: "Admissional" }),
  exame({ id: "d", data: "2026-12-09", colaborador: "Carla", horario: "09:30" }),
  exame({ id: "e", data: "2027-01-02", colaborador: "Dora", horario: "08:00" }),
]);

assert.deepEqual(
  grupos.map((grupo) => [grupo.data, grupo.exames.map((item) => item.id)]),
  [
    ["2026-12-09", ["c", "d", "b"]],
    ["2026-12-15", ["a"]],
    ["2027-01-02", ["e"]],
  ]
);

const limitado = limitarGruposExamesVisao(grupos, 5);
assert.deepEqual(
  limitado.visiveis.map((grupo) => [grupo.data, grupo.exames.length]),
  [
    ["2026-12-09", 3],
    ["2026-12-15", 1],
    ["2027-01-02", 1],
  ]
);
assert.equal(limitado.ocultos, 0);

const parcial = limitarGruposExamesVisao(grupos, 4);
assert.deepEqual(
  parcial.visiveis.map((grupo) => [grupo.data, grupo.exames.length]),
  [
    ["2026-12-09", 3],
    ["2026-12-15", 1],
  ]
);
assert.equal(parcial.ocultos, 1);

const diaCheio = limitarGruposExamesVisao(grupos, 2);
assert.deepEqual(
  diaCheio.visiveis.map((grupo) => [grupo.data, grupo.exames.length]),
  [["2026-12-09", 3]]
);
assert.equal(diaCheio.ocultos, 2);

const ui = readFileSync(join(process.cwd(), "components/portal-agrovias/PortalVisaoGeral.tsx"), "utf8");
assert.match(ui, /agruparExamesVisaoPorData/);
assert.match(ui, /limitarGruposExamesVisao/);
assert.match(ui, /Ver mais/);
assert.doesNotMatch(ui, /CaixaData/);
assert.match(ui, /CabecalhoDiaExames/);
assert.match(ui, /@container/);
assert.match(ui, /Colaborador/);
assert.match(ui, /Horário/);
assert.match(ui, /min-h-\[44px\]/);
assert.match(ui, /Ver todos os agendamentos/);
assert.doesNotMatch(ui, /exame\.situacao/);
assert.doesNotMatch(ui, /Confirmado/);

console.log("ok: próximos exames agrupados por data");
