import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FILTRO_SEM_PLATAFORMA, type AlocacaoRegistro, type LiberacaoRegistro, type ObraRegistro, type PlataformaRegistro, type RequisitoRegistro } from "../lib/gestao-plataformas";
import { detalheObraPortal, filtrarObrasPortal, montarListasPortal } from "../lib/portal-agrovias-obras";

const hoje = "2026-12-07";

function plataforma(parcial: Partial<PlataformaRegistro> & Pick<PlataformaRegistro, "id" | "nome">): PlataformaRegistro {
  return { linkAcesso: "", arquivadaEm: null, ...parcial };
}

function obra(parcial: Partial<ObraRegistro> & Pick<ObraRegistro, "id" | "nome">): ObraRegistro {
  return {
    plataformaId: null,
    empresaResponsavel: "Interna",
    inicioPrevisto: null,
    responsavelAcompanhamento: "Interno",
    ...parcial,
  };
}

function alocacao(parcial: Partial<AlocacaoRegistro> & Pick<AlocacaoRegistro, "id" | "obraId" | "colaboradorId">): AlocacaoRegistro {
  return { encerradaEm: null, inicioAtividades: null, fimAtividades: null, ...parcial };
}

function requisito(parcial: Partial<RequisitoRegistro> & Pick<RequisitoRegistro, "id" | "obraId" | "titulo">): RequisitoRegistro {
  return {
    abrangencia: "equipe",
    cargo: null,
    colaboradorId: null,
    tipo: "documento_sst",
    recorrente: false,
    competencia: null,
    responsavel: "Navarro",
    prazo: null,
    validade: null,
    postadoEm: null,
    situacao: "pendente",
    motivoRecusa: null,
    agendamentoId: null,
    certificadoId: null,
    ...parcial,
  };
}

const listas = montarListasPortal({
  hoje,
  plataformas: [
    plataforma({ id: "p1", nome: "Norte", linkAcesso: "https://norte.exemplo" }),
    plataforma({ id: "p2", nome: "Antiga", arquivadaEm: "2026-01-01" }),
  ],
  obras: [
    obra({ id: "o1", nome: "Ponte", plataformaId: "p1", inicioPrevisto: "2026-08-01" }),
    obra({ id: "o2", nome: "Acesso", plataformaId: null }),
    obra({ id: "o3", nome: "Arquivo", plataformaId: "p2" }),
  ],
  alocacoes: [
    alocacao({ id: "a1", obraId: "o1", colaboradorId: "c1", inicioAtividades: "2026-08-01" }),
    alocacao({ id: "a2", obraId: "o1", colaboradorId: "c2", encerradaEm: "2026-11-01T00:00:00Z", inicioAtividades: "2026-07-01", fimAtividades: "2026-11-01" }),
    alocacao({ id: "a3", obraId: "o9", colaboradorId: "c9" }),
    alocacao({ id: "a4", obraId: "o2", colaboradorId: "c4", fimAtividades: "2026-12-01" }),
  ],
  liberacoes: [
    { id: "l1", obraId: "o1", colaboradorId: "c1", liberadoEm: "2026-08-02", responsavel: "Ana" },
    { id: "l2", obraId: "o1", colaboradorId: "c1", liberadoEm: "2026-09-02", responsavel: "Ana" },
  ] satisfies LiberacaoRegistro[],
  requisitos: [
    requisito({ id: "r1", obraId: "o1", titulo: "NR-35", situacao: "pendente", prazo: "2026-12-20" }),
    requisito({ id: "r2", obraId: "o2", titulo: "ASO", situacao: "aprovado" }),
  ],
});

assert.deepEqual(
  listas.plataformas.map((item) => [item.nome, item.situacao, item.quantidadeObras]),
  [
    ["Norte", "Ativa", 1],
    ["Antiga", "Arquivada", 1],
  ]
);
assert.equal(listas.plataformas.some((item) => item.nome === "Sem plataforma"), false);
assert.equal(listas.obras.find((item) => item.id === "o2")?.plataforma, "Sem plataforma");
assert.equal(listas.obras.find((item) => item.id === "o1")?.vinculados, 1);
assert.equal(listas.obras.find((item) => item.id === "o1")?.liberados, 1);
assert.equal(listas.obras.find((item) => item.id === "o1")?.pendencias, 1);
assert.equal(listas.obras.find((item) => item.id === "o1")?.emAndamento, true);
assert.equal(listas.obras.find((item) => item.id === "o2")?.emAndamento, false);
assert.equal(listas.obras.find((item) => item.id === "o2")?.vinculados, 1);
assert.equal(listas.obras.find((item) => item.id === "o3")?.emAndamento, false);
assert.equal("empresaResponsavel" in listas.obras[0], false);
assert.equal("responsavel" in listas.plataformas[0], false);

