import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const html = pathToFileURL(join(raiz, "scripts/preview-gestao-docs-recebidos.html")).href;
mkdirSync("C:/opt/cursor/artifacts", { recursive: true });
mkdirSync(join(raiz, "artifacts"), { recursive: true });

const outs = {
  desktop: [
    join(raiz, "artifacts/gestao-docs-recebidos-desktop.png"),
    "C:/opt/cursor/artifacts/gestao-docs-recebidos-desktop.png",
  ],
  mobile: [
    join(raiz, "artifacts/gestao-docs-recebidos-mobile.png"),
    "C:/opt/cursor/artifacts/gestao-docs-recebidos-mobile.png",
  ],
};

const browser = await chromium.launch({ headless: true });
try {
  const desktop = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  await desktop.goto(html, { waitUntil: "networkidle" });
  for (const out of outs.desktop) {
    await desktop.screenshot({ path: out, fullPage: true });
  }

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await mobile.goto(html, { waitUntil: "networkidle" });
  for (const out of outs.mobile) {
    await mobile.screenshot({ path: out, fullPage: true });
  }
  console.log("captura ok");
} finally {
  await browser.close();
}
