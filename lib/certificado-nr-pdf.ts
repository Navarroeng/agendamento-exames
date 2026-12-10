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

/** Curvas e faixas reconstruídas — sem imagem do certificado original. */
function desenharAcabamento(doc: JsPDF) {
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, PAGE_W, PAGE_H, "F");

  // Painel esquerdo escuro (forma ampla em S)
  doc.setFillColor(...DARKER);
  doc.moveTo(0, 0);
  doc.lineTo(38, 0);
  doc.curveTo(54, 18, 48, 48, 36, 78);
  doc.curveTo(22, 118, 28, 148, 46, 172);
  doc.curveTo(58, 188, 72, 198, 92, PAGE_H);
  doc.lineTo(0, PAGE_H);
  doc.close();
  doc.fill();

  // Reforço cinza interno do painel
  doc.setFillColor(...DARK);
  doc.moveTo(0, 0);
  doc.lineTo(26, 0);
  doc.curveTo(40, 22, 36, 52, 26, 82);
  doc.curveTo(14, 122, 18, 152, 34, 176);
  doc.curveTo(46, 190, 58, 200, 74, PAGE_H);
  doc.lineTo(0, PAGE_H);
  doc.close();
  doc.fill();

  // Faixa dourada ao longo da curva esquerda
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(2.2);
  doc.moveTo(34, 0);
  doc.curveTo(50, 20, 44, 52, 32, 84);
  doc.curveTo(18, 122, 24, 150, 42, 174);
  doc.curveTo(54, 188, 70, 198, 90, PAGE_H);
  doc.stroke();
  doc.setDrawColor(...GOLD_DARK);
  doc.setLineWidth(0.7);
  doc.moveTo(31, 0);
  doc.curveTo(47, 20, 41, 52, 29, 84);
  doc.curveTo(15, 122, 21, 150, 39, 174);
  doc.curveTo(51, 188, 67, 198, 87, PAGE_H);
  doc.stroke();

  // Canto superior direito
  doc.setFillColor(...DARKER);
  doc.moveTo(PAGE_W, 0);
  doc.lineTo(PAGE_W - 62, 0);
  doc.curveTo(PAGE_W - 40, 10, PAGE_W - 28, 28, PAGE_W - 18, 48);
  doc.curveTo(PAGE_W - 8, 68, PAGE_W, 78, PAGE_W, 78);
  doc.close();
  doc.fill();
  doc.setFillColor(...DARK);
  doc.moveTo(PAGE_W, 0);
  doc.lineTo(PAGE_W - 42, 0);
  doc.curveTo(PAGE_W - 28, 8, PAGE_W - 18, 22, PAGE_W - 12, 40);
  doc.curveTo(PAGE_W - 5, 56, PAGE_W, 64, PAGE_W, 64);
  doc.close();
  doc.fill();
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(2);
  doc.moveTo(PAGE_W - 58, 0);
  doc.curveTo(PAGE_W - 36, 12, PAGE_W - 24, 30, PAGE_W - 14, 50);
  doc.curveTo(PAGE_W - 6, 66, PAGE_W, 74, PAGE_W, 74);
  doc.stroke();

  // Canto inferior direito
  doc.setFillColor(...DARKER);
  doc.moveTo(PAGE_W, PAGE_H);
  doc.lineTo(PAGE_W, PAGE_H - 70);
  doc.curveTo(PAGE_W - 8, PAGE_H - 52, PAGE_W - 22, PAGE_H - 34, PAGE_W - 48, PAGE_H - 18);
  doc.curveTo(PAGE_W - 68, PAGE_H - 8, PAGE_W - 88, PAGE_H, PAGE_W - 88, PAGE_H);
  doc.close();
  doc.fill();
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(2);
  doc.moveTo(PAGE_W, PAGE_H - 66);
  doc.curveTo(PAGE_W - 10, PAGE_H - 48, PAGE_W - 26, PAGE_H - 30, PAGE_W - 52, PAGE_H - 16);
  doc.curveTo(PAGE_W - 72, PAGE_H - 7, PAGE_W - 92, PAGE_H, PAGE_W - 92, PAGE_H);
  doc.stroke();
}

