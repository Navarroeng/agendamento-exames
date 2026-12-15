import "server-only";

import {
  chaveClinicaPortal,
  mapearEnderecoClinicaPortal,
  type EnderecoClinicaPortal,
} from "@/lib/portal-agrovias-agendamentos";
import { createAdminClient } from "@/lib/supabase/admin";

/** Campos reais de clinicas — sem complemento (coluna inexistente; derrubava o SELECT). */
const SELECT_CLINICA_ENDERECO =
  "id, nome_fantasia, razao_social, rua, numero, bairro, cidade, estado, cep, tipo_atendimento";
const SELECT_CLINICA_ENDERECO_SEM_TIPO =
  "id, nome_fantasia, razao_social, rua, numero, bairro, cidade, estado, cep";

type AdminClient = ReturnType<typeof createAdminClient>;

export type AgendamentoClinicaRef = {
  clinicaId?: string | null;
  clinicaNome?: string | null;
};

function colunaClinicaAusente(erro: { message?: string; code?: string } | null | undefined): boolean {
  const msg = String(erro?.message ?? "").toLowerCase();
  return erro?.code === "42703" || msg.includes("does not exist") || msg.includes("column");
}

async function selecionarClinicasPortal(
  admin: AdminClient,
  filtro: { ids?: string[]; ativas?: boolean }
): Promise<{ data: Record<string, unknown>[]; error: { message?: string; code?: string } | null }> {
  const ids = (filtro.ids ?? []).filter(Boolean).slice(0, 200);
  if (!ids.length && !filtro.ativas) return { data: [], error: null };

  const primaria = ids.length
    ? admin.from("clinicas").select(SELECT_CLINICA_ENDERECO).in("id", ids)
    : admin.from("clinicas").select(SELECT_CLINICA_ENDERECO).eq("status", "ativa").limit(500);
  const res = await primaria;
  if (!res.error) {
    return { data: (res.data ?? []) as Record<string, unknown>[], error: null };
  }
  if (!colunaClinicaAusente(res.error)) {
    return { data: [], error: res.error };
  }
  console.error("[portal-agrovias] clinicas select fallback", res.error.message);
  const fallback = ids.length
    ? admin.from("clinicas").select(SELECT_CLINICA_ENDERECO_SEM_TIPO).in("id", ids)
    : admin.from("clinicas").select(SELECT_CLINICA_ENDERECO_SEM_TIPO).eq("status", "ativa").limit(500);
  const segundo = await fallback;
  return {
    data: (segundo.data ?? []) as Record<string, unknown>[],
    error: segundo.error,
  };
}

/**
 * Resolve endereços em lote: primeiro por clinica_id, depois fallback por nome
 * normalizado (muitos agendamentos têm clinica_nome sem clinica_id).
 */
export async function carregarEnderecosClinicasPortal(
  admin: AdminClient,
  agendamentos: readonly AgendamentoClinicaRef[]
): Promise<{
  porId: Map<string, EnderecoClinicaPortal | null>;
  porNome: Map<string, EnderecoClinicaPortal | null>;
  erroConsulta: boolean;
}> {
  const ids = Array.from(
    new Set(agendamentos.map((item) => String(item.clinicaId ?? "").trim()).filter(Boolean))
  );
  const nomes = Array.from(
    new Set(agendamentos.map((item) => String(item.clinicaNome ?? "").trim()).filter(Boolean))
  );

  const porId = new Map<string, EnderecoClinicaPortal | null>();
  for (const id of ids) porId.set(id, null);

  let erroConsulta = false;
  if (ids.length) {
    const porIdRes = await selecionarClinicasPortal(admin, { ids });
    if (porIdRes.error) {
      console.error("[portal-agrovias] clinicas por id", porIdRes.error.message);
      erroConsulta = true;
    }
    for (const row of porIdRes.data) {
      const id = String(row.id ?? "").trim();
      if (id) porId.set(id, mapearEnderecoClinicaPortal(row));
    }
  }

  const precisaNome =
    nomes.length > 0 &&
    agendamentos.some((item) => {
      const id = String(item.clinicaId ?? "").trim();
      if (id && porId.get(id)) return false;
      return Boolean(String(item.clinicaNome ?? "").trim());
    });

  const porNome = new Map<string, EnderecoClinicaPortal | null>();
  for (const nome of nomes) porNome.set(nome, null);

  if (precisaNome) {
    const porNomeRes = await selecionarClinicasPortal(admin, { ativas: true });
    if (porNomeRes.error) {
      console.error("[portal-agrovias] clinicas por nome", porNomeRes.error.message);
      erroConsulta = true;
    } else {
      const indice = porNomeRes.data.map((row) => ({
        fantasia: chaveClinicaPortal(row.nome_fantasia ? String(row.nome_fantasia) : ""),
        razao: chaveClinicaPortal(row.razao_social ? String(row.razao_social) : ""),
        endereco: mapearEnderecoClinicaPortal(row),
      }));
      for (const nome of nomes) {
        const alvo = chaveClinicaPortal(nome);
        if (!alvo) continue;
        const achadas = indice.filter((item) => item.fantasia === alvo || item.razao === alvo);
        // Só usa o fallback quando a correspondência é única; ambíguo → null.
        porNome.set(nome, achadas.length === 1 ? achadas[0]?.endereco ?? null : null);
      }
    }
  }

  return { porId, porNome, erroConsulta };
}
