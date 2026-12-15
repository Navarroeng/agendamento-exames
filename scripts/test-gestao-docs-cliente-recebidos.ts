import assert from "node:assert/strict";
import {
  AVISO_CONFERENCIA_DOCUMENTAL,
  VAZIO_NAO_CONFERIDOS,
  contagemPendentesDocsCliente,
  filtrarDocsClienteRecebidos,
  montarLinhaDocsClienteRecebido,
  ordenarDocsClienteRecebidos,
  paginarDocsClienteRecebidos,
  rotuloInvalidacao,
  rotuloRecebidoEm,
  type DocsClienteRecebidoFonte,
} from "../lib/gestao-docs-cliente-recebidos";

assert.match(AVISO_CONFERENCIA_DOCUMENTAL, /não altera a liberação documental/i);
assert.equal(VAZIO_NAO_CONFERIDOS, "Nenhum novo documento para conferir.");

assert.equal(contagemPendentesDocsCliente(null), null);
assert.equal(contagemPendentesDocsCliente(undefined), null);
assert.equal(contagemPendentesDocsCliente(-1), null);
assert.equal(contagemPendentesDocsCliente(3), 3);

const fontes: DocsClienteRecebidoFonte[] = [
  {
    id: "r1",
    documentoId: "d1",
    colaboradorId: "c1",
    colaboradorNome: "Ana Silva",
    identificacao: "RG",
    categoria: "rg",
    arquivoPath: "cli/rh/d1/a.pdf",
    arquivoVersao: "d1",
    recebidoEm: "2026-12-15T18:00:00.000Z",
    enviadoPorNome: "Portal AgroVias User",
    situacao: "pendente",
    conferidoEm: null,
    conferidoPorNome: null,
    invalidadoEm: null,
    invalidadoMotivo: null,
    arquivoDisponivel: true,
  },
  {
    id: "r2",
    documentoId: "d2",
    colaboradorId: "c2",
    colaboradorNome: "Bruno Costa",
    identificacao: "CPF",
    categoria: "cpf",
    arquivoPath: "cli/rh/d2/b.pdf",
    arquivoVersao: "d2",
    recebidoEm: "2026-12-14T15:00:00.000Z",
    enviadoPorNome: "Maria Externa",
    situacao: "conferido",
    conferidoEm: "2026-12-15T12:00:00.000Z",
    conferidoPorNome: "Navarro Staff",
    invalidadoEm: null,
    invalidadoMotivo: null,
    arquivoDisponivel: true,
  },
  {
    id: "r3",
    documentoId: "d3",
    colaboradorId: "c1",
    colaboradorNome: "Ana Silva",
    identificacao: "CNH",
    categoria: "cnh",
    arquivoPath: "cli/rh/d3/c.pdf",
    arquivoVersao: "d3",
    recebidoEm: "2026-12-13T10:00:00.000Z",
    enviadoPorNome: "Portal AgroVias User",
    situacao: "invalidado",
    conferidoEm: null,
    conferidoPorNome: null,
    invalidadoEm: "2026-12-14T10:00:00.000Z",
    invalidadoMotivo: "substituido",
    arquivoDisponivel: false,
  },
];

const linhas = ordenarDocsClienteRecebidos(fontes.map(montarLinhaDocsClienteRecebido));
assert.equal(linhas[0].id, "r1");
assert.equal(linhas[0].acionavel, true);
assert.equal(linhas[0].enviadoPor, "Portal AgroVias User");
assert.match(linhas[0].recebidoEmLabel, /\d{2}\/\d{2}\/\d{4}/);
assert.equal(rotuloRecebidoEm(null), "Não informado");
assert.equal(rotuloRecebidoEm(""), "Não informado");
assert.equal(rotuloInvalidacao("substituido"), "Versão substituída");
assert.equal(rotuloInvalidacao("removido"), "Arquivo removido");

const pendentes = filtrarDocsClienteRecebidos({
  linhas,
  aba: "nao_conferidos",
  busca: "ana",
});
assert.equal(pendentes.length, 1);
assert.equal(pendentes[0].id, "r1");

const conferidos = filtrarDocsClienteRecebidos({
  linhas,
  aba: "conferidos",
});
assert.equal(conferidos.length, 2);
assert.ok(conferidos.some((item) => item.situacao === "invalidado"));

const pagina = paginarDocsClienteRecebidos({ linhas: conferidos, pagina: 1, porPagina: 1 });
assert.equal(pagina.itens.length, 1);
assert.equal(pagina.temMais, true);
assert.equal(pagina.total, 2);

console.log("test-gestao-docs-cliente-recebidos: OK");
