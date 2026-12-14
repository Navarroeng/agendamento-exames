import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const raiz = process.cwd();
const listas = readFileSync(join(raiz, "components/portal-agrovias/PortalListasAgrovias.tsx"), "utf8");
const visao = readFileSync(join(raiz, "components/portal-agrovias/PortalVisaoGeral.tsx"), "utf8");
const pagina = readFileSync(join(raiz, "app/portal-agrovias/obras/[id]/page.tsx"), "utf8");
const sidebar = readFileSync(join(raiz, "components/layout/Sidebar.tsx"), "utf8");

assert.match(pagina, /PortalAgroviasObraDetalhe/);
assert.match(listas, /PaginaDetalheObraPortal/);
assert.match(listas, /Voltar para obras/);
assert.match(listas, /router\.push\(`\/portal-agrovias\/obras\/\$\{encodeURIComponent\(id\)\}`\)/);
assert.match(listas, /obraIdDoCaminho/);
assert.match(listas, /lg:grid-cols-4/);
assert.match(listas, />Vinculados</);
assert.match(listas, />Liberados</);
assert.doesNotMatch(listas, /Aguardando liberação/);
assert.doesNotMatch(listas, /fixed inset-0/);
assert.doesNotMatch(listas, /sidebar:w-\[440px\]/);
assert.match(listas, /periodo\.liberado \?/);
assert.match(listas, /"Liberado"/);
assert.match(visao, /href=\{`\/portal-agrovias\/obras\/\$\{encodeURIComponent\(obra\.id\)\}`\}/);
assert.doesNotMatch(visao, /PainelObraPortal|PaginaDetalheObraPortal|buscarDetalheObraPortal/);
assert.match(sidebar, /pathname\.startsWith\(`\$\{item\.href\}\/`\)/);

console.log("ok: portal obra página de detalhes");
