import { formatDateIsoToBR } from "@/lib/agendamento-datetime";
import { CERTIFICADO_NR_ORG_NAVARRO } from "@/lib/certificado-nr-modelo-navarro";
import { type SnapshotCertificadoNr } from "@/lib/gestao-plataforma-treinamentos";

type JsPDF = import("jspdf").jsPDF;

const NAVY: [number, number, number] = [16, 29, 74];
const NAVY_SOFT: [number, number, number] = [55, 68, 110];
const GOLD: [number, number, number] = [196, 161, 90];
const MUTED: [number, number, number] = [120, 126, 140];

const PAGE_W = 297;
const PAGE_H = 210;
/** Faixa lateral ≈ 12% da largura. */
const FAIXA_W = 36;
const CONTENT_LEFT = FAIXA_W + 14;
const CONTENT_RIGHT = PAGE_W - 16;
const CONTENT_W = CONTENT_RIGHT - CONTENT_LEFT;

export type OpcoesPdfCertificadoNr = {
  /** Só para PDFs de conferência; nunca em certificados reais. */
  modeloIlustrativo?: boolean;
};

/** Mesmo asset horizontal do menu lateral (`components/layout/Sidebar.tsx`). */
const LOGO_HORIZONTAL = "logo-navarro-relatorio-riscos.png";

