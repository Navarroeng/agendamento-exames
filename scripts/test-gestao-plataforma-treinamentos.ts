import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  aptoParaEmitirCertificado,
  calcularProximoTreinamento,
  calcularVencimentoCertificado12Meses,
  pendenciasEmissaoCertificado,
  rotuloCargaHorariaMinutos,
  rotuloCatalogoNr,
} from "../lib/gestao-plataforma-treinamentos";
import { gerarPdfCertificadoNr } from "../lib/certificado-nr-pdf";

async function main() {
  assert.equal(rotuloCargaHorariaMinutos(90), "1 h 30 min");
  assert.equal(calcularProximoTreinamento("2026-01-15", 12), "2027-01-15");
  // Emissão 09/03/2026 15:00 UTC = 12:00 America/Sao_Paulo → vencimento 09/03/2027
  assert.equal(
    calcularVencimentoCertificado12Meses("2026-03-09T15:00:00.000Z"),
    "2027-03-09"
  );
  assert.notEqual(
    calcularVencimentoCertificado12Meses("2026-03-09T15:00:00.000Z"),
    calcularProximoTreinamento("2026-03-01", 12)
  );
  assert.equal(
    rotuloCatalogoNr({
      codigo: "NR-35",
      tituloTreinamento: "Trabalho em altura — básico",
      nome: "NR-35",
    }),
    "NR-35 — Trabalho em altura — básico"
  );

  const incompleto = {
    situacao: "rascunho" as const,
    nomeTreinamento: "NR-35 básico",
    codigoNr: null,
    conteudoProgramatico: null,
    dataInicio: "2026-03-01",
    dataConclusao: null,
    cargaHorariaMinutos: null,
    localRealizacao: null,
    tipoTreinamento: null,
    modalidade: null,
    instrutores: [],
    responsavelTecnicoNome: null,
    responsavelTecnicoQualificacao: null,
    organizacaoMinistrante: null,
  };
  assert.equal(aptoParaEmitirCertificado(incompleto), false);
  assert.ok(pendenciasEmissaoCertificado(incompleto).length > 0);

  const completo = {
    situacao: "concluido" as const,
    nomeTreinamento: "Trabalho em altura — básico",
    codigoNr: "NR-35",
    conteudoProgramatico: "Normas; EPIs; ancoragem; resgate.",
    dataInicio: "2026-03-01",
    dataConclusao: "2026-03-01",
    cargaHorariaMinutos: 480,
    localRealizacao: "Sala de treinamento — fictício",
    tipoTreinamento: "inicial" as const,
    modalidade: "Presencial",
    instrutores: [{ nome: "Instrutor Exemplo", qualificacao: "Técnico em Segurança do Trabalho" }],
    responsavelTecnicoNome: "Responsável Exemplo",
    responsavelTecnicoQualificacao: "Engenheiro de Segurança do Trabalho",
    organizacaoMinistrante: "NAVARRO ENGENHARIA",
  };
  assert.equal(aptoParaEmitirCertificado(completo), true);

  const pdf = await gerarPdfCertificadoNr({
    ...completo,
    colaboradorNome: "Colaborador Fictício da Conferência",
    colaboradorCpf: "***.***.***-**",
    empresaNome: "AGROVIAS MEIO AMBIENTE E PAISAGEM LTDA",
    empresaDocumento: "",
    numeroCertificado: "NR-CONF-20260309-DEMO",
    emitidoEm: "2026-03-09T15:00:00.000Z",
    vencimentoEm: "2027-03-09",
    aviso:
      "Este certificado aguarda assinaturas e não autoriza, por si só, a execução de atividades.",
  });
  assert.ok(pdf.byteLength > 1000);

  const saida = join(process.cwd(), "tmp");
  mkdirSync(saida, { recursive: true });
  const caminho = join(saida, "certificado-nr-conferencia.pdf");
  writeFileSync(caminho, pdf);
  assert.ok(readFileSync(caminho).byteLength > 1000);

  const ficha = readFileSync(
    join(process.cwd(), "components/gestao-plataformas/GestaoFichaTreinamentos.tsx"),
    "utf8"
  );
  assert.match(ficha, /Gerar certificado/);
  assert.match(ficha, /Anexar certificado existente/);
  assert.match(ficha, /Salvar rascunho/);
  const migration177 = readFileSync(
    join(process.cwd(), "supabase/migrations/177_gestao_plataforma_treinamentos_nr.sql"),
    "utf8"
  );
  assert.match(migration177, /gestao_plataforma_treinamentos/);
  assert.match(migration177, /vencimento_em/);
  assert.match(migration177, /cliente_gestao_plataformas_id\(\)/);
  assert.doesNotMatch(migration177, /from public\.clientes[\s\S]*like/i);
  assert.match(ficha, /Vencimento do certificado/);
  assert.match(ficha, /Próximo treinamento previsto/);

  // --- Testes automatizados (SQL no repositório + regras em memória) ---
  // Vencimento: 1ª emissão calcula SP+12m e rejeita divergência; imutável depois.
  assert.match(
    migration177,
    /vencimento_em deve ser a data civil da emissão \(America\/Sao_Paulo\) \+ 12 meses/
  );
  assert.match(migration177, /v_vencimento_esperado := \(v_emissao_civil \+ interval '12 months'\)::date/);
  assert.match(migration177, /NEW\.vencimento_em := v_vencimento_esperado/);
  assert.match(
    migration177,
    /O vencimento do certificado não pode ser alterado após a primeira emissão/
  );

  // Storage externo: não libera pasta inteira; exige path vinculado a publicado vigente.
  assert.match(migration177, /gestao_plataforma_treinamento_arquivo_publicado/);
  assert.match(
    migration177,
    /and public\.gestao_plataforma_treinamento_arquivo_publicado\(name\)/
  );
  assert.match(migration177, /p_path in \(/);
  assert.match(migration177, /t\.arquivo_gerado_path,/);
  assert.match(migration177, /t\.arquivo_assinado_path,/);
  assert.match(migration177, /t\.arquivo_externo_path/);
  assert.match(
    migration177,
    /t\.situacao in \('aguardando_assinaturas', 'assinado', 'anexo_externo'\)/
  );
  // Confere que a policy externa não fica só na pasta (sem vínculo ao registro).
  const policyExternoStorage = migration177.match(
    /create policy externo_select_gestao_plataformas_treinamentos[\s\S]*?;/
  )?.[0];
  assert.ok(policyExternoStorage);
  assert.match(policyExternoStorage!, /gestao_plataforma_treinamento_arquivo_publicado\(name\)/);
  assert.doesNotMatch(
    policyExternoStorage!,
    /\[2\] = 'treinamentos'\s*\)\s*;/
  );

  // App: portal e emissão usam vencimento distinto de próximo treinamento.
  assert.equal(calcularVencimentoCertificado12Meses("2026-01-31T15:00:00.000Z"), "2027-01-31");
  const divergente = "2028-01-01";
  assert.notEqual(divergente, calcularVencimentoCertificado12Meses("2026-03-09T15:00:00.000Z"));

  console.log("test-gestao-plataforma-treinamentos: OK (automatizados)");
  console.log(`PDF de conferência: ${caminho}`);
  console.log(
    "verificação de trigger/storage no Postgres: NÃO coberta por este script " +
      "(usar scripts/check-migration-177.ts para estrutura; bloqueio de vencimento " +
      "divergente e SELECT storage publicado vs rascunho exigem prova no banco)."
  );
}

main().catch((erro) => {
  console.error(erro);
  process.exit(1);
});
