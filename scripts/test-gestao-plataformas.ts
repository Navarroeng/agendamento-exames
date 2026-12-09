import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NAV_SECTIONS } from "../lib/constants";
import {
  FILTRO_GESTAO_VAZIO,
  FILTRO_SEM_PLATAFORMA,
  GESTAO_PLATAFORMAS_PATH,
  LIMITE_PLATAFORMAS_ATIVAS,
  ORCAMENTO_GESTAO_PLATAFORMAS_NUMERO,
  alocacaoAberta,
  atualizarSituacaoRequisito,
  caminhoAnexoGestaoPermitido,
  clientePermitidoGestaoPlataformas,
  colaboradoresSemObra,
  contarFiltrosAtivosGestao,
  contarPlataformasAtivas,
  cursoAtivo,
  estadoListaColaboradores,
  examesProximosDoColaborador,
  examesRealizadosDoColaborador,
  filtrarObras,
  filtrarRequisitos,
  completarObraGestao,
  colaboradoresDisponiveisParaObra,
  idsParaVincular,
  obrasAnterioresDoColaborador,
  obrasDisponiveisParaColaborador,
  prepararEncerramento,
  prepararPeriodoCorrecao,
  prepararPeriodoNovo,
  situacaoPeriodoAlocacao,
  validarObraEntrada,
  validarPeriodoAtividade,
  liberacoesVigentes,
  obrasDaPlataforma,
  obrasEmAtencao,
  plataformaIdParaGravar,
  plataformaDaObra,
  podeAtivarPlataforma,
  resumoVisao,
  type AlocacaoRegistro,
  type CertificadoRegistro,
  type ColaboradorGestao,
  type LiberacaoRegistro,
  type ObraRegistro,
  type PlataformaRegistro,
  type RequisitoRegistro,
} from "../lib/gestao-plataformas";
import { montarHistoricoExamesColaborador } from "../lib/portal-colaboradores";
import { canAccessPath } from "../lib/permissions";

const hoje = "2026-11-13";
const cliente = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const outroCliente = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

function plataformas(ativas: number, arquivada = false): PlataformaRegistro[] {
  const lista: PlataformaRegistro[] = Array.from({ length: ativas }, (_, indice) => ({
    id: `p${indice + 1}`,
    nome: `Plataforma ${indice + 1}`,
    linkAcesso: "https://plataforma.exemplo",
    arquivadaEm: null,
  }));
  if (arquivada) {
    lista.push({
      id: "arquivada",
      nome: "Plataforma antiga",
      linkAcesso: "https://antiga.exemplo",
      arquivadaEm: "2026-10-01T00:00:00.000Z",
    });
  }
  return lista;
}

const base = plataformas(LIMITE_PLATAFORMAS_ATIVAS, true);
assert.equal(contarPlataformasAtivas(base), 10);
assert.equal(podeAtivarPlataforma({ plataformas: base }).ok, false);
assert.equal(
  podeAtivarPlataforma({ plataformas: base, plataformaId: "arquivada" }).ok,
  false
);
const comVaga = plataformas(9, true);
assert.equal(
  podeAtivarPlataforma({ plataformas: comVaga, plataformaId: "arquivada" }).ok,
  true
);
assert.equal(base.some((item) => item.id === "arquivada" && item.arquivadaEm), true);

const obras: ObraRegistro[] = [
  {
    id: "obra-a",
    plataformaId: "p1",
    nome: "Obra Norte",
    empresaResponsavel: "Construtora Norte",
    inicioPrevisto: "2026-11-20",
    responsavelAcompanhamento: "Ana",
  },
  {
    id: "obra-b",
    plataformaId: "p1",
    nome: "Obra Sul",
    empresaResponsavel: "Construtora Sul",
    inicioPrevisto: "2026-12-20",
    responsavelAcompanhamento: "Bruno",
  },
];

