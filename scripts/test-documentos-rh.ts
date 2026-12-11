import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ANEXO_GESTAO_MAX_BYTES } from "../lib/gestao-plataformas";
import {
  arquivoEhImagemFoto3x4,
  CATEGORIAS_DOCUMENTO_RH,
  encontrarFoto3x4Vigente,
  categoriaClaraDocumentoRh,
  acoesArquivoDocumentoRh,
  acoesCategoriaDocumentoRh,
  aplicarRemocaoDocumentoRh,
  avaliarAcessoRemocaoRh,
  descricaoRemocaoRh,
  documentosAposConfirmacaoRemocao,
  erroArquivoVigenteRh,
  lerRemocaoDocumentoRh,
  mensagemOrganizacaoCategoriaRh,
  midiaDocumentoRh,
  montarDocumentosRh,
  resultadoUrlRh,
  validarAnexoDocumentoRh,
  zoomPreviaRh,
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
    agendamentoId: null,
    substituidoEm: null,
    removidoEm: null,
    removidoPor: null,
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
assert.match(
  mensagemOrganizacaoCategoriaRh((rg?.arquivos ?? []).map((item) => item.arquivoNome)) ?? "",
  /verso\.jpg, frente\.jpg/
);
assert.equal(mensagemOrganizacaoCategoriaRh(["rg.jpg"]), null);
const removidos = aplicarRemocaoDocumentoRh(
  [
    doc({ id: "rg-atual", identificacao: "RG", arquivoNome: "atual.jpg", temArquivo: true, enviadoEm: "2026-12-04T15:00:00.000Z" }),
    doc({
      id: "rg-antigo-2",
      identificacao: "RG",
      arquivoNome: "antigo-2.jpg",
      temArquivo: true,
      vigente: false,
      enviadoEm: "2026-10-01T15:00:00.000Z",
    }),
  ],
  "rg-atual",
  { em: "2026-12-09T15:00:00.000Z", por: "Maria" }
);
assert.equal(removidos.find((item) => item.id === "rg-atual")?.vigente, false);
assert.equal(removidos.find((item) => item.id === "rg-antigo-2")?.vigente, false);
assert.equal(removidos.find((item) => item.id === "rg-atual")?.removidoPor, "Maria");
const aposRemocao = montarDocumentosRh(removidos);
assert.equal(aposRemocao.categorias.find((item) => item.id === "rg")?.arquivos.length, 0);
assert.deepEqual(
  aposRemocao.categorias.find((item) => item.id === "rg")?.historico.map((item) => item.id),
  ["rg-atual", "rg-antigo-2"]
);
assert.equal(
  descricaoRemocaoRh({ removidoEm: "2026-12-09T15:00:00.000Z", removidoPor: "Maria" })?.includes("Maria"),
  true
);
assert.deepEqual(
  lerRemocaoDocumentoRh({
    vigente: false,
    substituido_em: "2026-12-09T15:00:00.000Z",
    observacao: "Removido por Maria.",
  }),
  { removidoEm: "2026-12-09T15:00:00.000Z", removidoPor: "Maria" }
);
const dois = aplicarRemocaoDocumentoRh(
  [
    doc({ id: "a", identificacao: "CPF", arquivoNome: "a.jpg", temArquivo: true, categoria: "cpf" }),
    doc({ id: "b", identificacao: "CPF", arquivoNome: "b.jpg", temArquivo: true, categoria: "cpf", enviadoEm: "2026-12-08T15:00:00.000Z" }),
  ],
  "a",
  { em: "2026-12-09T15:00:00.000Z", por: "João" }
);
assert.equal(dois.find((item) => item.id === "b")?.vigente, true);
assert.equal(montarDocumentosRh(dois).categorias.find((item) => item.id === "cpf")?.arquivos.length, 1);
const cancelada = documentosAposConfirmacaoRemocao(
  [doc({ id: "rg-atual", identificacao: "RG", arquivoNome: "atual.jpg", temArquivo: true })],
  "rg-atual",
  false,
  { em: "2026-12-09T15:00:00.000Z", por: "Maria" }
);
assert.equal(cancelada[0]?.vigente, true);
assert.equal(cancelada[0]?.removidoPor, null);
const rgComArquivo = acoesCategoriaDocumentoRh(1);
assert.equal(rgComArquivo.anexar, false);
assert.deepEqual(
  [rgComArquivo.visualizar, rgComArquivo.baixar, rgComArquivo.substituir, rgComArquivo.remover],
  [true, true, true, true]
);
const rgVazio = acoesCategoriaDocumentoRh(aposRemocao.categorias.find((item) => item.id === "rg")?.arquivos.length ?? 1);
assert.equal(rgVazio.anexar, true);
assert.equal(rgVazio.remover, false);
assert.equal(erroArquivoVigenteRh({ vigentes: [], substituirId: null }), null);
assert.equal(acoesArquivoDocumentoRh(false).remover, true);
assert.equal(acoesArquivoDocumentoRh(true).remover, false);
assert.equal(acoesArquivoDocumentoRh(true).substituir, false);
assert.deepEqual(
  avaliarAcessoRemocaoRh({
    encontrado: false,
    colaboradorConfere: false,
    arquivoPath: null,
    vigente: false,
    caminhoLiberado: false,
  }),
  { ok: false, status: 404, error: "Documento não encontrado." }
);
const semColaborador = avaliarAcessoRemocaoRh({
  encontrado: true,
  colaboradorConfere: false,
  arquivoPath: "cliente/rh/rg.pdf",
  vigente: true,
  caminhoLiberado: true,
});
assert.equal(semColaborador.ok, false);
if (!semColaborador.ok) assert.equal(semColaborador.status, 404);
const caminhoAlheio = avaliarAcessoRemocaoRh({
  encontrado: true,
  colaboradorConfere: true,
  arquivoPath: "outro-cliente/rh/rg.pdf",
  vigente: true,
  caminhoLiberado: false,
});
assert.equal(caminhoAlheio.ok, false);
if (!caminhoAlheio.ok) assert.equal(caminhoAlheio.status, 403);
assert.equal(avaliarAcessoRemocaoRh({
  encontrado: true,
  colaboradorConfere: true,
  arquivoPath: "cliente/rh/rg.pdf",
  vigente: true,
  caminhoLiberado: true,
}).ok, true);
assert.equal(erroArquivoVigenteRh({ vigentes: [], substituirId: null }), null);
assert.equal(
  erroArquivoVigenteRh({ vigentes: [{ id: "rg-1", nome: "rg.jpg" }], substituirId: null }),
  "Esta categoria já tem um arquivo vigente."
);
assert.equal(
  erroArquivoVigenteRh({ vigentes: [{ id: "rg-1", nome: "rg.jpg" }], substituirId: "rg-1" }),
  null
);
assert.equal(
  erroArquivoVigenteRh({ vigentes: [{ id: "rg-1", nome: "rg.jpg" }], substituirId: "outro" }),
  "Este arquivo não pode ser substituído."
);
assert.match(
  erroArquivoVigenteRh({
    vigentes: [
      { id: "rg-2", nome: "verso.jpg" },
      { id: "rg-1", nome: "frente.jpg" },
    ],
    substituirId: null,
  }) ?? "",
  /verso\.jpg, frente\.jpg/
);
assert.equal(
  erroArquivoVigenteRh({
    vigentes: [
      { id: "rg-2", nome: "verso.jpg" },
      { id: "rg-1", nome: "frente.jpg" },
    ],
    substituirId: "rg-1",
  }),
  null
);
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

assert.equal(midiaDocumentoRh("foto.png"), "imagem");
assert.equal(midiaDocumentoRh("foto.jpg"), "imagem");
assert.equal(midiaDocumentoRh("aso.pdf"), "pdf");
assert.equal(zoomPreviaRh(1, "mais"), 1.5);
assert.equal(zoomPreviaRh(1.5, "mais"), 2);
assert.equal(zoomPreviaRh(2, "mais"), 3);
assert.equal(zoomPreviaRh(3, "mais"), 3);
assert.equal(zoomPreviaRh(2, "menos"), 1.5);
assert.equal(zoomPreviaRh(1, "menos"), 1);
assert.equal(zoomPreviaRh(3, "ajustar"), 1);
assert.deepEqual(resultadoUrlRh({ ok: true, url: "https://arquivo" }), { url: "https://arquivo", erro: null });
assert.deepEqual(resultadoUrlRh({ ok: false, url: "https://arquivo", erro: "Sem acesso" }), {
  url: null,
  erro: "Sem acesso",
});
assert.equal(resultadoUrlRh({ ok: true, url: "" }).erro, "Não foi possível abrir o arquivo.");

const previa = readFileSync(join(raiz, "components/documentos-rh/PreviaDocumentoRh.tsx"), "utf8");
const listaFonte = readFileSync(join(raiz, "components/documentos-rh/ListaDocumentosRh.tsx"), "utf8");
const envio = readFileSync(join(raiz, "components/documentos-rh/envio-gestao.ts"), "utf8");
const abrirPortal = portal.match(/async function abrirArquivo[\s\S]*?\n  async function baixarPublicacao/)?.[0] ?? "";
assert.match(previa, /data-previa-rh/);
assert.match(previa, /Carregando…/);
assert.match(previa, /Tentar novamente/);
assert.match(previa, /Renovar acesso/);
assert.match(previa, /<iframe/);
assert.match(previa, /zoomPreviaRh/);
assert.match(listaFonte, /PreviaDocumentoRh/);
assert.match(listaFonte, /onVisualizar/);
assert.match(listaFonte, /mensagemOrganizacaoCategoriaRh/);
assert.match(listaFonte, /data-confirmacao-rh/);
assert.match(listaFonte, /Remover/);
assert.match(listaFonte, /Etiqueta/);
assert.match(listaFonte, /Anexado/);
assert.match(listaFonte, /Pendente/);
assert.match(listaFonte, /LINHA_RH/);
assert.match(listaFonte, /IconEye/);
assert.match(listaFonte, /BOTAO_REMOVER/);
assert.doesNotMatch(listaFonte, /MenuAcoes/);
assert.doesNotMatch(listaFonte, /Substituir/);
assert.doesNotMatch(listaFonte, /BotaoBaixar/);
const painelAsos = readFileSync(join(raiz, "components/documentos-rh/PainelAsosAssinados.tsx"), "utf8");
assert.match(painelAsos, /ASOs por atendimento/);
assert.match(painelAsos, /ASOs emitidos/);
assert.match(painelAsos, /Nenhum ASO emitido disponibilizado/);
assert.match(painelAsos, /MenuAcoes/);
assert.doesNotMatch(painelAsos, /ASOs assinados/);
assert.doesNotMatch(painelAsos, /ASOs disponibilizados/);
assert.doesNotMatch(listaFonte, /Adicionar arquivo/);
assert.doesNotMatch(listaFonte, /Versões anteriores/);
assert.doesNotMatch(listaFonte, /grupo\.historico/);
assert.doesNotMatch(listaFonte, /descricaoRemocaoRh/);
assert.match(listaFonte, /acoesCategoriaDocumentoRh/);
assert.match(listaFonte, /arquivo:\$\{id\}/);
const marcar = anexos.match(/export async function marcarDocumentoRhRemovido[\s\S]*?\nexport async function removerDocumentoRhGestao/)?.[0] ?? "";
assert.match(marcar, /avaliarAcessoRemocaoRh/);
assert.match(marcar, /vigente: false/);
assert.doesNotMatch(marcar, /vigente: true/);
assert.match(marcar, /arquivoRhLiberado/);
assert.match(readFileSync(join(raiz, "app/api/gestao-plataformas/anexos/route.ts"), "utf8"), /requireClientesStaffActor/);
assert.match(readFileSync(join(raiz, "app/api/gestao-plataformas/anexos/route.ts"), "utf8"), /export async function DELETE/);
assert.match(portalServidor, /resolverAcessoExternoAgrovias/);
assert.match(readFileSync(join(raiz, "app/api/portal-agrovias/documento/route.ts"), "utf8"), /export async function DELETE/);
assert.match(portal, /confirmacaoDocumentoRhAberta\(\)/);
assert.match(portal, /method: "DELETE"/);
assert.match(portal, /atualizarDocumentosRh/);
assert.match(ficha, /confirmacaoDocumentoRhAberta\(\)/);
assert.match(painel, /confirmacaoDocumentoRhAberta\(\)/);
assert.match(readFileSync(join(raiz, "supabase/migrations/174_documento_rh_remocao.sql"), "utf8"), /removido_em/);
assert.match(anexos, /publicar_documento_rh_vigente/);
assert.match(anexos, /erroArquivoVigenteRh/);
assert.match(anexos, /A versão anterior foi mantida/);
const migrationRh = readFileSync(join(raiz, "supabase/migrations/173_documento_rh_um_vigente.sql"), "utf8");
assert.match(migrationRh, /pg_advisory_xact_lock/);
assert.match(migrationRh, /documento_rh_impedir_segundo_vigente/);
assert.match(migrationRh, /Não altera nem apaga linhas já gravadas/);
assert.match(migrationRh, /idx_gestao_plataforma_documentos_rh_um_vigente/);
assert.doesNotMatch(envio, /window\.open/);
assert.match(envio, /resultadoUrlRh/);
assert.match(abrirPortal, /resultadoUrlRh/);
assert.doesNotMatch(abrirPortal, /window\.open/);
assert.match(portal, /previaDocumentoRhAberta\(\)/);
assert.match(ficha, /previaDocumentoRhAberta\(\)/);
assert.match(painel, /previaDocumentoRhAberta\(\)/);
assert.match(anexos, /caminhoAnexoGestaoPermitido/);
assert.match(anexos, /createSignedUrl\(path, 120/);
assert.match(portalServidor, /colaboradorDoEscopo/);
assert.match(portalServidor, /arquivoRhLiberado/);
assert.match(portalServidor, /createSignedUrl\(path, 120/);

// --- Foto 3×4 no cabeçalho da Ficha do colaborador ---
assert.equal(arquivoEhImagemFoto3x4("IMG_9821.JPG", "image/jpeg"), true);
assert.equal(arquivoEhImagemFoto3x4("retrato.png", null), true);
assert.equal(arquivoEhImagemFoto3x4("documento.pdf", "application/pdf"), false);
assert.equal(arquivoEhImagemFoto3x4("foto.pdf", null), false);

const listaFotos = [
  {
    id: "antiga",
    colaboradorId: "col-1",
    categoria: "foto_3x4",
    identificacao: "Foto 3x4",
    vigente: false,
    arquivoPath: "cli/rh/antiga.jpg",
    arquivoNome: "antiga.jpg",
    arquivoTipo: "image/jpeg",
    enviadoEm: "2026-12-01T10:00:00Z",
  },
  {
    id: "nova",
    colaboradorId: "col-1",
    categoria: "foto_3x4",
    identificacao: "Foto 3x4",
    vigente: true,
    arquivoPath: "cli/rh/IMG_4432.PNG",
    arquivoNome: "IMG_4432.PNG",
    arquivoTipo: "image/png",
    enviadoEm: "2026-12-10T10:00:00Z",
  },
  {
    id: "pdf-col-2",
    colaboradorId: "col-2",
    categoria: "foto_3x4",
    identificacao: "Foto 3x4",
    vigente: true,
    arquivoPath: "cli/rh/foto.pdf",
    arquivoNome: "foto.pdf",
    arquivoTipo: "application/pdf",
    enviadoEm: "2026-12-10T10:00:00Z",
  },
];

assert.equal(encontrarFoto3x4Vigente(listaFotos, "col-1")?.id, "nova", "busca por categoria, independente do nome do arquivo");
assert.equal(encontrarFoto3x4Vigente(listaFotos, "col-2"), null, "PDF em Foto 3x4 usa avatar padrão");
assert.equal(encontrarFoto3x4Vigente(listaFotos, "col-3"), null, "colaborador sem foto usa avatar padrão");
assert.equal(
  encontrarFoto3x4Vigente(
    listaFotos.map((d) => (d.id === "nova" ? { ...d, vigente: false } : d)),
    "col-1"
  ),
  null,
  "após remoção volta ao avatar padrão"
);

const cardIdentificacao = readFileSync(
  join(raiz, "components/ficha-colaborador/FichaIdentificacao.tsx"),
  "utf8"
);
assert.match(cardIdentificacao, /object-cover object-center/);
assert.match(cardIdentificacao, /onError=/);
assert.match(cardIdentificacao, /RostoPadraoFicha/);
assert.match(ficha, /encontrarFoto3x4Vigente/);
assert.match(ficha, /setFoto3x4Url\(null\)/);
assert.match(portalServidor, /encontrarFoto3x4Vigente/);
assert.match(portalServidor, /createSignedUrl\(fotoDoc\.arquivoPath, 300\)/);

console.log("documentos de RH ok");
