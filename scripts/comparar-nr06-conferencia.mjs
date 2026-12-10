import { copyFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const ref =
  process.env.NR06_REF ||
  join(
    process.env.USERPROFILE || "",
    ".grok/agent-host-daemon/projects/c-Users-Agatha-agendamento-exames-agrovias-ui/assets/Certificado_Navarro_NR06_elegante-c2a077c8-4f33-47-9b752b54-4f87-4fbb-871d-943f901e98fb.jpg"
  );
const atual = join(process.cwd(), "tmp/pdf-compare/Nome_longo_p1.png");
const outDir = join(process.cwd(), "docs/agrovias");
const downloads = join(process.env.USERPROFILE || "", "Downloads");

const W = 1200;
const H = 850;
const labelH = 36;

const left = await sharp(ref)
  .resize(W, H, { fit: "contain", background: "#dddddd" })
  .png()
  .toBuffer();
const right = await sharp(atual)
  .resize(W, H, { fit: "contain", background: "#dddddd" })
  .png()
  .toBuffer();

const labelLeft = Buffer.from(
  `<svg width="${W}" height="${labelH}"><text x="12" y="24" font-family="Arial" font-size="18" fill="#111">Referencia aprovada</text></svg>`
);
const labelRight = Buffer.from(
  `<svg width="${W}" height="${labelH}"><text x="12" y="24" font-family="Arial" font-size="18" fill="#111">Resultado atual</text></svg>`
);

mkdirSync(outDir, { recursive: true });
const saida = join(outDir, "comparacao-nr06-p1.png");
await sharp({
  create: {
    width: W * 2 + 24,
    height: H + labelH + 12,
    channels: 3,
    background: "#f0f0f0",
  },
})
  .composite([
    { input: labelLeft, top: 6, left: 8 },
    { input: labelRight, top: 6, left: W + 16 },
    { input: left, top: labelH + 8, left: 8 },
    { input: right, top: labelH + 8, left: W + 16 },
  ])
  .png()
  .toFile(saida);

copyFileSync(saida, join(downloads, "comparacao-nr06-p1.png"));
copyFileSync(atual, join(downloads, "certificado-nr06-atual-p1.png"));
console.log("comparacao:", saida);
