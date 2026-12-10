import { formatDateIsoToBR } from "@/lib/agendamento-datetime";
import { CERTIFICADO_NR_ORG_NAVARRO } from "@/lib/certificado-nr-modelo-navarro";
import { type SnapshotCertificadoNr } from "@/lib/gestao-plataforma-treinamentos";

type JsPDF = import("jspdf").jsPDF;

/** Azul profundo da referência (menos arroxeado). */
const NAVY: [number, number, number] = [11, 31, 77];
const NAVY_SOFT: [number, number, number] = [48, 66, 108];
const GOLD: [number, number, number] = [184, 140, 55];
const MUTED: [number, number, number] = [130, 134, 145];

const PAGE_W = 297;
const PAGE_H = 210;
/** Faixa ≈ 13% da largura. */
const FAIXA_W = PAGE_W * 0.13;
/** Margem esquerda principal ≈ 16% da largura. */
const CONTENT_LEFT = PAGE_W * 0.16;
const CONTENT_RIGHT = PAGE_W - 16;
const CONTENT_W = CONTENT_RIGHT - CONTENT_LEFT;
const TRACO_OURO = 0.42;

const FONT_SANS = "Montserrat";
const FONT_SERIF = "times";

export type OpcoesPdfCertificadoNr = {
  /** Só para PDFs de conferência; nunca em certificados reais. */
  modeloIlustrativo?: boolean;
};

/** Mesmo asset horizontal do menu lateral (`components/layout/Sidebar.tsx`). */
const LOGO_HORIZONTAL = "logo-navarro-relatorio-riscos.png";

async function carregarArquivoPublico(relativo: string): Promise<Uint8Array | null> {
  try {
    if (typeof window !== "undefined") {
      const resposta = await fetch(`/${relativo}`);
      if (!resposta.ok) return null;
      return new Uint8Array(await resposta.arrayBuffer());
    }
    const { readFile } = await import("node:fs/promises");
    const { join } = await import("node:path");
    return new Uint8Array(await readFile(join(process.cwd(), "public", relativo)));
  } catch {
    return null;
  }
}

async function carregarLogo(): Promise<string | null> {
  const bytes = await carregarArquivoPublico(LOGO_HORIZONTAL);
  if (!bytes) return null;
  if (typeof Buffer !== "undefined") {
    return `data:image/png;base64,${Buffer.from(bytes).toString("base64")}`;
  }
  let binario = "";
  bytes.forEach((b) => {
    binario += String.fromCharCode(b);
  });
  return `data:image/png;base64,${btoa(binario)}`;
}

function bytesParaBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") return Buffer.from(bytes).toString("base64");
  let binario = "";
  bytes.forEach((b) => {
    binario += String.fromCharCode(b);
  });
  return btoa(binario);
}

async function registrarFontes(doc: JsPDF): Promise<boolean> {
  const regular = await carregarArquivoPublico("fonts/Montserrat-Regular.ttf");
  const semibold = await carregarArquivoPublico("fonts/Montserrat-SemiBold.ttf");
  if (!regular || !semibold) return false;
  doc.addFileToVFS("Montserrat-Regular.ttf", bytesParaBase64(regular));
  doc.addFileToVFS("Montserrat-SemiBold.ttf", bytesParaBase64(semibold));
  doc.addFont("Montserrat-Regular.ttf", FONT_SANS, "normal");
  doc.addFont("Montserrat-SemiBold.ttf", FONT_SANS, "bold");
  return true;
}

function fonteSans(doc: JsPDF, negrito = false) {
  try {
    doc.setFont(FONT_SANS, negrito ? "bold" : "normal");
  } catch {
    doc.setFont("helvetica", negrito ? "bold" : "normal");
  }
}

function quebrar(doc: JsPDF, texto: string, largura: number): string[] {
  return doc.splitTextToSize(texto || "", largura) as string[];
}

function cargaQuatroDigitos(minutos: number): string {
  const horas = Math.max(1, Math.round((minutos || 240) / 60));
  return String(horas).padStart(2, "0");
}

