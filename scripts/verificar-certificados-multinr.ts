/**
 * Gera e valida ponta a ponta certificados fictícios de conferência para
 * NR12, NR18, NR20 e NR35 (além de conferir preservação da NR06):
 * 1) Gera PDFs em docs/agrovias/ e tmp/ com escopos oficiais distintos.
 * 2) Confirma paginação automática (NR12 autopropelidas com 18 tópicos -> 3 páginas,
 *    NR18/NR20/NR35/NR06 -> 2 páginas), ausência de herança indevida da NR06,
 *    CPF completo no PDF e nomes padronizados de download.
 * 3) Renderiza todas as páginas em PNG via Chromium/Edge + pdf.js e lê o QR Code
 *    em cada página com jsQR, conferindo a URL oficial https://sst.navarroeng.com.br/validar/<codigo>.
 * 4) Confirma correspondência na consulta pública (CPF mascarado, validade normativa
 *    ou "Sem vencimento periódico fixo").
 *
 * Uso: npx tsx scripts/verificar-certificados-multinr.ts
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import jsQR from "jsqr";
import { chromium } from "playwright-core";
import {
  buscarModeloCertificadoNr,
  formatarTopicosNumerados,
  NR18_AVISO_ESCOPO_BASICO,
  resumoFonteOficialNr,
} from "../lib/certificado-nr-modelos";
import { nomeArquivoCertificadoNr } from "../lib/certificado-nome-arquivo";
import { gerarPdfCertificadoNr } from "../lib/certificado-nr-pdf";
import {
  montarConferenciaCertificado,
  urlValidacaoCertificado,
} from "../lib/certificado-validacao";
import {
  aptoParaEmitirCertificado,
  calcularProximoTreinamento,
  calcularVencimentoCertificado,
  pendenciasEmissaoCertificado,
  type SnapshotCertificadoNr,
} from "../lib/gestao-plataforma-treinamentos";

const require = createRequire(join(process.cwd(), "package.json"));
const CPF_FICTICIO = "529.982.247-25";

function encontrarBrowser(): string {
  const candidatos = [
    process.env.CHROME_PATH,
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  ].filter((item): item is string => Boolean(item));
  for (const caminho of candidatos) {
    if (existsSync(caminho)) return caminho;
  }
  throw new Error("Nenhum navegador Chromium/Edge encontrado para renderizar os PDFs.");
}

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

type PaginaRenderizada = {
  pagina: number;
  pngBase64: string;
  qrRecorte: { width: number; height: number; rgbaBase64: string };
};

async function renderizarPaginasNoBrowser(
  browser: import("playwright-core").Browser,
  pdf: Uint8Array
): Promise<PaginaRenderizada[]> {
  const pdfjsPath = require.resolve("pdfjs-dist/legacy/build/pdf.mjs");
  const workerPath = require.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs");
  const pdfjsCode = readFileSync(pdfjsPath, "utf8");
  const workerCode = readFileSync(workerPath, "utf8");

  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  try {
    await page.setContent(
      "<!doctype html><html><body><script>window.__name = function(f){return f;};</script><canvas id='c'></canvas></body></html>"
    );

    const pdfBase64 = Buffer.from(pdf).toString("base64");
    const workerBase64 = Buffer.from(workerCode, "utf8").toString("base64");
    const pdfjsBase64 = Buffer.from(pdfjsCode, "utf8").toString("base64");

    return await page.evaluate(
      async ({ pdfB64, workerB64, pdfjsB64 }) => {
        const b64ToBytes = (b64: string) => {
          const bin = atob(b64);
          const out = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
          return out;
        };
        const bytesToB64 = (bytes: Uint8ClampedArray) => {
          let bin = "";
          const chunk = 0x8000;
          for (let i = 0; i < bytes.length; i += chunk) {
            const fatia = bytes.subarray(i, i + chunk);
            for (let j = 0; j < fatia.length; j += 1) {
              bin += String.fromCharCode(fatia[j]);
            }
          }
          return btoa(bin);
        };

        const pdfjsBlob = new Blob([b64ToBytes(pdfjsB64)], { type: "text/javascript" });
        const pdfjsUrl = URL.createObjectURL(pdfjsBlob);
        const workerBlob = new Blob([b64ToBytes(workerB64)], { type: "text/javascript" });
        const workerUrl = URL.createObjectURL(workerBlob);

        const pdfjs = await import(/* webpackIgnore: true */ pdfjsUrl);
        pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

        const doc = await pdfjs.getDocument({ data: b64ToBytes(pdfB64) }).promise;
        const saidas: Array<{
          pagina: number;
          pngBase64: string;
          qrRecorte: { width: number; height: number; rgbaBase64: string };
        }> = [];

        const canvas = document.getElementById("c") as HTMLCanvasElement;
        const ctx = canvas.getContext("2d", { willReadFrequently: true })!;

        for (let p = 1; p <= doc.numPages; p += 1) {
          const pdfPage = await doc.getPage(p);
          const viewport = pdfPage.getViewport({ scale: 2.5 });
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          await pdfPage.render({ canvasContext: ctx, viewport }).promise;

          const dataUrl = canvas.toDataURL("image/png");
          const pngBase64 = dataUrl.replace(/^data:image\/png;base64,/, "");

          const rx = Math.floor(canvas.width * 0.14);
          const ry = Math.floor(canvas.height * 0.72);
          const rw = Math.floor(canvas.width * 0.36);
          const rh = Math.floor(canvas.height * 0.22);
          const imgData = ctx.getImageData(rx, ry, rw, rh);

          saidas.push({
            pagina: p,
            pngBase64,
            qrRecorte: {
              width: imgData.width,
              height: imgData.height,
              rgbaBase64: bytesToB64(imgData.data),
            },
          });
        }
        return saidas;
      },
      { pdfB64: pdfBase64, workerB64: workerBase64, pdfjsB64: pdfjsBase64 }
    );
  } finally {
    await page.close();
  }
}

