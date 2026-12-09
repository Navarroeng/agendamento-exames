/**
 * Confirma estrutura da migration 177 (treinamentos NR + vencimento_em).
 * Não altera registros. Executar: npx tsx scripts/check-migration-177.ts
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
        env[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
      }
      if (env.NEXT_PUBLIC_SUPABASE_URL && (env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY)) {
        return env;
      }
    } catch {
      continue;
    }
  }
  return {};
}

async function main() {
  const env = loadEnvLocal();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    console.log("MISSING_ENV");
    process.exit(1);
  }

  const usingService = Boolean(env.SUPABASE_SERVICE_ROLE_KEY);
  console.log("auth:", usingService ? "service_role" : "anon");
  const supabase = createClient(url, key);

  const { error: errTabela } = await supabase
    .from("gestao_plataforma_treinamentos")
    .select(
      "id, cliente_id, colaborador_id, situacao, proximo_treinamento_em, emitido_em, vencimento_em, numero_certificado, snapshot, arquivo_gerado_path, arquivo_assinado_path, arquivo_externo_path, vigente"
    )
    .limit(1);

  if (errTabela) {
    const msg = errTabela.message ?? "";
    if (/vencimento_em/i.test(msg)) {
      console.log("MIGRATION_177_MISSING_VENCIMENTO");
      console.log("NOTE:", msg);
      process.exit(2);
    }
    if (/gestao_plataforma_treinamentos|does not exist|schema cache/i.test(msg)) {
      console.log("MIGRATION_177_NOT_APPLIED");
      console.log("NOTE:", msg);
      process.exit(2);
    }
    console.log("MIGRATION_177_CHECK_INCONCLUSIVE");
    console.log("NOTE:", msg);
    process.exit(3);
  }

  console.log("TABLE_OK: gestao_plataforma_treinamentos com vencimento_em");

  const { data: helper, error: errHelper } = await supabase.rpc(
    "gestao_plataforma_treinamento_arquivo_publicado",
    { p_path: "00000000-0000-0000-0000-000000000000/treinamentos/x/y.pdf" }
  );
  if (errHelper) {
    console.log("HELPER_MISSING_OR_DENIED:", errHelper.message);
  } else {
    console.log("HELPER_OK: gestao_plataforma_treinamento_arquivo_publicado =>", helper);
  }

  const { error: errCurso } = await supabase
    .from("gestao_plataforma_cursos")
    .select("id, codigo, titulo_treinamento, conteudo_programatico, carga_horaria_minutos")
    .limit(1);
  if (errCurso) {
    console.log("CURSOS_COLS:", errCurso.message);
  } else {
    console.log("CURSOS_OK: colunas NR do catálogo selecionáveis");
  }

  console.log("MIGRATION_177_STRUCTURE_OK");
}

void main();
