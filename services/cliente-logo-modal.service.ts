import type { ClienteContratoConsulta } from "@/lib/cliente-contrato-atual";
import {
  pathLogoModalCliente,
  type LogoAprovacaoCliente,
} from "@/lib/cliente-logo-modal";
import { createClient } from "@/lib/supabase/client";
import { obterUrlOrcamentoOnboarding } from "@/services/orcamento-onboarding-storage.service";

type LinhaLogo = {
  orcamento_id?: string | null;
  possui_logo?: boolean | null;
  logo_path?: string | null;
};

async function logosPorOrcamento(
  orcamentoIds: string[]
): Promise<Map<string, LogoAprovacaoCliente>> {
  const ids = Array.from(new Set(orcamentoIds.map((id) => id.trim()).filter(Boolean)));
  const logos = new Map<string, LogoAprovacaoCliente>();
  if (ids.length === 0) return logos;

  const supabase = createClient();
  const { data, error } = await supabase
    .from("orcamento_aprovacoes")
    .select("orcamento_id, possui_logo, logo_path")
    .in("orcamento_id", ids);
  if (error) throw error;

  for (const linha of (data ?? []) as LinhaLogo[]) {
    const orcamentoId = String(linha.orcamento_id ?? "").trim();
    if (!orcamentoId) continue;
    const path = String(linha.logo_path ?? "").trim();
    const atual = logos.get(orcamentoId);
    if (atual?.logoPath && !path) continue;
    logos.set(orcamentoId, {
      possuiLogo:
        linha.possui_logo === true || linha.possui_logo === false
          ? linha.possui_logo
          : null,
      logoPath: path || null,
    });
  }
  return logos;
}

/** URL assinada do logo para o cabeçalho do modal. Null quando não há imagem. */
export async function urlLogoModalCliente(
  contratos: ClienteContratoConsulta[]
): Promise<string | null> {
  const orcamentoIds = contratos.map((contrato) => contrato.orcamento_id ?? "");
  const logos = await logosPorOrcamento(orcamentoIds);
  const path = pathLogoModalCliente(contratos, logos);
  if (!path) return null;
  return obterUrlOrcamentoOnboarding(path);
}
