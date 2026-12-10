import { formatDateIsoToBR } from "@/lib/agendamento-datetime";
import { CERTIFICADO_NR_ORG_NAVARRO } from "@/lib/certificado-nr-modelo-navarro";
import { type SnapshotCertificadoNr } from "@/lib/gestao-plataforma-treinamentos";

type JsPDF = import("jspdf").jsPDF;

const INK: [number, number, number] = [28, 28, 28];
const GOLD: [number, number, number] = [196, 161, 90];
const GOLD_DARK: [number, number, number] = [158, 122, 52];
const DARK: [number, number, number] = [42, 42, 42];
const DARKER: [number, number, number] = [28, 28, 28];
const MUTED: [number, number, number] = [70, 70, 70];

const PAGE_W = 297;
const PAGE_H = 210;
/** Margem útil do miolo (curvas discretas nas laterais). */
const CONTENT_LEFT = 48;
const CONTENT_RIGHT = 249;
const CONTENT_W = CONTENT_RIGHT - CONTENT_LEFT;

async function carregarLogo(): Promise<string | null> {
  try {
    if (typeof window !== "undefined") {
      const resposta = await fetch("/logo-navarro.png");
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
    const buffer = await readFile(join(process.cwd(), "public", "logo-navarro.png"));
    return `data:image/png;base64,${buffer.toString("base64")}`;
  } catch {
    return null;
  }
}

function quebrar(doc: JsPDF, texto: string, largura: number): string[] {
  return doc.splitTextToSize(texto || "", largura) as string[];
}

function mesMaiusculo(isoDate: string): { dia: string; mes: string; ano: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return { dia: "—", mes: "—", ano: "—" };
  }
  const [ano, mes, dia] = isoDate.split("-");
  const nomes = [
    "JANEIRO",
    "FEVEREIRO",
    "MARÇO",
    "ABRIL",
    "MAIO",
    "JUNHO",
    "JULHO",
    "AGOSTO",
    "SETEMBRO",
    "OUTUBRO",
    "NOVEMBRO",
    "DEZEMBRO",
  ];
  return {
    dia: String(Number(dia)).padStart(2, "0"),
    mes: nomes[Number(mes) - 1] ?? mes,
    ano,
  };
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

/** Curvas discretas — só acabamento vetorial, sem página original. */
function desenharAcabamento(doc: JsPDF) {
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, PAGE_W, PAGE_H, "F");

  // Faixa esquerda estreita
  doc.setFillColor(...DARKER);
  doc.moveTo(0, 0);
  doc.lineTo(22, 0);
  doc.curveTo(32, 28, 28, 70, 20, 105);
  doc.curveTo(12, 140, 16, 168, 28, 190);
  doc.curveTo(34, 200, 42, PAGE_H, 48, PAGE_H);
  doc.lineTo(0, PAGE_H);
  doc.close();
  doc.fill();

  doc.setFillColor(...DARK);
  doc.moveTo(0, 0);
  doc.lineTo(14, 0);
  doc.curveTo(22, 30, 20, 72, 13, 108);
  doc.curveTo(6, 142, 10, 170, 20, 192);
  doc.curveTo(26, 200, 34, PAGE_H, 38, PAGE_H);
  doc.lineTo(0, PAGE_H);
  doc.close();
  doc.fill();

  doc.setDrawColor(...GOLD);
  doc.setLineWidth(1.4);
  doc.moveTo(20, 0);
  doc.curveTo(30, 28, 26, 70, 18, 105);
  doc.curveTo(10, 140, 14, 168, 26, 190);
  doc.curveTo(32, 200, 40, PAGE_H, 46, PAGE_H);
  doc.stroke();
  doc.setDrawColor(...GOLD_DARK);
  doc.setLineWidth(0.55);
  doc.moveTo(18, 0);
  doc.curveTo(28, 28, 24, 70, 16, 105);
  doc.curveTo(8, 140, 12, 168, 24, 190);
  doc.curveTo(30, 200, 38, PAGE_H, 44, PAGE_H);
  doc.stroke();

  // Canto superior direito (menor)
  doc.setFillColor(...DARKER);
  doc.moveTo(PAGE_W, 0);
  doc.lineTo(PAGE_W - 42, 0);
  doc.curveTo(PAGE_W - 28, 8, PAGE_W - 18, 22, PAGE_W - 12, 38);
  doc.curveTo(PAGE_W - 5, 52, PAGE_W, 58, PAGE_W, 58);
  doc.close();
  doc.fill();
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(1.3);
  doc.moveTo(PAGE_W - 40, 0);
  doc.curveTo(PAGE_W - 26, 10, PAGE_W - 16, 24, PAGE_W - 10, 40);
  doc.curveTo(PAGE_W - 4, 52, PAGE_W, 56, PAGE_W, 56);
  doc.stroke();

  // Canto inferior direito (menor)
  doc.setFillColor(...DARKER);
  doc.moveTo(PAGE_W, PAGE_H);
  doc.lineTo(PAGE_W, PAGE_H - 48);
  doc.curveTo(PAGE_W - 6, PAGE_H - 36, PAGE_W - 18, PAGE_H - 24, PAGE_W - 36, PAGE_H - 12);
  doc.curveTo(PAGE_W - 50, PAGE_H - 5, PAGE_W - 64, PAGE_H, PAGE_W - 64, PAGE_H);
  doc.close();
  doc.fill();
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(1.3);
  doc.moveTo(PAGE_W, PAGE_H - 46);
  doc.curveTo(PAGE_W - 8, PAGE_H - 34, PAGE_W - 20, PAGE_H - 22, PAGE_W - 38, PAGE_H - 11);
  doc.curveTo(PAGE_W - 52, PAGE_H - 5, PAGE_W - 66, PAGE_H, PAGE_W - 66, PAGE_H);
  doc.stroke();
}

