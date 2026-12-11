import QRCode from "qrcode";
import { formatDateIsoSaoPaulo, formatDateIsoToBR } from "@/lib/agendamento-datetime";
import { CERTIFICADO_NR_ORG_NAVARRO } from "@/lib/certificado-nr-modelo-navarro";
import type { OrigemValidadeCertificado } from "@/lib/certificado-nr-modelos";
import {
  formatarCodigoValidacao,
  normalizarCodigoValidacao,
  urlValidacaoCertificado,
} from "@/lib/certificado-validacao";
import { addMonthsToIsoDate } from "@/lib/cliente-contrato-dates";
import { cpfImpressoCompletoNoCertificado } from "@/lib/cpf-certificado";
import {
  TIPO_TREINAMENTO_NR_LABEL,
  type SnapshotCertificadoNr,
} from "@/lib/gestao-plataforma-treinamentos";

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

/** Espaço mínimo livre acima das linhas de assinatura (mm). */
const ASSINATURA_LIVRE_MM = 25;
/** Altura reservada ao bloco de assinaturas (incluindo o card do QR Code) até o rodapé. */
const ASSINATURA_BLOCO_MM = 32;
/** Divisória do rodapé — área tipográfica ≥ 9 pt abaixo. */
const Y_RODAPE = PAGE_H - 23.1;
/** Linha de assinatura padronizada nas duas páginas. */
const Y_ASSINATURA = Y_RODAPE - ASSINATURA_BLOCO_MM - 2;

export type OpcoesPdfCertificadoNr = {
  /** Só para PDFs de conferência; nunca em certificados reais. */
  modeloIlustrativo?: boolean;
};

/**
 * Logo oficial horizontal (mesmo asset do menu / documentos).
 * Proporção nativa do PNG: 373×110.
 */
const LOGO_ARQUIVO = "logo-navarro-relatorio-riscos.png";
const LOGO_PNG_W = 373;
const LOGO_PNG_H = 110;
const LOGO_MAX_W = 62;
const LOGO_MAX_H = 18;

/** Símbolo oficial isolado da Navarro (180×180, 1:1) usado como marca-d'água. */
const MARCA_DAGUA_ARQUIVO = "apple-touch-icon.png";
const MARCA_DAGUA_OPACIDADE = 0.05;
const MARCA_DAGUA_LADO_MM = 92;

/**
 * Assinatura oficial do responsável técnico (Pedro Navarro), mantida em recurso privado
 * fora de public/ (sem URL pública). Proporção nativa: 1476×611.
 */
const ASSINATURA_PEDRO_ARQUIVO = "assets/certificados/assinatura-pedro-navarro.png";
const ASSINATURA_PEDRO_PNG_W = 1476;
const ASSINATURA_PEDRO_PNG_H = 611;
const ASSINATURA_PEDRO_MAX_W = 48;
const ASSINATURA_PEDRO_MAX_H = 19.5;

type LogoAsset = { dataUrl: string; width: number; height: number };
type MarcaDaguaAsset = { dataUrl: string };
type AssinaturaAsset = { dataUrl: string; width: number; height: number };

/** Falha ao montar o PDF por recurso ausente (logo/fonte/assinatura) ou erro de renderização. */
export class CertificadoPdfError extends Error {
  readonly etapa: "recurso" | "render" | "dados";
  constructor(etapa: "recurso" | "render" | "dados", mensagem: string) {
    super(mensagem);
    this.name = "CertificadoPdfError";
    this.etapa = etapa;
  }
}

/** Recursos de public/ usados pelo gerador. Devem constar em next.config.mjs (outputFileTracingIncludes). */
export const RECURSOS_PUBLICOS_CERTIFICADO_NR = [
  "logo-navarro-relatorio-riscos.png",
  "apple-touch-icon.png",
  "fonts/Montserrat-Regular.ttf",
  "fonts/Montserrat-SemiBold.ttf",
] as const;

/** Recursos privados (fora de public/) usados pelo gerador. Devem constar em next.config.mjs (outputFileTracingIncludes). */
export const RECURSOS_PRIVADOS_CERTIFICADO_NR = [
  ASSINATURA_PEDRO_ARQUIVO,
] as const;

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

function bytesParaBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") return Buffer.from(bytes).toString("base64");
  let binario = "";
  bytes.forEach((b) => {
    binario += String.fromCharCode(b);
  });
  return btoa(binario);
}

function dimensoesLogo(maxW = LOGO_MAX_W, maxH = LOGO_MAX_H): { width: number; height: number } {
  const ratio = LOGO_PNG_W / LOGO_PNG_H;
  let width = maxW;
  let height = width / ratio;
  if (height > maxH) {
    height = maxH;
    width = height * ratio;
  }
  return { width, height };
}

async function carregarLogo(): Promise<LogoAsset> {
  const bytes = await carregarArquivoPublico(LOGO_ARQUIVO);
  if (!bytes || bytes.byteLength < 32) {
    throw new CertificadoPdfError(
      "recurso",
      `Logo oficial (${LOGO_ARQUIVO}) ausente no pacote de execução do certificado.`
    );
  }
  const dataUrl = `data:image/png;base64,${bytesParaBase64(bytes)}`;
  const { width, height } = dimensoesLogo();
  return { dataUrl, width, height };
}