function topicos(conteudo: string): string[] {
  const linhas = conteudo
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.replace(/^\d+\.\s*/, "").replace(/;$/, "").trim());
  if (linhas.length > 1) return linhas;
  return conteudo
    .split(/;\s*/)
    .map((l) => l.replace(/^\d+\.\s*/, "").trim())
    .filter(Boolean);
}

function horaExibicao(valor: string): string {
  const t = String(valor || "").trim();
  if (!t) return "—";
  return t.replace(/^0(\d:)/, "$1");
}

type Ponto = { x: number; y: number };

const TAN_30 = Math.tan((30 * Math.PI) / 180);

/**
 * Dois caminhos contínuos, paralelos, sem cruzamentos (jsPDF: y cresce para baixo).
 * 1) parte da borda inferior: vertical → diagonal 30°.
 * 2) entra pela borda esquerda: vertical → diagonal 30° (mesmo inclin.).
 * Ocupam os ~33% inferiores; recorte na faixa evita invadir o miolo.
 */
function caminhosDouradosFaixa(): Ponto[][] {
  const xVert = FAIXA_W * 0.34;
  const gap = 5.8;
  const yBend1 = PAGE_H * 0.785;
  const yEnd1 = yBend1 - (FAIXA_W - xVert) * TAN_30;

  // Offset paralelo: sobe o segundo caminho sem cruzar o vertical do primeiro.
  const yBend2 = yBend1 - gap / Math.cos((30 * Math.PI) / 180);
  const yStart2 = PAGE_H * 0.93;
  const yEnd2 = yBend2 - FAIXA_W * TAN_30;

  return [
    // Caminho 1 — borda inferior.
    [
      { x: xVert, y: PAGE_H },
      { x: xVert, y: yBend1 },
      { x: FAIXA_W, y: yEnd1 },
    ],
    // Caminho 2 — borda esquerda, paralelo e acima do primeiro.
    [
      { x: 0, y: yStart2 },
      { x: 0, y: yBend2 },
      { x: FAIXA_W, y: yEnd2 },
    ],
  ];
}

function desenharPolilinha(doc: JsPDF, pontos: Ponto[]) {
  if (pontos.length < 2) return;
  doc.moveTo(pontos[0].x, pontos[0].y);
  for (let i = 1; i < pontos.length; i += 1) {
    doc.lineTo(pontos[i].x, pontos[i].y);
  }
  doc.stroke();
}

function desenharAcabamento(doc: JsPDF) {
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, PAGE_W, PAGE_H, "F");

  doc.setFillColor(...NAVY);
  doc.rect(0, 0, FAIXA_W, PAGE_H, "F");

  doc.saveGraphicsState();
  doc.rect(0, 0, FAIXA_W, PAGE_H);
  doc.clip();
  doc.discardPath();

  doc.setDrawColor(...GOLD);
  doc.setLineWidth(TRACO_OURO);
  doc.setLineCap(0);
  doc.setLineJoin(0);
  for (const caminho of caminhosDouradosFaixa()) {
    desenharPolilinha(doc, caminho);
  }
  doc.restoreGraphicsState();
}

function desenharLogoOficial(doc: JsPDF, logo: string | null) {
  if (!logo) return;
  try {
    // ≈ 23% da largura total, proporção do PNG 373×110.
    const w = PAGE_W * 0.23;
    const h = w * (110 / 373);
    doc.addImage(logo, "PNG", CONTENT_RIGHT - w, 6, w, h);
  } catch {
    /* sem logo */
  }
}

function linhaDourada(doc: JsPDF, x1: number, x2: number, y: number) {
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(TRACO_OURO);
  doc.line(x1, y, x2, y);
}

function tracoVerticalOuro(doc: JsPDF, x: number, y1: number, y2: number) {
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(TRACO_OURO);
  doc.line(x, y1, x, y2);
}

type Trecho = { texto: string; negrito?: boolean };