/** Uma única aplicação do logo oficial, sobre o fundo branco do miolo. */
function desenharLogoOficial(doc: JsPDF, logo: string | null) {
  if (!logo) return;
  try {
    // PNG vertical (ícone + nome + slogan) — sem texto dourado extra.
    const w = 24;
    const h = 19;
    doc.addImage(logo, "PNG", CONTENT_LEFT, 6, w, h);
  } catch {
    /* sem logo */
  }
}

function tituloComTraco(doc: JsPDF, titulo: string, y: number, tamanho = 34) {
  doc.setTextColor(...INK);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(tamanho);
  doc.text(titulo, PAGE_W / 2, y, { align: "center" });
  const tw = doc.getTextWidth(titulo);
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(1.6);
  doc.line(PAGE_W / 2 - tw / 2 - 4, y + 4.2, PAGE_W / 2 + tw / 2 + 4, y + 4.2);
}

function dataLocalizacao(doc: JsPDF, snapshot: SnapshotCertificadoNr, x: number, y: number) {
  const dataRef = snapshot.dataRealizacao || snapshot.dataInicio;
  const { dia, mes, ano } = mesMaiusculo(dataRef);
  doc.setTextColor(...INK);
  doc.setFontSize(11);
  doc.setFont("helvetica", "normal");
  doc.text("São Paulo ", x, y);
  let cursor = x + doc.getTextWidth("São Paulo ");
  doc.setFont("helvetica", "bold");
  doc.text(dia, cursor, y);
  doc.setLineWidth(0.4);
  doc.setDrawColor(...INK);
  doc.line(cursor, y + 1.3, cursor + doc.getTextWidth(dia), y + 1.3);
  cursor += doc.getTextWidth(dia);
  doc.setFont("helvetica", "normal");
  doc.text(" de ", cursor, y);
  cursor += doc.getTextWidth(" de ");
  doc.setFont("helvetica", "bold");
  doc.text(mes, cursor, y);
  doc.line(cursor, y + 1.3, cursor + doc.getTextWidth(mes), y + 1.3);
  cursor += doc.getTextWidth(mes);
  doc.setFont("helvetica", "normal");
  doc.text(` de ${ano}.`, cursor, y);
}

function emissaoEVencimento(doc: JsPDF, snapshot: SnapshotCertificadoNr, x: number, y: number) {
  doc.setTextColor(...INK);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  const emissao = formatDateIsoToBR(snapshot.emitidoEm.slice(0, 10));
  const vencimento = formatDateIsoToBR(snapshot.vencimentoEm);
  doc.text(`Emissão ${emissao}  ·  Vencimento ${vencimento}`, x, y);
}

