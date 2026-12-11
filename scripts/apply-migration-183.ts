/**
 * Aplica a migration 183 (data de nascimento do agendamento).
 * Confirma a coluna antes de publicar o código que grava nela.
 * Executar: npx tsx scripts/apply-migration-183.ts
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
    join(process.cwd(), "supabase/migrations/183_agendamento_nascimento_calendario.sql"),
    "utf8"
  );
  const supabase = createClient(url, key, { auth: { persistSession: false } });

  const { error: rpcErro } = await supabase.rpc("exec_sql", { query: sql });
  if (!rpcErro) {
    console.log("MIGRATION_183_APPLIED_VIA_RPC");
  } else {
    console.log("RPC_EXEC_SQL_INDISPONIVEL:", rpcErro.message);
  }

  const { error: agErro } = await supabase
    .from("agendamentos")
    .select("id, data_nascimento")
    .limit(1);
  if (agErro) {
    console.log("AGENDAMENTOS_COLUNA:", agErro.message);
    process.exit(2);
  }

  const { error: cadErro } = await supabase
    .from("cliente_colaboradores")
    .select("id, data_nascimento")
    .limit(1);
  if (cadErro) {
    console.log("CADASTRO_COLUNA:", cadErro.message);
    process.exit(2);
  }

  const { data: checks, error: checkErro } = await supabase.rpc("exec_sql", {
    query: `
      select conrelid::regclass::text as tabela, conname
      from pg_constraint
      where conname in (
        'agendamentos_data_nascimento_calendario_check',
        'cliente_colaboradores_data_nascimento_calendario_check'
      )
      order by conname;
    `,
  });
  if (checkErro) {
    console.log("CHECK_CONSULTA:", checkErro.message);
  } else {
    console.log("CHECKS:", JSON.stringify(checks));
  }

  console.log("COLUNAS_OK");
}

main().catch((erro) => {
  console.error(erro instanceof Error ? erro.message : "ERRO");
  process.exit(1);
});
