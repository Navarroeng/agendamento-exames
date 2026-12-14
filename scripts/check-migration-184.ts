/**
 * Confere a estrutura da migration 184 sem reaplicar o SQL.
 * Executar: npx tsx scripts/check-migration-184.ts
 */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

function loadEnvLocal(): Record<string, string> {
  const candidatos = [".env.local", "../agendamento-exames/.env.local"];
  for (const arquivo of candidatos) {
    try {
      const raw = readFileSync(arquivo, "utf8");
      const env: Record<string, string> = {};
      for (const line of raw.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const idx = trimmed.indexOf("=");
        if (idx <= 0) continue;
        const chave = trimmed.slice(0, idx).trim();
        let valor = trimmed.slice(idx + 1).trim();
        if (
          (valor.startsWith('"') && valor.endsWith('"')) ||
          (valor.startsWith("'") && valor.endsWith("'"))
        ) {
          valor = valor.slice(1, -1);
        }
        env[chave] = valor;
      }
      const url = env.NEXT_PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
      const key =
        env.SUPABASE_SERVICE_ROLE_KEY ||
        env.SUPABASE_SERVICE_KEY ||
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.SUPABASE_SERVICE_KEY ||
        env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
        "";
      if (url && key) {
        return {
          ...env,
          NEXT_PUBLIC_SUPABASE_URL: url,
          SUPABASE_SERVICE_ROLE_KEY: key,
        };
      }
    } catch {
      /* tenta próximo */
    }
  }
  return {};
}

async function main() {
  const env = loadEnvLocal();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.log("MISSING_ENV");
    process.exit(1);
  }

  const supabase = createClient(url, key, { auth: { persistSession: false } });
  let falhas = 0;

  const { data: amostra, error: exigErro } = await supabase
    .from("gestao_plataforma_colaborador_exigencias_rh")
    .select("id, cliente_id, colaborador_id, chave, nome, ativa, removido_em, restaurado_em, criado_por")
    .limit(5);
  if (exigErro) {
    console.log("EXIGENCIAS_TABELA_ERRO:", exigErro.message);
    falhas += 1;
  } else {
    console.log("EXIGENCIAS_TABELA_OK amostra=", (amostra ?? []).length);
  }

  const { error: eventosErro } = await supabase
    .from("gestao_plataforma_colaborador_exigencias_rh_eventos")
    .select("id, exigencia_id, acao, ator")
    .limit(1);
  if (eventosErro) {
    console.log("EVENTOS_TABELA_ERRO:", eventosErro.message);
    falhas += 1;
  } else {
    console.log("EVENTOS_TABELA_OK");
  }

  const { count, error: contagemErro } = await supabase
    .from("gestao_plataforma_colaborador_exigencias_rh")
    .select("id", { count: "exact", head: true });
  if (contagemErro) {
    console.log("EXIGENCIAS_CONTAGEM_ERRO:", contagemErro.message);
    falhas += 1;
  } else {
    console.log("EXIGENCIAS_TOTAL:", count ?? 0);
  }

  const { count: ativas, error: ativasErro } = await supabase
    .from("gestao_plataforma_colaborador_exigencias_rh")
    .select("id", { count: "exact", head: true })
    .eq("ativa", true);
  if (ativasErro) {
    console.log("EXIGENCIAS_ATIVAS_ERRO:", ativasErro.message);
  } else {
    console.log("EXIGENCIAS_ATIVAS:", ativas ?? 0);
  }

  const { data: chaves, error: chavesErro } = await supabase
    .from("gestao_plataforma_colaborador_exigencias_rh")
    .select("chave")
    .eq("ativa", true)
    .in("chave", [
      "aso_assinado",
      "comprovante_registro",
      "ficha_epis",
      "foto_3x4",
      "os",
      "rg",
      "cpf",
      "cnh",
    ])
    .limit(1000);
  if (chavesErro) {
    console.log("CHAVES_PADRAO_ERRO:", chavesErro.message);
  } else {
    const set = new Set((chaves ?? []).map((row) => String(row.chave)));
    console.log("CHAVES_PADRAO_PRESENTES:", Array.from(set).sort().join(","));
  }

  // personalizado no check de categoria: tenta select com filtro (não insere)
  const { error: docsErro } = await supabase
    .from("gestao_plataforma_documentos_rh")
    .select("id, categoria")
    .limit(1);
  if (docsErro) {
    console.log("DOCUMENTOS_RH_ERRO:", docsErro.message);
    falhas += 1;
  } else {
    console.log("DOCUMENTOS_RH_OK");
  }

  if (falhas > 0) {
    console.log("ESTRUTURA_INCOMPLETA");
    process.exit(2);
  }
  console.log("ESTRUTURA_184_OK");
}

main().catch((erro) => {
  console.error(erro instanceof Error ? erro.message : "ERRO");
  process.exit(1);
});