const colaboradores: ColaboradorGestao[] = [
  {
    id: "col-1",
    nome: "Marina Souza",
    cargo: "Técnica",
    situacao: "ativo",
    situacaoLabel: "Ativo",
  },
  {
    id: "col-2",
    nome: "Paulo Lima",
    cargo: "Auxiliar",
    situacao: "ativo",
    situacaoLabel: "Ativo",
  },
];

const alocacoes: AlocacaoRegistro[] = [
  {
    id: "a1",
    obraId: "obra-a",
    colaboradorId: "col-1",
    encerradaEm: null,
    inicioAtividades: "2026-10-01",
    fimAtividades: null,
  },
  {
    id: "a2",
    obraId: "obra-b",
    colaboradorId: "col-1",
    encerradaEm: null,
    inicioAtividades: "2026-10-01",
    fimAtividades: "2026-12-01",
  },
  {
    id: "a3",
    obraId: "obra-a",
    colaboradorId: "col-2",
    encerradaEm: "2026-11-01T00:00:00.000Z",
    inicioAtividades: null,
    fimAtividades: null,
  },
];

assert.equal(plataformaDaObra(obras, "obra-a"), "p1");
assert.equal(plataformaDaObra(obras, "obra-b"), "p1");
assert.deepEqual(
  colaboradoresSemObra({ colaboradores, alocacoes }).map((item) => item.id),
  ["col-2"]
);
assert.equal(alocacaoAberta(alocacoes[2]), false);
assert.equal(alocacoes.some((item) => item.id === "a3"), true);
assert.equal(alocacoes[2].inicioAtividades, null);
assert.equal(alocacoes[2].fimAtividades, null);
assert.equal(situacaoPeriodoAlocacao(alocacoes[2], hoje), "encerrada");
assert.equal(situacaoPeriodoAlocacao(alocacoes[1], hoje), "termino_previsto");
assert.equal(alocacaoAberta(alocacoes[1], hoje), true);
assert.equal(
  alocacaoAberta(
    {
      encerradaEm: null,
      fimAtividades: "2026-11-12",
    },
    hoje
  ),
  false
);
assert.equal(validarPeriodoAtividade("2026-11-10", "2026-11-09"), "O fim das atividades não pode ser anterior ao início.");
const novo = prepararPeriodoNovo({ inicio: "2026-11-01", fim: null, hoje });
assert.equal(novo.ok, true);
if (novo.ok) assert.equal(novo.encerrar, false);
const retroativo = prepararEncerramento({
  inicioAtual: "2026-10-01",
  fim: "2026-11-01",
  hoje,
});
assert.equal(retroativo.ok, true);
if (retroativo.ok) {
  assert.equal(retroativo.fim, "2026-11-01");
  assert.equal(retroativo.encerrar, true);
}
const futuro = prepararEncerramento({
  inicioAtual: "2026-10-01",
  fim: "2026-12-20",
  hoje,
});
assert.equal(futuro.ok, true);
if (futuro.ok) assert.equal(futuro.encerrar, false);
const correcao = prepararPeriodoCorrecao({
  inicio: "2026-09-01",
  fim: "2026-10-01",
  hoje,
  encerrada: true,
});
assert.equal(correcao.ok, true);
if (correcao.ok) assert.equal(correcao.encerrar, true);
assert.equal(
  obrasAnterioresDoColaborador({ colaboradorId: "col-2", alocacoes, hoje }),
  1
);
assert.deepEqual(
  idsParaVincular({
    alocacoes,
    obraId: "obra-a",
    colaboradorIds: ["col-2"],
  }),
  ["col-2"]
);
assert.deepEqual(
  idsParaVincular({
    alocacoes,
    obraId: "obra-a",
    colaboradorIds: ["col-1"],
  }),
  []
);