type CasoConferencia = {
  arquivo: string;
  paginasEsperadasMin: number;
  esperarTextoParagrafo: string;
  snapshot: SnapshotCertificadoNr;
};

async function main() {
  const modNr06 = buscarModeloCertificadoNr("nr06_epi")!;
  const modNr12 = buscarModeloCertificadoNr("nr12_autopropelidas")!;
  const modNr18 = buscarModeloCertificadoNr("nr18_basico")!;
  const modNr20 = buscarModeloCertificadoNr("nr20_basico")!;
  const modNr35 = buscarModeloCertificadoNr("nr35_inicial")!;

  const emitidoEm = "2026-12-11T15:00:00.000Z";
  const vencimento12Meses = calcularVencimentoCertificado({
    emitidoEmIso: emitidoEm,
  });
  assert.equal(vencimento12Meses, "2027-12-11");

  const casos: CasoConferencia[] = [
    {
      arquivo: "certificado-nr06-conferencia.pdf",
      paginasEsperadasMin: 2,
      esperarTextoParagrafo:
        "com carga horária de 04 horas, realizado no dia 10/12/2026, das 8:00 às 12:00.",
      snapshot: {
        codigoNr: "NR06",
        nomeTreinamento: modNr06.tituloCertificado,
        conteudoProgramatico: formatarTopicosNumerados(modNr06.topicos),
        dataInicio: "2026-12-10",
        dataConclusao: "2026-12-10",
        dataRealizacao: "2026-12-10",
        cargaHorariaMinutos: 240,
        localRealizacao: "Rua Francisco Marengo, 500 - Tatuapé, São Paulo",
        horarioInicio: "08:00",
        horarioFim: "12:00",
        tipoTreinamento: "inicial",
        modalidade: "Presencial",
        instrutores: [
          { nome: "PEDRO NAVARRO", qualificacao: "CREA 5069206790" },
        ],
        responsavelTecnicoNome: "PEDRO NAVARRO",
        responsavelTecnicoQualificacao: "CREA 5069206790",
        organizacaoMinistrante: "NAVARRO ENGENHARIA",
        organizacaoCnpj: "45.206.250/0001-10",
        organizacaoEndereco: "Rua Francisco Marengo, 500 - Tatuapé, São Paulo",
        colaboradorNome: "Marcos Antonio Oliveira",
        colaboradorCpf: CPF_FICTICIO,
        colaboradorCargo: "Auxiliar de Serviços Gerais",
        empresaNome: "AGROVIAS MEIO AMBIENTE E PAISAGEM LTDA",
        empresaDocumento: "",
        numeroCertificado: "NR06-CONF-20261211-DEMO",
        codigoValidacao: "NVR6A3456BCD789A",
        emitidoEm,
        vencimentoEm: vencimento12Meses,
        periodicidadeMeses: 12,
        origemValidade: "interno",
        proximoTreinamentoEm: calcularProximoTreinamento("2026-12-10", 12),
        modeloNrId: modNr06.id,
        fonteNormativa: resumoFonteOficialNr("NR06"),
        aviso:
          "Este certificado aguarda assinaturas e não autoriza, por si só, a execução de atividades.",
      },
    },
    {
      arquivo: "certificado-nr12-conferencia.pdf",
      paginasEsperadasMin: 3, // 18 tópicos detalhados -> paginação automática sem corte
      esperarTextoParagrafo:
        "com carga horária de 16 horas, realizado no período de 09/12/2026 a 10/12/2026, das 8:00 às 17:00.",
      snapshot: {
        codigoNr: "NR12",
        nomeTreinamento: modNr12.tituloCertificado,
        conteudoProgramatico: formatarTopicosNumerados(modNr12.topicos),
        dataInicio: "2026-12-09",
        dataConclusao: "2026-12-10",
        dataRealizacao: "2026-12-09",
        cargaHorariaMinutos: 960, // 16 h (definida pelo empregador para autopropelidas)
        localRealizacao: "Rua Francisco Marengo, 500 - Tatuapé, São Paulo",
        horarioInicio: "08:00",
        horarioFim: "17:00",
        tipoTreinamento: "inicial",
        modalidade: "Presencial",
        instrutores: [
          { nome: "Carlos Mendes", qualificacao: "Técnico em Segurança do Trabalho · MTE 0045210" },
        ],
        responsavelTecnicoNome: "PEDRO NAVARRO",
        responsavelTecnicoQualificacao: "CREA 5069206790",
        organizacaoMinistrante: "NAVARRO ENGENHARIA",
        organizacaoCnpj: "45.206.250/0001-10",
        organizacaoEndereco: "Rua Francisco Marengo, 500 - Tatuapé, São Paulo",
        colaboradorNome: "Roberto Almeida dos Santos",
        colaboradorCpf: CPF_FICTICIO,
        colaboradorCargo: "Operador de Máquinas Pesadas",
        empresaNome: "AGROVIAS MEIO AMBIENTE E PAISAGEM LTDA",
        empresaDocumento: "",
        numeroCertificado: "NR12-CONF-20261211-DEMO",
        codigoValidacao: "NVR2A3456BCD789E",
        emitidoEm,
        vencimentoEm: vencimento12Meses,
        periodicidadeMeses: 12,
        origemValidade: "interno",
        proximoTreinamentoEm: calcularProximoTreinamento("2026-12-10", 12),
        modeloNrId: modNr12.id,
        maquinaEquipamento: "Trator Agrícola Autopropelido MF-4275",
        atividadeDesenvolvida: "Operação, inspeção diária, limpeza e regulagem de implementos",
        fonteNormativa: resumoFonteOficialNr("NR12"),
        aviso:
          "Este certificado aguarda assinaturas e não autoriza, por si só, a execução de atividades.",
      },
    },
    {
      arquivo: "certificado-nr18-conferencia.pdf",
      paginasEsperadasMin: 2,
      esperarTextoParagrafo:
        "com carga horária de 04 horas, realizado no dia 10/12/2026, das 13:00 às 17:00.",
      snapshot: {
        codigoNr: "NR18",
        nomeTreinamento: modNr18.tituloCertificado,
        conteudoProgramatico: formatarTopicosNumerados(modNr18.topicos),
        dataInicio: "2026-12-10",
        dataConclusao: "2026-12-10",
        dataRealizacao: "2026-12-10",
        cargaHorariaMinutos: 240, // 4 h (Quadro 1, Anexo I)
        localRealizacao: "Rua Francisco Marengo, 500 - Tatuapé, São Paulo",
        horarioInicio: "13:00",
        horarioFim: "17:00",
        tipoTreinamento: "inicial",
        modalidade: "Presencial",
        instrutores: [
          { nome: "Fernanda Costa", qualificacao: "Engenheira de Segurança do Trabalho · CREA 5070112233" },
        ],
        responsavelTecnicoNome: "PEDRO NAVARRO",
        responsavelTecnicoQualificacao: "CREA 5069206790",
        organizacaoMinistrante: "NAVARRO ENGENHARIA",
        organizacaoCnpj: "45.206.250/0001-10",
        organizacaoEndereco: "Rua Francisco Marengo, 500 - Tatuapé, São Paulo",
        colaboradorNome: "Juliana Pereira Lima",
        colaboradorCpf: CPF_FICTICIO,
        colaboradorCargo: "Auxiliar de Obras Civis",
        empresaNome: "AGROVIAS MEIO AMBIENTE E PAISAGEM LTDA",
        empresaDocumento: "",
        numeroCertificado: "NR18-CONF-20261211-DEMO",
        codigoValidacao: "NVR8B3456BCD789F",
        emitidoEm,
        vencimentoEm: vencimento12Meses,
        periodicidadeMeses: 12,
        origemValidade: "interno",
        proximoTreinamentoEm: calcularProximoTreinamento("2026-12-10", 12),
        modeloNrId: modNr18.id,
        escopoAviso: NR18_AVISO_ESCOPO_BASICO,
        fonteNormativa: resumoFonteOficialNr("NR18"),
        aviso:
          "Este certificado aguarda assinaturas e não autoriza, por si só, a execução de atividades.",
      },
    },
    {
      arquivo: "certificado-nr20-conferencia.pdf",
      paginasEsperadasMin: 2,
      esperarTextoParagrafo:
        "com carga horária de 06 horas, realizado no dia 10/12/2026, das 9:00 às 16:00.",
      snapshot: {
        codigoNr: "NR20",
        nomeTreinamento: modNr20.tituloCertificado,
        conteudoProgramatico: formatarTopicosNumerados(modNr20.topicos),
        dataInicio: "2026-12-10",
        dataConclusao: "2026-12-10",
        dataRealizacao: "2026-12-10",
        cargaHorariaMinutos: 360, // 6 h (Curso Básico Classe II - Tabela 1, Anexo I)
        localRealizacao: "Rua Francisco Marengo, 500 - Tatuapé, São Paulo",
        horarioInicio: "09:00",
        horarioFim: "16:00",
        tipoTreinamento: "inicial",
        modalidade: "Presencial",
        instrutores: [
          { nome: "Marcos Vinicius Rocha", qualificacao: "Engenheiro de Segurança do Trabalho · CREA 5068991122" },
        ],
        responsavelTecnicoNome: "PEDRO NAVARRO",
        responsavelTecnicoQualificacao: "CREA 5069206790",
        organizacaoMinistrante: "NAVARRO ENGENHARIA",
        organizacaoCnpj: "45.206.250/0001-10",
        organizacaoEndereco: "Rua Francisco Marengo, 500 - Tatuapé, São Paulo",
        colaboradorNome: "Eduardo Henrique Silva",
        colaboradorCpf: CPF_FICTICIO,
        colaboradorCargo: "Operador de Abastecimento",
        empresaNome: "AGROVIAS MEIO AMBIENTE E PAISAGEM LTDA",
        empresaDocumento: "",
        numeroCertificado: "NR20-CONF-20261211-DEMO",
        codigoValidacao: "NVR9C3456BCD789G",
        emitidoEm,
        vencimentoEm: vencimento12Meses,
        periodicidadeMeses: 12,
        origemValidade: "interno",
        proximoTreinamentoEm: calcularProximoTreinamento("2026-12-10", 12),
        modeloNrId: modNr20.id,
        cursoNr20: "basico",
        classeInstalacaoNr20: "II",
        fonteNormativa: resumoFonteOficialNr("NR20"),
        aviso:
          "Este certificado aguarda assinaturas e não autoriza, por si só, a execução de atividades.",
      },
    },
    {
      arquivo: "certificado-nr35-conferencia.pdf",
      paginasEsperadasMin: 2,
      esperarTextoParagrafo:
        "com carga horária de 08 horas, realizado no dia 10/12/2026, das 8:00 às 17:00.",
      snapshot: {
        codigoNr: "NR35",
        nomeTreinamento: modNr35.tituloCertificado,
        conteudoProgramatico: formatarTopicosNumerados(modNr35.topicos),
        dataInicio: "2026-12-10",
        dataConclusao: "2026-12-10",
        dataRealizacao: "2026-12-10",
        cargaHorariaMinutos: 480, // 8 h (item 35.4.2.1)
        localRealizacao: "Rua Francisco Marengo, 500 - Tatuapé, São Paulo",
        horarioInicio: "08:00",
        horarioFim: "17:00",
        tipoTreinamento: "inicial",
        modalidade: "Presencial",
        instrutores: [
          { nome: "Lucas Ferreira Dias", qualificacao: "Técnico em Segurança do Trabalho · Proficiência NR-35" },
        ],
        responsavelTecnicoNome: "PEDRO NAVARRO",
        responsavelTecnicoQualificacao: "CREA 5069206790",
        organizacaoMinistrante: "NAVARRO ENGENHARIA",
        organizacaoCnpj: "45.206.250/0001-10",
        organizacaoEndereco: "Rua Francisco Marengo, 500 - Tatuapé, São Paulo",
        colaboradorNome: "Patricia Souza Nogueira",
        colaboradorCpf: CPF_FICTICIO,
        colaboradorCargo: "Técnica de Manutenção em Altura",
        empresaNome: "AGROVIAS MEIO AMBIENTE E PAISAGEM LTDA",
        empresaDocumento: "",
        numeroCertificado: "NR35-CONF-20261211-DEMO",
        codigoValidacao: "NVR5D3456BCD789H",
        emitidoEm,
        vencimentoEm: vencimento12Meses,
        periodicidadeMeses: 12,
        origemValidade: "interno",
        proximoTreinamentoEm: calcularProximoTreinamento("2026-12-10", 12),
        modeloNrId: modNr35.id,
        fonteNormativa: resumoFonteOficialNr("NR35"),
        aviso:
          "Este certificado aguarda assinaturas e não autoriza, por si só, a execução de atividades.",
      },
    },
  ];

  const dirDocs = join(process.cwd(), "docs", "agrovias");
  const dirTmp = join(process.cwd(), "tmp", "conferencia-multinr");
  mkdirSync(dirDocs, { recursive: true });
  mkdirSync(dirTmp, { recursive: true });

  const browser = await chromium.launch({
    executablePath: encontrarBrowser(),
    headless: true,
    args: ["--no-sandbox", "--disable-gpu"],
  });

  try {
    for (const caso of casos) {
      const s = caso.snapshot;

      // Valida regras de aptidão antes de emitir
      const faltas = pendenciasEmissaoCertificado({
        situacao: "concluido",
        nomeTreinamento: s.nomeTreinamento,
        codigoNr: s.codigoNr,
        conteudoProgramatico: s.conteudoProgramatico,
        dataInicio: s.dataInicio,
        dataConclusao: s.dataConclusao,
        cargaHorariaMinutos: s.cargaHorariaMinutos,
        localRealizacao: s.localRealizacao,
        tipoTreinamento: s.tipoTreinamento,
        modalidade: s.modalidade,
        instrutores: s.instrutores,
        responsavelTecnicoNome: s.responsavelTecnicoNome,
        responsavelTecnicoQualificacao: s.responsavelTecnicoQualificacao,
        organizacaoMinistrante: s.organizacaoMinistrante,
        modeloNrId: s.modeloNrId,
        maquinaEquipamento: s.maquinaEquipamento,
        atividadeDesenvolvida: s.atividadeDesenvolvida,
        classeInstalacaoNr20: s.classeInstalacaoNr20,
        cursoNr20: s.cursoNr20,
      });
      assert.deepEqual(faltas, [], `${s.codigoNr} não deveria ter pendências: ${faltas.join("; ")}`);
      assert.equal(
        aptoParaEmitirCertificado({
          situacao: "concluido",
          nomeTreinamento: s.nomeTreinamento,
          codigoNr: s.codigoNr,
          conteudoProgramatico: s.conteudoProgramatico,
          dataInicio: s.dataInicio,
          dataConclusao: s.dataConclusao,
          cargaHorariaMinutos: s.cargaHorariaMinutos,
          localRealizacao: s.localRealizacao,
          tipoTreinamento: s.tipoTreinamento,
          modalidade: s.modalidade,
          instrutores: s.instrutores,
          responsavelTecnicoNome: s.responsavelTecnicoNome,
          responsavelTecnicoQualificacao: s.responsavelTecnicoQualificacao,
          organizacaoMinistrante: s.organizacaoMinistrante,
          modeloNrId: s.modeloNrId,
          maquinaEquipamento: s.maquinaEquipamento,
          atividadeDesenvolvida: s.atividadeDesenvolvida,
          classeInstalacaoNr20: s.classeInstalacaoNr20,
          cursoNr20: s.cursoNr20,
        }),
        true
      );

      const pdf = await gerarPdfCertificadoNr(s, { modeloIlustrativo: true });
      const caminhoDocs = join(dirDocs, caso.arquivo);
      const caminhoTmp = join(dirTmp, caso.arquivo);
      writeFileSync(caminhoDocs, pdf);
      writeFileSync(caminhoTmp, pdf);

      const paginasTexto = await textoPaginas(pdf);
      assert.ok(
        paginasTexto.length >= caso.paginasEsperadasMin,
        `${s.codigoNr}: esperava >= ${caso.paginasEsperadasMin} páginas, obteve ${paginasTexto.length}`
      );

      const textoPag1 = (paginasTexto[0] ?? "").replace(/\s+/g, " ");
      const textoTodo = paginasTexto.join("\n").replace(/\s+/g, " ");
      const nomeMaiusculo = s.colaboradorNome.toLocaleUpperCase("pt-BR");
      assert.ok(textoTodo.includes(CPF_FICTICIO), `${s.codigoNr}: CPF completo ausente`);
      assert.ok(
        textoPag1.includes(`Certificamos que o Sr. ${nomeMaiusculo} participou do treinamento de`),
        `${s.codigoNr}: cabeçalho do parágrafo padrão ausente`
      );
      assert.ok(
        textoPag1.includes("ministrado pela empresa NAVARRO ENGENHARIA (CNPJ: 45.206.250/0001-10)"),
        `${s.codigoNr}: texto padrão Navarro ausente`
      );
      assert.ok(
        textoPag1.includes(caso.esperarTextoParagrafo),
        `${s.codigoNr}: carga horária/data/horário esperados ausentes no parágrafo padrão`
      );
      assert.ok(
        textoPag1.includes("São Paulo, 11 de dezembro de 2026."),
        `${s.codigoNr}: data por extenso ausente`
      );
      assert.ok(
        textoPag1.includes("Certificado: Válido por 1 ano."),
        `${s.codigoNr}: frase de validade padrão (1 ano) ausente`
      );
      assert.ok(
        textoPag1.includes("Emissão: 11/12/2026 · Vencimento: 11/12/2027"),
        `${s.codigoNr}: rodapé Emissão/Vencimento inconsistente`
      );
      if (s.codigoNr !== "NR06") {
        assert.ok(
          !textoTodo.includes("Equipamento de Proteção Individual (EPI)"),
          `${s.codigoNr}: herdou conteúdo da NR06 indevidamente`
        );
        assert.ok(
          !textoPag1.includes("das 8:00 às 12:00"),
          `${s.codigoNr}: herdou horário da NR06 indevidamente`
        );
      }

      // Conferência pública correspondente
      const conf = montarConferenciaCertificado({
        codigo: s.codigoValidacao!,
        hojeIso: "2026-12-11",
        origem: "atual",
        linha: {
          vigente: true,
          situacao: "aguardando_assinaturas",
          arquivoGeradoPath: `cli/treinamentos/1/${s.numeroCertificado}.pdf`,
          arquivoAssinadoPath: null,
          arquivoExternoPath: null,
        },
        snapshot: s as unknown as Record<string, unknown>,
      });
      assert.equal(conf.autenticidade, "autentico");
      assert.equal(conf.dados?.cpfMascarado, "***.***.***-25");
      assert.equal(conf.dados?.codigoNr, s.codigoNr);
      assert.equal(
        conf.validade?.vencimentoEm,
        "2027-12-11",
        `${s.codigoNr}: vencimento na página pública deve ser 2027-12-11`
      );
      assert.equal(
        conf.validade?.situacao,
        "dentro_da_validade",
        `${s.codigoNr}: deveria constar dentro da validade na página pública`
      );

      // Nome padronizado de download
      const nomeDownload = nomeArquivoCertificadoNr({
        codigoNr: s.codigoNr,
        colaboradorNome: s.colaboradorNome,
        dataTreinamento: s.dataRealizacao,
      });
      assert.ok(
        nomeDownload.startsWith(`Certificado_${s.codigoNr}_`) && nomeDownload.endsWith(".pdf"),
        `Nome inválido: ${nomeDownload}`
      );

      // Renderiza páginas e decodifica QR Code em TODAS as páginas
      const renderizadas = await renderizarPaginasNoBrowser(browser, pdf);
      assert.equal(renderizadas.length, paginasTexto.length);
      const urlEsperada = urlValidacaoCertificado(s.codigoValidacao!);
      for (const p of renderizadas) {
        writeFileSync(
          join(dirTmp, `${s.codigoNr.toLowerCase()}-pagina-${p.pagina}.png`),
          Buffer.from(p.pngBase64, "base64")
        );
        const rgba = new Uint8ClampedArray(Buffer.from(p.qrRecorte.rgbaBase64, "base64"));
        const lido = jsQR(rgba, p.qrRecorte.width, p.qrRecorte.height);
        assert.ok(lido, `${s.codigoNr} página ${p.pagina}: QR Code não decodificado`);
        assert.equal(lido!.data, urlEsperada, `${s.codigoNr} página ${p.pagina}: URL QR incorreta`);
      }

      console.log(
        `OK ${s.codigoNr}: ${paginasTexto.length} páginas · QR lido em todas · download="${nomeDownload}" · vencimento=${s.vencimentoEm ?? "sem prazo fixo"} · arquivo=${caminhoDocs}`
      );
    }
  } finally {
    await browser.close();
  }
}

main().catch((erro) => {
  console.error(erro);
  process.exit(1);
});
