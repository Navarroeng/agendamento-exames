import { formatDateIsoToBR } from "@/lib/agendamento-datetime";
import { CERTIFICADO_NR_ORG_NAVARRO } from "@/lib/certificado-nr-modelo-navarro";
import { type SnapshotCertificadoNr } from "@/lib/gestao-plataforma-treinamentos";

type JsPDF = import("jspdf").jsPDF;

const INK: [number, number, number] = [20, 20, 20];
const GOLD: [number, number, number] = [184, 148, 74];
const MUTED: [number, number, number] = [55, 55, 55];

const PAGE_W = 297;
const PAGE_H = 210;

async function carregarPng(caminhoPublico: string): Promise<string | null> {
  try {
    if (typeof window !== "undefined") {
      const resposta = await fetch(caminhoPublico);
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
    const relativo = caminhoPublico.replace(/^\//, "");
    const buffer = await readFile(join(process.cwd(), "public", relativo));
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

function desenharFundo(doc: JsPDF, imagem: string | null) {
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, PAGE_W, PAGE_H, "F");
  if (!imagem) return;
  try {
    doc.addImage(imagem, "PNG", 0, 0, PAGE_W, PAGE_H);
  } catch {
    /* fundo opcional */
  }
  // limpa resíduos do recorte do modelo (área útil do texto)
  doc.setFillColor(255, 255, 255);
  doc.rect(48, 10, 198, 132, "F");
  doc.rect(72, 138, 176, 58, "F");
}

function tituloComTraco(doc: JsPDF, titulo: string, y: number) {
  doc.setTextColor(...INK);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(titulo.length > 18 ? 28 : 36);
  doc.text(titulo, PAGE_W / 2, y, { align: "center" });
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(1.4);
  const largura = Math.min(108, 18 + titulo.length * 3.4);
  doc.line(PAGE_W / 2 - largura / 2, y + 4, PAGE_W / 2 + largura / 2, y + 4);
}

function blocoAssinaturaEsquerdo(doc: JsPDF, snapshot: SnapshotCertificadoNr) {
  const x = 88;
  const y = 168;
  const w = 70;
  doc.setDrawColor(...INK);
  doc.setLineWidth(0.35);
  doc.line(x, y, x + w, y);
  doc.setTextColor(...INK);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  let yy = y + 5;
  doc.text(snapshot.organizacaoMinistrante || CERTIFICADO_NR_ORG_NAVARRO.nome, x + w / 2, yy, {
    align: "center",
  });
  yy += 4;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(`CNPJ: ${snapshot.organizacaoCnpj || CERTIFICADO_NR_ORG_NAVARRO.cnpj}`, x + w / 2, yy, {
    align: "center",
  });
  yy += 4;
  doc.setFont("helvetica", "bold");
  doc.text(
    snapshot.responsavelTecnicoNome || CERTIFICADO_NR_ORG_NAVARRO.responsavelNome,
    x + w / 2,
    yy,
    { align: "center" }
  );
  yy += 4;
  doc.setFont("helvetica", "normal");
  const crea = snapshot.responsavelTecnicoQualificacao?.replace(/^CREA\s*/i, "") ||
    CERTIFICADO_NR_ORG_NAVARRO.crea;
  doc.text(`CREA: ${crea}`, x + w / 2, yy, { align: "center" });
}

function blocoAssinaturaDireito(doc: JsPDF, snapshot: SnapshotCertificadoNr) {
  const x = 175;
  const y = 168;
  const w = 70;
  doc.setDrawColor(...INK);
  doc.setLineWidth(0.35);
  doc.line(x, y, x + w, y);
  doc.setTextColor(...INK);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  let yy = y + 5;
  doc.text(snapshot.empresaNome || "Empresa empregadora", x + w / 2, yy, { align: "center" });
  yy += 4;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text(snapshot.colaboradorNome, x + w / 2, yy, { align: "center", maxWidth: w });
  yy += 4;
  if (snapshot.colaboradorCargo) {
    doc.text(`“${snapshot.colaboradorCargo.toLocaleUpperCase("pt-BR")}”`, x + w / 2, yy, {
      align: "center",
      maxWidth: w,
    });
    yy += 4;
  }
  doc.text(`CPF: ${snapshot.colaboradorCpf || "não informado"}`, x + w / 2, yy, {
    align: "center",
  });
}

function validadeEData(doc: JsPDF, snapshot: SnapshotCertificadoNr) {
  const dataRef = snapshot.dataRealizacao || snapshot.dataInicio;
  const { dia, mes, ano } = mesMaiusculo(dataRef);
  doc.setTextColor(...GOLD);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text("Certificado Válido por 1 ano.", 210, 148, { align: "left" });

  doc.setTextColor(...INK);
  doc.setFontSize(10);
  const baseX = 175;
  doc.text("São Paulo", baseX, 158);
  doc.setFont("helvetica", "bold");
  doc.text(dia, baseX + 22, 158);
  doc.setLineWidth(0.35);
  doc.line(baseX + 22, 159.2, baseX + 22 + doc.getTextWidth(dia), 159.2);
  doc.setFont("helvetica", "normal");
  doc.text(" de ", baseX + 22 + doc.getTextWidth(dia), 158);
  const mesX = baseX + 22 + doc.getTextWidth(dia) + doc.getTextWidth(" de ");
  doc.setFont("helvetica", "bold");
  doc.text(mes, mesX, 158);
  doc.line(mesX, 159.2, mesX + doc.getTextWidth(mes), 159.2);
  doc.setFont("helvetica", "normal");
  doc.text(` de ${ano}.`, mesX + doc.getTextWidth(mes), 158);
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
    PAGE_H - 5,
    { align: "center" }
  );
}

function paginaCertificado(doc: JsPDF, snapshot: SnapshotCertificadoNr, fundo: string | null) {
  desenharFundo(doc, fundo);
  tituloComTraco(doc, "CERTIFICADO", 36);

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
  doc.setFontSize(12.5);
  doc.setTextColor(...INK);
  const linhas = quebrar(doc, corpo, 168);
  let y = 56;
  for (const linha of linhas) {
    doc.text(linha, PAGE_W / 2, y, { align: "center" });
    y += 7;
  }

  validadeEData(doc, snapshot);
  blocoAssinaturaEsquerdo(doc, snapshot);
  blocoAssinaturaDireito(doc, snapshot);
  rodapeDiscreto(doc, snapshot);
}

function paginaConteudo(doc: JsPDF, snapshot: SnapshotCertificadoNr, fundo: string | null) {
  doc.addPage();
  desenharFundo(doc, fundo);
  tituloComTraco(doc, "CONTEÚDO PROGRAMÁTICO", 34);

  const lista = topicos(snapshot.conteudoProgramatico);
  let y = 48;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(...INK);
  for (const item of lista) {
    const linhas = quebrar(doc, item, 148);
    doc.setFillColor(...INK);
    doc.circle(59.2, y - 1.3, 0.9, "F");
    for (let i = 0; i < linhas.length; i += 1) {
      doc.text(linhas[i], 63.5, y);
      y += 5.6;
    }
    y += 0.8;
    if (y > 145) break;
  }

  validadeEData(doc, snapshot);
  blocoAssinaturaEsquerdo(doc, snapshot);
  blocoAssinaturaDireito(doc, snapshot);
  rodapeDiscreto(doc, snapshot);
}

export async function gerarPdfCertificadoNr(
  snapshot: SnapshotCertificadoNr
): Promise<Uint8Array> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const [fundo1, fundo2] = await Promise.all([
    carregarPng("/certificado-nr06/fundo-p1.png"),
    carregarPng("/certificado-nr06/fundo-p2.png"),
  ]);
  paginaCertificado(doc, snapshot, fundo1);
  paginaConteudo(doc, snapshot, fundo2);
  const buffer = doc.output("arraybuffer");
  return new Uint8Array(buffer);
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
