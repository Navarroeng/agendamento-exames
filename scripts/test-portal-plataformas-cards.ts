import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const raiz = process.cwd();
const listas = readFileSync(join(raiz, "components/portal-agrovias/PortalListasAgrovias.tsx"), "utf8");
const pagina = readFileSync(join(raiz, "app/portal-agrovias/plataformas/[id]/page.tsx"), "utf8");
const portal = readFileSync(join(raiz, "components/portal-agrovias/PortalAgroviasPage.tsx"), "utf8");

assert.match(pagina, /PortalAgroviasPlataformaObras/);
assert.match(listas, /Consulte as plataformas e suas obras vinculadas/);
assert.match(listas, /Ver obras →/);
assert.match(listas, /Voltar para plataformas/);
assert.match(listas, /Nenhuma obra vinculada a esta plataforma/);
assert.match(listas, /router\.push\(`\/portal-agrovias\/plataformas\/\$\{encodeURIComponent\(id\)\}`\)/);
assert.match(listas, /obra\.plataformaId === plataformaId/);
assert.match(listas, /sm:grid-cols-2 lg:grid-cols-3/);
assert.match(listas, /BadgeSituacaoPlataforma/);
assert.match(portal, /onTentarNovamente/);
assert.doesNotMatch(listas, /from "@\/components\/ui\/Modal"/);

console.log("test-portal-plataformas-cards: OK");
