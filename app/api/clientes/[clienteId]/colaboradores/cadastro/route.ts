import { NextResponse } from "next/server";
import { parseDataNascimentoBr } from "@/lib/date-br";
import { isUuid } from "@/lib/colaborador-movimentacoes";
import { requireClientesStaffActor } from "@/services/colaborador-movimentacoes.server";
import { salvarCadastroColaborador } from "@/services/colaborador-cadastro.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/clientes/[clienteId]/colaboradores/cadastro
 * Corrige o cadastro e replica nos vínculos já existentes da empresa.
 */
export async function POST(
  request: Request,
  context: { params: { clienteId: string } }
) {
  try {
    const staff = await requireClientesStaffActor();
    if (!staff.ok) {
      return NextResponse.json({ error: staff.error }, { status: staff.status });
    }

    const clienteId = String(context.params.clienteId ?? "").trim();
    if (!isUuid(clienteId)) {
      return NextResponse.json({ error: "Cliente inválido." }, { status: 400 });
    }

    let body: {
      cpfAtual?: string | null;
      agendamentoId?: string | null;
      vagaId?: string | null;
      cadastroId?: string | null;
      nome?: string;
      cpf?: string | null;
      cargo?: string | null;
      dataAdmissao?: string | null;
      dataNascimento?: string | null;
      vinculoId?: string | null;
      colaboradorId?: string | null;
      dataDesligamento?: string | null;
      desligamentoMovimentacaoId?: string | null;
      usuarioNome?: string;
      usuarioEmail?: string;
    } = {};
    try {
      body = (await request.json()) as typeof body;
    } catch {
      body = {};
    }
    void body.usuarioNome;
    void body.usuarioEmail;

    let dataNascimento: string | null | undefined;
    if (body.dataNascimento !== undefined && body.dataNascimento !== null) {
      const informado = String(body.dataNascimento).trim();
      if (!informado) {
        dataNascimento = null;
      } else {
        const parsed = parseDataNascimentoBr(informado);
        if (!parsed) {
          return NextResponse.json(
            {
              error:
                "Informe a data de nascimento no formato DD/MM/AAAA ou deixe o campo em branco.",
            },
            { status: 400 }
          );
        }
        dataNascimento = parsed;
      }
    } else if (body.dataNascimento === null) {
      dataNascimento = null;
    }

    const result = await salvarCadastroColaborador({
      clienteId,
      identidade: {
        cpf: body.cpfAtual ?? null,
        agendamentoId: body.agendamentoId ?? null,
        vagaId: body.vagaId ?? null,
        cadastroId: body.cadastroId ?? null,
      },
      nome: String(body.nome ?? ""),
      cpf: body.cpf ?? null,
      cargo: body.cargo ?? null,
      dataAdmissao: body.dataAdmissao ?? null,
      dataNascimento,
      vinculoAnterior: body.vinculoId ?? null,
      colaboradorFichaId: body.colaboradorId ?? null,
      dataDesligamento: body.dataDesligamento ?? null,
      desligamentoMovimentacaoId: body.desligamentoMovimentacaoId ?? null,
      actor: staff.actor,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({
      ok: true,
      colaboradores: result.colaboradores,
      resumo: result.resumo,
    });
  } catch (err) {
    console.error("[api/clientes/colaboradores/cadastro]", err);
    return NextResponse.json(
      { error: "Não foi possível salvar o colaborador." },
      { status: 500 }
    );
  }
}
