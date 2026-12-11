/**
 * Verifica o artefato de build da rota de treinamentos (o que a Vercel empacota):
 * 1) o .nft.json da rota inclui logo e fontes do certificado;
 * 2) com somente esses arquivos (fora de public/ do repositório), o PDF é gerado com logo;
 * 3) sem os arquivos, o gerador recusa (nunca emite certificado sem a identidade).
 *
 * Uso: npm run build && npx tsx scripts/verificar-artefato-certificado.ts
 */
import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import {
  conteudoProgramaticoNr06,
  NR06_CARGA_HORARIA_MINUTOS,
  NR06_NOME_TREINAMENTO,
} from "../lib/certificado-nr-modelo-navarro";
import {
  CertificadoPdfError,
  gerarPdfCertificadoNr,
  RECURSOS_PRIVADOS_CERTIFICADO_NR,
  RECURSOS_PUBLICOS_CERTIFICADO_NR,
} from "../lib/certificado-nr-pdf";
import type { SnapshotCertificadoNr } from "../lib/gestao-plataforma-treinamentos";

const RAIZ = process.cwd();
const NFT = join(
  RAIZ,
  ".next",
  "server",
  "app",
  "api",
  "gestao-plataformas",
  "treinamentos",
  "route.js.nft.json"
);
const SAIDA = join(RAIZ, "tmp", "artefato-certificado");

function normalizar(caminho: string) {
  return resolve(caminho).replace(/\\/g, "/").toLowerCase();
}

function snapshotDemonstracao(): SnapshotCertificadoNr {
  return {
    codigoNr: "NR06",
    nomeTreinamento: NR06_NOME_TREINAMENTO,
    conteudoProgramatico: conteudoProgramaticoNr06(),
    dataInicio: "2026-03-09",
    dataConclusao: "2026-03-09",
    dataRealizacao: "2026-03-09",
    cargaHorariaMinutos: NR06_CARGA_HORARIA_MINUTOS,
    localRealizacao: "Rua Francisco Marengo, 500 - Tatuapé, São Paulo",
    horarioInicio: "08:00",
    horarioFim: "12:00",
    tipoTreinamento: "inicial",
    modalidade: "Presencial",
    instrutores: [{ nome: "PEDRO NAVARRO", qualificacao: "CREA 5069206790" }],
    responsavelTecnicoNome: "PEDRO NAVARRO",
    responsavelTecnicoQualificacao: "CREA 5069206790",
    organizacaoMinistrante: "NAVARRO ENGENHARIA",
    organizacaoCnpj: "45.206.250/0001-10",
    organizacaoEndereco: "Rua Francisco Marengo, 500 - Tatuapé, São Paulo",
    colaboradorNome: "Colaborador Fictício de Verificação",
    colaboradorCpf: "123.456.789-09",
    colaboradorCargo: "Operador de Máquinas Agrícolas",
    empresaNome: "AGROVIAS MEIO AMBIENTE E PAISAGEM LTDA",
    empresaDocumento: "",
    numeroCertificado: "NR06-ARTEFATO-DEMO",
    emitidoEm: "2026-03-09T15:00:00.000Z",
    vencimentoEm: "2027-03-09",
    aviso:
      "Este certificado aguarda assinaturas e não autoriza, por si só, a execução de atividades.",
  } as SnapshotCertificadoNr;
}

async function main() {
  // 1) Artefato de build
  if (!existsSync(NFT)) {
    console.error(`Artefato não encontrado: ${NFT}\nRode "npm run build" antes de verificar.`);
    process.exit(1);
  }
  const nft = JSON.parse(readFileSync(NFT, "utf8")) as { files: string[] };
  const rastreados = nft.files.map((arquivo) => resolve(dirname(NFT), arquivo));

  const ausentes: string[] = [];
  const copiar: { origem: string; relativo: string }[] = [];
  for (const recurso of RECURSOS_PUBLICOS_CERTIFICADO_NR) {
    const origem = resolve(RAIZ, "public", recurso);
    const achado = rastreados.find((p) => normalizar(p) === normalizar(origem));
    if (!achado) ausentes.push(`public/${recurso}`);
    else copiar.push({ origem: achado, relativo: join("public", recurso) });
  }
  for (const recurso of RECURSOS_PRIVADOS_CERTIFICADO_NR) {
    const origem = resolve(RAIZ, recurso);
    const achado = rastreados.find((p) => normalizar(p) === normalizar(origem));
    if (!achado) ausentes.push(recurso);
    else copiar.push({ origem: achado, relativo: recurso });
  }
  console.log(`Rota rastreia ${rastreados.length} arquivos.`);
  for (const item of copiar) console.log(`  ok  ${item.relativo}`);
  for (const item of ausentes) console.log(`  FALTA ${item}`);
  if (ausentes.length > 0) {
    console.error("Recursos do certificado NÃO estão no pacote da rota. Revise next.config.mjs.");
    process.exit(1);
  }

  mkdirSync(SAIDA, { recursive: true });
  const cwdOriginal = process.cwd();

  // 2) Somente os arquivos rastreados, numa raiz isolada (sem o public/ do repositório)
  const raizArtefato = mkdtempSync(join(tmpdir(), "artefato-cert-"));
  try {
    for (const item of copiar) {
      const destino = join(raizArtefato, item.relativo);
      mkdirSync(dirname(destino), { recursive: true });
      copyFileSync(item.origem, destino);
    }
    process.chdir(raizArtefato);
    const pdf = await gerarPdfCertificadoNr(snapshotDemonstracao());
    assert.ok(pdf.byteLength > 1000);
    const texto = Buffer.from(pdf).toString("latin1");
    assert.match(texto, /\/I0 Do/, "PDF sem imagem do logo");
    const caminho = join(SAIDA, "certificado-nr06-artefato.pdf");
    writeFileSync(caminho, pdf);
    console.log(`PDF gerado só com os arquivos do pacote: ${caminho}`);
  } finally {
    process.chdir(cwdOriginal);
    rmSync(raizArtefato, { recursive: true, force: true });
  }

  // 3) Sem os recursos, a geração é recusada (nenhum certificado sem logo).
  const raizVazia = mkdtempSync(join(tmpdir(), "artefato-cert-vazio-"));
  try {
    process.chdir(raizVazia);
    await assert.rejects(gerarPdfCertificadoNr(snapshotDemonstracao()), (erro: unknown) => {
      return erro instanceof CertificadoPdfError && erro.etapa === "recurso";
    });
    console.log("Sem recursos: geração recusada com erro de recurso (esperado).");
  } finally {
    process.chdir(cwdOriginal);
    rmSync(raizVazia, { recursive: true, force: true });
  }

  console.log("verificar-artefato-certificado: OK");
}

main().catch((erro) => {
  console.error(erro);
  process.exit(1);
});
