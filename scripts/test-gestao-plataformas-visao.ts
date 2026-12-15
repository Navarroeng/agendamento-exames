import assert from "node:assert/strict";
import { montarResumoVisaoGestao } from "../lib/gestao-plataformas-visao";
import type { AlocacaoRegistro, ObraRegistro, PlataformaRegistro } from "../lib/gestao-plataformas";
import type { ExigenciaRhRegistro } from "../lib/colaborador-exigencias-rh";

const hoje = "2026-03-15";

const plataformas: PlataformaRegistro[] = [
  {
    id: "p1",
    nome: "P1",
    linkAcesso: "https://exemplo.com",
    arquivadaEm: null,
  },
  {
    id: "p2",
    nome: "P2",
    linkAcesso: "https://exemplo.com",
    arquivadaEm: "2026-01-01",
  },
];

const obras: ObraRegistro[] = [
  {
    id: "o1",
    plataformaId: "p1",
    nome: "Obra A",
    empresaResponsavel: "",
    inicioPrevisto: "2026-03-20",
    responsavelAcompanhamento: "",
  },
  {
    id: "o2",
    plataformaId: "p1",
    nome: "Obra B",
    empresaResponsavel: "",
    inicioPrevisto: "2026-06-01",
    responsavelAcompanhamento: "",
  },
];

const alocacoes: AlocacaoRegistro[] = [
  {
    id: "a1",
    obraId: "o1",
    colaboradorId: "c1",
    encerradaEm: null,
    inicioAtividades: "2026-03-01",
    fimAtividades: null,
  },
  {
    id: "a2",
    obraId: "o2",
    colaboradorId: "c1",
    encerradaEm: null,
    inicioAtividades: "2026-03-01",
    fimAtividades: null,
  },
  {
    id: "a3",
    obraId: "o1",
    colaboradorId: "c2",
    encerradaEm: null,
    inicioAtividades: "2026-03-01",
    fimAtividades: null,
  },
];

const colaboradores = [
  { id: "c1", nome: "Ana", situacao: "ativo" as const, cpf: "111", cargo: "Op" },
  { id: "c2", nome: "Bruno", situacao: "ativo" as const, cpf: "222", cargo: "Op" },
  { id: "c3", nome: "Carla", situacao: "demitido" as const, cpf: "333", cargo: "Op" },
];

function exigencia(
  colaboradorId: string,
  chave: string,
  nome: string
): ExigenciaRhRegistro {
  return {
    id: `${colaboradorId}:${chave}`,
    clienteId: "cli",
    colaboradorId,
    chave,
    nome,
    ativa: true,
    criadoEm: hoje,
    criadoPor: null,
    atualizadoEm: hoje,
    removidoEm: null,
    removidoPor: null,
    restauradoEm: null,
    restauradoPor: null,
  };
}

const exigencias: ExigenciaRhRegistro[] = [
  exigencia("c1", "aso_assinado", "ASO Assinado"),
  exigencia("c1", "cnh", "CNH"),
  exigencia("c2", "aso_assinado", "ASO Assinado"),
];

const documentosCompletos = [
  {
    id: "d1",
    colaboradorId: "c1",
    identificacao: "ASO Assinado",
    categoria: "aso_assinado",
    situacao: "recebido",
    arquivoPath: "cli/rh/aso.pdf",
    vigente: true,
  },
  {
    id: "d2",
    colaboradorId: "c1",
    identificacao: "CNH",
    categoria: "cnh",
    situacao: "recebido",
    arquivoPath: "cli/rh/cnh.pdf",
    vigente: true,
  },
];

const ok = montarResumoVisaoGestao({
  hoje,
  plataformas,
  obras,
  alocacoes,
  colaboradores,
  documentosRh: documentosCompletos,
  exigenciasRh: exigencias,
  limitePlataformas: 12,
});

assert.equal(ok.plataformasAtivas, 1);
assert.equal(ok.limitePlataformas, 12);
assert.equal(ok.colaboradoresAtivos, 2);
assert.equal(ok.obrasCadastradas, 2);
assert.equal(ok.colaboradoresLiberados, 1, "c1 liberado uma vez apesar de 2 obras");
assert.equal(ok.documentosPendentes, 1, "c2 sem ASO conta uma pendência");
assert.ok(ok.obrasAtencao.some((obra) => obra.id === "o1"));

const semLimite = montarResumoVisaoGestao({
  hoje,
  plataformas,
  obras,
  alocacoes,
  colaboradores,
  documentosRh: documentosCompletos,
  exigenciasRh: exigencias,
  limitePlataformas: null,
});
assert.equal(semLimite.limitePlataformas, null);

const falhaDocs = montarResumoVisaoGestao({
  hoje,
  plataformas,
  obras,
  alocacoes,
  colaboradores,
  documentosRh: null,
  exigenciasRh: exigencias,
  limitePlataformas: 10,
});
assert.equal(falhaDocs.documentosPendentes, null);
assert.equal(falhaDocs.colaboradoresLiberados, null);

const falhaExig = montarResumoVisaoGestao({
  hoje,
  plataformas,
  obras,
  alocacoes,
  colaboradores,
  documentosRh: documentosCompletos,
  exigenciasRh: null,
  limitePlataformas: 10,
});
assert.equal(falhaExig.documentosPendentes, null);
assert.equal(falhaExig.colaboradoresLiberados, null);

console.log("test-gestao-plataformas-visao: OK");
