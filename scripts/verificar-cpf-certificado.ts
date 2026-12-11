/**
 * Verifica no PDF gerado que o CPF do participante aparece completo nas duas páginas.
 * Usa dados fictícios. Saída: tmp/cpf-certificado/ (PDF e renders das páginas).
 *
 * Uso: npx tsx scripts/verificar-cpf-certificado.ts
 */
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  conteudoProgramaticoNr06,
  NR06_CARGA_HORARIA_MINUTOS,
  NR06_NOME_TREINAMENTO,
} from "../lib/certificado-nr-modelo-navarro";
import { cpfCompletoParaCertificado } from "../lib/cpf-certificado";
import { CertificadoPdfError, gerarPdfCertificadoNr } from "../lib/certificado-nr-pdf";
import type { SnapshotCertificadoNr } from "../lib/gestao-plataforma-treinamentos";

const require = createRequire(join(process.cwd(), "package.json"));
const CPF_FICTICIO_DIGITOS = "52998224725"; // dígitos verificadores válidos, dado fictício
const CPF_FICTICIO = "529.982.247-25";

async function textoPaginas(pdf: Uint8Array): Promise<string[]> {
  const pdfjs: any = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(
    require.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs")
  ).href;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(pdf), useSystemFonts: true }).promise;
  const paginas: string[] = [];
  for (let i = 1; i <= doc.numPages; i += 1) {
    const page = await doc.getPage(i);
    const conteudo = await page.getTextContent();
    paginas.push(conteudo.items.map((item: { str: string }) => item.str).join(" "));
  }
  return paginas;
}

async function main() {
  const cpfCertificado = cpfCompletoParaCertificado(CPF_FICTICIO_DIGITOS);
  assert.equal(cpfCertificado, CPF_FICTICIO);

  const snapshot: SnapshotCertificadoNr = {
    codigoNr: "NR06",
    nomeTreinamento: NR06_NOME_TREINAMENTO,
    conteudoProgramatico: conteudoProgramaticoNr06(),
    dataInicio: "2026-12-10",
    dataConclusao: "2026-12-10",
    dataRealizacao: "2026-12-10",
    cargaHorariaMinutos: NR06_CARGA_HORARIA_MINUTOS,
    localRealizacao: "Rua Francisco Marengo, 500 - Tatuapé, São Paulo",
    horarioInicio: "08:00",
    horarioFim: "12:00",
    tipoTreinamento: "inicial",
    modalidade: "Presencial",
    instrutores: [],
    responsavelTecnicoNome: "PEDRO NAVARRO",
    responsavelTecnicoQualificacao: "CREA 5069206790",
    organizacaoMinistrante: "NAVARRO ENGENHARIA",
    organizacaoCnpj: "45.206.250/0001-10",
    organizacaoEndereco: "Rua Francisco Marengo, 500 - Tatuapé, São Paulo",
    colaboradorNome: "Maria Exemplo Fictícia",
    colaboradorCpf: cpfCertificado as string,
    colaboradorCargo: "Operadora de Máquinas Agrícolas",
    empresaNome: "AGROVIAS MEIO AMBIENTE E PAISAGEM LTDA",
    empresaDocumento: "",
    numeroCertificado: "NR06-CPF-FICTICIO-01",
    emitidoEm: "2026-12-11T15:00:00.000Z",
    vencimentoEm: "2027-12-11",
    aviso: "Este certificado aguarda assinaturas e não autoriza, por si só, a execução de atividades.",
  };

  const pdf = await gerarPdfCertificadoNr(snapshot, { modeloIlustrativo: true });
  const paginas = await textoPaginas(pdf);
  assert.equal(paginas.length, 2, "o certificado deve ter 2 páginas");
  paginas.forEach((texto, i) => {
    assert.ok(texto.includes(CPF_FICTICIO), `CPF completo ausente na página ${i + 1}`);
    assert.ok(!texto.includes("***"), `CPF mascarado na página ${i + 1}`);
  });

  // CPF mascarado não é impresso: o gerador recusa.
  await assert.rejects(
    gerarPdfCertificadoNr({ ...snapshot, colaboradorCpf: "***.***.***-25" }),
    (erro: unknown) => erro instanceof CertificadoPdfError && erro.etapa === "dados"
  );

  const saida = join(process.cwd(), "tmp", "cpf-certificado");
  mkdirSync(saida, { recursive: true });
  writeFileSync(join(saida, "certificado-nr06-cpf-completo.pdf"), pdf);


  console.log("verificar-cpf-certificado: OK");
  console.log(`CPF impresso (página 1 e 2): ${CPF_FICTICIO}`);
  console.log(`PDF: ${join(saida, "certificado-nr06-cpf-completo.pdf")}`);
}

main().catch((erro) => {
  console.error(erro);
  process.exit(1);
});
