import { formatDateIsoToBR } from "@/lib/agendamento-datetime";
import {
  CERTIFICADO_NR_ORG_NAVARRO,
  dataPorExtensoPtBr,
} from "@/lib/certificado-nr-modelo-navarro";
import {
  rotuloCargaHorariaMinutos,
  type SnapshotCertificadoNr,
} from "@/lib/gestao-plataforma-treinamentos";

type JsPDF = import("jspdf").jsPDF;

const INK: [number, number, number] = [28, 28, 28];
const MUTED: [number, number, number] = [70, 70, 70];
const GOLD: [number, number, number] = [184, 148, 74];
const DARK: [number, number, number] = [24, 24, 24];
const GRAY: [number, number, number] = [55, 55, 55];

const PAGE_W = 297;
const PAGE_H = 210;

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

/** Formas curvas escuras nas bordas com contorno dourado, no estilo do modelo. */
function desenharAcabamento(doc: JsPDF) {
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, PAGE_W, PAGE_H, "F");

  // Superior esquerdo
  doc.setFillColor(...DARK);
  doc.moveTo(0, 0);
  doc.lineTo(78, 0);
  doc.curveTo(52, 8, 34, 28, 28, 58);
  doc.curveTo(22, 88, 8, 108, 0, 118);
  doc.close();
  doc.fill();

  doc.setFillColor(...GRAY);
  doc.moveTo(0, 0);
  doc.lineTo(48, 0);
  doc.curveTo(34, 10, 22, 26, 18, 48);
  doc.curveTo(12, 72, 4, 88, 0, 96);
  doc.close();
  doc.fill();

  // Inferior direito
  doc.setFillColor(...DARK);
  doc.moveTo(PAGE_W, PAGE_H);
  doc.lineTo(PAGE_W - 78, PAGE_H);
  doc.curveTo(PAGE_W - 52, PAGE_H - 8, PAGE_W - 34, PAGE_H - 28, PAGE_W - 28, PAGE_H - 58);
  doc.curveTo(PAGE_W - 22, PAGE_H - 88, PAGE_W - 8, PAGE_H - 108, PAGE_W, PAGE_H - 118);
  doc.close();
  doc.fill();

  doc.setFillColor(...GRAY);
  doc.moveTo(PAGE_W, PAGE_H);
  doc.lineTo(PAGE_W - 48, PAGE_H);
  doc.curveTo(PAGE_W - 34, PAGE_H - 10, PAGE_W - 22, PAGE_H - 26, PAGE_W - 18, PAGE_H - 48);
  doc.curveTo(PAGE_W - 12, PAGE_H - 72, PAGE_W - 4, PAGE_H - 88, PAGE_W, PAGE_H - 96);
  doc.close();
  doc.fill();

  // Contornos dourados
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.7);
  doc.moveTo(8, 0);
  doc.curveTo(8, 42, 18, 72, 36, 92);
  doc.curveTo(52, 110, 70, 122, 92, 128);
  doc.stroke();

  doc.moveTo(PAGE_W - 8, PAGE_H);
  doc.curveTo(PAGE_W - 8, PAGE_H - 42, PAGE_W - 18, PAGE_H - 72, PAGE_W - 36, PAGE_H - 92);
  doc.curveTo(PAGE_W - 52, PAGE_H - 110, PAGE_W - 70, PAGE_H - 122, PAGE_W - 92, PAGE_H - 128);
  doc.stroke();

  // Moldura interna discreta
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.35);
  doc.roundedRect(12, 12, PAGE_W - 24, PAGE_H - 24, 2, 2, "S");
}

function ornamentoDourado(doc: JsPDF, y: number) {
  const cx = PAGE_W / 2;
  doc.setDrawColor(...GOLD);
  doc.setFillColor(...GOLD);
  doc.setLineWidth(0.6);
  doc.line(cx - 38, y, cx - 8, y);
  doc.line(cx + 8, y, cx + 38, y);
  doc.circle(cx, y, 1.6, "F");
  doc.setLineWidth(0.35);
  doc.line(cx - 6, y, cx + 6, y);
}

