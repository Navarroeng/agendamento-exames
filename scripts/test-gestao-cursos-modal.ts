import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  estadoFormularioCursoNrParaEdicao,
  estadoInicialFormularioCursoNr,
  filtrarCursosCatalogoNr,
  montarAcaoSalvarCursoNr,
  ORGANIZACAO_MINISTRANTE_PADRAO,
} from "../lib/gestao-cursos-modal";
import type { CursoCatalogo } from "../lib/gestao-plataformas";

const cursoAtivoExemplo: CursoCatalogo = {
  id: "curso-nr06",
  nome: "NR06 - EPI",
  valorCentavos: 20000,
  inativadoEm: null,
  codigo: "NR06",
  tituloTreinamento: "Equipamento de Proteção Individual (EPI)",
  conteudoProgramatico: "Uso, guarda e conservação de EPI.",
  cargaHorariaMinutos: 240,
  cargaHorariaTeoriaMinutos: 180,
  cargaHorariaPraticaMinutos: 60,
  tipoTreinamento: "inicial",
  modalidade: "Presencial",
  periodicidadeMeses: 12,
  instrutores: [
    { nome: "Instrutor A", qualificacao: "TST" },
    { nome: "Instrutor B", qualificacao: "Eng. Segurança" },
  ],
  responsavelTecnicoNome: "Eng. Responsável",
  responsavelTecnicoQualificacao: "CREA 12345",
  organizacaoMinistrante: "NAVARRO ENGENHARIA",
};

const cursoInativoExemplo: CursoCatalogo = {
  id: "curso-nr12",
  nome: "NR12 - Máquinas",
  valorCentavos: 25000,
  inativadoEm: "2026-01-10T12:00:00.000Z",
};

// 1. Estado inicial de novo cadastro
const inicial = estadoInicialFormularioCursoNr();
assert.equal(inicial.id, undefined);
assert.equal(inicial.nome, "");
assert.equal(inicial.valor, "");
assert.equal(inicial.organizacaoMinistrante, ORGANIZACAO_MINISTRANTE_PADRAO);
assert.deepEqual(inicial.instrutores, [{ nome: "", qualificacao: "" }]);

// 2. Edição carrega todos os dados do registro selecionado
const edicao = estadoFormularioCursoNrParaEdicao(cursoAtivoExemplo);
assert.equal(edicao.id, "curso-nr06");
assert.equal(edicao.nome, "NR06 - EPI");
assert.equal(edicao.codigo, "NR06");
assert.equal(edicao.tituloTreinamento, "Equipamento de Proteção Individual (EPI)");
assert.equal(edicao.cargaHorariaMinutos, "240");
assert.equal(edicao.cargaHorariaTeoriaMinutos, "180");
assert.equal(edicao.cargaHorariaPraticaMinutos, "60");
assert.equal(edicao.tipoTreinamento, "inicial");
assert.equal(edicao.modalidade, "Presencial");
assert.equal(edicao.periodicidadeMeses, "12");
assert.equal(edicao.instrutores.length, 2);
assert.equal(edicao.responsavelTecnicoNome, "Eng. Responsável");
assert.equal(edicao.responsavelTecnicoQualificacao, "CREA 12345");
assert.equal(edicao.organizacaoMinistrante, "NAVARRO ENGENHARIA");

// 3. Novo cadastro após edição não reaproveita dados anteriores
const novoDepoisDeEditar = estadoInicialFormularioCursoNr();
assert.equal(novoDepoisDeEditar.id, undefined);
assert.equal(novoDepoisDeEditar.nome, "");
assert.equal(novoDepoisDeEditar.codigo, "");
assert.equal(novoDepoisDeEditar.instrutores.length, 1);
assert.equal(novoDepoisDeEditar.instrutores[0]?.nome, "");

// 4. Inclusão/remoção de instrutores e payload salvar_curso
const comInstrutores = {
  ...edicao,
  instrutores: [
    ...edicao.instrutores,
    { nome: "   ", qualificacao: "Ignorar" },
    { nome: "Instrutor C", qualificacao: "Médico do Trabalho" },
  ].filter((_, idx) => idx !== 0),
};
const acao = montarAcaoSalvarCursoNr(comInstrutores);
assert.equal(acao.acao, "salvar_curso");
assert.equal(acao.id, "curso-nr06");
assert.equal(acao.valorCentavos, 20000);
assert.equal(acao.cargaHorariaMinutos, 240);
assert.equal(acao.cargaHorariaTeoriaMinutos, 180);
assert.equal(acao.cargaHorariaPraticaMinutos, 60);
assert.equal(acao.periodicidadeMeses, 12);
assert.deepEqual(acao.instrutores, [
  { nome: "Instrutor B", qualificacao: "Eng. Segurança" },
  { nome: "Instrutor C", qualificacao: "Médico do Trabalho" },
]);

// 5. Filtro Mostrar NRs inativas
const lista = [cursoAtivoExemplo, cursoInativoExemplo];
assert.deepEqual(
  filtrarCursosCatalogoNr(lista, false).map((c) => c.id),
  ["curso-nr06"]
);
assert.deepEqual(
  filtrarCursosCatalogoNr(lista, true).map((c) => c.id),
  ["curso-nr06", "curso-nr12"]
);

// 6. Estrutura do componente GestaoCursosAba (modal, cabeçalho compacto, foco e erro)
const componente = readFileSync(
  join(process.cwd(), "components/gestao-plataformas/GestaoCursosAba.tsx"),
  "utf8"
);
assert.match(componente, /NR's - Certificados/);
assert.match(componente, /\+ Cadastrar NR/);
assert.match(componente, /Mostrar NRs inativas/);
assert.match(componente, /from "@\/components\/ui\/Modal"/);
assert.match(componente, /title=\{modoModal === "editar" \? "Editar NR" : "Cadastrar NR"\}/);
assert.match(componente, /Cancelar/);
assert.match(componente, /Salvar NR/);
assert.match(componente, /Incluir instrutor/);
assert.match(componente, /Remover/);
assert.match(componente, /focoAntesRef/);
assert.match(componente, /nomeInputRef/);
assert.match(componente, /role="alert"/);
assert.match(componente, /if \(!resultado\.ok\)/);
// Formulário fica dentro do Modal (não antes da listagem)
const posLista = componente.indexOf("Mostrar NRs inativas");
const posModal = componente.indexOf("<Modal");
const posForm = componente.indexOf("<form");
assert.ok(posLista > 0 && posModal > posLista && posForm > posModal);

console.log("test-gestao-cursos-modal: OK");
