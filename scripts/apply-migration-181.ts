/**
 * Aplica a migration 181 (cobrança de treinamentos na fatura de clientes).
 * Executar: npx tsx scripts/apply-migration-181.ts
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
      console.log("ENV_INCOMPLETO:", arquivo, "url=", Boolean(url), "service=", Boolean(key));
    } catch (erro) {
      console.log("ENV_READ_FAIL:", arquivo, String(erro));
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
    join(process.cwd(), "supabase/migrations/181_treinamentos_faturamento.sql"),
    "utf8"
  );
  const supabase = createClient(url, key, { auth: { persistSession: false } });

  const { error: rpcErro } = await supabase.rpc("exec_sql", { query: sql });
  if (!rpcErro) {
    console.log("MIGRATION_181_APPLIED_VIA_RPC");
  } else {
    console.log("RPC_EXEC_SQL_INDISPONIVEL:", rpcErro.message);
  }

  const { error: colErro } = await supabase
    .from("gestao_plataforma_treinamentos")
    .select("id, situacao_financeira, valor_cobrado_centavos, fatura_ativa_id")
    .limit(1);

  if (colErro && /situacao_financeira|valor_cobrado_centavos|fatura_ativa_id|schema cache|column/i.test(colErro.message)) {
    console.log("COLUMNS_MISSING:", colErro.message);
    console.log(
      "APLIQUE_MANUALMENTE: rode o SQL de supabase/migrations/181_treinamentos_faturamento.sql no SQL Editor do Supabase."
    );
    process.exit(2);
  }
  if (colErro) {
    console.log("CHECK_ERRO:", colErro.message);
    process.exit(3);
  }

  const { error: fnErro } = await supabase.rpc("salvar_fatura_cliente_atomica", { p_payload: {} });
  if (fnErro && /schema cache|Could not find the function|PGRST202/i.test(fnErro.message)) {
    console.log("RPC_AUSENTE:", fnErro.message);
    process.exit(2);
  }
  console.log("COLUMNS_OK");
  console.log("RPC_PRESENTE:", fnErro ? fnErro.message : "sem erro");
}

main().catch((erro) => {
  console.error(erro);
  process.exit(1);
});