const semPlataforma = filtrarObrasPortal({
  obras: listas.obras,
  busca: "",
  plataformaId: FILTRO_SEM_PLATAFORMA,
  situacao: "",
});
assert.deepEqual(semPlataforma.map((item) => item.id), ["o2"]);

const comPendencia = filtrarObrasPortal({
  obras: listas.obras,
  busca: "pon",
  plataformaId: "",
  situacao: "com_pendencia",
});
assert.deepEqual(comPendencia.map((item) => item.id), ["o1"]);

const semPendencia = filtrarObrasPortal({
  obras: listas.obras,
  busca: "",
  plataformaId: "p1",
  situacao: "sem_pendencia",
});
assert.deepEqual(semPendencia.map((item) => item.id), []);

const emAndamento = filtrarObrasPortal({
  obras: listas.obras,
  busca: "",
  plataformaId: "",
  situacao: "em_andamento",
});
assert.deepEqual(emAndamento.map((item) => item.id), ["o1"]);

const detalhe = detalheObraPortal({
  obra: obra({ id: "o1", nome: "Ponte", plataformaId: "p1", inicioPrevisto: null }),
  plataformaNome: "Norte",
  alocacoes: [
    alocacao({ id: "a1", obraId: "o1", colaboradorId: "c1", inicioAtividades: null, fimAtividades: null }),
    alocacao({ id: "a2", obraId: "o1", colaboradorId: "c2", encerradaEm: "2026-11-01", inicioAtividades: "2026-07-01", fimAtividades: "2026-11-01" }),
    alocacao({ id: "a3", obraId: "o9", colaboradorId: "c9", inicioAtividades: "2026-01-01" }),
  ],
  liberacoes: [
    { id: "l1", obraId: "o1", colaboradorId: "c1", liberadoEm: "2026-08-02", responsavel: "Ana" },
    { id: "l2", obraId: "o1", colaboradorId: "c1", liberadoEm: "2026-09-02", responsavel: "Ana" },
  ],
  requisitos: [
    requisito({
      id: "r1",
      obraId: "o1",
      titulo: "NR-35",
      abrangencia: "colaborador",
      colaboradorId: "c1",
      situacao: "recusado",
      motivoRecusa: "Arquivo ilegível",
      prazo: null,
      validade: null,
      postadoEm: "2026-10-01",
    }),
    requisito({ id: "r9", obraId: "o9", titulo: "Outra obra" }),
  ],
  colaboradores: [
    { id: "c1", nome: "Gilmar", cargo: "Operador" },
    { id: "c2", nome: "Francisco", cargo: "Ajudante" },
  ],
  hoje,
  documentos: [{ id: "d1", nome: "ASO.pdf", publicadoEm: "2026-09-01", caminho: "/api/portal-agrovias/aso?id=d1" }],
});

assert.deepEqual(detalhe.equipe.map((item) => item.nome), ["Gilmar"]);
assert.equal(detalhe.equipe[0]?.inicio, null);
assert.equal(detalhe.equipe[0]?.liberado, true);
assert.equal(detalhe.equipe[0]?.liberadoEm, "2026-09-02");
assert.equal(detalhe.equipe[0]?.situacao, "Em andamento");
assert.deepEqual(detalhe.historico.map((item) => item.nome), ["Francisco"]);
assert.equal(detalhe.historico[0]?.situacao, "Encerrada");
assert.equal(detalhe.historico[0]?.liberado, false);
assert.equal(detalhe.requisitos.length, 1);
assert.equal(detalhe.requisitos[0]?.aplicacao, "Gilmar");
assert.equal(detalhe.requisitos[0]?.motivoRecusa, "Arquivo ilegível");
assert.equal(detalhe.plataforma, "Norte");
assert.equal("responsavelAcompanhamento" in detalhe, false);
assert.equal("responsavel" in (detalhe.equipe[0] ?? {}), false);

