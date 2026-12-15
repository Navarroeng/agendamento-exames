import { chromium } from "playwright";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.goto("http://127.0.0.1:4180/scripts/preview-banner-folhagem-opcoes.html", {
  waitUntil: "networkidle",
});
await page.waitForTimeout(800);

const sections = await page.locator("section").all();
for (let i = 0; i < sections.length; i++) {
  const banner = sections[i].locator("div.relative").first();
  await banner.screenshot({ path: `artifacts/banner-opcao-0${i + 1}-desktop.png` });
}

await page.setViewportSize({ width: 390, height: 900 });
await page.waitForTimeout(400);
const sectionsM = await page.locator("section").all();
for (let i = 0; i < sectionsM.length; i++) {
  const banner = sectionsM[i].locator("div.relative").first();
  await banner.screenshot({ path: `artifacts/banner-opcao-0${i + 1}-mobile.png` });
}

await browser.close();
console.log("ok");
