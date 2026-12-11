import "server-only";

import { isValidCPF, normalizeCpfDigits } from "@/lib/cpf";
import {
  dataNascimentoIso,
  MSG_NASCIMENTO_CADASTRO,
  MSG_NASCIMENTO_SEM_VINCULO,
} from "@/lib/agendamento-nascimento";
import { limparRosterPortalCache } from "@/lib/portal-agrovias-throttle.server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sincronizarFichaAposEdicao } from "@/services/riscos-lista-colaboradores.server";

type FichaNascimentoRow = {
  id: string;
  cpfVinculo: string;
  cpfCadastro: string | null;
  dataNascimento: string | null;
};

export type GravacaoNascimentoCadastro =
  | { ok: true; anterior: string | null; dataNascimento: string | null }
  | { ok: false; error: string; status: number };

function cpfDaPessoa(value: string | null | undefined): string | null {
  const digits = normalizeCpfDigits(value);
  return isValidCPF(digits) ? digits : null;
}

function isoDaFicha(value: string | null | undefined): string | null {
  return dataNascimentoIso(value).iso;
}

export async function listarFichasNascimento(
  clienteId: string
): Promise<FichaNascimentoRow[]> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("cliente_colaboradores")
    .select("id, cpf_vinculo, cpf_cadastro, data_nascimento")
    .eq("cliente_id", clienteId);
  if (error) throw error;
  return (data ?? []).map((row) => ({
    id: String(row.id),
    cpfVinculo: String(row.cpf_vinculo ?? ""),
    cpfCadastro: row.cpf_cadastro ? String(row.cpf_cadastro) : null,
    dataNascimento: row.data_nascimento
      ? String(row.data_nascimento).slice(0, 10)
      : null,
  }));
}

export function escolherFichaNascimento(
  fichas: readonly FichaNascimentoRow[],
  cpf: string | null,
  agendamentoId: string | null
): FichaNascimentoRow | null {
  if (cpf) {
    const exata = fichas.find(
      (ficha) =>
        cpfDaPessoa(ficha.cpfVinculo) === cpf || ficha.cpfVinculo.trim() === cpf
    );
    if (exata) return exata;
    const peloCadastro = fichas.filter(
      (ficha) => cpfDaPessoa(ficha.cpfCadastro) === cpf
    );
    return peloCadastro.length === 1 ? peloCadastro[0] : null;
  }
  const id = String(agendamentoId ?? "").trim();
  if (!id) return null;
  const chave = `semcpf:ag:${id}`;
  return fichas.find((ficha) => ficha.cpfVinculo.trim() === chave) ?? null;
}

export async function lerNascimentoDoCadastro(input: {
  clienteId: string;
  cpf?: string | null;
  colaboradorId?: string | null;
  agendamentoId?: string | null;
}): Promise<string | null> {
  const fichas = await listarFichasNascimento(input.clienteId);
  const cpf = cpfDaPessoa(input.cpf);
  const colaboradorId = String(input.colaboradorId ?? "").trim();
  const porId = colaboradorId
    ? fichas.find(
        (ficha) =>
          ficha.id === colaboradorId || ficha.cpfVinculo.trim() === colaboradorId
      )
    : undefined;
  const ficha =
    porId ??
    escolherFichaNascimento(fichas, cpf, input.agendamentoId ?? null);
  return isoDaFicha(ficha?.dataNascimento);
}

async function gravarIsoNaFicha(input: {
  clienteId: string;
  ficha: FichaNascimentoRow | null;
  cpf: string | null;
  agendamentoId: string | null;
  iso: string | null;
}): Promise<void> {
  if (!input.iso) {
    if (!input.ficha) return;
    const admin = createAdminClient();
    const { error } = await admin
      .from("cliente_colaboradores")
      .update({ data_nascimento: null })
      .eq("id", input.ficha.id)
      .eq("cliente_id", input.clienteId);
    if (error) throw error;
    return;
  }

  const vinculo =
    input.ficha?.cpfVinculo.trim() ||
    input.cpf ||
    (input.agendamentoId ? `semcpf:ag:${input.agendamentoId}` : "");
  if (!vinculo) throw new Error(MSG_NASCIMENTO_SEM_VINCULO);

  await sincronizarFichaAposEdicao({
    clienteId: input.clienteId,
    vinculoAnterior: vinculo,
    colaboradorId: input.ficha?.id ?? null,
    dataNascimento: input.iso,
    linhas: [],
    cpfNovo: input.cpf,
  });
}

export async function gravarNascimentoNoCadastro(input: {
  clienteId: string;
  cpf?: string | null;
  agendamentoId?: string | null;
  dataNascimento: string | null;
}): Promise<GravacaoNascimentoCadastro> {
  const clienteId = input.clienteId.trim();
  const cpf = cpfDaPessoa(input.cpf);
  const agendamentoId = String(input.agendamentoId ?? "").trim() || null;
  if (!cpf && !agendamentoId) {
    return { ok: false, error: MSG_NASCIMENTO_SEM_VINCULO, status: 400 };
  }

  const convertido = dataNascimentoIso(input.dataNascimento);
  if (convertido.erro) {
    return { ok: false, error: convertido.erro, status: 400 };
  }

  let fichas: FichaNascimentoRow[];
  try {
    fichas = await listarFichasNascimento(clienteId);
  } catch (error) {
    console.error("[nascimento] leitura do cadastro", error);
    return { ok: false, error: MSG_NASCIMENTO_CADASTRO, status: 500 };
  }

  const ficha = escolherFichaNascimento(fichas, cpf, agendamentoId);
  if (!cpf && !ficha) {
    return { ok: false, error: MSG_NASCIMENTO_SEM_VINCULO, status: 400 };
  }
  if (
    cpf &&
    !ficha &&
    fichas.filter((item) => cpfDaPessoa(item.cpfCadastro) === cpf).length > 1
  ) {
    return { ok: false, error: MSG_NASCIMENTO_SEM_VINCULO, status: 409 };
  }

  const anterior = isoDaFicha(ficha?.dataNascimento);
  try {
    await gravarIsoNaFicha({
      clienteId,
      ficha,
      cpf,
      agendamentoId,
      iso: convertido.iso,
    });
  } catch (error) {
    console.error("[nascimento] gravacao do cadastro", error);
    if (ficha && anterior !== convertido.iso) {
      try {
        await gravarIsoNaFicha({
          clienteId,
          ficha,
          cpf,
          agendamentoId,
          iso: anterior,
        });
      } catch (restaError) {
        console.error("[nascimento] reversao do cadastro", restaError);
      }
    }
    const message =
      error instanceof Error && error.message === MSG_NASCIMENTO_SEM_VINCULO
        ? error.message
        : MSG_NASCIMENTO_CADASTRO;
    return { ok: false, error: message, status: 500 };
  }

  limparRosterPortalCache(clienteId);
  return { ok: true, anterior, dataNascimento: convertido.iso };
}
