import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const raiz = process.cwd();
const migration = readFileSync(
  join(raiz, "supabase/migrations/187_gestao_docs_cliente_recebidos.sql"),
  "utf8"
);
assert.match(migration, /gestao_plataforma_docs_cliente_recebidos/);
assert.match(migration, /situacao in \('pendente', 'conferido', 'invalidado'\)/);
assert.match(migration, /uq_gestao_plataforma_docs_cliente_recebidos_doc/);
assert.doesNotMatch(migration, /insert into public\.gestao_plataforma_docs_cliente_recebidos/i);

const pagina = readFileSync(
  join(raiz, "components/gestao-plataformas/GestaoPlataformasPage.tsx"),
  "utf8"
);
assert.match(pagina, /Novos documentos recebidos/);
assert.match(pagina, /Aguardando conferência/);
assert.match(pagina, /ModalDocsClienteRecebidos/);
assert.match(pagina, /docs-cliente-recebidos\/contagem/);
assert.match(pagina, /xl:grid-cols-6/);

const portal = readFileSync(
  join(raiz, "components/portal-agrovias/PortalVisaoGeral.tsx"),
  "utf8"
);
assert.doesNotMatch(portal, /Novos documentos recebidos/);
assert.doesNotMatch(portal, /docs-cliente-recebidos/);

const anexos = readFileSync(
  join(raiz, "services/gestao-plataformas-anexos.server.ts"),
  "utf8"
);
assert.match(anexos, /registrarRecebimentoDocumentoCliente/);
assert.match(anexos, /invalidarRecebimentoDocumentoCliente/);
assert.match(anexos, /origem === "agrovias"/);

const modal = readFileSync(
  join(raiz, "components/gestao-plataformas/ModalDocsClienteRecebidos.tsx"),
  "utf8"
);
assert.match(modal, /Documentos recebidos do cliente/);
assert.match(modal, /Arquivos enviados pelo Portal AgroVias/);
assert.match(modal, /Não conferidos/);
assert.match(modal, /Marcar como conferido/);
assert.match(modal, /AVISO_CONFERENCIA_DOCUMENTAL/);
assert.match(modal, /VAZIO_NAO_CONFERIDOS/);

console.log("test-gestao-docs-recebidos-wiring: OK");