async function carregarArquivoPrivado(relativo: string): Promise<Uint8Array | null> {
  try {
    if (typeof window !== "undefined") return null;
    const { readFile } = await import("node:fs/promises");
    const { join } = await import("node:path");
    return new Uint8Array(await readFile(join(process.cwd(), relativo)));
  } catch {
    return null;
  }
}

async function carregarMarcaDagua(): Promise<MarcaDaguaAsset> {
  const bytes = await carregarArquivoPublico(MARCA_DAGUA_ARQUIVO);
  if (!bytes || bytes.byteLength < 32) {
    throw new CertificadoPdfError(
      "recurso",
      `Símbolo oficial da marca-d'água (${MARCA_DAGUA_ARQUIVO}) ausente no pacote de execução do certificado.`
    );
  }
  return { dataUrl: `data:image/png;base64,${bytesParaBase64(bytes)}` };
}

async function carregarAssinaturaPedro(): Promise<AssinaturaAsset> {
  const bytes = await carregarArquivoPrivado(ASSINATURA_PEDRO_ARQUIVO);
  if (!bytes || bytes.byteLength < 32) {
    throw new CertificadoPdfError(
      "recurso",
      "Assinatura do responsável técnico ausente no pacote de execução do certificado."
    );
  }
  const ratio = ASSINATURA_PEDRO_PNG_W / ASSINATURA_PEDRO_PNG_H;
  let width = ASSINATURA_PEDRO_MAX_W;
  let height = width / ratio;
  if (height > ASSINATURA_PEDRO_MAX_H) {
    height = ASSINATURA_PEDRO_MAX_H;
    width = height * ratio;
  }
  return {
    dataUrl: `data:image/png;base64,${bytesParaBase64(bytes)}`,
    width,
    height,
  };
}

