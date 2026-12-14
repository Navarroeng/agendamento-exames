import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cpfExibicaoFichaAutenticada } from "../components/ficha-colaborador/FichaIdentificacao";
import { mascararCpfPublico } from "../lib/certificado-validacao";

assert.equal(cpfExibicaoFichaAutenticada("52998224725"), "529.982.247-25");
assert.equal(cpfExibicaoFichaAutenticada("529.982.247-25"), "529.982.247-25");
assert.equal(cpfExibicaoFichaAutenticada(""), "");
assert.equal(cpfExibicaoFichaAutenticada(null), "");
assert.equal(cpfExibicaoFichaAutenticada("123"), "");

assert.equal(mascararCpfPublico("52998224725"), "***.***.***-25");
assert.equal(mascararCpfPublico("529.982.247-25"), "***.***.***-25");

const validacaoUi = readFileSync(
  join(process.cwd(), "components/certificados/ConferenciaCertificadoCard.tsx"),
  "utf8"
);
assert.match(validacaoUi, /cpfMascarado/);
assert.doesNotMatch(validacaoUi, /cpfExibicaoFichaAutenticada|formatCPF\(.*cpf/);

console.log("ok: ficha cpf completo + consulta pública mascarada");