function linhasAssinatura(
  doc: JsPDF,
  x: number,
  yLinha: number,
  largura: number,
  linhas: string[]
): number {
  doc.setDrawColor(...INK);
  doc.setLineWidth(0.45);
  doc.line(x, yLinha, x + largura, yLinha);
  let y = yLinha + 6;
  for (let i = 0; i < linhas.length; i += 1) {
    const texto = linhas[i];
    const negrito = i === 0 || i === 2;
    doc.setFont("helvetica", negrito ? "bold" : "normal");
    doc.setFontSize(i <= 1 ? 10.5 : 10);
    doc.setTextColor(...INK);
    const quebradas = quebrar(doc, texto, largura - 2);
    for (let j = 0; j < quebradas.length; j += 1) {
      doc.text(quebradas[j], x + largura / 2, y, { align: "center" });
      y += 4.6;
    }
    // Respiro entre empresa/nome e entre nome/cargo.
    if (i === 0 || i === 1) y += 1.4;
  }
  return y;
}

function blocosAssinatura(doc: JsPDF, snapshot: SnapshotCertificadoNr, yLinha: number) {
  const org = snapshot.organizacaoMinistrante || CERTIFICADO_NR_ORG_NAVARRO.nome;
  const cnpj = snapshot.organizacaoCnpj || CERTIFICADO_NR_ORG_NAVARRO.cnpj;
  const responsavel =
    snapshot.responsavelTecnicoNome || CERTIFICADO_NR_ORG_NAVARRO.responsavelNome;
  const creaBruto =
    snapshot.responsavelTecnicoQualificacao || `CREA ${CERTIFICADO_NR_ORG_NAVARRO.crea}`;
  const crea = /CREA/i.test(creaBruto)
    ? creaBruto.replace(/^CREA\s*:?\s*/i, "CREA: ")
    : `CREA: ${creaBruto}`;

  const esquerdo = [org, `CNPJ: ${cnpj}`, responsavel, crea];
  const direito = [
    snapshot.empresaNome || "Empresa empregadora",
    snapshot.colaboradorNome,
    snapshot.colaboradorCargo
      ? `“${snapshot.colaboradorCargo.toLocaleUpperCase("pt-BR")}”`
      : "",
    `CPF: ${snapshot.colaboradorCpf || "não informado"}`,
  ].filter(Boolean);

  const largura = 86;
  linhasAssinatura(doc, 68, yLinha, largura, esquerdo);
  linhasAssinatura(doc, 172, yLinha, largura, direito);
}

function rodapeNumero(doc: JsPDF, snapshot: SnapshotCertificadoNr) {
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  doc.text(`n° ${snapshot.numeroCertificado}`, PAGE_W / 2, PAGE_H - 5, {
    align: "center",
  });
}

