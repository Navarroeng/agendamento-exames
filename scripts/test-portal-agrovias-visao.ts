import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { AgendamentoFontePortal, PeriodicoPortal } from "../lib/portal-agrovias-consulta";
import {
  type AlocacaoRegistro,
  type LiberacaoRegistro,
  type ObraRegistro,
  type PlataformaRegistro,
  type RequisitoRegistro,
} from "../lib/gestao-plataformas";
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

const plataformas: PlataformaRegistro[] = [
  { id: "p1", nome: "Norte", linkAcesso: "", arquivadaEm: null },
];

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
  liberacoes: [
    { id: "l1", obraId: "oFutura", colaboradorId: "c1", liberadoEm: "2026-12-01", responsavel: "Ana" },
    { id: "l2", obraId: "oPassada", colaboradorId: "c2", liberadoEm: "2026-11-01", responsavel: "Ana" },
  ] satisfies LiberacaoRegistro[],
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
    requisito({
      id: "rJanela",
      obraId: "oFutura",
      titulo: "NR da janela",
      situacao: "aprovado",
      validade: "2026-12-20",
      certificadoId: "cert1",
      colaboradorId: "c1",
      tipo: "curso",
    }),
    requisito({
      id: "rLimite",
      obraId: "oFutura",
      titulo: "No limite",
      situacao: "enviado",
      validade: "2027-01-06",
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
  certificados: [
    { id: "cert1", colaboradorId: "c1", validade: "2026-12-20", cursoNome: "NR da janela" },
    { id: "cert2", colaboradorId: "c2", validade: "2026-12-25", cursoNome: "Primeiros socorros" },
    { id: "cert3", colaboradorId: "c2", validade: "2027-02-01", cursoNome: "Fora da janela" },
    { id: "cert4", colaboradorId: "c1", validade: "2026-12-01", cursoNome: "Já vencido" },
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
assert.equal(visao.obrasAndamento, 2);
assert.deepEqual(
  visao.obras?.map((item) => [item.nome, item.plataforma, item.vinculados, item.liberados, item.aguardando]),
  [
    ["Alpha", "Norte", 2, 1, 1],
    ["Beta", "Sem plataforma", 1, 0, 1],
  ]
);
assert.equal(visao.obras?.some((item) => item.nome === "Gamma" || item.nome === "Delta"), false);

// 3 requisitos abertos + categorias RH faltantes dos ativos (c1, c1b, c2) + solicitação avulsa.
assert.ok((visao.documentosPendentes ?? 0) > 5);
assert.equal(visao.documentosPendentes, visao.pendencias?.length ?? null);
assert.deepEqual(
  visao.pendencias?.filter((item) => item.origem === "requisito").map((item) => [item.titulo, item.situacao, item.aba]),
  [
    ["Curso vencido", "Vencido", "cursos"],
    ["ASO antigo", "Pendente", "agendamentos"],
    ["NR recente", "Pendente", null],
  ]
);
assert.ok(visao.pendencias?.some((item) => item.titulo === "RG" && item.situacao === "Aguardando envio"));
assert.ok(visao.pendencias?.some((item) => item.titulo === "CPF" && item.colaboradorId === "c2"));
assert.ok(visao.pendencias?.some((item) => item.titulo === "ASO Assinado" && item.colaboradorId === "c1"));
assert.ok(visao.pendencias?.some((item) => item.titulo === "Outro doc" && item.origem === "solicitacao_rh"));
assert.equal(visao.pendencias?.some((item) => item.titulo === "Laudo vigente"), false);
assert.equal(visao.pendencias?.some((item) => item.titulo === "Foto 3x4" && item.colaboradorId === "c1"), false);
assert.equal(visao.pendencias?.some((item) => item.titulo === "CNH" && item.colaboradorId === "c1" && item.origem === "categoria_rh"), false);

assert.equal(visao.vencimentos30, 3);
assert.deepEqual(
  visao.vencimentos?.map((item) => item.titulo),
  ["NR da janela", "Primeiros socorros", "No limite"]
);
assert.equal(visao.vencimentos?.some((item) => item.id === "cert:cert1"), false);

assert.deepEqual(
  visao.exames?.map((item) => [item.colaborador, item.situacao, item.data, item.horario, item.colaboradorId]),
  [
    ["Ana Lima", "Agendado", "2026-12-09", "09:00", "c1"],
    ["Visitante", "Agendado", "2026-12-10", "14:30", null],
    ["Bruno Souza", "Programado", "2026-12-15", null, "c2"],
  ]
);

const semFonte = montarVisaoPortal({
  ...base,
  colaboradores: null,
  obras: null,
  alocacoes: null,
  liberacoes: null,
  requisitos: null,
  documentosRh: null,
  certificados: null,
  periodicos: null,
  agendamentos: null,
});
assert.equal(semFonte.colaboradoresAtivos, null);
assert.equal(semFonte.obrasAndamento, null);
assert.equal(semFonte.obras, null);
assert.equal(semFonte.documentosPendentes, null);
assert.equal(semFonte.pendencias, null);
assert.equal(semFonte.vencimentos30, null);
assert.equal(semFonte.vencimentos, null);
assert.equal(semFonte.exames, null);

const rhFalhou = montarVisaoPortal({ ...base, documentosRh: null });
assert.equal(rhFalhou.documentosPendentes, null);
assert.equal(rhFalhou.pendencias, null);
assert.equal(rhFalhou.vencimentos30, 3);

const pagina = readFileSync(join(process.cwd(), "components/portal-agrovias/PortalAgroviasPage.tsx"), "utf8");
const visaoUi = readFileSync(join(process.cwd(), "components/portal-agrovias/PortalVisaoGeral.tsx"), "utf8");
const menu = readFileSync(join(process.cwd(), "components/layout/Sidebar.tsx"), "utf8");
const layout = readFileSync(join(process.cwd(), "app/portal-agrovias/layout.tsx"), "utf8");
const servidor = readFileSync(join(process.cwd(), "services/acesso-externo-agrovias.server.ts"), "utf8");
assert.match(pagina, /secao === "visao"/);
assert.match(pagina, /PortalVisaoGeral/);
assert.match(visaoUi, /\/portal-agrovias\/colaboradores\?situacao=ativo/);
assert.match(visaoUi, /\/portal-agrovias\/obras\?situacao=em_andamento/);
assert.match(visaoUi, /Consultar documentos SST/);
assert.doesNotMatch(visaoUi, /Dados ilustrativos/);
assert.match(menu, /label: "Visão geral"/);
assert.match(menu, /href: "\/portal-agrovias\/colaboradores"/);
assert.match(layout, /PortalAgroviasPage/);
assert.match(servidor, /consultarDocumentosRhVisao/);
assert.match(servidor, /listarDocumentosPendentesPortal/);
assert.match(visaoUi, /ModalDocumentosPendentes/);
assert.match(visaoUi, /Documentos pendentes/);
assert.match(visaoUi, /Próximos exames/);
assert.match(visaoUi, /Equipe por obra/);
assert.match(visaoUi, /sidebar:grid-cols-2/);
assert.doesNotMatch(visaoUi, /Pendências para acompanhar/);

console.log("portal visao ok");