const listasFonte = readFileSync(join(process.cwd(), "components/portal-agrovias/PortalListasAgrovias.tsx"), "utf8");
assert.match(listasFonte, /Buscar e filtrar/);
assert.match(listasFonte, /Sem plataforma/);
assert.match(listasFonte, /Nenhuma plataforma cadastrada/);
assert.match(listasFonte, /Não foi possível carregar as plataformas/);
assert.match(listasFonte, /Não foi possível carregar as obras/);
assert.match(listasFonte, /Nenhuma obra cadastrada/);
assert.match(listasFonte, /Ver obra →/);
assert.match(listasFonte, /Ver obras →/);
assert.match(listasFonte, /Consulte as plataformas e suas obras vinculadas/);
assert.match(listasFonte, /Voltar para plataformas/);
assert.match(listasFonte, /Nenhuma obra vinculada a esta plataforma/);
assert.match(listasFonte, /plataformaIdDoCaminho/);
assert.match(listasFonte, /ObrasDaPlataforma/);
assert.match(listasFonte, /IconBuilding/);
assert.match(listasFonte, /lg:grid-cols-3/);
assert.match(listasFonte, />\s*Obra\s*</);
assert.match(listasFonte, />\s*Plataforma\s*</);
assert.match(listasFonte, />\s*Início\s*</);
assert.match(listasFonte, />\s*Vinculados\s*</);
assert.match(listasFonte, />\s*Liberados\s*</);
assert.match(listasFonte, />\s*Ação\s*</);
assert.match(listasFonte, /LinhaObraDesktop/);
assert.match(listasFonte, /CardObraMobile/);
assert.match(listasFonte, /LinhaObraPlataformaDesktop/);
assert.match(listasFonte, /CardObraPlataformaMobile/);
assert.match(listasFonte, /hidden md:block/);
assert.match(listasFonte, /md:hidden/);
assert.match(listasFonte, /quantidadeLiberadosClass/);
assert.match(listasFonte, /bg-\[#ecfdf5\]/);
assert.match(listasFonte, /bg-\[#f7f9fc\]/);
assert.doesNotMatch(listasFonte, /Nenhuma pendência/);
assert.doesNotMatch(listasFonte, /Aguardando liberação/);
assert.doesNotMatch(listasFonte, /vinculados · \{obra\.liberados\} liberados/);
assert.doesNotMatch(listasFonte, /from "@\/components\/ui\/Modal"/);
assert.match(listasFonte, /Em andamento/);
assert.match(listasFonte, /Histórico de alocações/);
assert.match(listasFonte, /focus-visible:ring-\[#c9972b\]/);
assert.match(listasFonte, /PaginaDetalheObraPortal/);
assert.match(listasFonte, /Voltar para obras/);
assert.match(listasFonte, /periodo\.liberado \?/);
assert.match(listasFonte, /cursor-pointer/);
assert.match(listasFonte, /data-ficha-colaborador=\{periodo\.colaboradorId\}/);
assert.match(listasFonte, /Equipe atual/);
assert.match(listasFonte, /Histórico de alocações/);

const pagina = readFileSync(join(process.cwd(), "components/portal-agrovias/PortalAgroviasPage.tsx"), "utf8");
assert.match(pagina, /createPortal/);
assert.match(pagina, /z-\[90\]/);
assert.match(pagina, /bg-black\/45/);
assert.match(pagina, /ficha\?\.colaborador\.id === fichaId/);
assert.match(pagina, /pedidoFicha/);
assert.match(pagina, /modal/);
assert.match(pagina, /max-w-\[1400px\]/);
assert.match(pagina, /h-\[90dvh\]/);
assert.match(pagina, /height: "90dvh"/);
assert.doesNotMatch(pagina, /max-h-\[90dvh\]/);
assert.match(pagina, /caixaFichaNoConteudo/);
assert.match(pagina, /\[data-menu-lateral\]/);
assert.doesNotMatch(pagina, /sm:w-\[90vw\]/);
assert.match(pagina, /FichaIdentificacaoCard/);
assert.match(pagina, /overflow-x-auto/);
assert.equal(pagina.split("modal").length - 1 >= 2, true);
const fichaServidor = readFileSync(join(process.cwd(), "services/acesso-externo-agrovias.server.ts"), "utf8");
assert.match(fichaServidor, /const colaborador = await colaboradorDoEscopo\(acesso\.acesso\.clienteId, colaboradorId\)/);
assert.match(fichaServidor, /Colaborador não encontrado/);

console.log("portal obras ok");