const prologis = "obra-prologis";
const equipe: ColaboradorGestao[] = [
  { id: "gilmar", nome: "Gilmar", cargo: "", situacao: "ativo", situacaoLabel: "Ativo" },
  { id: "pedro", nome: "Pedro", cargo: "", situacao: "ativo", situacaoLabel: "Ativo" },
  { id: "tiago", nome: "Tiago", cargo: "", situacao: "ativo", situacaoLabel: "Ativo" },
  { id: "francisco", nome: "Francisco", cargo: "", situacao: "ativo", situacaoLabel: "Ativo" },
  { id: "ana", nome: "Ana", cargo: "", situacao: "ativo", situacaoLabel: "Ativo" },
];
const alocacoesPrologis: AlocacaoRegistro[] = [
  { id: "p-gilmar", obraId: prologis, colaboradorId: "gilmar", encerradaEm: null, inicioAtividades: "2026-10-01", fimAtividades: null },
  { id: "p-pedro", obraId: prologis, colaboradorId: "pedro", encerradaEm: null, inicioAtividades: "2026-10-01", fimAtividades: "2026-12-20" },
  { id: "p-tiago", obraId: prologis, colaboradorId: "tiago", encerradaEm: null, inicioAtividades: "2026-10-01", fimAtividades: null },
  { id: "p-francisco", obraId: prologis, colaboradorId: "francisco", encerradaEm: "2026-11-01T00:00:00.000Z", inicioAtividades: null, fimAtividades: null },
  { id: "p-ana-outra", obraId: "obra-a", colaboradorId: "ana", encerradaEm: null, inicioAtividades: "2026-10-01", fimAtividades: null },
];
assert.deepEqual(
  colaboradoresDisponiveisParaObra({
    obraId: prologis,
    colaboradores: equipe,
    alocacoes: alocacoesPrologis,
    hoje,
  }).map((pessoa) => pessoa.id),
  ["francisco", "ana"]
);
assert.deepEqual(
  obrasDisponiveisParaColaborador({
    colaboradorId: "francisco",
    obras: [{ id: prologis }, { id: "obra-a" }],
    alocacoes: alocacoesPrologis,
    hoje,
  }).map((obra) => obra.id),
  [prologis, "obra-a"]
);
assert.deepEqual(
  obrasDisponiveisParaColaborador({
    colaboradorId: "gilmar",
    obras: [{ id: prologis }, { id: "obra-a" }],
    alocacoes: alocacoesPrologis,
    hoje,
  }).map((obra) => obra.id),
  ["obra-a"]
);
assert.deepEqual(
  idsParaVincular({
    alocacoes: alocacoesPrologis,
    obraId: prologis,
    colaboradorIds: ["gilmar", "francisco", "ana", "francisco"],
    hoje,
  }),
  ["francisco", "ana"]
);

const requisitos: RequisitoRegistro[] = [
  {
    id: "req-a",
    obraId: "obra-a",
    abrangencia: "colaborador",
    cargo: null,
    colaboradorId: "col-1",
    tipo: "documento_sst",
    titulo: "ASO da obra norte",
    recorrente: false,
    competencia: null,
    responsavel: "Ana",
    prazo: "2026-11-18",
    validade: "2026-12-01",
    postadoEm: null,
    situacao: "pendente",
    motivoRecusa: null,
    agendamentoId: null,
    certificadoId: null,
  },
  {
    id: "req-b",
    obraId: "obra-b",
    abrangencia: "colaborador",
    cargo: null,
    colaboradorId: "col-1",
    tipo: "curso",
    titulo: "NR da obra sul",
    recorrente: false,
    competencia: null,
    responsavel: "Bruno",
    prazo: null,
    validade: "2026-11-01",
    postadoEm: "2026-10-20",
    situacao: "pendente",
    motivoRecusa: null,
    agendamentoId: "ag-1",
    certificadoId: null,
  },
  {
    id: "req-c",
    obraId: "obra-a",
    abrangencia: "empresa",
    cargo: null,
    colaboradorId: null,
    tipo: "documento_sst",
    titulo: "PGR da contratante",
    recorrente: true,
    competencia: "2026-11",
    responsavel: "Ana",
    prazo: null,
    validade: null,
    postadoEm: "2026-11-02",
    situacao: "recusado",
    motivoRecusa: "Arquivo ilegível",
    agendamentoId: null,
    certificadoId: null,
  },
];

