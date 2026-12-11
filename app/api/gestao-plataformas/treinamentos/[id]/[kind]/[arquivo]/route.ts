import { NextResponse } from "next/server";
import { contentDispositionCertificado } from "@/lib/certificado-nome-arquivo";
import { requireClientesStaffActor } from "@/services/colaborador-movimentacoes.server";
import { baixarArquivoTreinamento } from "@/services/gestao-plataforma-treinamentos.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type KindArquivo = "gerado" | "assinado" | "externo";

function validarKind(valor: string): KindArquivo | null {
  if (valor === "gerado" || valor === "assinado" || valor === "externo") return valor;
  return null;
}

/**
 * Entrega autenticada do PDF/anexo de treinamento com o nome amigável também no último segmento da URL.
 * Isso garante que o visualizador nativo de PDF do Chrome/Edge exiba e sugira o nome padronizado
 * tanto no cabeçalho do viewer quanto ao clicar na seta de download da barra do visualizador.
 *
 * O nome devolvido em Content-Disposition é sempre recalculado no servidor a partir dos dados
 * preservados da emissão (nunca confia no segmento [arquivo] vindo do cliente).
 */
export async function GET(
  request: Request,
  context: { params: { id: string; kind: string; arquivo: string } }
) {
  try {
    const staff = await requireClientesStaffActor();
    if (!staff.ok) {
      return NextResponse.json({ error: staff.error }, { status: staff.status });
    }

    const id = String(context.params?.id ?? "").trim();
    const kind = validarKind(String(context.params?.kind ?? "").trim());
    if (!id || !kind) {
      return NextResponse.json({ error: "Parâmetros inválidos." }, { status: 400 });
    }

    const url = new URL(request.url);
    const baixar = url.searchParams.get("baixar") === "1";
    const versaoParam = url.searchParams.get("versao");
    const versao = versaoParam ? Number(versaoParam) : null;

    const arquivo = await baixarArquivoTreinamento({
      id,
      kind,
      versao: Number.isInteger(versao) && (versao as number) >= 1 ? versao : null,
    });
    if (!arquivo.ok) {
      return NextResponse.json({ error: arquivo.error }, { status: arquivo.status });
    }

    return new NextResponse(Buffer.from(arquivo.bytes), {
      status: 200,
      headers: {
        "Content-Type": arquivo.contentType || "application/pdf",
        "Content-Disposition": contentDispositionCertificado(
          arquivo.nomeArquivo,
          baixar ? "attachment" : "inline"
        ),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("[api/gestao-plataformas/treinamentos/[id]/[kind]/[arquivo]] GET", err);
    return NextResponse.json(
      { error: "Não foi possível carregar o arquivo do certificado." },
      { status: 500 }
    );
  }
}