async function carregarLogo(): Promise<string | null> {
  try {
    if (typeof window !== "undefined") {
      const resposta = await fetch(`/${LOGO_HORIZONTAL}`);
      if (!resposta.ok) return null;
      const blob = await resposta.blob();
      return await new Promise((resolve) => {
        const leitor = new FileReader();
        leitor.onload = () => resolve(String(leitor.result || "") || null);
        leitor.onerror = () => resolve(null);
        leitor.readAsDataURL(blob);
      });
    }
    const { readFile } = await import("node:fs/promises");
    const { join } = await import("node:path");
    const buffer = await readFile(join(process.cwd(), "public", LOGO_HORIZONTAL));
    return `data:image/png;base64,${buffer.toString("base64")}`;
  } catch {
    return null;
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

const TAN_30 = Math.tan((30 * Math.PI) / 180);
const TRACO_OURO = 0.35;

type Ponto = { x: number; y: number };

/**
 * Dois caminhos contínuos (paralelos) na faixa: horizontal → diagonal 30° →
 * vertical → diagonal 30°, nos ~30% inferiores. Coordenadas em mm da página.
 */
function caminhosDouradosFaixa(): [Ponto[], Ponto[]] {
  const xAposHoriz = FAIXA_W * 0.1;
  const xVert = FAIXA_W * 0.4;
  const sobeVertical = 18;
  const espacamento = 5;

  const montar = (yEntrada: number): Ponto[] => {
    const yAposDiag1 = yEntrada - (xVert - xAposHoriz) * TAN_30;
    const yAposVert = yAposDiag1 - sobeVertical;
    const ySaida = yAposVert - (FAIXA_W - xVert) * TAN_30;
    return [
      { x: 0, y: yEntrada },
      { x: xAposHoriz, y: yEntrada },
      { x: xVert, y: yAposDiag1 },
      { x: xVert, y: yAposVert },
      { x: FAIXA_W, y: ySaida },
    ];
  };

  const yInferior = PAGE_H - 10;
  const ySuperior = yInferior - espacamento;
  return [montar(yInferior), montar(ySuperior)];
}

function desenharPolilinha(doc: JsPDF, pontos: Ponto[]) {
  if (pontos.length < 2) return;
  doc.moveTo(pontos[0].x, pontos[0].y);
  for (let i = 1; i < pontos.length; i += 1) {
    doc.lineTo(pontos[i].x, pontos[i].y);
  }
  doc.stroke();
}

/** Acabamento vetorial azul-marinho + dourado (sem imagem de fundo). */
function desenharAcabamento(doc: JsPDF) {
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, PAGE_W, PAGE_H, "F");

  doc.setFillColor(...NAVY);
  doc.rect(0, 0, FAIXA_W, PAGE_H, "F");

  // Recorte: os caminhos não invadem a área branca.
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
    // Asset horizontal 373×110 — proporção ~3,39:1, sem moldura do menu.
    const w = 52;
    const h = w * (110 / 373);
    doc.addImage(logo, "PNG", CONTENT_RIGHT - w, 7, w, h);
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

/**
 * Parágrafo justificado à esquerda com trechos em negrito, com quebra natural.
 */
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
    doc.setFont("helvetica", item.negrito ? "bold" : "normal");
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

function blocosAssinatura(doc: JsPDF, snapshot: SnapshotCertificadoNr, yLinha: number) {
  const responsavel =
    snapshot.responsavelTecnicoNome || CERTIFICADO_NR_ORG_NAVARRO.responsavelNome;
  const creaBruto =
    snapshot.responsavelTecnicoQualificacao || `CREA ${CERTIFICADO_NR_ORG_NAVARRO.crea}`;
  const crea = /CREA/i.test(creaBruto)
    ? creaBruto.replace(/^CREA\s*:?\s*/i, "CREA ")
    : `CREA ${creaBruto}`;

  const colW = (CONTENT_W - 18) / 2;
  const xEsq = CONTENT_LEFT;
  const xDir = CONTENT_LEFT + colW + 18;
  const cEsq = xEsq + colW / 2;
  const cDir = xDir + colW / 2;

  doc.setDrawColor(...NAVY);
  doc.setLineWidth(TRACO_OURO);
  doc.line(xEsq, yLinha, xEsq + colW, yLinha);
  doc.line(xDir, yLinha, xDir + colW, yLinha);

  let yE = yLinha + 6;
  doc.setTextColor(...NAVY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  yE = textoCentralizado(doc, responsavel, cEsq, yE, colW - 2, 4.4);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...NAVY_SOFT);
  yE = textoCentralizado(doc, `Responsável técnico · ${crea}`, cEsq, yE, colW - 2, 3.8);

  const instrutores = (snapshot.instrutores || []).filter(
    (i) =>
      i.nome &&
      i.nome.trim().toLocaleUpperCase("pt-BR") !== responsavel.toLocaleUpperCase("pt-BR")
  );
  if (instrutores.length > 0) {
    doc.setFontSize(8.5);
    for (const inst of instrutores.slice(0, 2)) {
      yE = textoCentralizado(
        doc,
        `Instrutor: ${inst.nome}${inst.qualificacao ? ` · ${inst.qualificacao}` : ""}`,
        cEsq,
        yE,
        colW - 2,
        3.5
      );
    }
  }

  let yD = yLinha + 6;
  doc.setTextColor(...NAVY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  yD = textoCentralizado(doc, snapshot.colaboradorNome, cDir, yD, colW - 2, 4.4);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...NAVY_SOFT);
  yD = textoCentralizado(doc, "Participante", cDir, yD, colW - 2, 4);

  const secundarios = [
    snapshot.empresaNome ? `Empresa: ${snapshot.empresaNome}` : "",
    snapshot.colaboradorCargo ? `Cargo: ${snapshot.colaboradorCargo}` : "",
    snapshot.colaboradorCpf ? `CPF: ${snapshot.colaboradorCpf}` : "",
  ].filter(Boolean);
  doc.setFontSize(8.5);
  for (const item of secundarios) {
    yD = textoCentralizado(doc, item, cDir, yD, colW - 2, 3.5);
  }
}

function rodape(
  doc: JsPDF,
  snapshot: SnapshotCertificadoNr,
  pagina: 1 | 2,
  modeloIlustrativo: boolean
) {
  const y = PAGE_H - 16;
  linhaDourada(doc, CONTENT_LEFT, CONTENT_RIGHT, y - 4);

  const emissao = formatDateIsoToBR(snapshot.emitidoEm.slice(0, 10));
  const vencimento = formatDateIsoToBR(snapshot.vencimentoEm);
  const org = snapshot.organizacaoMinistrante || CERTIFICADO_NR_ORG_NAVARRO.nome;
  const cnpj = snapshot.organizacaoCnpj || CERTIFICADO_NR_ORG_NAVARRO.cnpj;
  const endereco = (snapshot.organizacaoEndereco || CERTIFICADO_NR_ORG_NAVARRO.endereco)
    .replace(/\s*-\s*/g, " · ")
    .replace(/,\s*/g, " · ");

  tracoVerticalOuro(doc, CONTENT_LEFT, y - 1, y + 8);
  doc.setTextColor(...NAVY_SOFT);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(`${org} · CNPJ ${cnpj}`, CONTENT_LEFT + 3, y + 2.5);
  doc.text(endereco, CONTENT_LEFT + 3, y + 6.8);

  const blocoDirX = CONTENT_LEFT + CONTENT_W * 0.58;
  tracoVerticalOuro(doc, blocoDirX, y - 1, y + 8);
  doc.text(`Emissão: ${emissao} · Vencimento: ${vencimento}`, blocoDirX + 3, y + 2.5);
  doc.text(`n° ${snapshot.numeroCertificado} · Página ${pagina} de 2`, blocoDirX + 3, y + 6.8);

  if (modeloIlustrativo) {
    doc.setTextColor(...MUTED);
    doc.setFontSize(8);
    doc.text("MODELO ILUSTRATIVO", PAGE_W / 2, PAGE_H - 4.5, { align: "center" });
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

  tracoVerticalOuro(doc, CONTENT_LEFT, 12, 24);
  doc.setTextColor(...NAVY);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text("TREINAMENTO EM", CONTENT_LEFT + 3.5, 16);
  doc.text("SEGURANÇA DO TRABALHO", CONTENT_LEFT + 3.5, 21);

  doc.setFont("times", "normal");
  doc.setFontSize(30);
  doc.setTextColor(...NAVY);
  doc.text("CERTIFICADO", PAGE_W / 2 + FAIXA_W / 4, 48, { align: "center" });
  linhaDourada(doc, CONTENT_LEFT, CONTENT_RIGHT, 54);

  const dataRef = snapshot.dataRealizacao || snapshot.dataInicio;
  const dataBr = formatDateIsoToBR(dataRef);
  const horarioIni = horaExibicao(snapshot.horarioInicio);
  const horarioFim = horaExibicao(snapshot.horarioFim);
  const tituloNr = `${snapshot.codigoNr} – ${snapshot.nomeTreinamento}`.toLocaleUpperCase(
    "pt-BR"
  );
  const org = snapshot.organizacaoMinistrante || CERTIFICADO_NR_ORG_NAVARRO.nome;
  const cnpj = snapshot.organizacaoCnpj || CERTIFICADO_NR_ORG_NAVARRO.cnpj;
  const endereco = (
    snapshot.organizacaoEndereco || CERTIFICADO_NR_ORG_NAVARRO.endereco
  ).replace(/\s*-\s*/g, " – ");
  const carga = cargaQuatroDigitos(snapshot.cargaHorariaMinutos);

  const yFim = desenharParagrafoMisto(
    doc,
    [
      { texto: "Certificamos que o Sr. " },
      { texto: snapshot.colaboradorNome, negrito: true },
      { texto: " participou do treinamento de “" },
      { texto: tituloNr, negrito: true },
      {
        texto:
          `”, ministrado pela empresa ${org} (CNPJ: ${cnpj}), situada na ${endereco}, ` +
          `com carga horária de ${carga} horas, realizado no dia ${dataBr}, das ${horarioIni} às ${horarioFim}.`,
      },
    ],
    CONTENT_LEFT,
    72,
    CONTENT_W - 8,
    13,
    7.2
  );

  const yDiv = Math.max(yFim + 10, 118);
  linhaDourada(doc, CONTENT_LEFT, CONTENT_RIGHT, yDiv);

  // Espaço confortável para assinatura manuscrita.
  const yAssinatura = Math.min(Math.max(yDiv + 28, 148), 158);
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

  tracoVerticalOuro(doc, CONTENT_LEFT, 12, 22);
  doc.setTextColor(...NAVY_SOFT);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  const cabecalhoNr = `${snapshot.codigoNr} · ${snapshot.nomeTreinamento}`.toLocaleUpperCase(
    "pt-BR"
  );
  doc.text(cabecalhoNr, CONTENT_LEFT + 3.5, 18, { maxWidth: CONTENT_W - 50 });

  doc.setFont("times", "normal");
  doc.setFontSize(25);
  doc.setTextColor(...NAVY);
  doc.text("CONTEÚDO PROGRAMÁTICO", PAGE_W / 2 + FAIXA_W / 4, 42, { align: "center" });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  const horas = Math.max(1, Math.round((snapshot.cargaHorariaMinutos || 240) / 60));
  doc.text(
    `${snapshot.colaboradorNome} · Carga horária: ${horas} horas`,
    PAGE_W / 2 + FAIXA_W / 4,
    50,
    { align: "center", maxWidth: CONTENT_W - 20 }
  );
  linhaDourada(doc, CONTENT_LEFT, CONTENT_RIGHT, 56);

  const lista = topicos(snapshot.conteudoProgramatico);
  const colGap = 10;
  const colW = (CONTENT_W - colGap) / 2;
  const xEsq = CONTENT_LEFT;
  const xDir = CONTENT_LEFT + colW + colGap;
  const meioX = CONTENT_LEFT + colW + colGap / 2;

  tracoVerticalOuro(doc, meioX, 62, 138);

  const esquerda = lista.slice(0, 8);
  const direita = lista.slice(8, 16);
  const inicioY = 66;
  const passo = 8.6;

  const desenharColuna = (itens: string[], x: number, offset: number) => {
    let y = inicioY;
    for (let i = 0; i < itens.length; i += 1) {
      const n = String(offset + i + 1).padStart(2, "0");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11.5);
      doc.setTextColor(...GOLD);
      doc.text(n, x, y);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(11.2);
      doc.setTextColor(...NAVY);
      const linhas = quebrar(doc, itens[i], colW - 12);
      let yLinha = y;
      for (const linha of linhas) {
        doc.text(linha, x + 9, yLinha);
        yLinha += 4.6;
      }
      y += Math.max(passo, yLinha - y + 2.2);
    }
  };

  desenharColuna(esquerda, xEsq, 0);
  desenharColuna(direita, xDir, 8);

  linhaDourada(doc, CONTENT_LEFT, CONTENT_RIGHT, 146);
  blocosAssinatura(doc, snapshot, 156);
  rodape(doc, snapshot, 2, modeloIlustrativo);
}

export async function gerarPdfCertificadoNr(
  snapshot: SnapshotCertificadoNr,
  opcoes: OpcoesPdfCertificadoNr = {}
): Promise<Uint8Array> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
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
