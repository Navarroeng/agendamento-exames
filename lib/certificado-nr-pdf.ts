import { formatDateIsoToBR } from "@/lib/agendamento-datetime";
import {
  rotuloCargaHorariaMinutos,
  TIPO_TREINAMENTO_NR_LABEL,
  type SnapshotCertificadoNr,
} from "@/lib/gestao-plataforma-treinamentos";

type JsPDF = import("jspdf").jsPDF;

const NAVY: [number, number, number] = [16, 29, 74];
const GOLD: [number, number, number] = [201, 151, 43];
const MUTED: [number, number, number] = [100, 116, 139];
const LINE: [number, number, number] = [220, 229, 244];

const PAGE_W = 297;
const PAGE_H = 210;
const MARGIN = 14;

function quebrar(doc: JsPDF, texto: string, largura: number): string[] {
  return doc.splitTextToSize(texto || "—", largura) as string[];
}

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

function desenharCabecalho(doc: JsPDF, logo: string | null) {
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, PAGE_W, 28, "F");
  doc.setFillColor(...GOLD);
  doc.rect(0, 28, PAGE_W, 1.2, "F");
  if (logo) {
    try {
      doc.addImage(logo, "PNG", MARGIN, 5, 28, 18);
    } catch {
      /* logo opcional */
    }
  }
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("CERTIFICADO", PAGE_W / 2, 17, { align: "center" });
}

function blocoAssinatura(
  doc: JsPDF,
  x: number,
  y: number,
  largura: number,
  titulo: string,
  nome: string,
  qualificacao: string
) {
  doc.setDrawColor(...LINE);
  doc.line(x, y, x + largura, y);
  doc.setTextColor(...NAVY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text(nome || "________________", x + largura / 2, y + 5, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setTextColor(...MUTED);
  doc.setFontSize(8);
  if (qualificacao) {
    doc.text(qualificacao, x + largura / 2, y + 9, { align: "center" });
  }
  doc.text(titulo, x + largura / 2, y + (qualificacao ? 13 : 9), { align: "center" });
}

export async function gerarPdfCertificadoNr(
  snapshot: SnapshotCertificadoNr
): Promise<Uint8Array> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const logo = await carregarLogo();
  const conteudoLargura = PAGE_W - MARGIN * 2;

  desenharCabecalho(doc, logo);

  let y = 38;
  doc.setTextColor(...MUTED);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text("Certificamos que", PAGE_W / 2, y, { align: "center" });
  y += 8;

  doc.setTextColor(...NAVY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(snapshot.colaboradorNome, PAGE_W / 2, y, { align: "center" });
  y += 6;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  doc.text(
    `CPF ${snapshot.colaboradorCpf || "não informado"} · Empresa ${snapshot.empresaNome}${
      snapshot.empresaDocumento ? ` · ${snapshot.empresaDocumento}` : ""
    }`,
    PAGE_W / 2,
    y,
    { align: "center" }
  );
  y += 8;

  doc.setTextColor(...NAVY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  const tituloLinhas = quebrar(
    doc,
    `${snapshot.codigoNr} — ${snapshot.nomeTreinamento}`,
    conteudoLargura
  );
  doc.text(tituloLinhas, PAGE_W / 2, y, { align: "center" });
  y += tituloLinhas.length * 5 + 3;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  const meta = [
    `Tipo: ${TIPO_TREINAMENTO_NR_LABEL[snapshot.tipoTreinamento]}`,
    `Modalidade: ${snapshot.modalidade}`,
    `Carga horária: ${rotuloCargaHorariaMinutos(snapshot.cargaHorariaMinutos)}`,
    `Período: ${formatDateIsoToBR(snapshot.dataInicio)}${
      snapshot.dataConclusao !== snapshot.dataInicio
        ? ` a ${formatDateIsoToBR(snapshot.dataConclusao)}`
        : ""
    }`,
    `Local: ${snapshot.localRealizacao}`,
    `Ministrado por: ${snapshot.organizacaoMinistrante}`,
  ].join("  ·  ");
  const metaLinhas = quebrar(doc, meta, conteudoLargura);
  doc.text(metaLinhas, PAGE_W / 2, y, { align: "center" });
  y += metaLinhas.length * 4.2 + 4;

  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.4);
  doc.line(MARGIN + 40, y, PAGE_W - MARGIN - 40, y);
  y += 6;

  doc.setTextColor(...NAVY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("Conteúdo programático", MARGIN, y);
  y += 5;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  const conteudoLinhas = quebrar(doc, snapshot.conteudoProgramatico, conteudoLargura);
  const limitePrimeira = 128;
  let indice = 0;
  while (indice < conteudoLinhas.length && y <= limitePrimeira) {
    doc.text(conteudoLinhas[indice], MARGIN, y);
    y += 4;
    indice += 1;
  }

  if (indice < conteudoLinhas.length) {
    doc.addPage();
    desenharCabecalho(doc, logo);
    y = 38;
    doc.setTextColor(...NAVY);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("Conteúdo programático (continuação)", MARGIN, y);
    y += 6;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    while (indice < conteudoLinhas.length) {
      if (y > PAGE_H - 40) {
        doc.addPage();
        desenharCabecalho(doc, logo);
        y = 38;
      }
      doc.text(conteudoLinhas[indice], MARGIN, y);
      y += 4.2;
      indice += 1;
    }
  }

  const instrutores = snapshot.instrutores
    .map((item) => `${item.nome}${item.qualificacao ? ` (${item.qualificacao})` : ""}`)
    .join("; ");
  if (y > PAGE_H - 55) {
    doc.addPage();
    desenharCabecalho(doc, logo);
    y = 38;
  } else {
    y = Math.max(y + 4, PAGE_H - 52);
  }

  doc.setTextColor(...MUTED);
  doc.setFontSize(8);
  doc.text(`Instrutor(es): ${instrutores || "—"}`, MARGIN, y);
  y += 8;

  const col = (conteudoLargura - 10) / 2;
  blocoAssinatura(
    doc,
    MARGIN,
    y,
    col,
    "Assinatura do trabalhador",
    snapshot.colaboradorNome,
    ""
  );
  blocoAssinatura(
    doc,
    MARGIN + col + 10,
    y,
    col,
    "Responsável técnico do treinamento",
    snapshot.responsavelTecnicoNome,
    snapshot.responsavelTecnicoQualificacao
  );

  doc.setFontSize(7.5);
  doc.setTextColor(...MUTED);
  doc.text(
    `Certificado nº ${snapshot.numeroCertificado} · Emitido em ${formatDateIsoToBR(
      snapshot.emitidoEm.slice(0, 10)
    )} · Válido até ${formatDateIsoToBR(snapshot.vencimentoEm)} · ${snapshot.aviso}`,
    PAGE_W / 2,
    PAGE_H - 8,
    { align: "center", maxWidth: conteudoLargura }
  );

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
