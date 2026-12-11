"use client";

import {
  publicarNascimentoAtualizado,
  type NascimentoAtualizadoDetalhe,
} from "@/lib/agendamento-nascimento";

export async function consultarNascimentoCadastro(
  clienteId: string,
  cpf: string
): Promise<string | null> {
  const params = new URLSearchParams({
    clienteId,
    cpf,
  });
  const resposta = await fetch(
    `/api/agendamentos/data-nascimento?${params.toString()}`,
    { cache: "no-store" }
  );
  const json = (await resposta.json().catch(() => ({}))) as {
    dataNascimento?: string | null;
    error?: string;
  };
  if (!resposta.ok) {
    throw new Error(json.error || "Não foi possível ler a data de nascimento.");
  }
  return json.dataNascimento ?? null;
}

export async function gravarNascimentoCadastroRemoto(input: {
  clienteId: string;
  cpf?: string | null;
  agendamentoId?: string | null;
  dataNascimento: string | null;
}): Promise<
  | { ok: true; anterior: string | null; dataNascimento: string | null }
  | { ok: false; error: string }
> {
  const resposta = await fetch("/api/agendamentos/data-nascimento", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const json = (await resposta.json().catch(() => ({}))) as {
    ok?: boolean;
    anterior?: string | null;
    dataNascimento?: string | null;
    error?: string;
  };
  if (!resposta.ok || !json.ok) {
    return {
      ok: false,
      error:
        json.error ||
        "Não foi possível gravar a data de nascimento no cadastro do colaborador.",
    };
  }
  return {
    ok: true,
    anterior: json.anterior ?? null,
    dataNascimento: json.dataNascimento ?? null,
  };
}

export function anunciarNascimentoAtualizado(
  detalhe: NascimentoAtualizadoDetalhe
): void {
  publicarNascimentoAtualizado(detalhe);
}