const depois = atualizarSituacaoRequisito(requisitos, "req-a", "aprovado");
assert.equal(depois.find((item) => item.id === "req-a")?.situacao, "aprovado");
assert.equal(depois.find((item) => item.id === "req-b")?.situacao, "pendente");
assert.equal(depois.find((item) => item.id === "req-c")?.situacao, "recusado");

const liberacoes: LiberacaoRegistro[] = [
  {
    id: "lib-a",
    obraId: "obra-a",
    colaboradorId: "col-1",
    liberadoEm: "2026-11-12",
    responsavel: "Ana",
  },
];
const vigentes = liberacoesVigentes({ liberacoes, alocacoes });
assert.equal(vigentes.length, 1);
assert.equal(vigentes.some((item) => item.obraId === "obra-b"), false);

const visao = resumoVisao({
  plataformas: base,
  obras,
  alocacoes,
  requisitos,
  liberacoes,
  hoje,
});
assert.equal(visao.plataformasAtivas, 10);
assert.equal(visao.limite, 10);
assert.equal(
  filtrarObras({
    obras,
    plataformas: base,
    filtro: FILTRO_GESTAO_VAZIO,
    hoje,
    somenteMobilizacao: true,
  }).length,
  visao.mobilizacoes.length
);
assert.equal(visao.mobilizacoes[0]?.id, "obra-a");
assert.equal(
  filtrarRequisitos({
    requisitos,
    obras,
    filtro: { ...FILTRO_GESTAO_VAZIO, situacao: "recusado" },
    hoje,
  }).length,
  visao.recusados.length
);
assert.equal(
  filtrarRequisitos({
    requisitos,
    obras,
    filtro: { ...FILTRO_GESTAO_VAZIO, vencimento: "30" },
    hoje,
  }).length,
  visao.vencimentos.length
);
assert.equal(visao.liberados.length, 1);

assert.equal(clientePermitidoGestaoPlataformas({
  clienteId: cliente,
  clienteAutorizadoId: cliente,
}), true);
assert.equal(clientePermitidoGestaoPlataformas({
  clienteId: outroCliente,
  clienteAutorizadoId: cliente,
}), false);
assert.equal(ORCAMENTO_GESTAO_PLATAFORMAS_NUMERO, "ORC-2026-0087");
assert.equal(canAccessPath("admin", GESTAO_PLATAFORMAS_PATH), true);
assert.equal(canAccessPath("operacional", GESTAO_PLATAFORMAS_PATH), true);
assert.equal(
  NAV_SECTIONS.find((secao) => secao.title === "Gestão Comercial")?.items.some(
    (item) => item.href === GESTAO_PLATAFORMAS_PATH
  ),
  true
);

assert.deepEqual(idsParaVincular({
  alocacoes,
  obraId: "obra-a",
  colaboradorIds: ["col-1", "col-1", "col-2"],
}), ["col-2"]);
assert.equal(obrasEmAtencao({ obras, requisitos, hoje }).some((obra) => obra.id === "obra-a"), true);

