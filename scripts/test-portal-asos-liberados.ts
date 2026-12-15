import assert from "node:assert/strict";
import {
  deduplicarAsosPorAgendamento,
  filtrarLinhasAsosLiberados,
  montarLinhasAsosLiberados,
  nomeAmigavelAsoLiberado,
  paginarLinhasAsosLiberados,
  rotuloLiberadoEm,
} from "../lib/portal-asos-liberados";

const publicados = [
  {
    id: "a1",
    agendamentoId: "ag1",
    arquivoNome: "velho.pdf",
    publicadoEm: "2026-12-10T10:00:00.000Z",
  },
  {
    id: "a2",
    agendamentoId: "ag1",
    arquivoNome: "novo.pdf",
    publicadoEm: "2026-12-14T10:00:00.000Z",
  },
  {
    id: "a3",
    agendamentoId: "ag2",
    arquivoNome: "outro.pdf",
    publicadoEm: "2026-12-14T12:00:00.000Z",
  },
  {
    id: "a4",
    agendamentoId: "ag3",
    arquivoNome: "cancelado.pdf",
    publicadoEm: "2026-12-01T10:00:00.000Z",
  },
];

const vigentes = deduplicarAsosPorAgendamento(publicados);
assert.equal(vigentes.length, 3);
assert.equal(vigentes.find((item) => item.agendamentoId === "ag1")?.id, "a2");

const linhas = montarLinhasAsosLiberados({
  publicados,
  agendamentos: [
    {
      id: "ag1",
      colaborador: "Mariana Costa",
      aso: "Periódico",
      data: "2026-11-01",
      status: "realizado",
    },
    {
      id: "ag2",
      colaborador: "Bruno Martins",
      aso: "Admissional",
      data: "2026-11-02",
      status: "realizado",
    },
    {
      id: "ag3",
      colaborador: "X",
      aso: "Periódico",
      data: "2026-10-01",
      status: "cancelado",
    },
  ],
});

assert.equal(linhas.length, 2, "cancelado fora; um ASO por agendamento");
assert.equal(linhas[0].id, "a3");
assert.equal(linhas[1].id, "a2");
assert.equal(linhas[1].liberadoEmLabel, "14/12/2026");
assert.match(linhas[1].nomeDownload, /^ASO - Mariana Costa - Periodico - 14-12-2026\.pdf$/i);

assert.equal(rotuloLiberadoEm(null), "Não informado");
assert.equal(
  nomeAmigavelAsoLiberado({
    colaborador: "Ana",
    tipoExame: "Admissional",
    liberadoEm: null,
  }),
  "ASO - Ana - Admissional - sem-data.pdf"
);

const filtradas = filtrarLinhasAsosLiberados({
  linhas,
  busca: "mariana",
  periodo: "todas",
  hoje: "2026-12-15",
});
assert.equal(filtradas.length, 1);

const pagina = paginarLinhasAsosLiberados({ linhas, pagina: 1, porPagina: 1 });
assert.equal(pagina.itens.length, 1);
assert.equal(pagina.temMais, true);
assert.equal(pagina.total, 2);

console.log("test-portal-asos-liberados: OK");