function desenharLogoPainel(doc: JsPDF, logo: string | null) {
  const x = 10;
  const y = PAGE_H - 52;
  if (logo) {
    try {
      doc.addImage(logo, "PNG", x, y, 28, 18);
    } catch {
      /* segue com texto */
    }
  }
  doc.setTextColor(...GOLD);
  doc.setFont("times", "bold");
  doc.setFontSize(13);
  doc.text("NAVARRO", x + 1, y + 24);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.8);
  const sub = "ENGENHARIA DE SEGURANÇA E MEDICINA OCUPACIONAL";
  doc.text(sub, x + 1, y + 29, { maxWidth: 48 });
}

function tituloComTraco(doc: JsPDF, titulo: string, y: number) {
  doc.setTextColor(...INK);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(titulo.length > 20 ? 26 : 34);
  doc.text(titulo, PAGE_W / 2, y, { align: "center" });
  const tw = doc.getTextWidth(titulo);
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(1.5);
  doc.line(PAGE_W / 2 - tw / 2 - 2, y + 3.8, PAGE_W / 2 + tw / 2 + 2, y + 3.8);
}

function validadeEData(doc: JsPDF, snapshot: SnapshotCertificadoNr, y: number) {
  const dataRef = snapshot.dataRealizacao || snapshot.dataInicio;
  const { dia, mes, ano } = mesMaiusculo(dataRef);
  doc.setTextColor(...GOLD);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text("Certificado Válido por 1 ano.", 168, y);

  doc.setTextColor(...INK);
  doc.setFontSize(10.5);
  const baseX = 168;
  const yData = y + 9;
  doc.setFont("helvetica", "normal");
  doc.text("São Paulo ", baseX, yData);
  let x = baseX + doc.getTextWidth("São Paulo ");
  doc.setFont("helvetica", "bold");
  doc.text(dia, x, yData);
  doc.setLineWidth(0.4);
  doc.line(x, yData + 1.2, x + doc.getTextWidth(dia), yData + 1.2);
  x += doc.getTextWidth(dia);
  doc.setFont("helvetica", "normal");
  doc.text(" de ", x, yData);
  x += doc.getTextWidth(" de ");
  doc.setFont("helvetica", "bold");
  doc.text(mes, x, yData);
  doc.line(x, yData + 1.2, x + doc.getTextWidth(mes), yData + 1.2);
  x += doc.getTextWidth(mes);
  doc.setFont("helvetica", "normal");
  doc.text(` de ${ano}.`, x, yData);
}

function linhasAssinatura(
  doc: JsPDF,
  x: number,
  yLinha: number,
  largura: number,
  linhas: string[]
): number {
  doc.setDrawColor(...INK);
  doc.setLineWidth(0.4);
  doc.line(x, yLinha, x + largura, yLinha);
  let y = yLinha + 4.8;
  for (let i = 0; i < linhas.length; i += 1) {
    const texto = linhas[i];
    const negrito = i === 0 || i === 2;
    doc.setFont("helvetica", negrito ? "bold" : "normal");
    doc.setFontSize(i === 0 ? 9 : 8);
    doc.setTextColor(...INK);
    const quebradas = quebrar(doc, texto, largura - 4);
    for (const linha of quebradas) {
      doc.text(linha, x + largura / 2, y, { align: "center" });
      y += i === 0 ? 3.8 : 3.5;
    }
  }
  return y;
}

function blocosAssinatura(doc: JsPDF, snapshot: SnapshotCertificadoNr, yLinha: number) {
  const org = snapshot.organizacaoMinistrante || CERTIFICADO_NR_ORG_NAVARRO.nome;
  const cnpj = snapshot.organizacaoCnpj || CERTIFICADO_NR_ORG_NAVARRO.cnpj;
  const responsavel =
    snapshot.responsavelTecnicoNome || CERTIFICADO_NR_ORG_NAVARRO.responsavelNome;
  const crea =
    snapshot.responsavelTecnicoQualificacao?.replace(/^CREA\s*:?\s*/i, "") ||
    CERTIFICADO_NR_ORG_NAVARRO.crea;

  const esquerdo = [
    org,
    `CNPJ: ${cnpj}`,
    responsavel,
    `CREA: ${crea}`,
  ];
  const direito = [
    snapshot.empresaNome || "Empresa empregadora",
    snapshot.colaboradorNome,
    snapshot.colaboradorCargo
      ? `“${snapshot.colaboradorCargo.toLocaleUpperCase("pt-BR")}”`
      : "",
    `CPF: ${snapshot.colaboradorCpf || "não informado"}`,
  ].filter(Boolean);

  linhasAssinatura(doc, 78, yLinha, 78, esquerdo);
  linhasAssinatura(doc, 170, yLinha, 78, direito);
}