const historico = montarHistoricoExamesColaborador({
  cpf: "52998224725",
  agendamentos: [
    {
      id: "ex-1",
      colaborador: "Marina Souza",
      colaborador_cpf: "52998224725",
      aso: "Periódico",
      status: "agendado",
      data_agendamento: "2026-10-01",
    },
    {
      id: "ex-futuro",
      colaborador: "Marina Souza",
      colaborador_cpf: "52998224725",
      aso: "Periódico",
      status: "agendado",
      data_agendamento: "2026-12-01",
    },
    {
      id: "ex-cancelado",
      colaborador: "Marina Souza",
      colaborador_cpf: "52998224725",
      aso: "Admissional",
      status: "cancelado",
      data_agendamento: "2026-09-01",
    },
    {
      id: "ex-homonimo",
      colaborador: "Marina Souza",
      colaborador_cpf: "39053344705",
      aso: "Admissional",
      status: "aso_retido",
      data_agendamento: "2026-08-01",
    },
  ],
});
assert.deepEqual(
  examesRealizadosDoColaborador({ exames: historico, hoje }).map((exame) => exame.id),
  ["ex-1"]
);
assert.deepEqual(
  examesProximosDoColaborador({ exames: historico, hoje }).map((exame) => exame.id),
  ["ex-futuro"]
);
assert.deepEqual(
  examesProximosDoColaborador({
    exames: [
      { id: "fut", dataIso: "2026-12-01", situacao: "Agendado" },
      { id: "can", dataIso: "2026-12-02", situacao: "Cancelado" },
      { id: "pas", dataIso: "2026-10-01", situacao: "Agendado" },
    ],
    hoje,
  }).map((exame) => exame.id),
  ["fut"]
);

const curso = { id: "curso-1", nome: "NR-35", valorCentavos: 18000, inativadoEm: "2026-11-01T00:00:00.000Z" };
const certificado: CertificadoRegistro = {
  id: "cert-1",
  colaboradorId: "col-1",
  cursoId: curso.id,
  realizadoEm: "2026-10-10",
  validade: "2027-10-10",
  arquivoNome: "certificado.pdf",
  arquivoPath: `${cliente}/certificados/cert-1/certificado.pdf`,
};
assert.equal(cursoAtivo(curso), false);
assert.equal(certificado.cursoId, curso.id);
assert.equal("valorCentavos" in certificado, false);
assert.equal(caminhoAnexoGestaoPermitido({
  path: certificado.arquivoPath ?? "",
  clienteId: cliente,
}), true);
assert.equal(caminhoAnexoGestaoPermitido({
  path: `${outroCliente}/rh/doc/arquivo.pdf`,
  clienteId: cliente,
}), false);
assert.equal(estadoListaColaboradores({
  carregando: false,
  falha: false,
  totalCadastro: 0,
  totalFiltrado: 0,
}), "vazio");
assert.equal(estadoListaColaboradores({
  carregando: false,
  falha: false,
  totalCadastro: 2,
  totalFiltrado: 0,
}), "sem_resultado");
assert.equal(estadoListaColaboradores({
  carregando: false,
  falha: true,
  totalCadastro: 0,
  totalFiltrado: 0,
}), "falha");

const comCertificado = atualizarSituacaoRequisito(
  requisitos.map((requisito) =>
    requisito.id === "req-a" ? { ...requisito, certificadoId: certificado.id } : requisito
  ),
  "req-a",
  "aprovado"
);
assert.equal(comCertificado.find((item) => item.id === "req-a")?.situacao, "aprovado");
assert.equal(comCertificado.find((item) => item.id === "req-b")?.situacao, "pendente");
assert.equal(comCertificado.find((item) => item.id === "req-a")?.certificadoId, certificado.id);
assert.equal(comCertificado.find((item) => item.id === "req-b")?.certificadoId, null);

assert.equal(
  validarObraEntrada({ nome: "Obra Leste", inicioPrevisto: "2026-12-07" }),
  null
);
assert.equal(
  validarObraEntrada({ nome: "A", inicioPrevisto: "2026-12-07" }),
  "Informe o nome da obra."
);
assert.equal(
  validarObraEntrada({ nome: "Obra Leste", inicioPrevisto: "" }),
  "Informe a data prevista de início."
);
assert.equal(
  validarObraEntrada({
    nome: "Obra Leste",
    inicioPrevisto: "2026-12-07",
  }),
  null
);

const razao = "AGROVIAS MEIO AMBIENTE E PAISAGEM LTDA";
const criada = completarObraGestao({
  razaoSocialCliente: razao,
  responsavelSessao: "Lígia Navarro",
});
assert.equal(criada.ok, true);
if (criada.ok) {
  assert.equal(criada.empresaResponsavel, razao);
  assert.equal(criada.responsavelAcompanhamento, "Lígia Navarro");
}