function desenharParagrafoMisto(
  doc: JsPDF,
  trechos: Trecho[],
  x: number,
  yInicial: number,
  largura: number,
  tamanho: number,
  entrelinha: number
): number {
  const palavras: Array<{ palavra: string; negrito: boolean }> = [];
  for (const trecho of trechos) {
    const partes = trecho.texto.split(/(\s+)/);
    for (const parte of partes) {
      if (!parte) continue;
      palavras.push({ palavra: parte, negrito: Boolean(trecho.negrito) });
    }
  }

  let y = yInicial;
  let xCursor = x;
  doc.setFontSize(tamanho);
  doc.setTextColor(...NAVY);

  for (const item of palavras) {
    fonteSans(doc, item.negrito);
    const w = doc.getTextWidth(item.palavra);
    if (xCursor > x && xCursor + w > x + largura && !/^\s+$/.test(item.palavra)) {
      y += entrelinha;
      xCursor = x;
    }
    if (/^\s+$/.test(item.palavra) && xCursor === x) continue;
    doc.text(item.palavra, xCursor, y);
    xCursor += w;
  }
  return y + entrelinha;
}

function textoCentralizado(
  doc: JsPDF,
  texto: string,
  centroX: number,
  y: number,
  largura: number,
  passo: number
): number {
  const linhas = quebrar(doc, texto, largura);
  let cursor = y;
  for (const linha of linhas) {
    doc.text(linha, centroX, cursor, { align: "center" });
    cursor += passo;
  }
  return cursor;
}

/** Retorna a Y final do bloco mais baixo (para respeitar distância do rodapé). */
function blocosAssinatura(
  doc: JsPDF,
  snapshot: SnapshotCertificadoNr,
  yLinha: number
): number {
  const responsavel = (
    snapshot.responsavelTecnicoNome || CERTIFICADO_NR_ORG_NAVARRO.responsavelNome
  ).toLocaleUpperCase("pt-BR");
  const creaBruto =
    snapshot.responsavelTecnicoQualificacao || `CREA ${CERTIFICADO_NR_ORG_NAVARRO.crea}`;
  const crea = /CREA/i.test(creaBruto)
    ? creaBruto.replace(/^CREA\s*:?\s*/i, "CREA ")
    : `CREA ${creaBruto}`;
  const nomeColab = snapshot.colaboradorNome.toLocaleUpperCase("pt-BR");

  const colW = (CONTENT_W - 20) / 2;
  const xEsq = CONTENT_LEFT;
  const xDir = CONTENT_LEFT + colW + 20;
  const cEsq = xEsq + colW / 2;
  const cDir = xDir + colW / 2;

  doc.setDrawColor(...NAVY);
  doc.setLineWidth(TRACO_OURO);
  doc.line(xEsq, yLinha, xEsq + colW, yLinha);
  doc.line(xDir, yLinha, xDir + colW, yLinha);

  let yE = yLinha + 6.5;
  doc.setTextColor(...NAVY);
  fonteSans(doc, true);
  doc.setFontSize(11.5);
  yE = textoCentralizado(doc, responsavel, cEsq, yE, colW - 2, 4.8);

  fonteSans(doc, false);
  doc.setFontSize(9.8);
  doc.setTextColor(...NAVY_SOFT);
  yE = textoCentralizado(doc, `Responsável técnico · ${crea}`, cEsq, yE, colW - 2, 4.1);

  const instrutores = (snapshot.instrutores || []).filter(
    (i) =>
      i.nome &&
      i.nome.trim().toLocaleUpperCase("pt-BR") !== responsavel
  );
  if (instrutores.length > 0) {
    doc.setFontSize(9.5);
    for (const inst of instrutores.slice(0, 2)) {
      yE = textoCentralizado(
        doc,
        `Instrutor: ${inst.nome}${inst.qualificacao ? ` · ${inst.qualificacao}` : ""}`,
        cEsq,
        yE,
        colW - 2,
        3.7
      );
    }
  }

  let yD = yLinha + 6.5;
  doc.setTextColor(...NAVY);
  fonteSans(doc, true);
  doc.setFontSize(11.5);
  yD = textoCentralizado(doc, nomeColab, cDir, yD, colW - 2, 4.8);

  fonteSans(doc, false);
  doc.setFontSize(9.8);
  doc.setTextColor(...NAVY_SOFT);
  yD = textoCentralizado(doc, "Participante", cDir, yD, colW - 2, 4.2);

  const secundarios = [
    snapshot.empresaNome ? `Empresa: ${snapshot.empresaNome}` : "",
    snapshot.colaboradorCargo ? `Cargo: ${snapshot.colaboradorCargo}` : "",
    snapshot.colaboradorCpf ? `CPF: ${snapshot.colaboradorCpf}` : "",
  ].filter(Boolean);
  doc.setFontSize(9.6);
  for (const item of secundarios) {
    yD = textoCentralizado(doc, item, cDir, yD, colW - 2, 3.8);
  }

  return Math.max(yE, yD);
}

