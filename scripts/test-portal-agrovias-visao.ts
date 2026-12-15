import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { AgendamentoFontePortal, PeriodicoPortal } from "../lib/portal-agrovias-consulta";
import {
  type AlocacaoRegistro,
  type ObraRegistro,
  type PlataformaRegistro,
  type RequisitoRegistro,
} from "../lib/gestao-plataformas";
import {
  CHAVES_EXIGENCIA_RH_PADRAO,
  indexarExigenciasPorColaborador,
  type ExigenciaRhRegistro,
} from "../lib/colaborador-exigencias-rh";
import { CATEGORIAS_DOCUMENTO_RH } from "../lib/documentos-rh";
import { montarVisaoPortal, type PessoaVisaoFonte } from "../lib/portal-agrovias-visao";

const hoje = "2026-12-07";

function pessoa(parcial: Partial<PessoaVisaoFonte> & Pick<PessoaVisaoFonte, "id" | "nome">): PessoaVisaoFonte {
  return { situacao: "ativo", cpfDigits: "", ...parcial };
}

function obra(parcial: Partial<ObraRegistro> & Pick<ObraRegistro, "id" | "nome">): ObraRegistro {
  return {
    plataformaId: null,
    empresaResponsavel: "",
    inicioPrevisto: null,
    responsavelAcompanhamento: "",
    ...parcial,
  };
}

function alocacao(
  parcial: Partial<AlocacaoRegistro> & Pick<AlocacaoRegistro, "id" | "obraId" | "colaboradorId">
): AlocacaoRegistro {
  return { encerradaEm: null, inicioAtividades: null, fimAtividades: null, ...parcial };
}

