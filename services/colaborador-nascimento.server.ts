/**
 * Lê a data de nascimento dos exames do cliente.
 * A coluna pode ainda não existir: nesse caso a recuperação fica vazia
 * e o cadastro continua disponível para preenchimento manual.
 */

import { lerTodosOsLotes } from "@/lib/consulta-lotes";
import {
  nascimentosRecuperadosPorLinha,
  type ExameNascimentoFonte,
  type LinhaNascimentoFonte,
} from "@/lib/colaborador-nascimento";
import { createAdminClient } from "@/lib/supabase/admin";

const SELECT_EXAME =
  "id, colaborador_cpf, data_agendamento, data_nascimento, status";

function colunaAusente(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === "42703" || error.code === "PGRST204") return true;
  return /data_nascimento/i.test(String(error.message ?? ""));
}

export async function listarNascimentosDeAgendamentos(
  clienteId: string
): Promise<ExameNascimentoFonte[]> {
  const id = clienteId.trim();
  if (!id) return [];
  const admin = createAdminClient();
  try {
    return await lerTodosOsLotes(async (from, to) => {
      const { data, error } = await admin
        .from("agendamentos")
        .select(SELECT_EXAME)
        .eq("cliente_id", id)
        .in("status", ["agendado", "aso_retido"])
        .order("id", { ascending: true })
        .range(from, to);
      if (colunaAusente(error)) return [];
      if (
        error?.code === "PGRST103" ||
        /range not satisfiable/i.test(String(error?.message ?? ""))
      ) {
        return [];
      }
      if (error) throw error;
      return (data ?? []) as ExameNascimentoFonte[];
    });
  } catch (error) {
    if (colunaAusente(error as { code?: string; message?: string })) return [];
    throw error;
  }
}

export async function nascimentosRecuperadosDoCliente(
  clienteId: string,
  linhas: readonly LinhaNascimentoFonte[]
): Promise<Map<string, string>> {
  if (linhas.length === 0) return new Map();
  const exames = await listarNascimentosDeAgendamentos(clienteId);
  return nascimentosRecuperadosPorLinha(linhas, exames);
}