async function registrarFontes(doc: JsPDF): Promise<void> {
  const regular = await carregarArquivoPublico("fonts/Montserrat-Regular.ttf");
  const semibold = await carregarArquivoPublico("fonts/Montserrat-SemiBold.ttf");
  // Sem fallback silencioso: a tipografia aprovada é obrigatória.
  if (!regular || !semibold) {
    throw new CertificadoPdfError(
      "recurso",
      "Fontes Montserrat ausentes no pacote de execução do certificado."
    );
  }
  doc.addFileToVFS("Montserrat-Regular.ttf", bytesParaBase64(regular));
  doc.addFileToVFS("Montserrat-SemiBold.ttf", bytesParaBase64(semibold));
  doc.addFont("Montserrat-Regular.ttf", FONT_SANS, "normal");
  doc.addFont("Montserrat-SemiBold.ttf", FONT_SANS, "bold");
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

function cargaHorasTexto(minutos: number): string {
  if (!minutos || minutos <= 0) return "—";
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  if (horas === 0) return `${resto} minutos`;
  const hPad = String(horas).padStart(2, "0");
  if (resto === 0) return `${hPad} ${horas === 1 ? "hora" : "horas"}`;
  return `${hPad} h ${resto} min`;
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

function horaExibicao(valor: string | null | undefined): string {
  const t = String(valor || "").trim();
  if (!t) return "";
  return t.replace(/^0(\d:)/, "$1");
}

const MESES_EXTENSO_PT = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
] as const;

/** Converte emitidoEm (ISO UTC ou YYYY-MM-DD) para a data civil em America/Sao_Paulo. */
export function dataCivilEmissaoSaoPaulo(emitidoEm: string): string {
  const limpo = String(emitidoEm || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(limpo)) return limpo;
  const civil = formatDateIsoSaoPaulo(limpo);
  return /^\d{4}-\d{2}-\d{2}$/.test(civil) ? civil : limpo.slice(0, 10);
}

/** Ex.: "São Paulo, 11 de dezembro de 2026." usando a data efetiva de emissão em America/Sao_Paulo. */
export function textoDataEmissaoExtensoCertificado(emitidoEm: string): string {
  const civil = dataCivilEmissaoSaoPaulo(emitidoEm);
  const m = civil.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return `São Paulo, ${formatDateIsoToBR(civil)}.`;
  const ano = m[1];
  const mesIdx = Number(m[2]) - 1;
  const dia = Number(m[3]);
  const mes = MESES_EXTENSO_PT[mesIdx];
  if (!mes || !Number.isFinite(dia) || dia < 1 || dia > 31) {
    return `São Paulo, ${formatDateIsoToBR(civil)}.`;
  }
  return `São Paulo, ${dia} de ${mes} de ${ano}.`;
}

function rotuloPrazoMeses(meses: number): string {
  if (meses % 12 === 0) {
    const anos = meses / 12;
    return `${anos} ${anos === 1 ? "ano" : "anos"}`;
  }
  return `${meses} ${meses === 1 ? "mês" : "meses"}`;
}

/**
 * Monta a frase de validade coerente com a periodicidade aplicável ao curso/emissão.
 * - Sem vencimento definido: retorna null (nunca inventa "Válido por 1 ano").
 * - Distingue prazo normativo de eventual prazo interno mais restritivo.
 * - Sem `origemValidade` (compatibilidade com emissões anteriores NR06): mantém formato curto.
 */
export function textoValidadeCertificado(
  emitidoEm: string,
  vencimentoEm: string | null | undefined,
  opcoes?: {
    dataBase?: string | null;
    periodicidadeMeses?: number | null;
    origemValidade?: OrigemValidadeCertificado | null;
  }
): string | null {
  const venc = String(vencimentoEm || "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(venc)) {
    return null;
  }

  const emissaoCivil = dataCivilEmissaoSaoPaulo(emitidoEm);
  const baseBruta = String(opcoes?.dataBase || "").trim().slice(0, 10);
  const basesCandidatas = [
    /^\d{4}-\d{2}-\d{2}$/.test(emissaoCivil) ? emissaoCivil : null,
    /^\d{4}-\d{2}-\d{2}$/.test(baseBruta) ? baseBruta : null,
  ].filter((item): item is string => Boolean(item));

  let prazoMeses: number | null =
    opcoes?.periodicidadeMeses && opcoes.periodicidadeMeses > 0
      ? Math.trunc(opcoes.periodicidadeMeses)
      : null;

  if (!prazoMeses) {
    for (const dataBase of basesCandidatas) {
      const [a1, m1] = dataBase.split("-").map(Number);
      const [a2, m2] = venc.split("-").map(Number);
      const diffMeses = (a2 - a1) * 12 + (m2 - m1);
      if (diffMeses > 0 && addMonthsToIsoDate(dataBase, diffMeses) === venc) {
        prazoMeses = diffMeses;
        break;
      }
    }
  }

  const vencBr = formatDateIsoToBR(venc);
  const origem = opcoes?.origemValidade ?? null;

  if (origem === "normativo") {
    return prazoMeses
      ? `Periodicidade normativa: ${rotuloPrazoMeses(prazoMeses)} · Válido até ${vencBr}.`
      : `Validade normativa até ${vencBr}.`;
  }
  if (origem === "interno") {
    return prazoMeses
      ? `Prazo interno: ${rotuloPrazoMeses(prazoMeses)} · Válido até ${vencBr}.`
      : `Prazo interno até ${vencBr}.`;
  }

  if (prazoMeses) {
    return `Certificado: Válido por ${rotuloPrazoMeses(prazoMeses)}.`;
  }
  return `Certificado: Válido até ${vencBr}.`;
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

function desenharLogoOficial(doc: JsPDF, logo: LogoAsset, yTopo = 7) {
  const x = CONTENT_RIGHT - logo.width;
  doc.addImage(logo.dataUrl, "PNG", x, yTopo, logo.width, logo.height);
  return { x, y: yTopo, width: logo.width, height: logo.height };
}

/**
 * Marca-d'água com o símbolo oficial da Navarro (~5% de opacidade), centralizada na área branca
 * (desconsiderando a faixa azul lateral) e restrita à região acima da divisória de assinaturas,
 * mantendo assinaturas, QR Code e rodapé com fundo limpo.
 */
function desenharMarcaDagua(doc: JsPDF, marcaDagua: MarcaDaguaAsset) {
  const centroAreaBrancaX = FAIXA_W + (PAGE_W - FAIXA_W) / 2;
  const yDivAssinaturas = Y_ASSINATURA - ASSINATURA_LIVRE_MM;
  const yTopoMiolo = 28;
  const centroMioloY = (yTopoMiolo + yDivAssinaturas) / 2;
  const lado = Math.min(MARCA_DAGUA_LADO_MM, yDivAssinaturas - yTopoMiolo - 6);
  const x = centroAreaBrancaX - lado / 2;
  const y = centroMioloY - lado / 2;

  doc.saveGraphicsState();
  const docComEstado = doc as JsPDF & {
    GState?: (opts: { opacity: number }) => unknown;
    setGState?: (state: unknown) => void;
  };
  const gState = docComEstado.GState?.({ opacity: MARCA_DAGUA_OPACIDADE });
  if (gState && docComEstado.setGState) {
    docComEstado.setGState(gState);
  }
  doc.addImage(marcaDagua.dataUrl, "PNG", x, y, lado, lado, "marca-dagua-navarro", "FAST");
  doc.restoreGraphicsState();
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

type QrMatriz = { size: number; data: Uint8Array; codigoFormatado: string };

function criarMatrizQrValidacao(codigoValidacao: string): QrMatriz {
  const url = urlValidacaoCertificado(codigoValidacao);
  const qr = QRCode.create(url, { errorCorrectionLevel: "M" });
  return {
    size: qr.modules.size,
    data: qr.modules.data,
    codigoFormatado: formatarCodigoValidacao(codigoValidacao),
  };
}

/**
 * Card branco com contorno cinza claro, cantos arredondados e sombra discreta:
 * QR Code à esquerda e 3 linhas à direita ("Confira a autenticidade", "Escaneie o QR Code",
 * "Código: XXXX-XXXX-XXXX-XXXX"), com largura ajustada ao código real, centralizado abaixo
 * da identificação do responsável da Navarro sem invadir o rodapé.
 */
function desenharCardQrValidacao(
  doc: JsPDF,
  qr: QrMatriz,
  centroX: number,
  colW: number,
  yAposIdentificacao: number
): number {
  const margemRodape = 2.0;
  const folgaSuperior = 1.4;
  const espacoDisponivel = Y_RODAPE - margemRodape - (yAposIdentificacao + folgaSuperior);
  const cardH = Math.max(13.0, Math.min(16.0, espacoDisponivel));

  const linhaTitulo = "Confira a autenticidade";
  const linhaSub = "Escaneie o QR Code";
  const linhaCodigo = `Código: ${qr.codigoFormatado}`;

  const tamTitulo = 8.2;
  const tamSub = 7.4;
  const tamCodigo = 6.8;

  fonteSans(doc, true);
  doc.setFontSize(tamTitulo);
  const wTitulo = doc.getTextWidth(linhaTitulo);

  fonteSans(doc, false);
  doc.setFontSize(tamSub);
  const wSub = doc.getTextWidth(linhaSub);

  doc.setFontSize(tamCodigo);
  const wCodigo = doc.getTextWidth(linhaCodigo);

  const padVert = 1.9;
  const padEsq = 2.6;
  const gapQrTexto = 3.2;
  const padDir = 3.4;
  const qrSize = cardH - padVert * 2;
  const maxTextoW = Math.max(wTitulo, wSub, wCodigo);
  const cardW = Math.min(colW, Math.ceil((padEsq + qrSize + gapQrTexto + maxTextoW + padDir) * 10) / 10);

  const xCard = centroX - cardW / 2;
  const yCard = Math.min(
    yAposIdentificacao + folgaSuperior,
    Y_RODAPE - margemRodape - cardH
  );
  const raio = 2.2;

  // Sombra discreta (duas camadas suaves abaixo e à direita).
  doc.setFillColor(238, 241, 246);
  doc.roundedRect(xCard + 0.55, yCard + 0.75, cardW, cardH, raio, raio, "F");
  doc.setFillColor(224, 229, 238);
  doc.roundedRect(xCard + 0.3, yCard + 0.42, cardW, cardH, raio, raio, "F");

  // Card branco com contorno cinza claro.
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(212, 218, 228);
  doc.setLineWidth(0.28);
  doc.roundedRect(xCard, yCard, cardW, cardH, raio, raio, "FD");

  // QR Code vetorial à esquerda com margem branca limpa.
  const xQr = xCard + padEsq;
  const yQr = yCard + padVert;
  const mod = qrSize / qr.size;

  doc.setFillColor(...NAVY);
  for (let r = 0; r < qr.size; r += 1) {
    const offset = r * qr.size;
    for (let c = 0; c < qr.size; c += 1) {
      if (qr.data[offset + c]) {
        doc.rect(xQr + c * mod, yQr + r * mod, mod + 0.02, mod + 0.02, "F");
      }
    }
  }

  // Três linhas à direita, centralizadas verticalmente em relação ao QR.
  const xTexto = xQr + qrSize + gapQrTexto;
  const yCentro = yCard + cardH / 2;

  fonteSans(doc, true);
  doc.setFontSize(tamTitulo);
  doc.setTextColor(...NAVY);
  doc.text(linhaTitulo, xTexto, yCentro - 2.4);

  fonteSans(doc, false);
  doc.setFontSize(tamSub);
  doc.setTextColor(...NAVY);
  doc.text(linhaSub, xTexto, yCentro + 1.0);

  doc.setFontSize(tamCodigo);
  doc.setTextColor(...NAVY_SOFT);
  doc.text(linhaCodigo, xTexto, yCentro + 4.3);

  return yCard + cardH;
}

/** Retorna a Y final do bloco mais baixo (para respeitar distância do rodapé). */
function blocosAssinatura(
  doc: JsPDF,
  snapshot: SnapshotCertificadoNr,
  yLinha: number,
  qr: QrMatriz | null,
  assinaturaPedro: AssinaturaAsset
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

  // Assinatura oficial do responsável técnico centralizada acima da linha esquerda.
  // A coluna direita permanece livre para assinatura manual do colaborador.
  const xAssinatura = cEsq - assinaturaPedro.width / 2;
  const yAssinatura = yLinha - assinaturaPedro.height + 0.8;
  doc.addImage(
    assinaturaPedro.dataUrl,
    "PNG",
    xAssinatura,
    yAssinatura,
    assinaturaPedro.width,
    assinaturaPedro.height,
    "assinatura-pedro-navarro",
    "FAST"
  );

  doc.setDrawColor(...NAVY);
  doc.setLineWidth(TRACO_OURO);
  doc.line(xEsq, yLinha, xEsq + colW, yLinha);
  doc.line(xDir, yLinha, xDir + colW, yLinha);

  let yE = yLinha + 5.8;
  doc.setTextColor(...NAVY);
  fonteSans(doc, true);
  doc.setFontSize(10.5);
  yE = textoCentralizado(doc, responsavel, cEsq, yE, colW - 2, 4.4);

  fonteSans(doc, false);
  doc.setFontSize(9);
  doc.setTextColor(...NAVY_SOFT);
  yE = textoCentralizado(doc, `Responsável técnico · ${crea}`, cEsq, yE, colW - 2, 3.8);

  const instrutores = (snapshot.instrutores || []).filter(
    (i) =>
      i.nome &&
      i.nome.trim().toLocaleUpperCase("pt-BR") !== responsavel
  );
  if (instrutores.length > 0) {
    doc.setFontSize(8.5);
    const limiteInstrutores = qr ? 1 : 2;
    for (const inst of instrutores.slice(0, limiteInstrutores)) {
      yE = textoCentralizado(
        doc,
        `Instrutor: ${inst.nome}${inst.qualificacao ? ` · ${inst.qualificacao}` : ""}`,
        cEsq,
        yE,
        colW - 2,
        3.2
      );
    }
  }

  if (qr) {
    yE = desenharCardQrValidacao(doc, qr, cEsq, colW, yE);
  }

  let yD = yLinha + 5.8;
  doc.setTextColor(...NAVY);
  fonteSans(doc, true);
  doc.setFontSize(10.5);
  yD = textoCentralizado(doc, nomeColab, cDir, yD, colW - 2, 4.4);

  fonteSans(doc, false);
  doc.setFontSize(9);
  doc.setTextColor(...NAVY_SOFT);
  const secundarios = [
    snapshot.colaboradorCargo ? `Cargo: ${snapshot.colaboradorCargo}` : "",
    snapshot.colaboradorCpf ? `CPF: ${snapshot.colaboradorCpf}` : "",
  ].filter(Boolean);
  for (const item of secundarios) {
    yD = textoCentralizado(doc, item, cDir, yD, colW - 2, 3.8);
  }

  return Math.max(yE, yD);
}

function rodape(
  doc: JsPDF,
  snapshot: SnapshotCertificadoNr,
  pagina: number,
  totalPaginas: number,
  modeloIlustrativo: boolean
) {
  const yLinha = Y_RODAPE;
  linhaDourada(doc, CONTENT_LEFT, CONTENT_RIGHT, yLinha);

  const emissao = formatDateIsoToBR(dataCivilEmissaoSaoPaulo(snapshot.emitidoEm));
  const temVencimento = Boolean(
    snapshot.vencimentoEm && /^\d{4}-\d{2}-\d{2}/.test(snapshot.vencimentoEm)
  );
  const vencimento = temVencimento
    ? formatDateIsoToBR(snapshot.vencimentoEm!.slice(0, 10))
    : null;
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
  const linhaDatas = vencimento
    ? `Emissão: ${emissao} · Vencimento: ${vencimento}`
    : `Emissão: ${emissao} · Sem vencimento periódico fixo`;
  doc.text(linhaDatas, blocoDirX + 3.5, yLinha + 6);
  doc.text(
    `n° ${snapshot.numeroCertificado} · Página ${pagina} de ${totalPaginas}`,
    blocoDirX + 3.5,
    yLinha + 10.2
  );

  if (modeloIlustrativo) {
    doc.setTextColor(...MUTED);
    doc.setFontSize(8);
    doc.text("MODELO ILUSTRATIVO", PAGE_W / 2, PAGE_H - 3.5, { align: "center" });
  }
}

function cabecalhoComLogo(
  doc: JsPDF,
  logo: LogoAsset,
  linhasEsquerda: string[]
) {
  const logoBox = desenharLogoOficial(doc, logo, 7);
  const yTracoIni = 9;
  const yTracoFim = Math.max(logoBox.y + logoBox.height - 1, 20);
  tracoVerticalOuro(doc, CONTENT_LEFT, yTracoIni, yTracoFim);

  doc.setTextColor(...NAVY);
  fonteSans(doc, false);
  doc.setFontSize(9);
  const maxW = CONTENT_W - logoBox.width - 10;
  let yTxt = 13.5;
  for (const linha of linhasEsquerda) {
    doc.text(linha, CONTENT_LEFT + 3.5, yTxt, { maxWidth: maxW });
    yTxt += 4.6;
  }
  return Math.max(logoBox.y + logoBox.height, yTxt) + 3;
}

function textoPeriodoTreinamento(snapshot: SnapshotCertificadoNr): string {
  const dataInicio = snapshot.dataInicio || snapshot.dataRealizacao || "";
  const dataConclusao = snapshot.dataConclusao || dataInicio;
  const horarioIni = horaExibicao(snapshot.horarioInicio);
  const horarioFim = horaExibicao(snapshot.horarioFim);
  const trechoHorario =
    horarioIni && horarioFim ? `, das ${horarioIni} às ${horarioFim}` : "";

  if (dataInicio && dataConclusao && dataConclusao !== dataInicio) {
    return `realizado no período de ${formatDateIsoToBR(dataInicio)} a ${formatDateIsoToBR(dataConclusao)}${trechoHorario}`;
  }
  const dataBr = formatDateIsoToBR(dataInicio || dataConclusao);
  return `realizado no dia ${dataBr}${trechoHorario}`;
}

function textoLocalTreinamento(snapshot: SnapshotCertificadoNr, enderecoOrg: string): string {
  const local = String(snapshot.localRealizacao || "").trim();
  const endNorm = enderecoOrg.replace(/\s*[–-]\s*/g, "-").trim().toLowerCase();
  const localNorm = local.replace(/\s*[–-]\s*/g, "-").trim().toLowerCase();
  if (!local || localNorm === endNorm) return "";
  return `, em ${local}`;
}

function paginaCertificado(
  doc: JsPDF,
  snapshot: SnapshotCertificadoNr,
  logo: LogoAsset,
  marcaDagua: MarcaDaguaAsset,
  assinaturaPedro: AssinaturaAsset,
  modeloIlustrativo: boolean,
  qr: QrMatriz | null,
  totalPaginas: number
) {
  desenharAcabamento(doc);
  desenharMarcaDagua(doc, marcaDagua);
  const yAposCabecalho = cabecalhoComLogo(doc, logo, [
    "TREINAMENTO EM",
    "SEGURANÇA DO TRABALHO",
  ]);

  const centroBranco = (CONTENT_LEFT + CONTENT_RIGHT) / 2;
  const yLinhaSup = yAposCabecalho + 1;
  linhaDourada(doc, CONTENT_LEFT, CONTENT_RIGHT, yLinhaSup);

  fonteSans(doc, true);
  doc.setFontSize(28);
  doc.setTextColor(...NAVY);
  const yTitulo = yLinhaSup + 13;
  doc.text("CERTIFICADO", centroBranco, yTitulo, { align: "center" });
  linhaDourada(doc, CONTENT_LEFT, CONTENT_RIGHT, yTitulo + 5);

  const sufixoClasseNr20 =
    snapshot.classeInstalacaoNr20 &&
    !/classe\s+[i1-3]+/i.test(snapshot.nomeTreinamento)
      ? ` – Instalação Classe ${snapshot.classeInstalacaoNr20}`
      : "";
  const tituloNr = `${snapshot.codigoNr} – ${snapshot.nomeTreinamento}${sufixoClasseNr20}`.toLocaleUpperCase(
    "pt-BR"
  );
  const nomeMaiusculo = snapshot.colaboradorNome.toLocaleUpperCase("pt-BR");
  const org = snapshot.organizacaoMinistrante || CERTIFICADO_NR_ORG_NAVARRO.nome;
  const cnpj = snapshot.organizacaoCnpj || CERTIFICADO_NR_ORG_NAVARRO.cnpj;
  const endereco = (
    snapshot.organizacaoEndereco || CERTIFICADO_NR_ORG_NAVARRO.endereco
  ).replace(/\s*-\s*/g, " – ");
  const carga = cargaHorasTexto(snapshot.cargaHorariaMinutos);
  const periodo = textoPeriodoTreinamento(snapshot);
  const localExtra = textoLocalTreinamento(snapshot, endereco);
  const modalidadeLimpa = String(snapshot.modalidade || "").trim();
  const trechoModalidade = modalidadeLimpa
    ? `, na modalidade ${modalidadeLimpa.toLocaleLowerCase("pt-BR")}`
    : "";

  // Corpo aprovado: 13.5 pt, entrelinha ≈ 22 pt (7.8 mm) — não alterar.
  let yFim = desenharParagrafoMisto(
    doc,
    [
      { texto: "Certificamos que o Sr. " },
      { texto: nomeMaiusculo, negrito: true },
      { texto: " participou do treinamento de “" },
      { texto: tituloNr, negrito: true },
      {
        texto:
          `”, ministrado pela empresa ${org} (CNPJ: ${cnpj}), situada na ${endereco}, ` +
          `com carga horária de ${carga}${trechoModalidade}, ${periodo}${localExtra}.`,
      },
    ],
    CONTENT_LEFT,
    yTitulo + 18,
    CONTENT_W,
    13.5,
    7.8
  );

  // Metadados específicos por NR (equipamento/atividade na NR-12, escopo expresso na NR-18 Básico).
  const detalhesExtras: string[] = [];
  if (snapshot.maquinaEquipamento || snapshot.atividadeDesenvolvida) {
    const partesNr12 = [
      snapshot.maquinaEquipamento ? `Equipamento: ${snapshot.maquinaEquipamento}` : "",
      snapshot.atividadeDesenvolvida ? `Atividade: ${snapshot.atividadeDesenvolvida}` : "",
    ].filter(Boolean);
    if (partesNr12.length > 0) detalhesExtras.push(partesNr12.join(" · "));
  }
  if (snapshot.escopoAviso) {
    detalhesExtras.push(snapshot.escopoAviso);
  }

  const yDivConteudo = Y_ASSINATURA - ASSINATURA_LIVRE_MM;

  if (detalhesExtras.length > 0) {
    fonteSans(doc, false);
    doc.setFontSize(8.8);
    doc.setTextColor(...NAVY_SOFT);
    let yExtra = yFim + 1.5;
    for (const detalhe of detalhesExtras) {
      const linhasDetalhe = quebrar(doc, detalhe, CONTENT_W);
      for (const linha of linhasDetalhe) {
        if (yExtra + 4 > yDivConteudo - 15) break;
        doc.text(linha, CONTENT_LEFT, yExtra);
        yExtra += 4.0;
      }
    }
    yFim = yExtra;
  }

  // Duas linhas centralizadas no espaço entre o texto principal e a divisória das assinaturas.
  const textoLocalData = textoDataEmissaoExtensoCertificado(snapshot.emitidoEm);
  const textoValidade = textoValidadeCertificado(snapshot.emitidoEm, snapshot.vencimentoEm, {
    dataBase: snapshot.dataConclusao || snapshot.dataRealizacao || snapshot.dataInicio,
    periodicidadeMeses: snapshot.periodicidadeMeses,
    origemValidade: snapshot.origemValidade,
  });
  const yMeioVao = Math.max(yFim + 6.5, Math.min((yFim + yDivConteudo) / 2, yDivConteudo - 9.5));

  fonteSans(doc, false);
  doc.setFontSize(11.5);
  doc.setTextColor(...NAVY);
  doc.text(textoLocalData, centroBranco, textoValidade ? yMeioVao - 2.2 : yMeioVao + 1.0, {
    align: "center",
  });

  if (textoValidade) {
    fonteSans(doc, true);
    doc.setFontSize(10.5);
    doc.setTextColor(...GOLD);
    doc.text(textoValidade, centroBranco, yMeioVao + 4.4, { align: "center" });
  } else {
    fonteSans(doc, false);
    doc.setFontSize(9.5);
    doc.setTextColor(...NAVY_SOFT);
    doc.text(
      "Periodicidade: conforme requisitos aplicáveis da norma.",
      centroBranco,
      yMeioVao + 5.2,
      { align: "center" }
    );
  }

  linhaDourada(doc, CONTENT_LEFT, CONTENT_RIGHT, yDivConteudo);

  blocosAssinatura(doc, snapshot, Y_ASSINATURA, qr, assinaturaPedro);
  rodape(doc, snapshot, 1, totalPaginas, modeloIlustrativo);
}

type TopicoMedido = {
  indice: number;
  linhas: string[];
  altura: number;
};

type PaginaConteudoLayout = {
  esquerda: TopicoMedido[];
  direita: TopicoMedido[];
};

const CONTEUDO_COL_GAP = 12;
const CONTEUDO_COL_W = (CONTENT_W - CONTEUDO_COL_GAP) / 2;
const CONTEUDO_PASSO_LINHA = 4.2;
const CONTEUDO_GAP_TOPICO = 2.6;

/**
 * Distribui todos os tópicos do conteúdo programático em 1 ou mais páginas de duas colunas,
 * medindo a altura real com fonte legível fixa (10 pt) — sem cortar conteúdo nem reduzir
 * excessivamente a fonte para forçar duas páginas.
 */
function paginarTopicosConteudo(
  doc: JsPDF,
  lista: string[],
  alturaUtilColuna: number
): PaginaConteudoLayout[] {
  fonteSans(doc, false);
  doc.setFontSize(10);

  const medidos: TopicoMedido[] = lista.map((texto, indice) => {
    const linhas = quebrar(doc, texto, CONTEUDO_COL_W - 11);
    const qtd = Math.max(1, linhas.length);
    const altura = qtd * CONTEUDO_PASSO_LINHA + CONTEUDO_GAP_TOPICO;
    return { indice, linhas, altura };
  });

  if (medidos.length === 0) {
    return [{ esquerda: [], direita: [] }];
  }

  const paginas: PaginaConteudoLayout[] = [];
  let cursor = 0;

  while (cursor < medidos.length) {
    // Primeiro verifica se todos os tópicos restantes cabem equilibradamente em 1 página.
    const restantes = medidos.slice(cursor);
    const metade = Math.ceil(restantes.length / 2);
    const candEsq = restantes.slice(0, metade);
    const candDir = restantes.slice(metade);
    const altEsq = candEsq.reduce((acc, t) => acc + t.altura, 0);
    const altDir = candDir.reduce((acc, t) => acc + t.altura, 0);

    if (altEsq <= alturaUtilColuna && altDir <= alturaUtilColuna) {
      paginas.push({ esquerda: candEsq, direita: candDir });
      break;
    }

    // Não cabe tudo em uma página: preenche coluna esquerda até o limite e depois coluna direita.
    const esquerda: TopicoMedido[] = [];
    let usadoEsq = 0;
    while (cursor < medidos.length) {
      const item = medidos[cursor];
      if (esquerda.length > 0 && usadoEsq + item.altura > alturaUtilColuna) break;
      esquerda.push(item);
      usadoEsq += item.altura;
      cursor += 1;
    }

    const direita: TopicoMedido[] = [];
    let usadoDir = 0;
    while (cursor < medidos.length) {
      const item = medidos[cursor];
      if (direita.length > 0 && usadoDir + item.altura > alturaUtilColuna) break;
      direita.push(item);
      usadoDir += item.altura;
      cursor += 1;
    }

    paginas.push({ esquerda, direita });
  }

  return paginas;
}

function desenharPaginaConteudo(
  doc: JsPDF,
  snapshot: SnapshotCertificadoNr,
  logo: LogoAsset,
  marcaDagua: MarcaDaguaAsset,
  assinaturaPedro: AssinaturaAsset,
  modeloIlustrativo: boolean,
  qr: QrMatriz | null,
  layout: PaginaConteudoLayout,
  numeroPagina: number,
  totalPaginas: number
) {
  doc.addPage();
  desenharAcabamento(doc);
  desenharMarcaDagua(doc, marcaDagua);

  const cabecalhoNr = `${snapshot.codigoNr} · ${snapshot.nomeTreinamento}`.toLocaleUpperCase(
    "pt-BR"
  );
  const yAposCabecalho = cabecalhoComLogo(doc, logo, [cabecalhoNr]);

  const centroBranco = (CONTENT_LEFT + CONTENT_RIGHT) / 2;
  const yTitulo = yAposCabecalho + 10;
  fonteSans(doc, true);
  doc.setFontSize(18);
  doc.setTextColor(...NAVY);
  doc.text(
    numeroPagina > 2 ? "CONTEÚDO PROGRAMÁTICO (CONTINUAÇÃO)" : "CONTEÚDO PROGRAMÁTICO",
    centroBranco,
    yTitulo,
    { align: "center" }
  );

  fonteSans(doc, true);
  doc.setFontSize(10);
  const tipoRotulo = snapshot.tipoTreinamento
    ? ` · ${TIPO_TREINAMENTO_NR_LABEL[snapshot.tipoTreinamento]}`
    : "";
  doc.text(
    `${snapshot.colaboradorNome.toLocaleUpperCase("pt-BR")} · Carga horária: ${cargaHorasTexto(snapshot.cargaHorariaMinutos)}${tipoRotulo}`,
    centroBranco,
    yTitulo + 7,
    { align: "center", maxWidth: CONTENT_W - 10 }
  );

  const yLinhaLista = yTitulo + 11;
  linhaDourada(doc, CONTENT_LEFT, CONTENT_RIGHT, yLinhaLista);

  const yFimConteudo = Y_ASSINATURA - ASSINATURA_LIVRE_MM;
  const xEsq = CONTENT_LEFT;
  const xDir = CONTENT_LEFT + CONTEUDO_COL_W + CONTEUDO_COL_GAP;
  const meioX = CONTENT_LEFT + CONTEUDO_COL_W + CONTEUDO_COL_GAP / 2;

  const inicioY = yLinhaLista + 7;
  const fimLista = yFimConteudo - 3;
  tracoVerticalOuro(doc, meioX, inicioY - 2, fimLista);

  const desenharColuna = (itens: TopicoMedido[], x: number) => {
    if (itens.length === 0) return;
    const alturaTotal = itens.reduce((acc, t) => acc + t.altura, 0);
    const folgaPorItem =
      itens.length > 1
        ? Math.min(3.5, Math.max(0, (fimLista - inicioY - alturaTotal) / itens.length))
        : 0;

    let y = inicioY;
    for (const item of itens) {
      const n = String(item.indice + 1).padStart(2, "0");
      fonteSans(doc, true);
      doc.setFontSize(10.2);
      doc.setTextColor(...GOLD);
      doc.text(n, x, y);

      fonteSans(doc, false);
      doc.setFontSize(10);
      doc.setTextColor(...NAVY);
      let yLinha = y;
      for (const linha of item.linhas) {
        doc.text(linha, x + 8.5, yLinha);
        yLinha += CONTEUDO_PASSO_LINHA;
      }
      y += item.altura + folgaPorItem;
    }
  };

  desenharColuna(layout.esquerda, xEsq);
  desenharColuna(layout.direita, xDir);

  linhaDourada(doc, CONTENT_LEFT, CONTENT_RIGHT, yFimConteudo);
  blocosAssinatura(doc, snapshot, Y_ASSINATURA, qr, assinaturaPedro);
  rodape(doc, snapshot, numeroPagina, totalPaginas, modeloIlustrativo);
}

export async function gerarPdfCertificadoNr(
  snapshot: SnapshotCertificadoNr,
  opcoes: OpcoesPdfCertificadoNr = {}
): Promise<Uint8Array> {
  // CPF completo e válido é obrigatório: nunca imprimir máscara ou número inventado.
  if (!cpfImpressoCompletoNoCertificado(snapshot.colaboradorCpf)) {
    throw new CertificadoPdfError(
      "dados",
      "CPF do participante ausente, incompleto ou inválido para o certificado."
    );
  }
  let qr: QrMatriz | null = null;
  if (snapshot.codigoValidacao !== undefined && snapshot.codigoValidacao !== null && snapshot.codigoValidacao !== "") {
    const codigoValido = normalizarCodigoValidacao(snapshot.codigoValidacao);
    if (!codigoValido) {
      throw new CertificadoPdfError(
        "dados",
        "Código de validação do certificado inválido."
      );
    }
    qr = criarMatrizQrValidacao(codigoValido);
  }
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  await registrarFontes(doc);
  // Logo, marca-d'água e assinatura privada incorporados antes de qualquer página — falha se algum faltar.
  const [logo, marcaDagua, assinaturaPedro] = await Promise.all([
    carregarLogo(),
    carregarMarcaDagua(),
    carregarAssinaturaPedro(),
  ]);
  const modeloIlustrativo = Boolean(opcoes.modeloIlustrativo);

  // Calcula paginação real do conteúdo programático antes de desenhar a Página 1
  // para que o rodapé exiba "Página 1 de N" corretamente.
  const yAposCabecalhoEstimado = Math.max(7 + logo.height, 13.5 + 4.6) + 3;
  const inicioYEstimado = yAposCabecalhoEstimado + 10 + 11 + 7;
  const alturaUtilColuna = Y_ASSINATURA - ASSINATURA_LIVRE_MM - 3 - inicioYEstimado;
  const listaTopicos = topicos(snapshot.conteudoProgramatico);
  const paginasDeConteudo = paginarTopicosConteudo(doc, listaTopicos, alturaUtilColuna);
  const totalPaginas = 1 + paginasDeConteudo.length;

  paginaCertificado(
    doc,
    snapshot,
    logo,
    marcaDagua,
    assinaturaPedro,
    modeloIlustrativo,
    qr,
    totalPaginas
  );

  paginasDeConteudo.forEach((layout, idx) => {
    desenharPaginaConteudo(
      doc,
      snapshot,
      logo,
      marcaDagua,
      assinaturaPedro,
      modeloIlustrativo,
      qr,
      layout,
      idx + 2,
      totalPaginas
    );
  });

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
