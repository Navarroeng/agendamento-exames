import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { AlocacaoRegistro, LiberacaoRegistro, ObraRegistro, PlataformaRegistro } from "../lib/gestao-plataformas";
import {
  FILTRO_COLABORADOR_VAZIO,
  FILTRO_SEM_OBRA_ATUAL,
  FILTRO_SEM_PLATAFORMA,
  TAMANHO_PAGINA_COLABORADORES,
  etiquetaObraPortal,
  exibirSituacaoColaboradorPortal,
  filtrarColaboradoresPortal,
  montarColaboradoresPortal,
  obrasDoFiltroPortal,
  paginarColaboradoresPortal,
  resumoObrasAtuaisPortal,
  rotuloSemObraAtualPortal,
  statusDocumentacaoListaPortal,
  textoHistoricoObrasPortal,
  textoSemObraAtual,
} from "../lib/portal-agrovias-colaboradores";

const hoje = "2026-12-07";

function obra(parcial: Partial<ObraRegistro> & Pick<ObraRegistro, "id" | "nome">): ObraRegistro {
  return {
    plataformaId: null,
    empresaResponsavel: "Interna",
    inicioPrevisto: null,
    responsavelAcompanhamento: "Interno",
    ...parcial,
  };
}

const base = montarColaboradoresPortal({
  hoje,
  colaboradores: [
    { id: "c1", nome: "João Ávila", cargo: "Operador", situacao: "ativo", situacaoLabel: "Ativo", cpfDigits: "52998224725" },
    { id: "c2", nome: "Francisco", cargo: "Ajudante", situacao: "demitido", situacaoLabel: "Demitido", cpfDigits: "" },
    { id: "c3", nome: "Ana", cargo: "Técnica", situacao: "ativo", situacaoLabel: "Ativo", cpfDigits: "39053344705" },
    { id: "c4", nome: "Pedro", cargo: "Encarregado", situacao: "ativo", situacaoLabel: "Ativo", cpfDigits: "11144477735" },
  ],
  plataformas: [
    { id: "p1", nome: "Norte", linkAcesso: "https://norte.exemplo", arquivadaEm: null },
    { id: "p2", nome: "Sul", linkAcesso: "", arquivadaEm: null },
  ] satisfies PlataformaRegistro[],
  obras: [
    obra({ id: "o1", nome: "Ponte", plataformaId: "p1" }),
    obra({ id: "o2", nome: "Acesso", plataformaId: null }),
    obra({ id: "o3", nome: "Galpão", plataformaId: "p2" }),
  ],
  alocacoes: [
    { id: "a1", obraId: "o1", colaboradorId: "c1", encerradaEm: null, inicioAtividades: "2026-08-01", fimAtividades: "2026-12-20" },
    { id: "a2", obraId: "o2", colaboradorId: "c1", encerradaEm: null, inicioAtividades: "2026-09-01", fimAtividades: null },
    { id: "a3", obraId: "o3", colaboradorId: "c2", encerradaEm: "2026-11-01", inicioAtividades: "2026-07-01", fimAtividades: "2026-11-01" },
    { id: "a4", obraId: "o1", colaboradorId: "c4", encerradaEm: null, inicioAtividades: "2026-10-01", fimAtividades: null },
  ] satisfies AlocacaoRegistro[],
  liberacoes: [
    { id: "l1", obraId: "o1", colaboradorId: "c1", liberadoEm: "2026-08-02", responsavel: "Ana" },
  ] satisfies LiberacaoRegistro[],
});

const joao = base.colaboradores.find((item) => item.id === "c1");
const francisco = base.colaboradores.find((item) => item.id === "c2");
const ana = base.colaboradores.find((item) => item.id === "c3");
const pedro = base.colaboradores.find((item) => item.id === "c4");
assert.ok(joao && francisco && ana && pedro);
assert.deepEqual(joao.atuais.map((item) => etiquetaObraPortal(item.obra, item.plataforma)), [
  "Ponte · Norte",
  "Acesso",
]);
assert.equal(joao.atuais[0]?.situacao, "termino_previsto");
assert.equal(joao.liberado, true);
assert.equal(textoSemObraAtual(francisco.anteriores), "Sem obra atual · 1 obra anterior");
assert.equal(francisco.atuais.length, 0);
assert.equal(textoSemObraAtual(ana.anteriores), "Sem obra vinculada");
assert.equal("empresaResponsavel" in joao, false);
assert.equal("responsavel" in joao, false);

const porNome = filtrarColaboradoresPortal(base.colaboradores, {
  ...FILTRO_COLABORADOR_VAZIO,
  busca: "joao avila",
});
assert.deepEqual(porNome.map((item) => item.id), ["c1"]);

const porCpf = filtrarColaboradoresPortal(base.colaboradores, {
  ...FILTRO_COLABORADOR_VAZIO,
  busca: "529.982.247-25",
});
assert.deepEqual(porCpf.map((item) => item.id), ["c1"]);
const porCpfTrecho = filtrarColaboradoresPortal(base.colaboradores, {
  ...FILTRO_COLABORADOR_VAZIO,
  busca: "390533",
});
assert.deepEqual(porCpfTrecho.map((item) => item.id), ["c3"]);