function paginaCertificado(doc: JsPDF, snapshot: SnapshotCertificadoNr, logo: string | null) {
  desenharAcabamento(doc);
  desenharLogoOficial(doc, logo);
  tituloComTraco(doc, "CERTIFICADO", 36, 34);

  const dataRef = snapshot.dataRealizacao || snapshot.dataInicio;
  const dataBr = formatDateIsoToBR(dataRef);
  const horario =
    snapshot.horarioInicio && snapshot.horarioFim
      ? ` das ${snapshot.horarioInicio.replace(/^0/, "")} às ${snapshot.horarioFim}`
      : "";
  const tituloNr = `${snapshot.codigoNr} — ${snapshot.nomeTreinamento}`.toLocaleUpperCase(
    "pt-BR"
  );
  const org = snapshot.organizacaoMinistrante || CERTIFICADO_NR_ORG_NAVARRO.nome;
  const cnpj = snapshot.organizacaoCnpj || CERTIFICADO_NR_ORG_NAVARRO.cnpj;
  const endereco = snapshot.organizacaoEndereco || CERTIFICADO_NR_ORG_NAVARRO.endereco;
  const carga = cargaQuatroDigitos(snapshot.cargaHorariaMinutos);
  const centro = PAGE_W / 2;
  const larguraTexto = CONTENT_W - 4;

  const yAssinatura = 160;
  const yMetaAlvo = yAssinatura - 24;

  // Mede o miolo para distribuir o espaço vertical sem amontoar no topo.
  doc.setFont("helvetica", "bold");
  doc.setFontSize(24);
  const nomeLinhas = quebrar(doc, snapshot.colaboradorNome, larguraTexto);
  doc.setFontSize(18.5);
  const treinoLinhas = quebrar(doc, tituloNr, larguraTexto);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(14);
  const infoOrg = quebrar(
    doc,
    `ministrado pela empresa ${org} (CNPJ: ${cnpj}), cujo endereço é ${endereco}.`,
    larguraTexto
  );
  const infoCarga = quebrar(
    doc,
    `Com carga horária de ${carga} horas, realizado no dia ${dataBr}${horario}.`,
    larguraTexto
  );

  const alturaFixa =
    14.5 +
    nomeLinhas.length * 10.5 +
    14.5 +
    treinoLinhas.length * 8.5 +
    infoOrg.length * 6.8 +
    infoCarga.length * 6.8;
  const yInicio = 50;
  const folga = Math.max(0, yMetaAlvo - 12 - (yInicio + alturaFixa));
  const gap = 5 + folga / 5;

  let y = yInicio;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(14.5);
  doc.setTextColor(...INK);
  doc.text("Certificamos que", centro, y, { align: "center" });

  y += gap + 8;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(24);
  for (const linha of nomeLinhas) {
    doc.text(linha, centro, y, { align: "center" });
    y += 10.5;
  }

  y += gap;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(14.5);
  doc.text("participou do treinamento de", centro, y, { align: "center" });

  y += gap + 6;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18.5);
  for (const linha of treinoLinhas) {
    doc.text(linha, centro, y, { align: "center" });
    y += 8.5;
  }

  y += gap;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(14);
  for (const linha of infoOrg) {
    doc.text(linha, centro, y, { align: "center" });
    y += 6.8;
  }

  y += Math.max(3, gap * 0.6);
  for (const linha of infoCarga) {
    doc.text(linha, centro, y, { align: "center" });
    y += 6.8;
  }

  const yMeta = Math.min(Math.max(y + 8, yMetaAlvo - 4), yAssinatura - 20);
  emissaoEVencimento(doc, snapshot, 155, yMeta);
  dataLocalizacao(doc, snapshot, 155, yMeta + 8);
  blocosAssinatura(doc, snapshot, yAssinatura);
  rodapeNumero(doc, snapshot);
}

function paginaConteudo(doc: JsPDF, snapshot: SnapshotCertificadoNr, logo: string | null) {
  doc.addPage();
  desenharAcabamento(doc);
  desenharLogoOficial(doc, logo);
  tituloComTraco(doc, "CONTEÚDO PROGRAMÁTICO", 34, 28);

  const lista = topicos(snapshot.conteudoProgramatico);
  const listWidth = 196;
  const listX = (PAGE_W - listWidth) / 2;
  const inicioLista = 44;
  const fimLista = 146;
  const disponivel = fimLista - inicioLista;
  const passo = lista.length > 0 ? disponivel / lista.length : 6.8;

  let y = inicioLista;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(13);
  doc.setTextColor(...INK);
  for (const item of lista) {
    const linhas = quebrar(doc, item, listWidth - 12);
    doc.setFillColor(...INK);
    doc.circle(listX + 2.4, y - 1.5, 1.1, "F");
    let yLinha = y;
    for (const linha of linhas) {
      doc.text(linha, listX + 9, yLinha);
      yLinha += 5.4;
    }
    y += Math.max(passo, yLinha - y + 1.4);
  }

  emissaoEVencimento(doc, snapshot, 155, 150);
  dataLocalizacao(doc, snapshot, 155, 158);
  blocosAssinatura(doc, snapshot, 168);
  rodapeNumero(doc, snapshot);
}

export async function gerarPdfCertificadoNr(
  snapshot: SnapshotCertificadoNr
): Promise<Uint8Array> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const logo = await carregarLogo();
  paginaCertificado(doc, snapshot, logo);
  paginaConteudo(doc, snapshot, logo);
  return new Uint8Array(doc.output("arraybuffer"));
}

export async function gerarPdfCertificadoNrBase64(
  snapshot: SnapshotCertificadoNr
): Promise<string> {
  const bytes = await gerarPdfCertificadoNr(snapshot);
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let binario = "";
  bytes.forEach((b) => {
    binario += String.fromCharCode(b);
  });
  return btoa(binario);
}
