/**
 * Aplica a migration 178 (NR06 + horários) via SQL no Postgres do projeto.
 * Não altera certificados já emitidos. Executar: npx tsx scripts/apply-migration-178.ts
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
        env[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
      }
      if (env.NEXT_PUBLIC_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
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
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.log("MISSING_ENV");
    process.exit(1);
  }

  const sql = readFileSync(
    join(process.cwd(), "supabase/migrations/178_nr06_epi_modelo_navarro.sql"),
    "utf8"
  );
  const supabase = createClient(url, key, { auth: { persistSession: false } });

  // Tenta via RPC exec_sql se existir; senão valida estrutura e atualiza pelo client.
  const { error: rpcErro } = await supabase.rpc("exec_sql", { query: sql });
  if (!rpcErro) {
    console.log("MIGRATION_178_APPLIED_VIA_RPC");
    process.exit(0);
  }

  console.log("RPC_EXEC_SQL_INDISPONIVEL:", rpcErro.message);

  // Fallback: colunas + update do catálogo NR06 via client.
  const { error: colErro } = await supabase
    .from("gestao_plataforma_treinamentos")
    .select("id, horario_inicio, horario_fim")
    .limit(1);

  if (colErro && /horario_inicio|horario_fim|schema cache|column/i.test(colErro.message)) {
    console.log("COLUMNS_MISSING:", colErro.message);
    console.log(
      "APLIQUE_MANUALMENTE: rode o SQL de supabase/migrations/178_nr06_epi_modelo_navarro.sql no SQL Editor do Supabase."
    );
    process.exit(2);
  }

  const { data: clienteId, error: idErro } = await supabase.rpc("cliente_gestao_plataformas_id");
  if (idErro || !clienteId) {
    console.log("CLIENTE_ID_FALHOU:", idErro?.message);
    process.exit(3);
  }

  const { data: cursos, error: cursosErro } = await supabase
    .from("gestao_plataforma_cursos")
    .select("id, codigo, nome, titulo_treinamento, carga_horaria_minutos, conteudo_programatico")
    .eq("cliente_id", clienteId)
    .is("inativado_em", null);

  if (cursosErro) {
    console.log("CURSOS_ERRO:", cursosErro.message);
    process.exit(4);
  }

  const alvo = (cursos ?? []).find((curso) => {
    const chave = String(curso.codigo || curso.nome || "")
      .toUpperCase()
      .replace(/[\s._-]+/g, "");
    return chave === "NR06";
  });

  if (!alvo) {
    console.log("NR06_NAO_ENCONTRADA");
    process.exit(5);
  }

  const conteudo = [
    "1. Apresentação da NR-06 – Equipamento de Proteção Individual (EPI);",
    "2. Conceitos e importância da utilização dos EPIs;",
    "3. Responsabilidades da organização e dos trabalhadores;",
    "4. Identificação dos riscos ocupacionais e EPIs aplicáveis;",
    "5. Tipos de EPI e suas respectivas finalidades;",
    "6. Certificado de Aprovação – CA;",
    "7. Descrição dos equipamentos e seus componentes;",
    "8. Riscos ocupacionais contra os quais os EPIs oferecem proteção;",
    "9. Restrições e limitações de proteção dos EPIs;",
    "10. Forma correta de utilização, colocação e ajuste;",
    "11. Inspeção e identificação de EPI danificado ou impróprio para uso;",
    "12. Limpeza, higienização, guarda e conservação;",
    "13. Manutenção, substituição e descarte dos EPIs;",
    "14. Orientações e demonstrações práticas de utilização;",
    "15. Procedimentos para comunicação de perda, dano ou alteração do EPI;",
    "16. Avaliação de aprendizagem e conclusão;",
  ].join("\n");

  const { data: atual, error: leituraErro } = await supabase
    .from("gestao_plataforma_cursos")
    .select(
      "organizacao_ministrante, responsavel_tecnico_nome, responsavel_tecnico_qualificacao, modalidade, tipo_treinamento, periodicidade_meses"
    )
    .eq("id", alvo.id)
    .maybeSingle();
  if (leituraErro) {
    console.log("LEITURA_NR06_ERRO:", leituraErro.message);
    process.exit(6);
  }

  const { error: updErro } = await supabase
    .from("gestao_plataforma_cursos")
    .update({
      codigo: "NR06",
      nome: "NR06",
      titulo_treinamento: "Equipamento de Proteção Individual (EPI)",
      carga_horaria_minutos: 240,
      conteudo_programatico: conteudo,
      organizacao_ministrante:
        String(atual?.organizacao_ministrante ?? "").trim() || "NAVARRO ENGENHARIA",
      responsavel_tecnico_nome:
        String(atual?.responsavel_tecnico_nome ?? "").trim() || "PEDRO NAVARRO",
      responsavel_tecnico_qualificacao:
        String(atual?.responsavel_tecnico_qualificacao ?? "").trim() || "CREA 5069206790",
      modalidade: String(atual?.modalidade ?? "").trim() || "Presencial",
      tipo_treinamento: atual?.tipo_treinamento || "inicial",
      periodicidade_meses: atual?.periodicidade_meses || 12,
      atualizado_em: new Date().toISOString(),
    })
    .eq("id", alvo.id)
    .eq("cliente_id", clienteId);

  if (updErro) {
    console.log("UPDATE_NR06_ERRO:", updErro.message);
    process.exit(6);
  }

  console.log("NR06_ATUALIZADA:", alvo.id);
  if (!colErro) console.log("COLUMNS_OK: horario_inicio/horario_fim");
  else console.log("COLUMNS_CHECK:", colErro.message);
}

main().catch((erro) => {
  console.error(erro);
  process.exit(1);
});