const editada = completarObraGestao({
  razaoSocialCliente: razao,
  responsavelSessao: "Outra pessoa",
  existente: {
    empresaResponsavel: "Construtora Norte",
    responsavelAcompanhamento: "Ana",
  },
});
assert.equal(editada.ok, true);
if (editada.ok) {
  assert.equal(editada.empresaResponsavel, "Construtora Norte");
  assert.equal(editada.responsavelAcompanhamento, "Ana");
}

const antigaVazia = completarObraGestao({
  razaoSocialCliente: `  ${razao}  `,
  responsavelSessao: "  Admin  ",
  existente: { empresaResponsavel: " ", responsavelAcompanhamento: "" },
});
assert.equal(antigaVazia.ok, true);
if (antigaVazia.ok) {
  assert.equal(antigaVazia.empresaResponsavel, razao);
  assert.equal(antigaVazia.responsavelAcompanhamento, "Admin");
}

const semRazao = completarObraGestao({
  razaoSocialCliente: " ",
  responsavelSessao: "Admin",
});
assert.equal(semRazao.ok, false);
const semUsuario = completarObraGestao({
  razaoSocialCliente: razao,
  responsavelSessao: "A",
});
assert.equal(semUsuario.ok, false);

const pagina = readFileSync(
  join(process.cwd(), "components/gestao-plataformas/GestaoPlataformasPage.tsx"),
  "utf8"
);
const servidor = readFileSync(
  join(process.cwd(), "services/gestao-plataformas.server.ts"),
  "utf8"
);
assert.doesNotMatch(pagina, /Empresa responsável pela obra/);
assert.doesNotMatch(pagina, /Responsável pelo acompanhamento/);
assert.doesNotMatch(pagina, /Informe a empresa responsável pela obra/);
assert.match(pagina, /Nome da obra/);
assert.match(pagina, /Início previsto/);
assert.match(pagina, /Início das atividades/);
assert.match(pagina, /Encerrar alocação/);
assert.match(pagina, /Sem obra atual/);
assert.match(pagina, /obrasDisponiveisParaColaborador/);
assert.match(
  readFileSync(
    join(process.cwd(), "components/gestao-plataformas/GestaoFichaPainel.tsx"),
    "utf8"
  ),
  /Todos os colaboradores disponíveis já estão vinculados a esta obra\./
);
assert.match(
  readFileSync(
    join(process.cwd(), "supabase/migrations/163_gestao_plataformas_agrovias.sql"),
    "utf8"
  ),
  /idx_gestao_plataforma_alocacao_aberta/
);
assert.match(servidor, /23505/);
const fichaColaboradorFonte = readFileSync(
  join(process.cwd(), "components/gestao-plataformas/GestaoFichaColaborador.tsx"),
  "utf8"
);
assert.match(fichaColaboradorFonte, /Histórico de obras/);
assert.match(fichaColaboradorFonte, /caixaFichaNoConteudo/);
assert.match(fichaColaboradorFonte, /h-\[90dvh\]/);
assert.match(fichaColaboradorFonte, /Agendamentos/);
assert.match(fichaColaboradorFonte, /eSocial/);
assert.match(fichaColaboradorFonte, /PortalAgendamentosFicha/);
assert.match(fichaColaboradorFonte, /createPortal/);
assert.match(fichaColaboradorFonte, /modo="interno"/);
assert.doesNotMatch(fichaColaboradorFonte, /sidebar:w-\[62%\]/);
assert.match(pagina, /onAbrirColaborador/);
assert.match(pagina, /fichaColaborador/);
assert.match(pagina, /fichaSobreposta/);
assert.match(
  readFileSync(
    join(process.cwd(), "components/portal-agrovias/PortalAgroviasPage.tsx"),
    "utf8"
  ),
  /Histórico de obras/
);
assert.match(servidor, /inicio_atividades/);
assert.match(servidor, /fecharPeriodosVencidos/);
assert.match(pagina, /Buscar e filtrar/);
assert.match(pagina, /Acessar plataformas/);
assert.match(pagina, /Acessar obras/);
assert.match(pagina, /sm:h-\[236px\]/);
assert.match(pagina, /h-\[188px\]/);
assert.match(pagina, /ACESSO_LINHA/);
assert.doesNotMatch(pagina, /aspect-square/);
assert.match(pagina, /Limpar filtros/);
assert.match(pagina, /Voltar aos cards/);
assert.match(pagina, /Nova plataforma/);
assert.match(pagina, /Nova obra/);
assert.match(pagina, /Obras vinculadas/);
assert.match(pagina, /Sem plataforma/);
assert.match(pagina, /Editar requisito/);
assert.match(pagina, /layer="front"/);
assert.match(pagina, /Há alterações não salvas/);
assert.equal(
  contarFiltrosAtivosGestao(FILTRO_GESTAO_VAZIO),
  0
);
assert.equal(
  contarFiltrosAtivosGestao(
    { ...FILTRO_GESTAO_VAZIO, busca: " obra ", plataformaId: FILTRO_SEM_PLATAFORMA },
    { card: true, incluirColaborador: false }
  ),
  3
);
assert.equal(
  contarFiltrosAtivosGestao(
    { ...FILTRO_GESTAO_VAZIO, colaboradorId: "c1" },
    { incluirColaborador: false }
  ),
  0
);
const ficha = readFileSync(
  join(process.cwd(), "components/gestao-plataformas/GestaoFichaPainel.tsx"),
  "utf8"
);
assert.match(ficha, /Editar requisito/);
assert.match(ficha, /stopImmediatePropagation/);
assert.match(servidor, /completarObraGestao/);
assert.match(servidor, /\.from\("clientes"\)/);
assert.doesNotMatch(servidor, /acao\.empresaResponsavel/);
assert.doesNotMatch(servidor, /acao\.responsavelAcompanhamento/);

