import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  aptoParaEmitirCertificado,
  calcularProximoTreinamento,
  pendenciasEmissaoCertificado,
  rotuloCargaHorariaMinutos,
  rotuloCatalogoNr,
} from "../lib/gestao-plataforma-treinamentos";
import { gerarPdfCertificadoNr } from "../lib/certificado-nr-pdf";

async function main() {
  assert.equal(rotuloCargaHorariaMinutos(90), "1 h 30 min");
  assert.equal(calcularProximoTreinamento("2026-01-15", 12), "2027-01-15");
  assert.equal(
    rotuloCatalogoNr({
      codigo: "NR-35",
      tituloTreinamento: "Trabalho em altura — básico",
      nome: "NR-35",
    }),
    "NR-35 — Trabalho em altura — básico"
  );

  const incompleto = {
    situacao: "rascunho" as const,
    nomeTreinamento: "NR-35 básico",
    codigoNr: null,
    conteudoProgramatico: null,
    dataInicio: "2026-03-01",
    dataConclusao: null,
    cargaHorariaMinutos: null,
    localRealizacao: null,
    tipoTreinamento: null,
    modalidade: null,
    instrutores: [],
    responsavelTecnicoNome: null,
    responsavelTecnicoQualificacao: null,
    organizacaoMinistrante: null,
  };
  assert.equal(aptoParaEmitirCertificado(incompleto), false);
  assert.ok(pendenciasEmissaoCertificado(incompleto).length > 0);

  const completo = {
    situacao: "concluido" as const,
    nomeTreinamento: "Trabalho em altura — básico",
    codigoNr: "NR-35",
    conteudoProgramatico: "Normas; EPIs; ancoragem; resgate.",
    dataInicio: "2026-03-01",
    dataConclusao: "2026-03-01",
    cargaHorariaMinutos: 480,
    localRealizacao: "Sala de treinamento — fictício",
    tipoTreinamento: "inicial" as const,
    modalidade: "Presencial",
    instrutores: [{ nome: "Instrutor Exemplo", qualificacao: "Técnico em Segurança do Trabalho" }],
    responsavelTecnicoNome: "Responsável Exemplo",
    responsavelTecnicoQualificacao: "Engenheiro de Segurança do Trabalho",
    organizacaoMinistrante: "NAVARRO ENGENHARIA",
  };
  assert.equal(aptoParaEmitirCertificado(completo), true);

  const pdf = await gerarPdfCertificadoNr({
    ...completo,
    colaboradorNome: "Colaborador Fictício da Conferência",
    colaboradorCpf: "***.***.***-**",
    empresaNome: "AGROVIAS MEIO AMBIENTE E PAISAGEM LTDA",
    empresaDocumento: "",
    numeroCertificado: "NR-CONF-20260309-DEMO",
    emitidoEm: "2026-03-09T12:00:00.000Z",
    aviso:
      "Este certificado aguarda assinaturas e não autoriza, por si só, a execução de atividades.",
  });
  assert.ok(pdf.byteLength > 1000);

  const saida = join(process.cwd(), "tmp");
  mkdirSync(saida, { recursive: true });
  const caminho = join(saida, "certificado-nr-conferencia.pdf");
  writeFileSync(caminho, pdf);
  assert.ok(readFileSync(caminho).byteLength > 1000);

  const ficha = readFileSync(
    join(process.cwd(), "components/gestao-plataformas/GestaoFichaTreinamentos.tsx"),
    "utf8"
  );
  assert.match(ficha, /Gerar certificado/);
  assert.match(ficha, /Anexar certificado existente/);
  assert.match(ficha, /Salvar rascunho/);
  assert.match(
    readFileSync(
      join(process.cwd(), "supabase/migrations/177_gestao_plataforma_treinamentos_nr.sql"),
      "utf8"
    ),
    /gestao_plataforma_treinamentos/
  );

  console.log("test-gestao-plataforma-treinamentos: OK");
  console.log(`PDF de conferência: ${caminho}`);
}

main().catch((erro) => {
  console.error(erro);
  process.exit(1);
});
