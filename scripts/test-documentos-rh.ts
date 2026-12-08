import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ANEXO_GESTAO_MAX_BYTES } from "../lib/gestao-plataformas";
import {
  CATEGORIAS_DOCUMENTO_RH,
  categoriaClaraDocumentoRh,
  montarDocumentosRh,
  validarAnexoDocumentoRh,
  type DocumentoRhVisao,
} from "../lib/documentos-rh";

const raiz = process.cwd();

function doc(parcial: Partial<DocumentoRhVisao> & Pick<DocumentoRhVisao, "id" | "identificacao">): DocumentoRhVisao {
  return {
    colaboradorId: "pessoa",
    categoria: null,
    incluidoEm: "2026-12-01T12:00:00.000Z",
    arquivoNome: "",
    temArquivo: false,
    situacao: "recebido",
    observacao: null,
    enviadoEm: null,
    enviadoPor: null,
    origem: null,
    vigente: true,
    ...parcial,
  };
}

const nomes = CATEGORIAS_DOCUMENTO_RH.map((item) => item.nome);
assert.deepEqual(nomes, [
  "ASO Assinado",
  "Comprovante de Registro",
  "Ficha de EPIs assinada",
  "Foto 3x4",
  "O.S.",
  "RG",
  "CPF",
  "CNH",
]);

assert.equal(categoriaClaraDocumentoRh("ASO Assinado"), "aso_assinado");
assert.equal(categoriaClaraDocumentoRh("O.S."), "os");
assert.equal(categoriaClaraDocumentoRh("OS"), "os");
assert.equal(categoriaClaraDocumentoRh("Ficha de EPIs assinada"), "ficha_epis");
assert.equal(categoriaClaraDocumentoRh("foto 3 x 4"), "foto_3x4");
assert.equal(categoriaClaraDocumentoRh("ASO"), null);
assert.equal(categoriaClaraDocumentoRh("RG frente"), null);

const lista = montarDocumentosRh([
  doc({ id: "rg-1", identificacao: "RG", arquivoNome: "frente.jpg", temArquivo: true, enviadoEm: "2026-12-02T15:00:00.000Z" }),
  doc({ id: "rg-2", identificacao: "RG", arquivoNome: "verso.jpg", temArquivo: true, enviadoEm: "2026-12-03T15:00:00.000Z" }),
  doc({
    id: "rg-antigo",
    identificacao: "RG",
    arquivoNome: "antigo.jpg",
    temArquivo: true,
    vigente: false,
    enviadoEm: "2026-11-01T15:00:00.000Z",
  }),
  doc({ id: "aso", identificacao: "ASO", arquivoNome: "aso.pdf", temArquivo: true }),
  doc({ id: "contrato", identificacao: "Contrato", arquivoNome: "contrato.pdf", temArquivo: true }),
  doc({ id: "pedido", identificacao: "CPF", situacao: "aguardando_envio" }),
  doc({
    id: "assinado",
    identificacao: "ASO Assinado",
    categoria: "aso_assinado",
    arquivoNome: "aso-assinado.pdf",
    temArquivo: true,
    situacao: "conferido",
    origem: "agrovias",
  }),
]);

assert.deepEqual(lista.categorias.map((item) => item.nome), nomes);
const rg = lista.categorias.find((item) => item.id === "rg");
assert.deepEqual(rg?.arquivos.map((item) => item.id), ["rg-2", "rg-1"]);
assert.deepEqual(rg?.historico.map((item) => item.id), ["rg-antigo"]);
assert.equal(lista.categorias.find((item) => item.id === "cpf")?.arquivos.length, 0);
assert.deepEqual(lista.solicitacoes.map((item) => item.id), ["pedido"]);
assert.deepEqual(lista.outros.arquivos.map((item) => item.id), ["aso", "contrato"]);
assert.equal(lista.categorias.find((item) => item.id === "aso_assinado")?.arquivos[0]?.situacao, "conferido");

assert.equal(validarAnexoDocumentoRh({ nome: "rg.jpg", tipo: "image/jpeg", tamanho: 20 }), null);
assert.equal(validarAnexoDocumentoRh({ nome: "rg.png", tipo: "", tamanho: 20 }), null);
assert.equal(
  validarAnexoDocumentoRh({ nome: "rg.webp", tipo: "image/webp", tamanho: 20 }),
  "Envie um arquivo PDF, JPG ou PNG."
);
assert.equal(
  validarAnexoDocumentoRh({ nome: "rg.pdf", tipo: "image/png", tamanho: 20 }),
  "Envie um arquivo PDF, JPG ou PNG."
);
assert.equal(
  validarAnexoDocumentoRh({ nome: "rg.pdf", tipo: "application/pdf", tamanho: ANEXO_GESTAO_MAX_BYTES + 1 }),
  "O arquivo precisa ter até 10 MB."
);

const portal = readFileSync(join(raiz, "components/portal-agrovias/PortalAgroviasPage.tsx"), "utf8");
const ficha = readFileSync(join(raiz, "components/gestao-plataformas/GestaoFichaColaborador.tsx"), "utf8");
const painel = readFileSync(join(raiz, "components/gestao-plataformas/GestaoFichaPainel.tsx"), "utf8");
const anexos = readFileSync(join(raiz, "services/gestao-plataformas-anexos.server.ts"), "utf8");
const portalServidor = readFileSync(join(raiz, "services/acesso-externo-agrovias.server.ts"), "utf8");
assert.match(portal, /ListaDocumentosRh/);
assert.match(portal, /manterAba/);
assert.match(portal, /if \(!opcoes\?\.manterAba\)/);
assert.match(ficha, /ListaDocumentosRh/);
assert.match(painel, /ListaDocumentosRh/);
assert.match(anexos, /origem: "navarro"/);
assert.match(portalServidor, /origem: "agrovias"/);
assert.match(anexos, /vigente: false/);
assert.doesNotMatch(anexos, /gestao_plataforma_asos/);
assert.match(readFileSync(join(raiz, "lib/gestao-plataformas.ts"), "utf8"), /webp/);

console.log("documentos de RH ok");
