/**
 * Garante que as otimizações de carga por seção/ficha permanecem ativas.
 * Execução: npx tsx scripts/test-portal-agrovias-performance.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const servidor = readFileSync(join(process.cwd(), "services/acesso-externo-agrovias.server.ts"), "utf8");
const publicacoes = readFileSync(
  join(process.cwd(), "services/portal-agrovias-publicacoes.server.ts"),
  "utf8"
);
const pagina = readFileSync(join(process.cwd(), "components/portal-agrovias/PortalAgroviasPage.tsx"), "utf8");
const migration = readFileSync(
  join(process.cwd(), "supabase/migrations/185_portal_agrovias_agendamentos_indices.sql"),
  "utf8"
);

assert.match(publicacoes, /export async function consultaAgendamentosPortal/);
assert.match(servidor, /consultaAgendamentosPortal/);
assert.match(servidor, /precisaConsultaAgendamentos/);
assert.match(servidor, /precisaVinculosColaborador/);
assert.match(servidor, /precisaRequisitos/);
assert.match(servidor, /colaborador_cpf_digits/);
assert.match(servidor, /nascimentoPromise/);
assert.doesNotMatch(
  servidor.replace(/precisaConsultaCompleta[\s\S]*?Promise\.resolve\(null\);/, ""),
  /secao === "agendamentos"[\s\S]{0,80}consultaPortalAgrovias/
);

// Colaboradores não deve puxar requisitos.
assert.match(servidor, /const precisaRequisitos = precisaListas \|\| precisaVisaoExtra/);
assert.match(servidor, /const precisaListas = secao === "visao" \|\| secao === "plataformas" \|\| secao === "obras"/);

// Cliente: import dinâmico e efeito sem dependência de chaveSessao (evita refetch).
assert.match(pagina, /dynamic\(/);
assert.match(pagina, /PortalAgendamentosLista/);
assert.match(pagina, /chaveSessaoRef/);
assert.match(pagina, /}, \[secao, carregarLista\]\);/);

assert.match(migration, /idx_agendamentos_cliente_data/);
assert.match(migration, /idx_agendamentos_cliente_cpf_digits/);

console.log("portal agrovias performance guards ok");