function requisito(
  parcial: Partial<RequisitoRegistro> & Pick<RequisitoRegistro, "id" | "obraId" | "titulo">
): RequisitoRegistro {
  return {
    abrangencia: "equipe",
    cargo: null,
    colaboradorId: null,
    tipo: "documento_sst",
    recorrente: false,
    competencia: null,
    responsavel: null,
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

function periodico(parcial: Partial<PeriodicoPortal> & Pick<PeriodicoPortal, "id" | "colaborador">): PeriodicoPortal {
  return {
    colaboradorCpf: "",
    cargo: "Cargo",
    tipoExame: "Periódico",
    situacao: "Programado",
    previsao: null,
    data: null,
    horario: null,
    agendamentoId: null,
    ...parcial,
  };
}

function agendamento(
  parcial: Partial<AgendamentoFontePortal> & Pick<AgendamentoFontePortal, "id">
): AgendamentoFontePortal {
  return { status: "agendado", ...parcial };
}

function exigenciasPadrao(colaboradorId: string, ativas: string[] = [...CHAVES_EXIGENCIA_RH_PADRAO]): ExigenciaRhRegistro[] {
  return CATEGORIAS_DOCUMENTO_RH.map((item, indice) => ({
    id: `${colaboradorId}-${item.id}`,
    clienteId: "cli",
    colaboradorId,
    chave: item.id,
    nome: item.nome,
    ativa: ativas.includes(item.id),
    criadoEm: "2026-12-01T00:00:00.000Z",
    criadoPor: "teste",
    atualizadoEm: "2026-12-01T00:00:00.000Z",
    removidoEm: ativas.includes(item.id) ? null : "2026-12-02T00:00:00.000Z",
    removidoPor: ativas.includes(item.id) ? null : "teste",
    restauradoEm: null,
    restauradoPor: null,
  }));
}

const plataformas: PlataformaRegistro[] = [
  { id: "p1", nome: "Norte", linkAcesso: "", arquivadaEm: null },
];

const estadoExigencias = {
  status: "ok" as const,
  porColaborador: indexarExigenciasPorColaborador([
    ...exigenciasPadrao("c1"),
    ...exigenciasPadrao("c1b"),
    ...exigenciasPadrao("c2"),
  ]),
};

const base = {
  hoje,
  colaboradores: [
    pessoa({ id: "c1", nome: "Ana Lima", cpfDigits: "12345678901" }),
    pessoa({ id: "c2", nome: "Bruno Souza", cpfDigits: "10987654321" }),
    pessoa({ id: "c3", nome: "Clara Dias", situacao: "demitido" as const }),
    pessoa({ id: "c1b", nome: "Ana Lima", cpfDigits: "11122233344" }),
  ],
  obras: [
    obra({ id: "oFechada", nome: "Gamma", plataformaId: "p1" }),
    obra({ id: "oFutura", nome: "Alpha", plataformaId: "p1" }),
    obra({ id: "oPassada", nome: "Delta" }),
    obra({ id: "oAberta", nome: "Beta" }),
  ],
  plataformas,
  alocacoes: [
    alocacao({
      id: "aFechada",
      obraId: "oFechada",
      colaboradorId: "c1",
      encerradaEm: "2026-11-01T00:00:00Z",
      fimAtividades: "2026-12-20",
    }),
    alocacao({ id: "aFutura1", obraId: "oFutura", colaboradorId: "c1", fimAtividades: "2026-12-20" }),
    alocacao({ id: "aFutura2", obraId: "oFutura", colaboradorId: "c2", fimAtividades: "2026-12-31" }),
    alocacao({
      id: "aFuturaEncerrada",
      obraId: "oFutura",
      colaboradorId: "c3",
      encerradaEm: "2026-10-01T00:00:00Z",
    }),
    alocacao({ id: "aPassada", obraId: "oPassada", colaboradorId: "c2", fimAtividades: "2026-12-01" }),
    alocacao({ id: "aAberta", obraId: "oAberta", colaboradorId: "c1" }),
  ],
  estadoExigencias,
  requisitos: [
    requisito({ id: "rPendente", obraId: "oFutura", titulo: "NR recente", situacao: "pendente", prazo: "2026-12-20" }),
    requisito({
      id: "rAtrasado",
      obraId: "oFutura",
      titulo: "ASO antigo",
      situacao: "pendente",
      prazo: "2026-06-01",
      colaboradorId: "c1",
      tipo: "exame",
    }),
    requisito({
      id: "rVencido",
      obraId: "oAberta",
      titulo: "Curso vencido",
      situacao: "aprovado",
      validade: "2026-01-01",
      colaboradorId: "c2",
      tipo: "curso",
    }),
    requisito({
      id: "rAprovado",
      obraId: "oAberta",
      titulo: "Laudo vigente",
      situacao: "aprovado",
      validade: "2027-03-01",
    }),
  ],
  documentosRh: [
    {
      id: "rh1",
      colaboradorId: "c1",
      identificacao: "RG",
      categoria: "rg",
      situacao: "aguardando_envio",
      temArquivo: false,
      vigente: true,
      removidoEm: null,
      substituidoEm: null,
    },
    {
      id: "rh2",
      colaboradorId: "c2",
      identificacao: "CPF",
      categoria: "cpf",
      situacao: "reenvio_solicitado",
      temArquivo: false,
      vigente: true,
      removidoEm: null,
      substituidoEm: null,
    },
    {
      id: "rh3",
      colaboradorId: "c1",
      identificacao: "Foto 3x4",
      categoria: "foto_3x4",
      situacao: "recebido",
      temArquivo: true,
      vigente: true,
      removidoEm: null,
      substituidoEm: null,
    },
    {
      id: "rh4",
      colaboradorId: "c1",
      identificacao: "CNH",
      categoria: "cnh",
      situacao: "conferido",
      temArquivo: true,
      vigente: true,
      removidoEm: null,
      substituidoEm: null,
    },
    {
      id: "rh5",
      colaboradorId: "c1",
      identificacao: "Outro doc",
      categoria: null,
      situacao: "aguardando_envio",
      temArquivo: false,
      vigente: true,
      removidoEm: null,
      substituidoEm: null,
    },
  ],
  periodicos: [
    periodico({
      id: "pAg",
      colaborador: "Ana Lima",
      colaboradorCpf: "123.456.789-01",
      situacao: "Agendado",
      data: "2026-12-09",
      horario: "09:00:00",
      agendamentoId: "ag1",
      tipoExame: "Periódico",
    }),
    periodico({
      id: "pProg",
      colaborador: "Bruno Souza",
      colaboradorCpf: "10987654321",
      situacao: "Programado",
      previsao: "2026-12-15",
    }),
    periodico({
      id: "pPassado",
      colaborador: "Ana Lima",
      colaboradorCpf: "12345678901",
      situacao: "Programado",
      previsao: "2026-11-01",
    }),
  ],
  agendamentos: [
    agendamento({ id: "ag1", colaborador: "Ana Lima", colaboradorCpf: "12345678901", data: "2026-12-09", horario: "09:00", aso: "Periódico" }),
    agendamento({ id: "ag2", colaborador: "Visitante", data: "2026-12-10", horario: "14:30", aso: "Admissional", status: "agendado" }),
    agendamento({ id: "ag3", colaborador: "Cancelado", data: "2026-12-11", status: "cancelado" }),
    agendamento({ id: "ag4", colaborador: "Ontem", data: "2026-12-06", status: "agendado" }),
  ],
};

const visao = montarVisaoPortal(base);

assert.equal(visao.colaboradoresAtivos, 3);
assert.equal(visao.asosLiberados, null);
assert.equal(montarVisaoPortal({ ...base, asosLiberados: 3 }).asosLiberados, 3);
assert.equal(visao.obrasCadastradas, 4);
assert.equal(visao.obrasAndamento, 4);
assert.deepEqual(
  visao.obras?.map((item) => [item.nome, item.plataforma, item.vinculados, item.liberados, item.aguardando]),
  [
    ["Alpha", "Norte", 2, 0, 2],
    ["Beta", "Sem plataforma", 1, 0, 1],
  ]
);
assert.equal(visao.obras?.some((item) => item.nome === "Gamma" || item.nome === "Delta"), false);

assert.ok((visao.documentosPendentes ?? 0) > 5);
assert.equal(visao.documentosPendentes, visao.pendencias?.length ?? null);
assert.equal(visao.pendencias?.some((item) => item.origem === "requisito"), false);
assert.equal(visao.pendencias?.some((item) => item.origem === "solicitacao_rh"), false);
assert.ok(visao.pendencias?.every((item) => item.origem === "categoria_rh" && item.aba === "rh"));
assert.ok(visao.pendencias?.some((item) => item.titulo === "RG" && item.situacao === "Aguardando envio"));
assert.ok(visao.pendencias?.some((item) => item.titulo === "CPF" && item.colaboradorId === "c2"));
assert.ok(visao.pendencias?.some((item) => item.titulo === "ASO Assinado" && item.colaboradorId === "c1"));
assert.equal(visao.pendencias?.some((item) => item.titulo === "Outro doc"), false);
assert.equal(visao.pendencias?.some((item) => item.titulo === "Laudo vigente"), false);
assert.equal(visao.pendencias?.some((item) => item.titulo === "Curso vencido"), false);
assert.equal(visao.pendencias?.some((item) => item.titulo === "Foto 3x4" && item.colaboradorId === "c1"), false);
assert.equal(visao.pendencias?.some((item) => item.titulo === "CNH" && item.colaboradorId === "c1" && item.origem === "categoria_rh"), false);

// Remover exigência pendente libera o colaborador na contagem documental da obra.
const estadoSemRg = {
  status: "ok" as const,
  porColaborador: indexarExigenciasPorColaborador([
    ...exigenciasPadrao("c1", CHAVES_EXIGENCIA_RH_PADRAO.filter((chave) => chave !== "rg")),
    ...exigenciasPadrao("c1b", []),
    ...exigenciasPadrao("c2"),
  ]),
};
const docsCompletosC1 = CATEGORIAS_DOCUMENTO_RH.filter((item) => item.id !== "rg").map((item, indice) => ({
  id: `full-${item.id}`,
  colaboradorId: "c1",
  identificacao: item.nome,
  categoria: item.id,
  situacao: "recebido",
  temArquivo: true,
  vigente: true,
  removidoEm: null,
  substituidoEm: null,
}));
const liberado = montarVisaoPortal({
  ...base,
  estadoExigencias: estadoSemRg,
  documentosRh: [
    ...docsCompletosC1,
    {
      id: "rh2",
      colaboradorId: "c2",
      identificacao: "CPF",
      categoria: "cpf",
      situacao: "reenvio_solicitado",
      temArquivo: false,
      vigente: true,
      removidoEm: null,
      substituidoEm: null,
    },
  ],
});
assert.deepEqual(
  liberado.obras?.find((item) => item.nome === "Beta"),
  {
    id: "oAberta",
    nome: "Beta",
    plataforma: "Sem plataforma",
    vinculados: 1,
    liberados: 1,
    aguardando: 0,
  }
);

assert.deepEqual(
  visao.exames?.map((item) => [item.colaborador, item.situacao, item.data, item.horario, item.colaboradorId]),
  [
    ["Ana Lima", "Agendado", "2026-12-09", "09:00", "c1"],
    ["Visitante", "Agendado", "2026-12-10", "14:30", null],
  ]
);

const semFonte = montarVisaoPortal({
  ...base,
  colaboradores: null,
  obras: null,
  alocacoes: null,
  requisitos: null,
  documentosRh: null,
  estadoExigencias: { status: "indisponivel" },
  periodicos: null,
  agendamentos: null,
});
assert.equal(semFonte.colaboradoresAtivos, null);
assert.equal(semFonte.obrasAndamento, null);
assert.equal(semFonte.obrasCadastradas, null);
assert.equal(semFonte.obras, null);
assert.equal(semFonte.documentosPendentes, null);
assert.equal(semFonte.pendencias, null);
assert.equal(semFonte.exames, null);

const rhFalhou = montarVisaoPortal({ ...base, documentosRh: null });
assert.equal(rhFalhou.documentosPendentes, null);
assert.equal(rhFalhou.pendencias, null);
assert.equal(rhFalhou.obras, null);

const configFalhou = montarVisaoPortal({
  ...base,
  estadoExigencias: { status: "indisponivel" },
});
assert.equal(configFalhou.documentosPendentes, null);
assert.ok((configFalhou.obras?.find((item) => item.nome === "Beta")?.aguardando ?? 0) >= 1);

const pagina = readFileSync(join(process.cwd(), "components/portal-agrovias/PortalAgroviasPage.tsx"), "utf8");
const visaoUi = readFileSync(join(process.cwd(), "components/portal-agrovias/PortalVisaoGeral.tsx"), "utf8");
const menu = readFileSync(join(process.cwd(), "components/layout/Sidebar.tsx"), "utf8");
const layout = readFileSync(join(process.cwd(), "app/portal-agrovias/layout.tsx"), "utf8");
const servidor = readFileSync(join(process.cwd(), "services/acesso-externo-agrovias.server.ts"), "utf8");
assert.match(pagina, /secao === "visao"/);
assert.match(pagina, /PortalVisaoGeral/);
assert.match(visaoUi, /\/portal-agrovias\/colaboradores\?situacao=ativo/);
assert.match(visaoUi, /Obras cadastradas/);
assert.match(visaoUi, /\/portal-agrovias\/obras"/);
assert.doesNotMatch(visaoUi, /Consultar documentos SST/);
assert.doesNotMatch(visaoUi, /Vencimentos em 30 dias/);
assert.doesNotMatch(visaoUi, /Dados ilustrativos/);
assert.match(menu, /label: "Visão geral"/);
assert.match(menu, /href: "\/portal-agrovias\/colaboradores"/);
assert.match(menu, /label: "Agendamentos"/);
assert.match(menu, /href: "\/portal-agrovias\/agendamentos"/);
assert.match(layout, /PortalAgroviasPage/);
assert.match(servidor, /consultarDocumentosRhVisao/);
assert.match(servidor, /listarDocumentosPendentesPortal/);
assert.match(servidor, /montarAgendamentosListaPortal/);
assert.match(servidor, /detalheAgendamentoPortal/);
assert.match(visaoUi, /ModalDocumentosPendentes/);
assert.match(visaoUi, /Documentos pendentes/);
assert.match(visaoUi, /Próximos exames/);
assert.match(visaoUi, /agruparExamesVisaoPorData/);
assert.match(visaoUi, /Ver todos os agendamentos/);
assert.match(visaoUi, /\/portal-agrovias\/agendamentos/);
assert.match(visaoUi, /Ver mais/);
assert.doesNotMatch(visaoUi, /CaixaData/);
assert.doesNotMatch(visaoUi, /exame\.situacao/);
assert.match(visaoUi, /Equipe por obra/);
assert.match(visaoUi, /obra\.vinculados/);
assert.match(visaoUi, /obra\.liberados/);
assert.match(visaoUi, /BlocoMetricaObra/);
assert.match(visaoUi, /iconKey="calendar"/);
assert.match(visaoUi, /iconKey="building"/);
assert.doesNotMatch(visaoUi, /obra\.aguardando/);
assert.doesNotMatch(visaoUi, /aguardando liberação/);
assert.doesNotMatch(visaoUi, /uppercase tracking-wide text-\[#101D4A\]/);
assert.match(visaoUi, /sidebar:grid-cols-\[repeat\(2,minmax\(0,1fr\)\)\]/);
assert.doesNotMatch(visaoUi, /sidebar:grid-cols-\[minmax\(0,3fr\)_minmax\(0,2fr\)\]/);
assert.doesNotMatch(visaoUi, /Pendências para acompanhar/);
assert.match(pagina, /secao === "agendamentos"/);
assert.match(pagina, /PortalAgendamentosLista/);

console.log("portal visao ok");