const porObraAtual = filtrarColaboradoresPortal(base.colaboradores, {
  ...FILTRO_COLABORADOR_VAZIO,
  busca: "galpao",
});
assert.deepEqual(porObraAtual.map((item) => item.id), []);
const porHistorico = filtrarColaboradoresPortal(base.colaboradores, {
  ...FILTRO_COLABORADOR_VAZIO,
  busca: "galpão",
  incluirHistorico: true,
});
assert.deepEqual(porHistorico.map((item) => item.id), ["c2"]);
assert.equal(porHistorico[0]?.historicoEncontrado[0]?.obra, "Galpão");

const porCargo = filtrarColaboradoresPortal(base.colaboradores, {
  ...FILTRO_COLABORADOR_VAZIO,
  busca: "encarregado",
  plataformaId: "p1",
});
assert.deepEqual(porCargo.map((item) => item.id), ["c4"]);
assert.equal(
  filtrarColaboradoresPortal(base.colaboradores, {
    ...FILTRO_COLABORADOR_VAZIO,
    busca: "Francisco",
    incluirHistorico: true,
  })[0]?.historicoEncontrado.length,
  0
);
const historicoPlataforma = filtrarColaboradoresPortal(base.colaboradores, {
  ...FILTRO_COLABORADOR_VAZIO,
  plataformaId: "p2",
  incluirHistorico: true,
});
assert.deepEqual(historicoPlataforma.map((item) => item.id), ["c2"]);
assert.equal(historicoPlataforma[0]?.historicoEncontrado[0]?.obra, "Galpão");

const norte = filtrarColaboradoresPortal(base.colaboradores, {
  ...FILTRO_COLABORADOR_VAZIO,
  plataformaId: "p1",
  situacaoColaborador: "ativo",
  situacaoAlocacao: "liberado",
});
assert.deepEqual(norte.map((item) => item.id), ["c1"]);

const semObra = filtrarColaboradoresPortal(base.colaboradores, {
  ...FILTRO_COLABORADOR_VAZIO,
  obraId: FILTRO_SEM_OBRA_ATUAL,
});
assert.deepEqual(semObra.map((item) => item.id).sort(), ["c2", "c3"]);

const semPlataforma = filtrarColaboradoresPortal(base.colaboradores, {
  ...FILTRO_COLABORADOR_VAZIO,
  plataformaId: FILTRO_SEM_PLATAFORMA,
});
assert.deepEqual(semPlataforma.map((item) => item.id), ["c1"]);

assert.deepEqual(
  obrasDoFiltroPortal(base.opcoes.obras, "p1").map((item) => item.id),
  ["o1"]
);
assert.deepEqual(
  obrasDoFiltroPortal(base.opcoes.obras, FILTRO_SEM_PLATAFORMA).map((item) => item.id),
  ["o2"]
);

const pagina = paginarColaboradoresPortal(
  filtrarColaboradoresPortal(base.colaboradores, FILTRO_COLABORADOR_VAZIO),
  2,
  1
);
assert.equal(pagina[0]?.id, "c2");
assert.equal(TAMANHO_PAGINA_COLABORADORES >= base.colaboradores.length, true);

assert.equal(rotuloSemObraAtualPortal(), "Sem obra atual");
assert.equal(textoHistoricoObrasPortal(0), null);
assert.equal(textoHistoricoObrasPortal(1), "1 obra anterior");
assert.equal(textoHistoricoObrasPortal(2), "2 obras anteriores");
assert.equal(exibirSituacaoColaboradorPortal(""), true);
assert.equal(exibirSituacaoColaboradorPortal("ativo"), false);
assert.equal(statusDocumentacaoListaPortal(true), "liberado");
assert.equal(statusDocumentacaoListaPortal(false), "pendente");
assert.equal(statusDocumentacaoListaPortal(null), null);

const obrasJoao = resumoObrasAtuaisPortal(joao.atuais);
assert.equal(obrasJoao.principal?.obra, "Ponte");
assert.equal(obrasJoao.extrasLabel, "+1 obra");
assert.equal(resumoObrasAtuaisPortal(ana.atuais).principal, null);

const lista = readFileSync(join(process.cwd(), "components/portal-agrovias/PortalListaColaboradores.tsx"), "utf8");
assert.match(lista, /Buscar por nome, CPF, cargo, obra ou plataforma/);
assert.match(lista, /Incluir histórico/);
assert.match(lista, /Não foi possível carregar os colaboradores/);
assert.match(lista, /Nenhum colaborador neste filtro/);
assert.match(lista, /break-words/);
assert.match(lista, /Ver ficha →/);
assert.match(lista, /colaboradores-resumo/);
assert.match(lista, /Liberado/);
assert.match(lista, /Pendente/);
assert.doesNotMatch(lista, /max-h-\[calc\(100vh-280px\)\]/);
assert.doesNotMatch(lista, /\.cpf/);
assert.match(lista, /focus-visible:ring-\[#c9972b\]/);

const rotaResumo = readFileSync(
  join(process.cwd(), "app/api/portal-agrovias/colaboradores-resumo/route.ts"),
  "utf8"
);
assert.match(rotaResumo, /resumoLinhasColaboradoresPortal/);

console.log("portal colaboradores ok");
