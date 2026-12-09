import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  chaveCachePortal,
  invalidarFichaCachePortal,
  lerFichaCachePortal,
  limparCachePortal,
  mesclarFichaCachePortal,
} from "../lib/portal-agrovias-cache-cliente";
import {
  abasParaAtualizarAposDocumentoRh,
  decidirFonteRhAposUploadModal,
  deveAplicarRespostaAbaFicha,
  deveUsarCacheAbaFicha,
} from "../lib/portal-agrovias-docs-sync";
import { extrairPedacoFicha } from "../lib/portal-agrovias-ficha-merge";

limparCachePortal();
const chave = chaveCachePortal("user-teste", "cliente-teste");
const colaborador = { id: "c-francisco", nome: "Francisco Teste", cargo: "Ajudante" };

// 1) Abrir ficha e carregar Documentos de RH (cache sem CPF).
mesclarFichaCachePortal(chave, colaborador.id, {
  ...extrairPedacoFicha(
    {
      colaborador,
      documentos: [
        {
          id: "rg1",
          colaboradorId: colaborador.id,
          identificacao: "RG",
          categoria: "rg",
          temArquivo: true,
          vigente: true,
        },
      ],
      agendamentosAso: [],
    } as Record<string, unknown>,
    "rh"
  ),
  _aba_rh: true,
});
const cacheAposAbrir = lerFichaCachePortal(chave, colaborador.id);
assert.ok(deveUsarCacheAbaFicha({ cache: cacheAposAbrir, aba: "rh" }));
assert.equal(((cacheAposAbrir!.documentos as unknown[]) ?? []).length, 1);

// 2) Fechar a ficha (cache permanece).
assert.ok(lerFichaCachePortal(chave, colaborador.id));

// 3) Anexar pelo modal → invalidar cache do colaborador.
invalidarFichaCachePortal(chave, colaborador.id);
const cacheAposUpload = lerFichaCachePortal(chave, colaborador.id);
assert.equal(cacheAposUpload, null);
assert.equal(
  decidirFonteRhAposUploadModal({
    cacheAntesDoUpload: cacheAposAbrir,
    cacheAposInvalidacao: cacheAposUpload,
  }),
  "rede"
);

// 4) Abrir a ficha imediatamente: sem cache de RH, deve ir à rede.
assert.equal(deveUsarCacheAbaFicha({ cache: cacheAposUpload, aba: "rh" }), false);

// 5) Substituir/remover: após invalidação, abas RH (+ ASOs quando ASO) recarregam.
assert.deepEqual(
  abasParaAtualizarAposDocumentoRh({
    categoria: "cpf",
    abaAtual: "rh",
    fichaAbertaParaColaborador: true,
  }),
  ["rh", "asos"]
);
assert.deepEqual(
  abasParaAtualizarAposDocumentoRh({
    categoria: "aso_assinado",
    abaAtual: "obras",
    fichaAbertaParaColaborador: true,
  }),
  ["rh", "asos"]
);
assert.deepEqual(
  abasParaAtualizarAposDocumentoRh({
    categoria: "cpf",
    abaAtual: "obras",
    fichaAbertaParaColaborador: false,
  }),
  []
);

// 6) Resposta antiga chegando depois do envio não aplica.
assert.equal(
  deveAplicarRespostaAbaFicha({
    pedidoAtual: 4,
    pedidoResposta: 3,
    geracaoAtual: 2,
    geracaoResposta: 1,
  }),
  false
);
assert.equal(
  deveAplicarRespostaAbaFicha({
    pedidoAtual: 4,
    pedidoResposta: 4,
    geracaoAtual: 2,
    geracaoResposta: 2,
  }),
  true
);

// Sem invalidação, o bug antigo reapareceria.
assert.equal(
  decidirFonteRhAposUploadModal({
    cacheAntesDoUpload: cacheAposAbrir,
    cacheAposInvalidacao: cacheAposAbrir,
  }),
  "cache"
);

const raiz = process.cwd();
const pagina = readFileSync(join(raiz, "components/portal-agrovias/PortalAgroviasPage.tsx"), "utf8");
const modal = readFileSync(join(raiz, "components/portal-agrovias/ModalDocumentosPendentes.tsx"), "utf8");
const visao = readFileSync(join(raiz, "components/portal-agrovias/PortalVisaoGeral.tsx"), "utf8");
assert.match(pagina, /sincronizarAposDocumentoRh/);
assert.match(pagina, /invalidarFichaCachePortal/);
assert.match(pagina, /geracaoDocumentosRh/);
assert.match(pagina, /modalDocsRefresh/);
assert.match(modal, /onDocumentoAlterado/);
assert.match(modal, /recargaExterna/);
assert.match(visao, /onDocumentoRhAlterado/);
assert.match(visao, /recargaPendencias/);

console.log("portal docs sync ficha ok");
