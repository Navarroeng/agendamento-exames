import "server-only";

import { todayIsoSaoPaulo } from "@/lib/agendamento-datetime";
import {
  deduplicarAsosPorAgendamento,
  filtrarLinhasAsosLiberados,
  montarLinhasAsosLiberados,
  paginarLinhasAsosLiberados,
  type PeriodoLiberacaoAso,
  type AsoLiberadoFonte,
  type AgendamentoAsoLiberadoFonte,
} from "@/lib/portal-asos-liberados";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolverAcessoExternoAgrovias } from "@/services/acesso-externo-agrovias.server";

type ErroPostgrest = { code?: string; message?: string } | null;

function tabelaAusente(error: ErroPostgrest): boolean {
  return (
    error?.code === "42P01" ||
    error?.code === "42703" ||
    /does not exist|schema cache|não existe/i.test(error?.message ?? "")
  );
}

function periodoValido(valor: string): PeriodoLiberacaoAso {
  if (valor === "30" || valor === "90" || valor === "ano" || valor === "todas") return valor;
  return "todas";
}

async function carregarFontesAsosLiberados(clienteId: string): Promise<
  | { ok: true; publicados: AsoLiberadoFonte[]; agendamentos: AgendamentoAsoLiberadoFonte[] }
  | { ok: false; status: number; error: string }
> {
  const admin = createAdminClient();
  const [asosRes, agendamentosRes] = await Promise.all([
    admin
      .from("gestao_plataforma_asos_publicados")
      .select("id, agendamento_id, arquivo_nome, publicado_em")
      .eq("cliente_id", clienteId)
      .order("publicado_em", { ascending: false }),
    admin
      .from("agendamentos")
      .select("id, colaborador, aso, data_agendamento, status")
      .eq("cliente_id", clienteId),
  ]);

  if (asosRes.error) {
    if (tabelaAusente(asosRes.error)) {
      return { ok: true, publicados: [], agendamentos: [] };
    }
    console.error("[portal-asos-liberados] publicados", asosRes.error.message);
    return { ok: false, status: 503, error: "Não foi possível carregar os ASOs liberados." };
  }
  if (agendamentosRes.error) {
    console.error("[portal-asos-liberados] agendamentos", agendamentosRes.error.message);
    return { ok: false, status: 503, error: "Não foi possível carregar os ASOs liberados." };
  }

  const publicados: AsoLiberadoFonte[] = ((asosRes.data ?? []) as Record<string, unknown>[]).map(
    (row) => ({
      id: String(row.id),
      agendamentoId: String(row.agendamento_id ?? ""),
      arquivoNome: String(row.arquivo_nome ?? "aso.pdf"),
      publicadoEm: row.publicado_em ? String(row.publicado_em) : null,
    })
  );
  const agendamentos: AgendamentoAsoLiberadoFonte[] = (
    (agendamentosRes.data ?? []) as Record<string, unknown>[]
  ).map((row) => ({
    id: String(row.id),
    colaborador: String(row.colaborador ?? "").trim(),
    aso: String(row.aso ?? "").trim(),
    data: row.data_agendamento ? String(row.data_agendamento).slice(0, 10) : null,
    status: row.status ? String(row.status) : null,
  }));

  return { ok: true, publicados, agendamentos };
}

/** Contagem para o card da Visão — sem URLs assinadas. null = falha. */
export async function contarAsosLiberadosPortal(
  clienteId: string
): Promise<number | null> {
  const fontes = await carregarFontesAsosLiberados(clienteId);
  if (!fontes.ok) return null;
  return montarLinhasAsosLiberados({
    publicados: fontes.publicados,
    agendamentos: fontes.agendamentos,
  }).length;
}

export async function listarAsosLiberadosPortal(params: {
  busca?: string;
  periodo?: string;
  pagina?: number;
  porPagina?: number;
}) {
  const acesso = await resolverAcessoExternoAgrovias();
  if (!acesso.ok) return acesso;

  const fontes = await carregarFontesAsosLiberados(acesso.acesso.clienteId);
  if (!fontes.ok) return fontes;

  const hoje = todayIsoSaoPaulo();
  const todas = montarLinhasAsosLiberados({
    publicados: fontes.publicados,
    agendamentos: fontes.agendamentos,
  });
  const periodo = periodoValido(String(params.periodo ?? "todas"));
  const filtradas = filtrarLinhasAsosLiberados({
    linhas: todas,
    busca: String(params.busca ?? ""),
    periodo,
    hoje,
  });
  const pagina = paginarLinhasAsosLiberados({
    linhas: filtradas,
    pagina: Number(params.pagina) || 1,
    porPagina: Number(params.porPagina) || 20,
  });

  return {
    ok: true as const,
    totalGeral: todas.length,
    totalFiltrado: filtradas.length,
    pagina: pagina.pagina,
    temMais: pagina.temMais,
    itens: pagina.itens,
    periodo,
  };
}

/** Expõe dedupe para testes/serviços sem reexport circular. */
export function vigentesPublicados(publicados: readonly AsoLiberadoFonte[]) {
  return deduplicarAsosPorAgendamento(publicados);
}
