import assert from "node:assert/strict";
import {
  agendamentoElegivelAsoAssinado,
  montarLinhasAsoAssinadoFicha,
  opcoesVinculoAsoAssinado,
  resolverVinculoEnvioAsoAssinado,
  tipoOcupacionalAso,
} from "@/lib/aso-assinado-ficha";

assert.equal(tipoOcupacionalAso("Admissional"), true);
assert.equal(tipoOcupacionalAso("Audiometria"), false);

assert.equal(
  agendamentoElegivelAsoAssinado({
    id: "a1",
    tipoExame: "Admissional",
    dataIso: "2026-12-09",
    situacao: "Agendado",
  }),
  true
);
assert.equal(
  agendamentoElegivelAsoAssinado({
    id: "a2",
    tipoExame: "Admissional",
    dataIso: "2026-12-09",
    situacao: "Cancelado",
  }),
  false
);

const linhas = montarLinhasAsoAssinadoFicha({
  agendamentos: [
    { id: "ag1", tipoExame: "Admissional", dataIso: "2026-12-09", situacao: "Agendado" },
    { id: "ag2", tipoExame: "Periódico", dataIso: "2026-11-01", situacao: "ASO retido" },
    { id: "ag3", tipoExame: "Audiometria", dataIso: "2026-12-01", situacao: "Agendado" },
  ],
  documentos: [
    {
      id: "d1",
      agendamentoId: "ag2",
      arquivoNome: "aso.pdf",
      vigente: true,
      temArquivo: true,
      removidoEm: null,
      substituidoEm: null,
    },
  ],
});

assert.equal(linhas.length, 2);
assert.equal(linhas[0].agendamentoId, "ag1");
assert.equal(linhas[0].situacao, "aguardando");
assert.equal(linhas[0].situacaoLabel, "Aguardando ASO assinado");
assert.equal(linhas[1].agendamentoId, "ag2");
assert.equal(linhas[1].situacao, "anexado");
assert.equal(linhas[1].documentoId, "d1");

const opcoes = opcoesVinculoAsoAssinado({
  agendamentos: [
    { id: "ag1", tipoExame: "Admissional", dataIso: "2026-12-09", situacao: "Agendado" },
    { id: "ag2", tipoExame: "Periódico", dataIso: "2026-11-01", situacao: "Agendado" },
  ],
  documentos: [],
});
assert.equal(opcoes.length, 3);
assert.equal(opcoes.at(-1)?.agendamentoId, null);

const unico = resolverVinculoEnvioAsoAssinado({
  agendamentos: [{ id: "ag1", tipoExame: "Admissional", dataIso: "2026-12-09", situacao: "Agendado" }],
  documentos: [],
  informado: null,
  semAgendamento: false,
});
assert.deepEqual(unico, { ok: true, agendamentoId: "ag1" });

const varios = resolverVinculoEnvioAsoAssinado({
  agendamentos: [
    { id: "ag1", tipoExame: "Admissional", dataIso: "2026-12-09", situacao: "Agendado" },
    { id: "ag2", tipoExame: "Periódico", dataIso: "2026-11-01", situacao: "Agendado" },
  ],
  documentos: [],
  informado: null,
  semAgendamento: false,
});
assert.equal(varios.ok, false);

const sem = resolverVinculoEnvioAsoAssinado({
  agendamentos: [
    { id: "ag1", tipoExame: "Admissional", dataIso: "2026-12-09", situacao: "Agendado" },
  ],
  documentos: [],
  informado: null,
  semAgendamento: true,
});
assert.deepEqual(sem, { ok: true, agendamentoId: null });

console.log("ok test-aso-assinado-ficha");
