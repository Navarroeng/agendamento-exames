import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const raiz = process.cwd();
const pagina = readFileSync(join(raiz, "components/portal-agrovias/PortalAgroviasPage.tsx"), "utf8");
const layout = readFileSync(join(raiz, "app/portal-agrovias/layout.tsx"), "utf8");
const api = readFileSync(join(raiz, "app/api/portal-agrovias/route.ts"), "utf8");
const fichaApi = readFileSync(join(raiz, "app/api/portal-agrovias/ficha/route.ts"), "utf8");
const servidor = readFileSync(join(raiz, "services/acesso-externo-agrovias.server.ts"), "utf8");
const publicacoes = readFileSync(join(raiz, "services/portal-agrovias-publicacoes.server.ts"), "utf8");
const cache = readFileSync(join(raiz, "lib/portal-agrovias-cache-cliente.ts"), "utf8");
const throttle = readFileSync(join(raiz, "lib/portal-agrovias-throttle.server.ts"), "utf8");

assert.match(layout, /PortalAgroviasPage/);
assert.match(api, /searchParams\.get\("secao"\)/);
assert.match(fichaApi, /searchParams\.get\("aba"\)/);
assert.match(servidor, /listarPortalAgrovias\(secao/);
assert.match(servidor, /fichaPortalAgrovias\(/);
assert.match(servidor, /precisaObras/);
assert.match(servidor, /fecharPeriodosSePreciso/);
assert.match(servidor, /rosterDoCliente/);
assert.match(publicacoes, /abas\?:/);
assert.doesNotMatch(publicacoes, /const consulta = await consultaPortalAgrovias\(params\.clienteId/);
assert.match(cache, /chaveCachePortal/);
assert.match(cache, /limparCachePortal/);
assert.match(throttle, /podeFecharPeriodosPortal/);
assert.match(pagina, /\/api\/portal-agrovias\?secao=/);
assert.match(pagina, /aba=\$\{encodeURIComponent\(abaAlvo\)\}/);
assert.match(pagina, /identidadeDaLista/);
assert.match(pagina, /atualizarDocumentosRh/);
assert.match(pagina, /SkeletonPainel/);
assert.match(pagina, /mesclarFichaCachePortal/);
assert.match(pagina, /extrairPedacoFicha/);
assert.match(pagina, /mesclarPedacoFicha/);
assert.doesNotMatch(pagina, /await abrir\(fichaId, \{ manterAba: true \}\)/);
assert.doesNotMatch(pagina, /\.\.\.json\.ficha!/);

console.log("portal agrovias desempenho ok");
