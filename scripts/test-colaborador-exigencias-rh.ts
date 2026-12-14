import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  chavesPendentesDoColaborador,
  colaboradorDocumentacaoLiberada,
  contagemEquipeObraDocumental,
  exigenciasAtivasDoColaborador,
  indexarExigenciasPorColaborador,
  type ExigenciaRhRegistro,
} from "../lib/colaborador-exigencias-rh";
import { CATEGORIAS_DOCUMENTO_RH } from "../lib/documentos-rh";

function exigencia(
  parcial: Partial<ExigenciaRhRegistro> & Pick<ExigenciaRhRegistro, "id" | "colaboradorId" | "chave" | "nome">
): ExigenciaRhRegistro {
  return {
    clienteId: "cli",
    ativa: true,
    criadoEm: "2026-12-01T00:00:00.000Z",
    criadoPor: "teste",
    atualizadoEm: "2026-12-01T00:00:00.000Z",
    removidoEm: null,
    removidoPor: null,
    restauradoEm: null,
    restauradoPor: null,
    ...parcial,
  };
}

const padraoA = CATEGORIAS_DOCUMENTO_RH.map((item) =>
  exigencia({ id: `a-${item.id}`, colaboradorId: "a", chave: item.id, nome: item.nome })
);
const padraoB = CATEGORIAS_DOCUMENTO_RH.map((item) =>
  exigencia({
    id: `b-${item.id}`,
    colaboradorId: "b",
    chave: item.id,
    nome: item.nome,
    ativa: item.id !== "cnh",
    removidoEm: item.id === "cnh" ? "2026-12-02T00:00:00.000Z" : null,
    removidoPor: item.id === "cnh" ? "navarro" : null,
  })
);

const estado = {
  status: "ok" as const,
  porColaborador: indexarExigenciasPorColaborador([...padraoA, ...padraoB]),
};

const docsACompletos = CATEGORIAS_DOCUMENTO_RH.map((item) => ({
  id: `doc-a-${item.id}`,
  colaboradorId: "a",
  identificacao: item.nome,
  categoria: item.id,
  situacao: "recebido",
  temArquivo: true,
  vigente: true,
  removidoEm: null,
  substituidoEm: null,
}));

assert.equal(
  colaboradorDocumentacaoLiberada({
    exigencias: exigenciasAtivasDoColaborador(estado, "a"),
    documentos: docsACompletos,
  }),
  true
);

assert.equal(
  colaboradorDocumentacaoLiberada({
    exigencias: exigenciasAtivasDoColaborador(estado, "a"),
    documentos: docsACompletos.filter((item) => item.categoria !== "rg"),
  }),
  false
);

assert.deepEqual(
  chavesPendentesDoColaborador({
    exigencias: exigenciasAtivasDoColaborador(estado, "b"),
    documentos: [],
  }),
  CATEGORIAS_DOCUMENTO_RH.filter((item) => item.id !== "cnh").map((item) => item.id)
);

assert.equal(
  colaboradorDocumentacaoLiberada({
    exigencias: exigenciasAtivasDoColaborador({ status: "indisponivel" }, "a"),
    documentos: docsACompletos,
  }),
  null
);

const estadoVazioExplicito = {
  status: "ok" as const,
  porColaborador: indexarExigenciasPorColaborador(
    CATEGORIAS_DOCUMENTO_RH.map((item) =>
      exigencia({
        id: `vazio-${item.id}`,
        colaboradorId: "vazio",
        chave: item.id,
        nome: item.nome,
        ativa: false,
        removidoEm: "2026-12-02T00:00:00.000Z",
        removidoPor: "navarro",
      })
    )
  ),
};
assert.equal(
  colaboradorDocumentacaoLiberada({
    exigencias: exigenciasAtivasDoColaborador(estadoVazioExplicito, "vazio"),
    documentos: [],
  }),
  true
);

const equipe = contagemEquipeObraDocumental({
  obraId: "o1",
  hoje: "2026-12-14",
  alocacoes: [
    {
      id: "al1",
      obraId: "o1",
      colaboradorId: "a",
      encerradaEm: null,
      inicioAtividades: "2026-12-01",
      fimAtividades: null,
    },
    {
      id: "al2",
      obraId: "o1",
      colaboradorId: "b",
      encerradaEm: null,
      inicioAtividades: "2026-12-01",
      fimAtividades: null,
    },
    {
      id: "al3",
      obraId: "o1",
      colaboradorId: "a",
      encerradaEm: "2026-12-01T00:00:00.000Z",
      inicioAtividades: "2026-11-01",
      fimAtividades: "2026-12-01",
    },
  ],
  estadoExigencias: estado,
  documentosPorColaborador: new Map([
    ["a", docsACompletos],
    ["b", []],
  ]),
});
assert.deepEqual(equipe, { vinculados: 2, liberados: 1, aguardando: 1 });

const migration = readFileSync(
  join(process.cwd(), "supabase/migrations/184_colaborador_exigencias_rh.sql"),
  "utf8"
);
assert.match(migration, /gestao_plataforma_colaborador_exigencias_rh/);
assert.match(migration, /personalizado_\[0-9a-f\]\{32\}/);
assert.match(migration, /colaborador_id text not null/);

const ui = readFileSync(join(process.cwd(), "components/documentos-rh/ConfigExigenciasRh.tsx"), "utf8");
assert.match(ui, /Remover exigência/);
assert.match(ui, /Restaurar/);
assert.match(ui, /documento personalizado/i);

console.log("colaborador exigencias rh ok");