function rodapeDiscreto(doc: JsPDF, snapshot: SnapshotCertificadoNr) {
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.5);
  doc.setTextColor(...MUTED);
  doc.text(
    `Emissão ${formatDateIsoToBR(snapshot.emitidoEm.slice(0, 10))} · Vencimento ${formatDateIsoToBR(
      snapshot.vencimentoEm
    )} · n° ${snapshot.numeroCertificado}`,
    PAGE_W / 2,
    PAGE_H - 4.5,
    { align: "center" }
  );
}

function paginaCertificado(doc: JsPDF, snapshot: SnapshotCertificadoNr, logo: string | null) {
  desenharAcabamento(doc);
  desenharLogoPainel(doc, logo);
  tituloComTraco(doc, "CERTIFICADO", 34);

  const dataRef = snapshot.dataRealizacao || snapshot.dataInicio;
  const dataBr = formatDateIsoToBR(dataRef);
  const horario =
    snapshot.horarioInicio && snapshot.horarioFim
      ? ` das ${snapshot.horarioInicio.replace(/^0/, "")} às ${snapshot.horarioFim}`
      : "";
  const tituloNr = `${snapshot.codigoNr}–${snapshot.nomeTreinamento}`.toLocaleUpperCase("pt-BR");
  const org = snapshot.organizacaoMinistrante || CERTIFICADO_NR_ORG_NAVARRO.nome;
  const cnpj = snapshot.organizacaoCnpj || CERTIFICADO_NR_ORG_NAVARRO.cnpj;
  const endereco = snapshot.organizacaoEndereco || CERTIFICADO_NR_ORG_NAVARRO.endereco;
  const carga = cargaQuatroDigitos(snapshot.cargaHorariaMinutos);

  const corpo =
    `Certificamos que ${snapshot.colaboradorNome}, participou do treinamento de ` +
    `“${tituloNr}”, ministrado pela empresa ${org} (CNPJ: ${cnpj}) cujo endereço é ${endereco}. ` +
    `Com carga horária de ${carga} horas, realizado no dia ${dataBr}${horario}.`;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(12);
  doc.setTextColor(...INK);
  const linhas = quebrar(doc, corpo, 168);
  let y = 54;
  for (const linha of linhas) {
    doc.text(linha, PAGE_W / 2, y, { align: "center" });
    y += 6.6;
  }

  const yMeta = Math.max(y + 10, 132);
  validadeEData(doc, snapshot, yMeta);
  blocosAssinatura(doc, snapshot, yMeta + 22);
  rodapeDiscreto(doc, snapshot);
}

function paginaConteudo(doc: JsPDF, snapshot: SnapshotCertificadoNr, logo: string | null) {
  doc.addPage();
  desenharAcabamento(doc);
  desenharLogoPainel(doc, logo);
  tituloComTraco(doc, "CONTEÚDO PROGRAMÁTICO", 32);

  const lista = topicos(snapshot.conteudoProgramatico);
  let y = 46;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10.8);
  doc.setTextColor(...INK);
  for (const item of lista) {
    const linhas = quebrar(doc, item, 150);
    doc.setFillColor(...INK);
    doc.circle(58.8, y - 1.3, 0.85, "F");
    for (const linha of linhas) {
      doc.text(linha, 63, y);
      y += 5.3;
    }
    y += 0.7;
    if (y > 138) break;
  }

  validadeEData(doc, snapshot, 142);
  blocosAssinatura(doc, snapshot, 164);
  rodapeDiscreto(doc, snapshot);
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