function blocoAssinatura(
  doc: JsPDF,
  x: number,
  y: number,
  largura: number,
  linhas: string[]
) {
  doc.setDrawColor(...INK);
  doc.setLineWidth(0.4);
  doc.line(x + 8, y, x + largura - 8, y);
  doc.setTextColor(...INK);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  let yy = y + 5;
  for (let indice = 0; indice < linhas.length; indice += 1) {
    const linha = linhas[indice];
    if (indice === 0) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
    } else {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(...MUTED);
    }
    doc.text(linha, x + largura / 2, yy, { align: "center", maxWidth: largura - 10 });
    yy += indice === 0 ? 4.5 : 3.8;
    doc.setTextColor(...INK);
  }
}

function topicosDoConteudo(conteudo: string): string[] {
  const linhas = conteudo
    .split(/\r?\n/)
    .map((linha) => linha.trim())
    .filter(Boolean);
  if (linhas.length > 1) return linhas;
  return conteudo
    .split(/;\s*/)
    .map((parte) => parte.trim())
    .filter(Boolean)
    .map((parte, indice) => (/^\d+\./.test(parte) ? parte : `${indice + 1}. ${parte}`));
}

function textoPrincipal(snapshot: SnapshotCertificadoNr): string {
  const carga = rotuloCargaHorariaMinutos(snapshot.cargaHorariaMinutos);
  const data = dataPorExtensoPtBr(snapshot.dataRealizacao || snapshot.dataInicio);
  const horario =
    snapshot.horarioInicio && snapshot.horarioFim
      ? ` das ${snapshot.horarioInicio} às ${snapshot.horarioFim}`
      : "";
  const cpf = snapshot.colaboradorCpf || "não informado";
  const cargo = snapshot.colaboradorCargo || "não informado";
  const empresa = snapshot.empresaNome || "empresa empregadora";
  return (
    `Certificamos que ${snapshot.colaboradorNome}, portador(a) do CPF ${cpf}, ` +
    `no cargo de ${cargo}, da empresa ${empresa}` +
    `${snapshot.empresaDocumento ? ` (${snapshot.empresaDocumento})` : ""}, ` +
    `participou do treinamento ${snapshot.codigoNr} — ${snapshot.nomeTreinamento}, ` +
    `com carga horária de ${carga}, realizado no dia ${data}${horario}.`
  );
}

function rodapeDiscreto(doc: JsPDF, snapshot: SnapshotCertificadoNr) {
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.setTextColor(...MUTED);
  doc.text(
    `Emissão ${formatDateIsoToBR(snapshot.emitidoEm.slice(0, 10))} · Vencimento ${formatDateIsoToBR(
      snapshot.vencimentoEm
    )} · Certificado nº ${snapshot.numeroCertificado}`,
    PAGE_W / 2,
    PAGE_H - 7,
    { align: "center" }
  );
}

function desenharLogo(doc: JsPDF, logo: string | null, x: number, y: number) {
  if (!logo) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(...INK);
    doc.text(CERTIFICADO_NR_ORG_NAVARRO.nome, x, y + 8);
    return;
  }
  try {
    doc.addImage(logo, "PNG", x, y, 32, 20);
  } catch {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(...INK);
    doc.text(CERTIFICADO_NR_ORG_NAVARRO.nome, x, y + 8);
  }
}