const Y_RODAPE = PAGE_H * 0.89;

function rodape(
  doc: JsPDF,
  snapshot: SnapshotCertificadoNr,
  pagina: 1 | 2,
  modeloIlustrativo: boolean
) {
  const yLinha = Y_RODAPE;
  linhaDourada(doc, CONTENT_LEFT, CONTENT_RIGHT, yLinha);

  const emissao = formatDateIsoToBR(snapshot.emitidoEm.slice(0, 10));
  const vencimento = formatDateIsoToBR(snapshot.vencimentoEm);
  const org = snapshot.organizacaoMinistrante || CERTIFICADO_NR_ORG_NAVARRO.nome;
  const cnpj = snapshot.organizacaoCnpj || CERTIFICADO_NR_ORG_NAVARRO.cnpj;
  const endereco = (snapshot.organizacaoEndereco || CERTIFICADO_NR_ORG_NAVARRO.endereco)
    .replace(/\s*-\s*/g, " · ")
    .replace(/,\s*/g, " · ");

  tracoVerticalOuro(doc, CONTENT_LEFT, yLinha + 2, yLinha + 12);
  doc.setTextColor(...NAVY);
  fonteSans(doc, false);
  doc.setFontSize(9);
  doc.text(`${org} · CNPJ ${cnpj}`, CONTENT_LEFT + 3.5, yLinha + 6);
  doc.text(endereco, CONTENT_LEFT + 3.5, yLinha + 10.2);

  const blocoDirX = CONTENT_LEFT + CONTENT_W * 0.56;
  tracoVerticalOuro(doc, blocoDirX, yLinha + 2, yLinha + 12);
  doc.text(`Emissão: ${emissao} · Vencimento: ${vencimento}`, blocoDirX + 3.5, yLinha + 6);
  doc.text(`n° ${snapshot.numeroCertificado} · Página ${pagina} de 2`, blocoDirX + 3.5, yLinha + 10.2);

  if (modeloIlustrativo) {
    doc.setTextColor(...MUTED);
    doc.setFontSize(8);
    doc.text("MODELO ILUSTRATIVO", PAGE_W / 2, PAGE_H - 3.5, { align: "center" });
  }
}

