/**
 * Aplica a migration 185 (índices do Portal AgroVias para agendamentos).
 * Executar: npx tsx scripts/apply-migration-185.ts
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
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

  const sql = readFileSync(
    join(process.cwd(), "supabase/migrations/185_portal_agrovias_agendamentos_indices.sql"),
    "utf8"
  );
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const { error } = await supabase.rpc("exec_sql", { query: sql });
  if (error) {
    console.log("RPC_EXEC_SQL_INDISPONIVEL:", error.message);
    process.exit(2);
  }
  console.log("MIGRATION_185_APPLIED_VIA_RPC");
}

main().catch((erro) => {
  console.error(erro);
  process.exit(1);
});
