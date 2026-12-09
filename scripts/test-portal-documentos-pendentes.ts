import assert from "node:assert/strict";
import {
  agruparPendenciasDocumentais,
  categoriasPendentesDoColaborador,
  filtrarGruposPendencias,
  montarPendenciasCategoriasRh,
  totaisPendenciasDocumentais,
  type DocumentoRhPendenciaFonte,
} from "../lib/portal-documentos-pendentes";

function doc(
  parcial: Partial<DocumentoRhPendenciaFonte> & Pick<DocumentoRhPendenciaFonte, "id" | "colaboradorId" | "identificacao">
): DocumentoRhPendenciaFonte {
  return {
    categoria: null,
    situacao: "recebido",
    temArquivo: false,
    vigente: true,
    removidoEm: null,
    substituidoEm: null,
    ...parcial,
  };
}

const semArquivos = categoriasPendentesDoColaborador([]);
assert.equal(semArquivos.length, 8);
assert.ok(semArquivos.includes("aso_assinado"));
assert.ok(semArquivos.includes("cnh"));

const comRg = categoriasPendentesDoColaborador([
  doc({
    id: "1",
    colaboradorId: "c1",
    identificacao: "RG",
    categoria: "rg",
    temArquivo: true,
    situacao: "conferido",
  }),
]);
assert.equal(comRg.includes("rg"), false);
assert.equal(comRg.length, 7);

const removido = categoriasPendentesDoColaborador([
  doc({
    id: "1",
    colaboradorId: "c1",
    identificacao: "RG",
    categoria: "rg",
    temArquivo: true,
    vigente: false,
    removidoEm: "2026-12-01",
  }),
]);
assert.ok(removido.includes("rg"));

const cnhNao = categoriasPendentesDoColaborador([
  doc({
    id: "1",
    colaboradorId: "c1",
    identificacao: "CNH",
    categoria: "cnh",
    situacao: "nao_aplicavel",
    vigente: true,
  }),
]);
assert.equal(cnhNao.includes("cnh"), false);

const itens = montarPendenciasCategoriasRh({
  colaboradores: [
    { id: "c1", nome: "Ana", cargo: "Motorista", situacao: "ativo", cpfDigits: "123" },
    { id: "c2", nome: "Bruno", cargo: "Auxiliar", situacao: "demitido", cpfDigits: "456" },
  ],
  documentosRh: [
    doc({
      id: "rg",
      colaboradorId: "c1",
      identificacao: "RG",
      categoria: "rg",
      temArquivo: true,
      situacao: "conferido",
    }),
  ],
});
assert.equal(itens.filter((item) => item.colaboradorId === "c1").length, 7);
assert.equal(itens.some((item) => item.colaboradorId === "c2"), false);
assert.equal(itens.find((item) => item.categoria === "cpf")?.situacao, "Não anexado");

const grupos = agruparPendenciasDocumentais({
  itens,
  colaboradores: [
    { id: "c1", nome: "Ana", cargo: "Motorista", situacao: "ativo", cpfDigits: "123", cpfMascarado: "***.123" },
  ],
  alocacoes: [
    {
      id: "a1",
      obraId: "o1",
      colaboradorId: "c1",
      encerradaEm: null,
      inicioAtividades: "2026-01-01",
      fimAtividades: null,
    },
  ],
  obras: [
    {
      id: "o1",
      plataformaId: "p1",
      nome: "Obra Norte",
      empresaResponsavel: "",
      inicioPrevisto: null,
      responsavelAcompanhamento: "",
    },
  ],
  plataformas: [{ id: "p1", nome: "Plataforma A", linkAcesso: "", arquivadaEm: null }],
  hoje: "2026-12-09",
});
assert.equal(grupos.length, 1);
assert.equal(grupos[0].obraAtual, "Obra Norte");
assert.equal(grupos[0].plataformaAtual, "Plataforma A");
assert.equal(totaisPendenciasDocumentais(grupos).documentos, 7);

const filtrado = filtrarGruposPendencias({
  grupos,
  busca: "norte",
  categorias: ["cpf"],
  obraIds: [],
  plataformaIds: [],
  incluirDemitidos: false,
});
assert.equal(filtrado.length, 1);
assert.equal(filtrado[0].quantidade, 1);

console.log("portal documentos pendentes ok");