function paginaCertificado(
  doc: JsPDF,
  snapshot: SnapshotCertificadoNr,
  logo: string | null,
  modeloIlustrativo: boolean
) {
  desenharAcabamento(doc);
  desenharLogoOficial(doc, logo);

  const centroBranco = (CONTENT_LEFT + CONTENT_RIGHT) / 2;

  tracoVerticalOuro(doc, CONTENT_LEFT, PAGE_H * 0.055, PAGE_H * 0.11);
  doc.setTextColor(...NAVY);
  fonteSans(doc, false);
  doc.setFontSize(8.5);
  doc.text("TREINAMENTO EM", CONTENT_LEFT + 3.5, PAGE_H * 0.072);
  doc.text("SEGURANÇA DO TRABALHO", CONTENT_LEFT + 3.5, PAGE_H * 0.098);

  // Título desce ~5 mm em relação à versão anterior (mais respiro no cabeçalho).
  linhaDourada(doc, CONTENT_LEFT, CONTENT_RIGHT, PAGE_H * 0.145 + 5);
  doc.setFont(FONT_SERIF, "normal");
  doc.setFontSize(33);
  doc.setTextColor(...NAVY);
  doc.text("CERTIFICADO", centroBranco, PAGE_H * 0.185 + 5, { align: "center" });
  linhaDourada(doc, CONTENT_LEFT, CONTENT_RIGHT, PAGE_H * 0.21 + 5);

  const dataRef = snapshot.dataRealizacao || snapshot.dataInicio;
  const dataBr = formatDateIsoToBR(dataRef);
  const horarioIni = horaExibicao(snapshot.horarioInicio);
  const horarioFim = horaExibicao(snapshot.horarioFim);
  const tituloNr = `${snapshot.codigoNr} – ${snapshot.nomeTreinamento}`.toLocaleUpperCase(
    "pt-BR"
  );
  const nomeMaiusculo = snapshot.colaboradorNome.toLocaleUpperCase("pt-BR");
  const org = snapshot.organizacaoMinistrante || CERTIFICADO_NR_ORG_NAVARRO.nome;
  const cnpj = snapshot.organizacaoCnpj || CERTIFICADO_NR_ORG_NAVARRO.cnpj;
  const endereco = (
    snapshot.organizacaoEndereco || CERTIFICADO_NR_ORG_NAVARRO.endereco
  ).replace(/\s*-\s*/g, " – ");
  const carga = cargaQuatroDigitos(snapshot.cargaHorariaMinutos);

  // Corpo aprovado: 13.5 pt, entrelinha ≈ 22 pt (7.8 mm) — não alterar.
  const yFim = desenharParagrafoMisto(
    doc,
    [
      { texto: "Certificamos que o Sr. " },
      { texto: nomeMaiusculo, negrito: true },
      { texto: " participou do treinamento de “" },
      { texto: tituloNr, negrito: true },
      {
        texto:
          `”, ministrado pela empresa ${org} (CNPJ: ${cnpj}), situada na ${endereco}, ` +
          `com carga horária de ${carga} horas, realizado no dia ${dataBr}, das ${horarioIni} às ${horarioFim}.`,
      },
    ],
    CONTENT_LEFT,
    PAGE_H * 0.31,
    CONTENT_W,
    13.5,
    7.8
  );

  const yDiv = Math.max(yFim + 6, PAGE_H * 0.56);
  linhaDourada(doc, CONTENT_LEFT, CONTENT_RIGHT, Math.min(yDiv, PAGE_H * 0.6));

  // Assinaturas ~6 mm mais altas; ≥ 6 mm até a divisória do rodapé.
  let yAssinatura = PAGE_H * 0.74 - 6;
  const yMaxAssinatura = Y_RODAPE - 6 - 28;
  if (yAssinatura > yMaxAssinatura) yAssinatura = yMaxAssinatura;
  blocosAssinatura(doc, snapshot, yAssinatura);
  rodape(doc, snapshot, 1, modeloIlustrativo);
}