const semPlataforma: ObraRegistro = {
  id: "obra-livre",
  plataformaId: null,
  nome: "Obra livre",
  empresaResponsavel: "AGROVIAS MEIO AMBIENTE E PAISAGEM LTDA",
  inicioPrevisto: "2026-12-07",
  responsavelAcompanhamento: "Ana",
};
const todas = filtrarObras({
  obras: [...obras, semPlataforma],
  plataformas: base,
  filtro: FILTRO_GESTAO_VAZIO,
  hoje,
});
assert.equal(todas.some((obra) => obra.id === "obra-livre"), true);
assert.deepEqual(
  filtrarObras({
    obras: [...obras, semPlataforma],
    plataformas: base,
    filtro: { ...FILTRO_GESTAO_VAZIO, plataformaId: FILTRO_SEM_PLATAFORMA },
    hoje,
  }).map((obra) => obra.id),
  ["obra-livre"]
);
assert.deepEqual(
  filtrarObras({
    obras: [...obras, semPlataforma],
    plataformas: base,
    filtro: { ...FILTRO_GESTAO_VAZIO, plataformaId: "p1" },
    hoje,
  }).map((obra) => obra.id),
  ["obra-a", "obra-b"]
);
assert.deepEqual(
  obrasDaPlataforma([...obras, semPlataforma], "p1").map((obra) => obra.id),
  ["obra-a", "obra-b"]
);
const depoisDoVinculo = { ...semPlataforma, plataformaId: "p2" };
assert.equal(depoisDoVinculo.id, semPlataforma.id);
assert.equal(depoisDoVinculo.plataformaId, "p2");
assert.equal(plataformaIdParaGravar(""), null);
assert.equal(plataformaIdParaGravar("  "), null);
assert.equal(plataformaIdParaGravar("p1"), "p1");
assert.equal(plataformaIdParaGravar(null), null);

console.log("test-gestao-plataformas: OK");
