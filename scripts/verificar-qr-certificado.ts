/**
 * Valida ponta a ponta o certificado NR com CPF completo e QR Code de validação:
 * 1) Gera PDF com dados fictícios (CPF completo 529.982.247-25 e código fictício).
 * 2) Confirma via pdf.js que as duas páginas contêm o CPF completo e "Confira a autenticidade".
 * 3) Renderiza as duas páginas em PNG (via Chromium/Edge + pdf.js) para conferência visual.
 * 4) Lê os pixels das duas páginas renderizadas com jsQR e confirma que o QR Code em ambas
 *    aponta exatamente para https://sst.navarroeng.com.br/validar/<codigo>.
 * 5) Confirma que a consulta pública mascara o CPF (***.***.***-25) e que versão substituída
 *    não aparece como vigente.
 *
 * Uso: npx tsx scripts/verificar-qr-certificado.ts
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import jsQR from "jsqr";
import { chromium } from "playwright-core";
import {
  conteudoProgramaticoNr06,
  NR06_CARGA_HORARIA_MINUTOS,
  NR06_NOME_TREINAMENTO,
} from "../lib/certificado-nr-modelo-navarro";
import { gerarPdfCertificadoNr } from "../lib/certificado-nr-pdf";
import {
  montarConferenciaCertificado,
  ORIGEM_VALIDACAO_CERTIFICADO,
  urlValidacaoCertificado,
} from "../lib/certificado-validacao";
import { cpfCompletoParaCertificado } from "../lib/cpf-certificado";
import type { SnapshotCertificadoNr } from "../lib/gestao-plataforma-treinamentos";

const require = createRequire(join(process.cwd(), "package.json"));
const CPF_FICTICIO_DIGITOS = "52998224725";
const CPF_FICTICIO = "529.982.247-25";
const CODIGO_FICTICIO = "NVR23456ABCD789E";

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
  throw new Error("Nenhum navegador Chromium/Edge encontrado para renderizar o PDF.");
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

async function renderizarPaginasNoBrowser(pdf: Uint8Array): Promise<PaginaRenderizada[]> {
  const pdfjsPath = require.resolve("pdfjs-dist/legacy/build/pdf.mjs");
  const workerPath = require.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs");
  const pdfjsCode = readFileSync(pdfjsPath, "utf8");
  const workerCode = readFileSync(workerPath, "utf8");

  const browser = await chromium.launch({
    executablePath: encontrarBrowser(),
    headless: true,
    args: ["--no-sandbox", "--disable-gpu"],
  });

  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    await page.setContent(
      "<!doctype html><html><body><script>window.__name = function(f){return f;};</script><canvas id='c'></canvas></body></html>"
    );

    const pdfBase64 = Buffer.from(pdf).toString("base64");
    const workerBase64 = Buffer.from(workerCode, "utf8").toString("base64");
    const pdfjsBase64 = Buffer.from(pdfjsCode, "utf8").toString("base64");

    const resultado = await page.evaluate(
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

          // Recorta a região inferior-esquerda (onde fica o card do QR) para decodificação rápida e precisa.
          const rx = Math.floor(canvas.width * 0.14);
          const ry = Math.floor(canvas.height * 0.72);
          const rw = Math.floor(canvas.width * 0.36);
          const rh = Math.floor(canvas.height * 0.22);
          const imgData = ctx.getImageData(rx, ry, rw, rh);

          saidas.push({
            pagina: p,
            pngBase64,
            qrRecorte: {
              width: rw,
              height: rh,
              rgbaBase64: bytesToB64(imgData.data),
            },
          });
        }
        return saidas;
      },
      { pdfB64: pdfBase64, workerB64: workerBase64, pdfjsB64: pdfjsBase64 }
    );

    return resultado;
  } finally {
    await browser.close();
  }
}

async function main() {
  const cpfCertificado = cpfCompletoParaCertificado(CPF_FICTICIO_DIGITOS);
  assert.equal(cpfCertificado, CPF_FICTICIO);

  const urlEsperada = urlValidacaoCertificado(CODIGO_FICTICIO);
  assert.ok(urlEsperada.startsWith(ORIGEM_VALIDACAO_CERTIFICADO));
  assert.equal(urlEsperada, `https://sst.navarroeng.com.br/validar/${CODIGO_FICTICIO}`);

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
    numeroCertificado: "NR06-QR-FICTICIO-01",
    codigoValidacao: CODIGO_FICTICIO,
    emitidoEm: "2026-12-11T15:00:00.000Z",
    vencimentoEm: "2027-12-11",
    aviso: "Este certificado aguarda assinaturas e não autoriza, por si só, a execução de atividades.",
  };

  const pdf = await gerarPdfCertificadoNr(snapshot, { modeloIlustrativo: true });
  const paginasTexto = await textoPaginas(pdf);
  assert.equal(paginasTexto.length, 2, "o certificado deve ter 2 páginas");
  assert.ok(
    paginasTexto[0].includes("São Paulo, 11 de dezembro de 2026."),
    "Data de geração por extenso ausente na página 1"
  );
  assert.ok(
    paginasTexto[0].includes("Certificado: Válido por 1 ano."),
    "Linha de validade ausente na página 1"
  );
  assert.ok(
    !paginasTexto[1].includes("São Paulo, 11 de dezembro de 2026."),
    "Data por extenso deve aparecer apenas na página 1"
  );
  paginasTexto.forEach((texto, idx) => {
    assert.ok(texto.includes(CPF_FICTICIO), `CPF completo ausente na página ${idx + 1}`);
    assert.ok(!texto.includes("***"), `CPF mascarado na página ${idx + 1}`);
    assert.ok(
      /Confira\s+a\s+autenticidade/i.test(texto),
      `Rótulo 'Confira a autenticidade' ausente na página ${idx + 1}`
    );
    assert.ok(
      /Escaneie\s+o\s+QR\s+Code/i.test(texto),
      `Rótulo 'Escaneie o QR Code' ausente na página ${idx + 1}`
    );
    assert.ok(
      texto.includes("Código: NVR2-3456-ABCD-789E"),
      `Código formatado completo ausente na página ${idx + 1}`
    );
    assert.ok(
      texto.includes("Cargo: Operadora de Máquinas Agrícolas"),
      `Cargo do colaborador ausente na página ${idx + 1}`
    );
    assert.ok(
      texto.includes(`CPF: ${CPF_FICTICIO}`),
      `Rótulo CPF completo ausente na página ${idx + 1}`
    );
    assert.ok(
      !/\bParticipante\b/.test(texto),
      `Palavra 'Participante' não deve aparecer na página ${idx + 1}`
    );
    assert.ok(
      !/Empresa:\s*/.test(texto),
      `Linha 'Empresa:' não deve aparecer na página ${idx + 1}`
    );
  });

  const saida = join(process.cwd(), "tmp", "qr-certificado");
  mkdirSync(saida, { recursive: true });
  const pdfPath = join(saida, "certificado-nr06-qr-conferencia.pdf");
  writeFileSync(pdfPath, pdf);

  const renderizadas = await renderizarPaginasNoBrowser(pdf);
  assert.equal(renderizadas.length, 2);
  for (const item of renderizadas) {
    const pngPath = join(saida, `pagina-${item.pagina}.png`);
    writeFileSync(pngPath, Buffer.from(item.pngBase64, "base64"));

    const rgba = new Uint8ClampedArray(Buffer.from(item.qrRecorte.rgbaBase64, "base64"));
    const lido = jsQR(rgba, item.qrRecorte.width, item.qrRecorte.height);
    assert.ok(lido, `QR Code não foi decodificado na página ${item.pagina}`);
    assert.equal(
      lido.data,
      urlEsperada,
      `URL do QR Code divergente na página ${item.pagina}: ${lido.data}`
    );
  }

  // Consulta pública: CPF sempre mascarado na versão vigente; versão anterior retorna "substituido".
  const conferenciaAtual = montarConferenciaCertificado({
    codigo: CODIGO_FICTICIO,
    hojeIso: "2026-12-11",
    origem: "atual",
    linha: {
      vigente: true,
      situacao: "aguardando_assinaturas",
      arquivoGeradoPath: "cliente/treinamentos/id/NR06-QR-FICTICIO-01.pdf",
      arquivoAssinadoPath: null,
      arquivoExternoPath: null,
    },
    snapshot: snapshot as unknown as Record<string, unknown>,
  });
  assert.equal(conferenciaAtual.autenticidade, "autentico");
  assert.equal(conferenciaAtual.dados?.cpfMascarado, "***.***.***-25");
  assert.ok(!JSON.stringify(conferenciaAtual).includes(CPF_FICTICIO), "CPF completo nunca pode vazar na consulta pública");

  const conferenciaSubstituida = montarConferenciaCertificado({
    codigo: CODIGO_FICTICIO,
    hojeIso: "2026-12-11",
    origem: "anterior",
    linha: {
      vigente: true,
      situacao: "aguardando_assinaturas",
      arquivoGeradoPath: "cliente/treinamentos/id/NR06-QR-FICTICIO-01-v2.pdf",
      arquivoAssinadoPath: null,
      arquivoExternoPath: null,
    },
    snapshot: null,
  });
  assert.equal(conferenciaSubstituida.autenticidade, "substituido");
  assert.equal(conferenciaSubstituida.dados, null);

  console.log("verificar-qr-certificado: OK");
  console.log(`CPF no PDF (p1 e p2): ${CPF_FICTICIO}`);
  console.log(`CPF na consulta pública: ${conferenciaAtual.dados?.cpfMascarado}`);
  console.log(`QR lido nas 2 páginas: ${urlEsperada}`);
  console.log(`PDF: ${pdfPath}`);
  console.log(`Renders: ${join(saida, "pagina-1.png")} e ${join(saida, "pagina-2.png")}`);
}

main().catch((erro) => {
  console.error(erro);
  process.exit(1);
});
