/**
 * Aplica a migration 179 (remoção lógica de treinamentos NR).
 * Executar: npx tsx scripts/apply-migration-179.ts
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
      console.log(
        "ENV_INCOMPLETO:",
        arquivo,
        "url=",
        Boolean(url),
        "service=",
        Boolean(key)
      );
    } catch (erro) {
      console.log("ENV_READ_FAIL:", arquivo, String(erro));
      continue;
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
    join(process.cwd(), "supabase/migrations/179_gestao_plataforma_treinamentos_remocao.sql"),
    "utf8"
  );
  const supabase = createClient(url, key, { auth: { persistSession: false } });

  const { error: rpcErro } = await supabase.rpc("exec_sql", { query: sql });
  if (!rpcErro) {
    console.log("MIGRATION_179_APPLIED_VIA_RPC");
    process.exit(0);
  }

  console.log("RPC_EXEC_SQL_INDISPONIVEL:", rpcErro.message);

  const { error: colErro } = await supabase
    .from("gestao_plataforma_treinamentos")
    .select("id, removido_em, removido_por")
    .limit(1);

  if (colErro && /removido_em|removido_por|schema cache|column/i.test(colErro.message)) {
    console.log("COLUMNS_MISSING:", colErro.message);
    console.log(
      "APLIQUE_MANUALMENTE: rode o SQL de supabase/migrations/179_gestao_plataforma_treinamentos_remocao.sql no SQL Editor do Supabase."
    );
    process.exit(2);
  }

  if (colErro) {
    console.log("CHECK_ERRO:", colErro.message);
    process.exit(3);
  }

  console.log("COLUMNS_OK: removido_em/removido_por");
}

main().catch((erro) => {
  console.error(erro);
  process.exit(1);
});
