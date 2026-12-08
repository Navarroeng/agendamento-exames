import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { caixaFichaNoConteudo } from "../lib/portal-agrovias-ficha";

function margens(larguraJanela: number, larguraMenu: number) {
  const caixa = caixaFichaNoConteudo({ larguraJanela, larguraMenu });
  const esquerda = caixa.esquerda - larguraMenu;
  const direita = larguraJanela - (caixa.esquerda + caixa.largura);
  return { ...caixa, esquerda, direita };
}

const desktop = margens(1600, 248);
assert.equal(desktop.largura, 1320);
assert.equal(desktop.esquerda, desktop.direita);
assert.ok(desktop.largura <= 1400);

const largo = margens(2200, 248);
assert.equal(largo.largura, 1400);
assert.equal(largo.esquerda, largo.direita);
assert.equal(largo.esquerda, 276);

const celular = margens(390, 0);
assert.equal(celular.esquerda, celular.direita);
assert.equal(celular.esquerda, 16);
assert.equal(celular.largura, 358);

const menuOculto = margens(1440, 0);
assert.equal(menuOculto.largura, 1400);
assert.equal(menuOculto.esquerda, menuOculto.direita);

const recolhido = margens(1200, 72);
assert.equal(recolhido.esquerda, recolhido.direita);
assert.equal(caixaFichaNoConteudo({ larguraJanela: 1200, larguraMenu: 72 }).esquerda, 88);

const menu = readFileSync(join(process.cwd(), "components/layout/Sidebar.tsx"), "utf8");
const pagina = readFileSync(join(process.cwd(), "components/portal-agrovias/PortalAgroviasPage.tsx"), "utf8");
assert.match(menu, /data-menu-lateral/);
assert.match(pagina, /aria-label="Fechar ficha"/);
assert.match(pagina, /role="tablist"/);
assert.match(pagina, /flex flex-wrap gap-2/);
assert.doesNotMatch(pagina, /PainelObraPortal/);
assert.equal(pagina.split("modal").length - 1 >= 3, true);

console.log("portal ficha ok");