function paginaConteudo(
  doc: JsPDF,
  snapshot: SnapshotCertificadoNr,
  logo: string | null,
  modeloIlustrativo: boolean
) {
  doc.addPage();
  desenharAcabamento(doc);
  desenharLogoOficial(doc, logo);

  const centroBranco = (CONTENT_LEFT + CONTENT_RIGHT) / 2;

  tracoVerticalOuro(doc, CONTENT_LEFT, PAGE_H * 0.055, PAGE_H * 0.1);
  doc.setTextColor(...NAVY_SOFT);
  fonteSans(doc, false);
  doc.setFontSize(8.5);
  const cabecalhoNr = `${snapshot.codigoNr} · ${snapshot.nomeTreinamento}`.toLocaleUpperCase(
    "pt-BR"
  );
  doc.text(cabecalhoNr, CONTENT_LEFT + 3.5, PAGE_H * 0.08, {
    maxWidth: CONTENT_W - PAGE_W * 0.25,
  });

  doc.setFont(FONT_SERIF, "normal");
  doc.setFontSize(26);
  doc.setTextColor(...NAVY);
  doc.text("CONTEÚDO PROGRAMÁTICO", centroBranco, PAGE_H * 0.175, { align: "center" });

  fonteSans(doc, true);
  doc.setFontSize(11);
  const horas = Math.max(1, Math.round((snapshot.cargaHorariaMinutos || 240) / 60));
  doc.text(
    `${snapshot.colaboradorNome.toLocaleUpperCase("pt-BR")} · Carga horária: ${horas} horas`,
    centroBranco,
    PAGE_H * 0.22,
    { align: "center", maxWidth: CONTENT_W - 10 }
  );
  linhaDourada(doc, CONTENT_LEFT, CONTENT_RIGHT, PAGE_H * 0.245);

  const lista = topicos(snapshot.conteudoProgramatico);
  const colGap = 12;
  const colW = (CONTENT_W - colGap) / 2;
  const xEsq = CONTENT_LEFT;
  const xDir = CONTENT_LEFT + colW + colGap;
  const meioX = CONTENT_LEFT + colW + colGap / 2;

  tracoVerticalOuro(doc, meioX, PAGE_H * 0.27, PAGE_H * 0.64);

  const esquerda = lista.slice(0, 8);
  const direita = lista.slice(8, 16);
  const inicioY = PAGE_H * 0.285;
  const passo = (PAGE_H * 0.64 - inicioY) / 8;

  const desenharColuna = (itens: string[], x: number, offset: number) => {
    let y = inicioY;
    for (let i = 0; i < itens.length; i += 1) {
      const n = String(offset + i + 1).padStart(2, "0");
      fonteSans(doc, true);
      doc.setFontSize(11.5);
      doc.setTextColor(...GOLD);
      doc.text(n, x, y);

      fonteSans(doc, false);
      doc.setFontSize(11.2);
      doc.setTextColor(...NAVY);
      const linhas = quebrar(doc, itens[i], colW - 12);
      let yLinha = y;
      for (const linha of linhas) {
        doc.text(linha, x + 9, yLinha);
        yLinha += 4.8;
      }
      y += Math.max(passo, yLinha - y + 1.5);
    }
  };

  desenharColuna(esquerda, xEsq, 0);
  desenharColuna(direita, xDir, 8);

  linhaDourada(doc, CONTENT_LEFT, CONTENT_RIGHT, PAGE_H * 0.68);
  let yAssinatura = PAGE_H * 0.74 - 6;
  const yMaxAssinatura = Y_RODAPE - 6 - 28;
  if (yAssinatura > yMaxAssinatura) yAssinatura = yMaxAssinatura;
  blocosAssinatura(doc, snapshot, yAssinatura);
  rodape(doc, snapshot, 2, modeloIlustrativo);
}

export async function gerarPdfCertificadoNr(
  snapshot: SnapshotCertificadoNr,
  opcoes: OpcoesPdfCertificadoNr = {}
): Promise<Uint8Array> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  await registrarFontes(doc);
  const logo = await carregarLogo();
  const modeloIlustrativo = Boolean(opcoes.modeloIlustrativo);
  paginaCertificado(doc, snapshot, logo, modeloIlustrativo);
  paginaConteudo(doc, snapshot, logo, modeloIlustrativo);
  return new Uint8Array(doc.output("arraybuffer"));
}

export async function gerarPdfCertificadoNrBase64(
  snapshot: SnapshotCertificadoNr,
  opcoes: OpcoesPdfCertificadoNr = {}
): Promise<string> {
  const bytes = await gerarPdfCertificadoNr(snapshot, opcoes);
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let binario = "";
  bytes.forEach((b) => {
    binario += String.fromCharCode(b);
  });
  return btoa(binario);
}