function paginaCertificado(doc: JsPDF, snapshot: SnapshotCertificadoNr, logo: string | null) {
  desenharAcabamento(doc);

  doc.setTextColor(...INK);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(34);
  doc.text("CERTIFICADO", PAGE_W / 2, 42, { align: "center" });
  ornamentoDourado(doc, 48);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(...MUTED);
  doc.text("de conclusão de treinamento", PAGE_W / 2, 58, { align: "center" });

  const corpo = quebrar(doc, textoPrincipal(snapshot), 210);
  doc.setTextColor(...INK);
  doc.setFontSize(12);
  let y = 78;
  for (const linha of corpo) {
    // Destaca nome e treinamento com negrito em passagens simples
    doc.setFont("helvetica", "normal");
    doc.text(linha, PAGE_W / 2, y, { align: "center" });
    y += 6.2;
  }

  y = Math.max(y + 6, 128);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text(snapshot.colaboradorNome.toLocaleUpperCase("pt-BR"), PAGE_W / 2, y, {
    align: "center",
  });
  y += 6;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(...MUTED);
  doc.text(
    `${snapshot.codigoNr} — ${snapshot.nomeTreinamento}`,
    PAGE_W / 2,
    y,
    { align: "center", maxWidth: 220 }
  );

  desenharLogo(doc, logo, 22, PAGE_H - 58);
  doc.setTextColor(...INK);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(
    `São Paulo, ${dataPorExtensoPtBr(snapshot.dataRealizacao || snapshot.dataInicio)}`,
    PAGE_W - 22,
    PAGE_H - 48,
    { align: "right" }
  );

  const org = snapshot.organizacaoMinistrante || CERTIFICADO_NR_ORG_NAVARRO.nome;
  const responsavel =
    snapshot.responsavelTecnicoNome || CERTIFICADO_NR_ORG_NAVARRO.responsavelNome;
  const crea =
    snapshot.responsavelTecnicoQualificacao ||
    `CREA ${CERTIFICADO_NR_ORG_NAVARRO.crea}`;

  blocoAssinatura(doc, 36, PAGE_H - 28, 100, [org, responsavel, crea]);
  blocoAssinatura(doc, PAGE_W - 136, PAGE_H - 28, 100, [
    "Trabalhador / Empresa empregadora",
    snapshot.colaboradorNome,
    snapshot.empresaNome,
  ]);

  rodapeDiscreto(doc, snapshot);
}

function paginaConteudo(doc: JsPDF, snapshot: SnapshotCertificadoNr, logo: string | null) {
  doc.addPage();
  desenharAcabamento(doc);

  doc.setTextColor(...INK);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  doc.text("CONTEÚDO PROGRAMÁTICO", PAGE_W / 2, 36, { align: "center" });
  ornamentoDourado(doc, 42);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(...MUTED);
  doc.text(
    `${snapshot.codigoNr} — ${snapshot.nomeTreinamento} · ${rotuloCargaHorariaMinutos(
      snapshot.cargaHorariaMinutos
    )}`,
    PAGE_W / 2,
    52,
    { align: "center", maxWidth: 230 }
  );

  const topicos = topicosDoConteudo(snapshot.conteudoProgramatico);
  let y = 64;
  doc.setTextColor(...INK);
  doc.setFontSize(10);
  for (const topico of topicos) {
    const linhas = quebrar(doc, topico.replace(/;$/, ""), 230);
    for (const linha of linhas) {
      if (y > PAGE_H - 55) break;
      doc.text(linha, 34, y);
      y += 5.2;
    }
    y += 0.8;
  }

  desenharLogo(doc, logo, 22, PAGE_H - 58);
  doc.setTextColor(...INK);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(
    `São Paulo, ${dataPorExtensoPtBr(snapshot.dataRealizacao || snapshot.dataInicio)}`,
    PAGE_W - 22,
    PAGE_H - 48,
    { align: "right" }
  );

  const org = snapshot.organizacaoMinistrante || CERTIFICADO_NR_ORG_NAVARRO.nome;
  const responsavel =
    snapshot.responsavelTecnicoNome || CERTIFICADO_NR_ORG_NAVARRO.responsavelNome;
  const crea =
    snapshot.responsavelTecnicoQualificacao ||
    `CREA ${CERTIFICADO_NR_ORG_NAVARRO.crea}`;

  blocoAssinatura(doc, 36, PAGE_H - 28, 100, [org, responsavel, crea]);
  blocoAssinatura(doc, PAGE_W - 136, PAGE_H - 28, 100, [
    "Trabalhador / Empresa empregadora",
    snapshot.colaboradorNome,
    snapshot.empresaNome,
  ]);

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
