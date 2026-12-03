/**
 * Lê a data de nascimento dos exames e das campanhas do cliente.
 * Coluna ausente deixa a recuperação vazia. O cadastro continua manual.
 */

import { lerTodosOsLotes } from "@/lib/consulta-lotes";
import {
  nascimentosRecuperadosPorLinha,
  type ExameNascimentoFonte,
  type LinhaNascimentoFonte,
  type NascimentoResolvido,
  type ParticipanteNascimentoFonte,
} from "@/lib/colaborador-nascimento";
import { createAdminClient } from "@/lib/supabase/admin";

const SELECT_EXAME =
  "id, colaborador_cpf, data_agendamento, data_nascimento, status";
const SELECT_PARTICIPANTE = "cliente_id, cpf, data_nascimento, removido_em";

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

export async function listarNascimentosDeParticipantes(
  clienteId: string
): Promise<ParticipanteNascimentoFonte[]> {
  const id = clienteId.trim();
  if (!id) return [];
  const admin = createAdminClient();
  try {
    return await lerTodosOsLotes(async (from, to) => {
      const { data, error } = await admin
        .from("riscos_campanha_participantes")
        .select(SELECT_PARTICIPANTE)
        .eq("cliente_id", id)
        .is("removido_em", null)
        .not("data_nascimento", "is", null)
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
      return (data ?? []) as ParticipanteNascimentoFonte[];
    });
  } catch (error) {
    if (colunaAusente(error as { code?: string; message?: string })) return [];
    throw error;
  }
}

export async function nascimentosRecuperadosDoCliente(
  clienteId: string,
  linhas: readonly LinhaNascimentoFonte[]
): Promise<Map<string, NascimentoResolvido>> {
  if (linhas.length === 0) return new Map();
  const [exames, participantes] = await Promise.all([
    listarNascimentosDeAgendamentos(clienteId),
    listarNascimentosDeParticipantes(clienteId),
  ]);
  return nascimentosRecuperadosPorLinha(linhas, exames, participantes, clienteId);
}
