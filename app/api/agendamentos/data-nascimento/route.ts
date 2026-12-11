import { NextResponse } from "next/server";
import { isUuid } from "@/lib/colaborador-movimentacoes";
import { dataNascimentoIso } from "@/lib/agendamento-nascimento";
import { requireClientesStaffActor } from "@/services/colaborador-movimentacoes.server";
import {
  gravarNascimentoNoCadastro,
  lerNascimentoDoCadastro,
} from "@/services/agendamento-nascimento.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const staff = await requireClientesStaffActor();
  if (!staff.ok) {
    return NextResponse.json({ error: staff.error }, { status: staff.status });
  }

  const params = new URL(request.url).searchParams;
  const clienteId = params.get("clienteId")?.trim() ?? "";
  if (!isUuid(clienteId)) {
    return NextResponse.json({ error: "Cliente inválido." }, { status: 400 });
  }

  try {
    const dataNascimento = await lerNascimentoDoCadastro({
      clienteId,
      cpf: params.get("cpf"),
      agendamentoId: params.get("agendamentoId"),
    });
    return NextResponse.json({ ok: true, dataNascimento });
  } catch (error) {
    console.error("[api/agendamentos/data-nascimento] GET", error);
    return NextResponse.json(
      { error: "Não foi possível ler a data de nascimento." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const staff = await requireClientesStaffActor();
  if (!staff.ok) {
    return NextResponse.json({ error: staff.error }, { status: staff.status });
  }

  let body: {
    clienteId?: string;
    cpf?: string | null;
    agendamentoId?: string | null;
    dataNascimento?: string | null;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const clienteId = String(body.clienteId ?? "").trim();
  if (!isUuid(clienteId)) {
    return NextResponse.json({ error: "Cliente inválido." }, { status: 400 });
  }

  if (body.dataNascimento) {
    const convertido = dataNascimentoIso(body.dataNascimento);
    if (convertido.erro || !convertido.iso) {
      return NextResponse.json(
        {
          error:
            convertido.erro ??
            "Informe uma data de nascimento válida no formato DD/MM/AAAA.",
        },
        { status: 400 }
      );
    }
  }

  const resultado = await gravarNascimentoNoCadastro({
    clienteId,
    cpf: body.cpf,
    agendamentoId: body.agendamentoId,
    dataNascimento: body.dataNascimento ?? null,
  });
  if (!resultado.ok) {
    return NextResponse.json(
      { error: resultado.error },
      { status: resultado.status }
    );
  }
  return NextResponse.json({
    ok: true,
    anterior: resultado.anterior,
    dataNascimento: resultado.dataNascimento,
  });
}
