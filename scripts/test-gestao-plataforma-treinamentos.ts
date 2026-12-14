import assert from "node:assert/strict";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  conteudoProgramaticoNr06,
  dataPorExtensoPtBr,
  ehCodigoNr06,
  NR06_CARGA_HORARIA_MINUTOS,
  NR06_CONTEUDO_TOPICOS,
  NR06_NOME_TREINAMENTO,
} from "../lib/certificado-nr-modelo-navarro";
import {
  aptoParaEmitirCertificado,
  calcularProximoTreinamento,
  calcularVencimentoCertificado12Meses,
  mapTreinamentoNrRow,
  patchRemocaoTreinamentoNr,
  pendenciasEmissaoCertificado,
  rotuloCargaHorariaMinutos,
  rotuloCatalogoNr,
  treinamentosVigentesNaFicha,
} from "../lib/gestao-plataforma-treinamentos";
import {
  CertificadoPdfError,
  dataCivilEmissaoSaoPaulo,
  gerarPdfCertificadoNr,
  RECURSOS_PUBLICOS_CERTIFICADO_NR,
  textoDataEmissaoExtensoCertificado,
  textoValidadeCertificado,
} from "../lib/certificado-nr-pdf";
import {
  contentDispositionCertificado,
  formatarDataArquivoCertificado,
  nomeArquivoCertificadoNr,
} from "../lib/certificado-nome-arquivo";
import {
  formatarCodigoValidacao,
  mascararCpfPublico,
  montarConferenciaCertificado,
  normalizarCodigoValidacao,
  ORIGEM_VALIDACAO_CERTIFICADO,
  urlValidacaoCertificado,
} from "../lib/certificado-validacao";
import {
  cpfCompletoParaCertificado,
  cpfImpressoCompletoNoCertificado,
  MENSAGEM_CPF_CERTIFICADO_INVALIDO,
} from "../lib/cpf-certificado";
import {
  MENSAGEM_ERRO_TREINAMENTO_NR,
  requestIdRegistroValido,
  situacaoAposEmissaoNr,
  type CodigoErroTreinamentoNr,
} from "../lib/gestao-plataforma-treinamentos";

async function main() {
  assert.equal(rotuloCargaHorariaMinutos(90), "1 h 30 min");
  assert.equal(rotuloCargaHorariaMinutos(NR06_CARGA_HORARIA_MINUTOS), "4 h");
  assert.equal(calcularProximoTreinamento("2026-01-15", 12), "2027-01-15");
  assert.equal(ehCodigoNr06("NR-06"), true);
  assert.equal(ehCodigoNr06("nr06"), true);
  assert.equal(ehCodigoNr06("NR35"), false);
  assert.equal(NR06_CONTEUDO_TOPICOS.length, 16);
  assert.match(conteudoProgramaticoNr06(), /Proteção Individual/);
  assert.doesNotMatch(conteudoProgramaticoNr06(), /PROTEÇÂO/);
  assert.equal(dataPorExtensoPtBr("2026-03-09"), "9 de março de 2026");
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
      codigo: "NR06",
      tituloTreinamento: NR06_NOME_TREINAMENTO,
      nome: "NR06",
    }),
    `NR06 — ${NR06_NOME_TREINAMENTO}`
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
    nomeTreinamento: NR06_NOME_TREINAMENTO,
    codigoNr: "NR06",
    conteudoProgramatico: conteudoProgramaticoNr06(),
    dataInicio: "2026-03-09",
    dataConclusao: "2026-03-09",
    cargaHorariaMinutos: NR06_CARGA_HORARIA_MINUTOS,
    localRealizacao: "Rua Francisco Marengo, 500 - Tatuapé, São Paulo",
    tipoTreinamento: "inicial" as const,
    modalidade: "Presencial",
    instrutores: [{ nome: "PEDRO NAVARRO", qualificacao: "CREA 5069206790" }],
    responsavelTecnicoNome: "PEDRO NAVARRO",
    responsavelTecnicoQualificacao: "CREA 5069206790",
    organizacaoMinistrante: "NAVARRO ENGENHARIA",
  };
  assert.equal(aptoParaEmitirCertificado(completo), true);

  const baseSnapshot = {
    ...completo,
    dataRealizacao: "2026-03-09",
    horarioInicio: "08:00",
    horarioFim: "12:00",
    organizacaoCnpj: "45.206.250/0001-10",
    organizacaoEndereco: "Rua Francisco Marengo, 500 - Tatuapé, São Paulo",
    colaboradorCpf: "123.456.789-09",
    colaboradorCargo: "Operador de Máquinas Agrícolas",
    empresaNome: "AGROVIAS MEIO AMBIENTE E PAISAGEM LTDA",
    empresaDocumento: "",
    numeroCertificado: "NR06-CONF-20260309-DEMO",
    emitidoEm: "2026-03-09T15:00:00.000Z",
    vencimentoEm: "2027-03-09",
    aviso:
      "Este certificado aguarda assinaturas e não autoriza, por si só, a execução de atividades." as const,
  };

  const pdf = await gerarPdfCertificadoNr(
    {
      ...baseSnapshot,
      colaboradorNome: "Colaborador Fictício da Conferência com Nome Extenso",
      colaboradorCargo: "Operador de Máquinas Agrícolas Pesadas e Implementos",
      empresaNome: "AGROVIAS MEIO AMBIENTE E PAISAGEM LTDA",
    },
    { modeloIlustrativo: true }
  );
  assert.ok(pdf.byteLength > 1000);

  const pdfCurto = await gerarPdfCertificadoNr(
    {
      ...baseSnapshot,
      colaboradorNome: "Ana Souza",
      colaboradorCargo: "Ajudante",
      empresaNome: "AgroVias",
      numeroCertificado: "NR06-CONF-CURTO-DEMO",
    },
    { modeloIlustrativo: true }
  );
  assert.ok(pdfCurto.byteLength > 1000);

  const saida = join(process.cwd(), "tmp");
  mkdirSync(saida, { recursive: true });
  const caminho = join(saida, "certificado-nr06-conferencia.pdf");
  writeFileSync(caminho, pdf);
  writeFileSync(join(saida, "certificado-nr06-conferencia-curto.pdf"), pdfCurto);
  assert.ok(readFileSync(caminho).byteLength > 1000);

  const docs = join(process.cwd(), "docs", "agrovias");
  mkdirSync(docs, { recursive: true });
  const caminhoDocs = join(docs, "certificado-nr06-conferencia.pdf");
  copyFileSync(caminho, caminhoDocs);
  copyFileSync(
    join(saida, "certificado-nr06-conferencia-curto.pdf"),
    join(docs, "certificado-nr06-conferencia-curto.pdf")
  );

  const pdfFonte = readFileSync(
    join(process.cwd(), "lib/certificado-nr-pdf.ts"),
    "utf8"
  );
  assert.match(pdfFonte, /desenharAcabamento/);
  assert.match(pdfFonte, /desenharLogoOficial/);
  assert.match(pdfFonte, /cabecalhoComLogo/);
  assert.match(pdfFonte, /FAIXA_W/);
  assert.match(pdfFonte, /logo-navarro-relatorio-riscos\.png/);
  assert.match(pdfFonte, /ASSINATURA_LIVRE_MM = 25/);
  assert.match(pdfFonte, /caminhosDouradosFaixa/);
  assert.match(pdfFonte, /Montserrat/);
  assert.match(pdfFonte, /toLocaleUpperCase/);
  assert.match(pdfFonte, /Certificamos que o Sr\./);
  assert.match(pdfFonte, /CONTEÚDO PROGRAMÁTICO/);
  assert.match(pdfFonte, /MODELO ILUSTRATIVO/);
  assert.match(pdfFonte, /modeloIlustrativo/);
  assert.match(pdfFonte, /Emissão/);
  assert.match(pdfFonte, /Vencimento/);
  assert.match(pdfFonte, /ausente no pacote de execução/);
  assert.match(pdfFonte, /class CertificadoPdfError/);
  assert.doesNotMatch(pdfFonte, /Certificado Válido por 1 ano/);
  assert.doesNotMatch(pdfFonte, /fundo-p1|fundo-cert|certificado-nr06\/fundo/);
  assert.doesNotMatch(pdfFonte, /limpa resíduos do recorte/);
  assert.doesNotMatch(pdfFonte, /doc\.text\("NAVARRO"/);
  assert.doesNotMatch(pdfFonte, /fetch\("\/logo-navarro\.png"\)/);
  assert.doesNotMatch(pdfFonte, /curveTo/);
  assert.ok(
    existsSync(join(process.cwd(), "public", "logo-navarro-relatorio-riscos.png"))
  );

  const sidebar = readFileSync(
    join(process.cwd(), "components/layout/Sidebar.tsx"),
    "utf8"
  );
  assert.match(sidebar, /logo-navarro-relatorio-riscos\.png/);
  assert.ok(
    existsSync(join(process.cwd(), "public", "fonts", "Montserrat-Regular.ttf"))
  );
  assert.ok(
    existsSync(join(process.cwd(), "public", "fonts", "Montserrat-SemiBold.ttf"))
  );

  const ficha = readFileSync(
    join(process.cwd(), "components/gestao-plataformas/GestaoFichaTreinamentos.tsx"),
    "utf8"
  );
  assert.match(ficha, /Gerar certificado/);
  assert.match(ficha, /Registrar treinamento/);
  assert.doesNotMatch(ficha, /Detalhes do treinamento/);
  assert.match(ficha, /Conteúdo programático do catálogo/);
  assert.match(ficha, /Data de realização/);
  assert.match(ficha, /Remover treinamento/);
  assert.match(ficha, /Remover treinamento\?/);
  assert.match(
    ficha,
    /O treinamento será removido da ficha deste colaborador e os certificados vinculados/
  );
  assert.match(ficha, /deixarão de estar disponíveis no sistema/);
  assert.match(ficha, /acao: "remover"/);
  assert.doesNotMatch(ficha, /Salvar rascunho/);
  assert.doesNotMatch(ficha, /Anexar certificado existente/);
  assert.doesNotMatch(ficha, /apagad[oa]s? do computador/);
  assert.match(ficha, /Vencimento do certificado/);
  assert.match(ficha, /Próximo treinamento previsto/);
  assert.doesNotMatch(ficha, /todayIsoSaoPaulo/);
  assert.doesNotMatch(ficha, /Rafael/);
  assert.doesNotMatch(ficha, /Ferreira/);

  const apiFonte = readFileSync(
    join(process.cwd(), "app/api/gestao-plataformas/treinamentos/route.ts"),
    "utf8"
  );
  assert.match(apiFonte, /removerTreinamentoGestao/);
  assert.match(apiFonte, /acao === "remover"/);
  assert.match(apiFonte, /requireClientesStaffActor/);
  assert.doesNotMatch(apiFonte, /portal-agrovias/);

  const servicoFonte = readFileSync(
    join(process.cwd(), "services/gestao-plataforma-treinamentos.server.ts"),
    "utf8"
  );
  assert.match(servicoFonte, /export async function removerTreinamentoGestao/);
  assert.match(servicoFonte, /patchRemocaoTreinamentoNr/);
  assert.match(servicoFonte, /vigente: false/);
  assert.match(servicoFonte, /não permite nova emissão/);
  assert.match(servicoFonte, /não permite anexos/);
  assert.match(servicoFonte, /\.eq\("vigente", true\)/);

  const migration179 = readFileSync(
    join(
      process.cwd(),
      "supabase/migrations/179_gestao_plataforma_treinamentos_remocao.sql"
    ),
    "utf8"
  );
  assert.match(migration179, /removido_em/);
  assert.match(migration179, /removido_por/);
  assert.match(migration179, /exclusão lógica/);

  const patch = patchRemocaoTreinamentoNr("Maria Silva", "2026-12-11T12:00:00.000Z");
  assert.equal(patch.vigente, false);
  assert.equal(patch.removido_por, "Maria Silva");
  assert.equal(patch.removido_em, "2026-12-11T12:00:00.000Z");

  const baseRow = {
    id: "t1",
    colaborador_id: "c1",
    situacao: "assinado",
    nome_treinamento: "EPI",
    codigo_nr: "NR06",
    vigente: true,
    versao: 1,
  };
  const vigente = mapTreinamentoNrRow(baseRow);
  const removido = mapTreinamentoNrRow({
    ...baseRow,
    id: "t2",
    vigente: false,
    removido_em: "2026-12-11T12:00:00.000Z",
    removido_por: "Maria Silva",
  });
  const semCert = mapTreinamentoNrRow({
    ...baseRow,
    id: "t3",
    situacao: "concluido",
    vigente: true,
  });
  assert.equal(vigente.vigente, true);
  assert.equal(removido.vigente, false);
  assert.equal(removido.removidoPor, "Maria Silva");
  assert.deepEqual(
    treinamentosVigentesNaFicha([vigente, removido, semCert], "c1").map((i) => i.id),
    ["t1", "t3"]
  );
  assert.deepEqual(treinamentosVigentesNaFicha([vigente, removido], "outro"), []);

  const migration177 = readFileSync(
    join(process.cwd(), "supabase/migrations/177_gestao_plataforma_treinamentos_nr.sql"),
    "utf8"
  );
  assert.match(migration177, /gestao_plataforma_treinamentos/);
  assert.match(migration177, /vencimento_em/);
  assert.match(migration177, /cliente_gestao_plataformas_id\(\)/);
  assert.doesNotMatch(migration177, /from public\.clientes[\s\S]*like/i);

  const migration178 = readFileSync(
    join(process.cwd(), "supabase/migrations/178_nr06_epi_modelo_navarro.sql"),
    "utf8"
  );
  assert.match(migration178, /horario_inicio/);
  assert.match(migration178, /Equipamento de Proteção Individual \(EPI\)/);
  assert.match(migration178, /carga_horaria_minutos = 240/);
  assert.match(migration178, /codigo = 'NR06'/);
  assert.match(migration178, /cliente_gestao_plataformas_id\(\)/);
  assert.doesNotMatch(migration178, /insert into public\.gestao_plataforma_cursos/i);
  assert.match(migration178, /Proteção/);
  assert.doesNotMatch(migration178, /PROTEÇÂO/);

  // --- Testes automatizados (SQL no repositório + regras em memória) ---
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

  assert.match(migration177, /gestao_plataforma_treinamento_arquivo_publicado/);
  assert.match(
    migration177,
    /and public\.gestao_plataforma_treinamento_arquivo_publicado\(name\)/
  );
  const policyExternoStorage = migration177.match(
    /create policy externo_select_gestao_plataformas_treinamentos[\s\S]*?;/
  )?.[0];
  assert.ok(policyExternoStorage);
  assert.match(policyExternoStorage!, /gestao_plataforma_treinamento_arquivo_publicado\(name\)/);

  assert.equal(calcularVencimentoCertificado12Meses("2026-01-31T15:00:00.000Z"), "2027-01-31");

  const pdfTexto = Buffer.from(pdf).toString("latin1");
  // Títulos/corpo usam Montserrat embutida (glyphs não aparecem como ASCII no stream).
  assert.match(pdfFonte, /"CERTIFICADO"/);
  assert.match(pdfFonte, /"CONTEÚDO PROGRAMÁTICO"/);
  assert.match(pdfFonte, /MODELO ILUSTRATIVO/);
  assert.match(pdfFonte, /TREINAMENTO EM/);
  assert.match(pdfFonte, /realizado no dia/);
  assert.doesNotMatch(pdfFonte, /realizado do dia/);
  assert.match(pdfTexto, /\/I0 Do/);
  assert.doesNotMatch(pdfTexto, /Rafael/);

  // --- Regressão: empacotamento, erros por etapa e idempotência do registro ---
  const nextConfig = readFileSync(join(process.cwd(), "next.config.mjs"), "utf8");
  assert.match(nextConfig, /outputFileTracingIncludes/);
  assert.ok(nextConfig.includes('"/api/gestao-plataformas/treinamentos"'));
  for (const recurso of RECURSOS_PUBLICOS_CERTIFICADO_NR) {
    assert.ok(nextConfig.includes(`"./public/${recurso}"`), `recurso fora do pacote: ${recurso}`);
  }

  assert.equal(situacaoAposEmissaoNr("concluido"), "aguardando_assinaturas");
  assert.equal(situacaoAposEmissaoNr("rascunho"), "aguardando_assinaturas");
  assert.equal(situacaoAposEmissaoNr("aguardando_assinaturas"), "aguardando_assinaturas");
  assert.equal(situacaoAposEmissaoNr("assinado"), "assinado");
  assert.equal(situacaoAposEmissaoNr("anexo_externo"), "anexo_externo");

  const uuidTentativa = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
  assert.equal(requestIdRegistroValido(uuidTentativa), uuidTentativa);
  assert.equal(requestIdRegistroValido("'; drop table x; --"), null);
  assert.equal(requestIdRegistroValido(undefined), null);
  assert.equal(requestIdRegistroValido(""), null);

  const codigos = Object.keys(MENSAGEM_ERRO_TREINAMENTO_NR) as CodigoErroTreinamentoNr[];
  assert.deepEqual(codigos.sort(), ["ARMAZENAMENTO", "NAO_ENCONTRADO", "PDF", "REGISTRO", "VALIDACAO"]);
  for (const codigo of codigos) {
    const mensagem = MENSAGEM_ERRO_TREINAMENTO_NR[codigo];
    assert.ok(mensagem.length > 20, `mensagem vazia para ${codigo}`);
    assert.doesNotMatch(mensagem, /supabase|postgres|schema|migration|stack|null|undefined/i);
  }
  assert.match(MENSAGEM_ERRO_TREINAMENTO_NR.ARMAZENAMENTO, /número do certificado será mantido/);

  const servicoRegistro = readFileSync(
    join(process.cwd(), "services/gestao-plataforma-treinamentos.server.ts"),
    "utf8"
  );
  assert.match(servicoRegistro, /registro_request_id/);
  assert.match(servicoRegistro, /error\?\.code === "23505"/);
  assert.match(servicoRegistro, /async function reservarNumeroCertificado/);
  assert.match(servicoRegistro, /\.is\("numero_certificado", null\)/);
  assert.match(servicoRegistro, /upsert: true/);
  assert.match(servicoRegistro, /situacaoAposEmissaoNr\(registro\.situacao\)/);
  assert.match(servicoRegistro, /"emitir\.pdf", "PDF"/);
  assert.match(servicoRegistro, /"emitir\.armazenar", "ARMAZENAMENTO"/);
  assert.doesNotMatch(servicoRegistro, /PDF gerado, mas não foi possível/);
  assert.doesNotMatch(servicoRegistro, /error: error\?\.message/);

  const migration180 = readFileSync(
    join(process.cwd(), "supabase/migrations/180_gestao_plataforma_treinamentos_request_id.sql"),
    "utf8"
  );
  assert.match(migration180, /registro_request_id uuid/);
  assert.match(migration180, /where registro_request_id is not null/);

  const apiAtual = readFileSync(
    join(process.cwd(), "app/api/gestao-plataformas/treinamentos/route.ts"),
    "utf8"
  );
  assert.match(apiAtual, /function erroJson/);
  assert.match(apiAtual, /requestId: body\.requestId/);
  assert.doesNotMatch(apiAtual, /Não foi possível salvar o treinamento\.",/);

  const fichaAtual = readFileSync(
    join(process.cwd(), "components/gestao-plataformas/GestaoFichaTreinamentos.tsx"),
    "utf8"
  );
  assert.match(fichaAtual, /crypto\.randomUUID\(\)/);
  assert.match(fichaAtual, /requestIdRegistroRef\.current = null/);

  // Sem logo/fontes em public/ o gerador recusa: nunca emite certificado sem a identidade aprovada.
  const raizSemPublic = mkdtempSync(join(tmpdir(), "cert-sem-public-"));
  const cwdOriginal = process.cwd();
  try {
    process.chdir(raizSemPublic);
    await assert.rejects(gerarPdfCertificadoNr({ ...baseSnapshot, colaboradorNome: "Teste" }), (erro: unknown) => {
      return erro instanceof CertificadoPdfError && erro.etapa === "recurso";
    });
  } finally {
    process.chdir(cwdOriginal);
    rmSync(raizSemPublic, { recursive: true, force: true });
  }

  // --- CPF completo no certificado (reemissão preserva histórico) ---
  assert.equal(cpfCompletoParaCertificado("52998224725"), "529.982.247-25");
  assert.equal(cpfCompletoParaCertificado("529.982.247-25"), "529.982.247-25");
  assert.equal(cpfCompletoParaCertificado("12345678901"), null, "dígitos verificadores inválidos");
  assert.equal(cpfCompletoParaCertificado("5299822472"), null, "CPF incompleto");
  assert.equal(cpfCompletoParaCertificado("***.***.***-25"), null, "CPF mascarado não serve");
  assert.equal(cpfCompletoParaCertificado(""), null, "CPF ausente");
  assert.equal(cpfCompletoParaCertificado(null), null, "CPF nulo");
  assert.match(MENSAGEM_CPF_CERTIFICADO_INVALIDO, /Corrija o cadastro antes de emitir/);
  assert.equal(cpfImpressoCompletoNoCertificado("529.982.247-25"), true);
  assert.equal(cpfImpressoCompletoNoCertificado("***.***.***-25"), false);

  const linhaComSnapshot = (colaboradorCpf: string | null) =>
    mapTreinamentoNrRow({
      ...baseRow,
      id: "cpf",
      snapshot: colaboradorCpf === null ? null : { colaboradorCpf },
    });
  assert.equal(linhaComSnapshot("529.982.247-25").cpfImpressoCompleto, true);
  assert.equal(linhaComSnapshot("***.***.***-25").cpfImpressoCompleto, false);
  assert.equal(linhaComSnapshot(null).cpfImpressoCompleto, null);

  await assert.rejects(
    gerarPdfCertificadoNr({ ...baseSnapshot, colaboradorNome: "Teste", colaboradorCpf: "***.***.***-25" }),
    (erro: unknown) => erro instanceof CertificadoPdfError && erro.etapa === "dados"
  );

  const servicoCpf = readFileSync(
    join(process.cwd(), "services/gestao-plataforma-treinamentos.server.ts"),
    "utf8"
  );
  assert.match(servicoCpf, /todayIsoSaoPaulo\(\)/);
  assert.match(servicoCpf, /resolverPadraoCursoNr/);
  assert.match(servicoCpf, /completarTreinamentosIncompletos/);
  assert.match(servicoCpf, /cpfCompletoParaCertificado\(pessoa\.cpfDigits\)/);
  assert.match(servicoCpf, /MENSAGEM_CPF_CERTIFICADO_INVALIDO/);
  assert.match(servicoCpf, /export async function emitirCertificadoTreinamento/);
  assert.match(servicoCpf, /async function reemitirCertificado/);
  assert.match(servicoCpf, /`\$\{numero\}-v\$\{versao\}\.pdf`/);
  assert.match(servicoCpf, /emissoesAnteriores: \[\.\.\.historicoAnterior, entradaHistorico\]/);
  assert.match(servicoCpf, /\.eq\("arquivo_gerado_path", registro\.arquivoGeradoPath as string\)/);
  assert.match(servicoCpf, /const reemitir = Boolean\(/);
  assert.doesNotMatch(servicoCpf, /colaboradorCpf: pessoa\.cpfMascarado/);

  const fichaCpf = readFileSync(
    join(process.cwd(), "components/gestao-plataformas/GestaoFichaTreinamentos.tsx"),
    "utf8"
  );
  assert.match(fichaCpf, /Reemitir certificado/);
  assert.match(fichaCpf, /forcarNovaVersao/);
  assert.match(fichaCpf, /window\.confirm\(/);
  assert.match(fichaCpf, /cpfImpressoCompleto === false/);

  // --- QR Code e validação pública ---
  assert.equal(ORIGEM_VALIDACAO_CERTIFICADO, "https://sst.navarroeng.com.br");
  assert.equal(normalizarCodigoValidacao("nvr2-3456-abcd-789e"), "NVR23456ABCD789E");
  assert.equal(normalizarCodigoValidacao("01IO-INVALIDO"), null, "símbolos ambíguos 0/1/I/O rejeitados");
  assert.equal(formatarCodigoValidacao("NVR23456ABCD789E"), "NVR2-3456-ABCD-789E");
  assert.equal(
    urlValidacaoCertificado("NVR23456ABCD789E"),
    "https://sst.navarroeng.com.br/validar/NVR23456ABCD789E"
  );
  assert.equal(mascararCpfPublico("529.982.247-25"), "***.***.***-25");
  assert.equal(mascararCpfPublico("52998224725"), "***.***.***-25");
  assert.equal(mascararCpfPublico("***.***.***-25"), "***.***.***-25");
  assert.equal(mascararCpfPublico("123"), "—");

  const confOk = montarConferenciaCertificado({
    codigo: "NVR23456ABCD789E",
    hojeIso: "2026-12-11",
    origem: "atual",
    linha: {
      vigente: true,
      situacao: "assinado",
      arquivoGeradoPath: "c/treinamentos/1/cert.pdf",
      arquivoAssinadoPath: "c/treinamentos/1/assinado.pdf",
      arquivoExternoPath: null,
    },
    snapshot: {
      colaboradorNome: "Maria Exemplo",
      colaboradorCpf: "529.982.247-25",
      empresaNome: "AGROVIAS",
      codigoNr: "NR06",
      nomeTreinamento: "EPI",
      cargaHorariaMinutos: 240,
      dataRealizacao: "2026-12-10",
      emitidoEm: "2026-12-11T12:00:00.000Z",
      vencimentoEm: "2027-12-11",
      responsavelTecnicoNome: "PEDRO NAVARRO",
      responsavelTecnicoQualificacao: "CREA 5069206790",
    },
  });
  assert.equal(confOk.autenticidade, "autentico");
  assert.equal(confOk.validade?.situacao, "dentro_da_validade");
  assert.equal(confOk.assinaturas, "versao_assinada_anexada");
  assert.equal(confOk.dados?.cpfMascarado, "***.***.***-25");

  const confSubst = montarConferenciaCertificado({
    codigo: "NVR23456ABCD789E",
    hojeIso: "2026-12-11",
    origem: "anterior",
    linha: {
      vigente: true,
      situacao: "aguardando_assinaturas",
      arquivoGeradoPath: "c/treinamentos/1/cert-v2.pdf",
      arquivoAssinadoPath: null,
      arquivoExternoPath: null,
    },
    snapshot: null,
  });
  assert.equal(confSubst.autenticidade, "substituido");
  assert.equal(confSubst.dados, null);

  const confRemovido = montarConferenciaCertificado({
    codigo: "NVR23456ABCD789E",
    hojeIso: "2026-12-11",
    origem: "atual",
    linha: {
      vigente: false,
      situacao: "assinado",
      arquivoGeradoPath: "c/treinamentos/1/cert.pdf",
      arquivoAssinadoPath: null,
      arquivoExternoPath: null,
    },
    snapshot: null,
  });
  assert.equal(confRemovido.autenticidade, "removido");
  assert.equal(confRemovido.dados, null);

  await assert.rejects(
    gerarPdfCertificadoNr({
      ...baseSnapshot,
      colaboradorNome: "Teste",
      colaboradorCpf: "529.982.247-25",
      codigoValidacao: "INVALIDO-01",
    }),
    (erro: unknown) => erro instanceof CertificadoPdfError && erro.etapa === "dados"
  );

  const middlewareFonte = readFileSync(join(process.cwd(), "middleware.ts"), "utf8");
  assert.match(middlewareFonte, /pathname === "\/validar" \|\| pathname\.startsWith\("\/validar\/"\)/);

  // --- Data de geração por extenso (America/Sao_Paulo) e prazo de validade ---
  // 2026-12-12T01:30:00Z corresponde a 11/12/2026 22:30 em America/Sao_Paulo.
  assert.equal(dataCivilEmissaoSaoPaulo("2026-12-12T01:30:00.000Z"), "2026-12-11");
  assert.equal(
    textoDataEmissaoExtensoCertificado("2026-12-12T01:30:00.000Z"),
    "São Paulo, 11 de dezembro de 2026."
  );
  assert.equal(
    textoValidadeCertificado("2026-12-12T01:30:00.000Z", "2027-12-11"),
    "Certificado: Válido por 1 ano."
  );
  assert.equal(
    textoValidadeCertificado("2026-12-11T15:00:00.000Z", "2028-12-11"),
    "Certificado: Válido por 2 anos."
  );
  assert.equal(
    textoValidadeCertificado("2026-12-11T15:00:00.000Z", "2027-06-11"),
    "Certificado: Válido por 6 meses."
  );

  // --- Padronização de nome de arquivo ao baixar ---
  assert.equal(
    nomeArquivoCertificadoNr({
      codigoNr: "NR-06",
      colaboradorNome: "Francisco Oliveira",
      dataTreinamento: "2026-12-11",
    }),
    "Certificado_NR06_Francisco_Oliveira_11-12-2026.pdf"
  );
  assert.equal(
    nomeArquivoCertificadoNr({
      codigoNr: "nr 06",
      colaboradorNome: "João da Conceição / Ávila*",
      dataTreinamento: "2026-01-01",
    }),
    "Certificado_NR06_Joao_da_Conceicao_Avila_01-01-2026.pdf"
  );
  assert.equal(
    nomeArquivoCertificadoNr({
      codigoNr: "NR06",
      colaboradorNome: "Maria José Conceição",
      dataTreinamento: "2026-12-11",
      assinado: true,
    }),
    "Certificado_NR06_Maria_Jose_Conceicao_11-12-2026_Assinado.pdf"
  );
  assert.equal(
    nomeArquivoCertificadoNr({
      codigoNr: "NR06",
      colaboradorNome: "Francisco Oliveira",
      dataTreinamento: "2026-12-11",
      versaoHistorica: 1,
    }),
    "Certificado_NR06_Francisco_Oliveira_11-12-2026_v1.pdf"
  );
  assert.equal(
    nomeArquivoCertificadoNr({
      codigoNr: "NR06",
      colaboradorNome: "Francisco Oliveira",
      dataTreinamento: "2026-12-11",
      versaoHistorica: 1,
      assinado: true,
    }),
    "Certificado_NR06_Francisco_Oliveira_11-12-2026_v1_Assinado.pdf"
  );
  assert.equal(formatarDataArquivoCertificado("2026-03-01"), "01-03-2026");
  assert.equal(
    contentDispositionCertificado("Certificado_NR06_Francisco_Oliveira_11-12-2026.pdf", "attachment"),
    'attachment; filename="Certificado_NR06_Francisco_Oliveira_11-12-2026.pdf"'
  );
  assert.equal(
    contentDispositionCertificado("Certificado_NR06_Francisco_Oliveira_11-12-2026.pdf", "inline"),
    'inline; filename="Certificado_NR06_Francisco_Oliveira_11-12-2026.pdf"'
  );

  const rotaTreinamentos = readFileSync(
    join(process.cwd(), "app/api/gestao-plataformas/treinamentos/route.ts"),
    "utf8"
  );
  assert.match(rotaTreinamentos, /contentDispositionCertificado\(/);
  assert.match(rotaTreinamentos, /"Content-Disposition":/);
  assert.match(rotaTreinamentos, /baixarArquivoTreinamento\(/);

  const rotaArquivoAmigavel = readFileSync(
    join(process.cwd(), "app/api/gestao-plataformas/treinamentos/[id]/[kind]/[arquivo]/route.ts"),
    "utf8"
  );
  assert.match(rotaArquivoAmigavel, /requireClientesStaffActor\(/);
  assert.match(rotaArquivoAmigavel, /baixarArquivoTreinamento\(/);
  assert.match(rotaArquivoAmigavel, /contentDispositionCertificado\(/);

  // Prévia no modal nunca deve usar blob: com UUID (senão o viewer nativo perde o nome amigável).
  const fichaViewer = readFileSync(
    join(process.cwd(), "components/gestao-plataformas/GestaoFichaTreinamentos.tsx"),
    "utf8"
  );
  assert.doesNotMatch(fichaViewer, /URL\.createObjectURL\(/);
  assert.match(fichaViewer, /urlEntregaArquivo\(/);

  // Página pública /validar/[codigo]: não exibe selo "Aguardando assinaturas" nem campo "Empresa".
  const cardPublico = readFileSync(
    join(process.cwd(), "components/certificados/ConferenciaCertificadoCard.tsx"),
    "utf8"
  );
  assert.doesNotMatch(cardPublico, /Aguardando assinaturas/);
  assert.doesNotMatch(cardPublico, /empresaNome/);
  assert.match(cardPublico, /cpfMascarado/);
  assert.match(cardPublico, /Certificado autêntico/);
  assert.match(cardPublico, /Dentro da validade/);

  // --- Multi-NR (NR12, NR18, NR20, NR35), validade dinâmica e bloqueios obrigatórios ---
  const {
    MODELOS_CERTIFICADO_NR,
    cargaHorariaMinimaNr20Minutos,
    inferirCursoNr20Explicito,
    periodicidadeNormativaNr20Meses,
  } = await import("../lib/certificado-nr-modelos");
  const { calcularVencimentoCertificado } = await import(
    "../lib/gestao-plataforma-treinamentos"
  );

  assert.ok(MODELOS_CERTIFICADO_NR.some((m) => m.id === "nr12_maquinas"));
  assert.ok(MODELOS_CERTIFICADO_NR.some((m) => m.id === "nr12_autopropelidas"));
  assert.ok(MODELOS_CERTIFICADO_NR.some((m) => m.id === "nr18_basico"));
  assert.ok(MODELOS_CERTIFICADO_NR.some((m) => m.id === "nr20_iniciacao"));
  assert.ok(MODELOS_CERTIFICADO_NR.some((m) => m.id === "nr20_basico"));
  assert.ok(MODELOS_CERTIFICADO_NR.some((m) => m.id === "nr20_intermediario"));
  assert.ok(MODELOS_CERTIFICADO_NR.some((m) => m.id === "nr20_avancado_1"));
  assert.ok(MODELOS_CERTIFICADO_NR.some((m) => m.id === "nr20_avancado_2"));
  assert.ok(MODELOS_CERTIFICADO_NR.some((m) => m.id === "nr20_especifico"));
  assert.ok(MODELOS_CERTIFICADO_NR.some((m) => m.id === "nr35_inicial"));
  assert.ok(MODELOS_CERTIFICADO_NR.some((m) => m.id === "nr35_periodico"));
  assert.ok(MODELOS_CERTIFICADO_NR.some((m) => m.id === "nr35_eventual"));

  // NR20 genérica nunca auto-seleciona "Básico"
  assert.equal(inferirCursoNr20Explicito("NR20"), null);
  assert.equal(inferirCursoNr20Explicito("Inflamáveis e Combustíveis"), null);
  assert.equal(inferirCursoNr20Explicito("NR20 - Curso Básico"), "basico");
  assert.equal(inferirCursoNr20Explicito("NR20 Avançado II"), "avancado_2");

  // Cargas e periodicidades oficiais da NR20 (Anexo I, Tabelas 1 e 2)
  assert.equal(cargaHorariaMinimaNr20Minutos({ curso: "basico", classe: "I" }), 240);
  assert.equal(cargaHorariaMinimaNr20Minutos({ curso: "basico", classe: "II" }), 360);
  assert.equal(cargaHorariaMinimaNr20Minutos({ curso: "basico", classe: "III" }), 480);
  assert.equal(cargaHorariaMinimaNr20Minutos({ curso: "intermediario", classe: "II", tipoTreinamento: "periodico" }), 240);
  assert.equal(periodicidadeNormativaNr20Meses({ curso: "basico", classe: "I" }), 36);
  assert.equal(periodicidadeNormativaNr20Meses({ curso: "intermediario", classe: "I" }), 36);
  assert.equal(periodicidadeNormativaNr20Meses({ curso: "intermediario", classe: "II" }), 24);
  assert.equal(periodicidadeNormativaNr20Meses({ curso: "avancado_2", classe: "III" }), 12);
  assert.equal(periodicidadeNormativaNr20Meses({ curso: "iniciacao", classe: "I" }), null);

  // Regra interna da Navarro: validade padrão de 12 meses para todos os certificados NR (igual à NR06)
  assert.equal(
    calcularVencimentoCertificado({
      emitidoEmIso: "2026-12-11T15:00:00.000Z",
      dataConclusao: "2026-12-10",
      periodicidadeMeses: null,
      codigoNr: "NR12",
    }),
    "2027-12-11"
  );
  assert.equal(
    textoValidadeCertificado("2026-12-11T15:00:00.000Z", "2027-12-11"),
    "Certificado: Válido por 1 ano."
  );
  assert.equal(
    textoValidadeCertificado("2026-12-11T15:00:00.000Z", "2028-12-11"),
    "Certificado: Válido por 2 anos."
  );
  assert.equal(
    textoValidadeCertificado("2026-12-11T15:00:00.000Z", "2028-06-15"),
    "Certificado: Válido até 15/06/2028."
  );
  assert.equal(
    textoValidadeCertificado("2026-12-11T15:00:00.000Z", null),
    "Certificado: Válido por 1 ano."
  );

  // NR12 não pede máquina nem atividade por colaborador. NR20 sem curso e NR35 em EAD continuam bloqueadas.
  const nr12PeloModelo = pendenciasEmissaoCertificado({
    ...completo,
    codigoNr: "NR12",
    nomeTreinamento: "Segurança no Trabalho em Máquinas e Equipamentos",
    cargaHorariaMinutos: 480,
    conteudoProgramatico: "1. Identificação dos equipamentos, perigos e medidas de proteção;",
  });
  assert.equal(nr12PeloModelo.length, 0);

  const faltasNr20 = pendenciasEmissaoCertificado({
    ...completo,
    codigoNr: "NR20",
    nomeTreinamento: "Inflamáveis e Combustíveis",
  });
  assert.ok(faltasNr20.some((f) => /curso oficial da NR-20/i.test(f)));

  const faltasNr35Ead = pendenciasEmissaoCertificado({
    ...completo,
    codigoNr: "NR35",
    nomeTreinamento: "Trabalho em Altura – Treinamento Inicial",
    cargaHorariaMinutos: 480,
    modalidade: "EAD",
  });
  assert.ok(faltasNr35Ead.some((f) => /presencial obrigatória na NR-35/i.test(f)));

  const {
    CAMPOS_PRESERVADOS_NO_REGISTRO,
    patchRegistroAusente,
    resolverPadraoCursoNr,
  } = await import("../lib/treinamento-modelo-catalogo");
  const { CERTIFICADO_NR_ORG_NAVARRO } = await import("../lib/certificado-nr-modelo-navarro");

  for (const curso of [
    { nome: "NR06" },
    { nome: "NR12 - Segurança em Máquinas e Equipamentos" },
    { nome: "NR18" },
    { nome: "NR20 - Curso de Iniciação" },
    { nome: "NR35" },
  ]) {
    const resolucao = resolverPadraoCursoNr(curso);
    assert.equal(resolucao.ok, true, curso.nome);
    if (!resolucao.ok) continue;
    const registroModelo = {
      ...completo,
      nomeTreinamento: resolucao.padrao.nomeTreinamento,
      codigoNr: resolucao.padrao.codigoNr,
      conteudoProgramatico: resolucao.padrao.conteudoProgramatico,
      cargaHorariaMinutos: resolucao.padrao.cargaHorariaMinutos,
      modalidade: resolucao.padrao.modalidade,
      tipoTreinamento: resolucao.padrao.tipoTreinamento,
      instrutores: resolucao.padrao.instrutores,
      localRealizacao: resolucao.padrao.localRealizacao,
      responsavelTecnicoNome: resolucao.padrao.responsavelTecnicoNome,
      responsavelTecnicoQualificacao: resolucao.padrao.responsavelTecnicoQualificacao,
      organizacaoMinistrante: resolucao.padrao.organizacaoMinistrante,
    };
    assert.equal(aptoParaEmitirCertificado(registroModelo), true, curso.nome);
    const pdfCurso = await gerarPdfCertificadoNr({
      ...baseSnapshot,
      ...registroModelo,
      dataRealizacao: "2026-12-14",
      horarioInicio: resolucao.padrao.horarioInicio || "",
      horarioFim: resolucao.padrao.horarioFim || "",
      colaboradorNome: "FRANCISCO OLIVEIRA",
      numeroCertificado: `${resolucao.padrao.codigoNr}-MODELO-DEMO`,
    });
    assert.ok(pdfCurso.byteLength > 1000, curso.nome);
  }

  const francisco = resolverPadraoCursoNr({
    nome: "NR12 - Segurança em Máquinas e Equipamentos",
  });
  assert.equal(francisco.ok, true);
  if (francisco.ok) {
    assert.equal(francisco.padrao.modeloNrId, "nr12_maquinas");
    assert.equal(francisco.padrao.cargaHorariaMinutos, 480);
    assert.equal(francisco.padrao.instrutores[0]?.nome, CERTIFICADO_NR_ORG_NAVARRO.responsavelNome);
    const patch = patchRegistroAusente(
      {
        nomeTreinamento: "NR12 - Segurança em Máquinas e Equipamentos",
        codigoNr: null,
        conteudoProgramatico: null,
        dataInicio: "2026-12-14",
        dataConclusao: "2026-12-14",
        cargaHorariaMinutos: null,
        modalidade: null,
        instrutores: [],
        tipoTreinamento: null,
        proximoTreinamentoEm: "2027-12-14",
        periodicidadeMeses: 12,
        localRealizacao: CERTIFICADO_NR_ORG_NAVARRO.endereco,
        responsavelTecnicoNome: CERTIFICADO_NR_ORG_NAVARRO.responsavelNome,
        responsavelTecnicoQualificacao: `CREA ${CERTIFICADO_NR_ORG_NAVARRO.crea}`,
        organizacaoMinistrante: CERTIFICADO_NR_ORG_NAVARRO.nome,
      },
      francisco.padrao
    );
    for (const campo of CAMPOS_PRESERVADOS_NO_REGISTRO) {
      assert.equal(patch[campo], undefined, campo);
    }
    assert.equal(patch.nome_treinamento, undefined);
    assert.equal(patch.proximo_treinamento_em, undefined);
    assert.equal(patch.codigo_nr, "NR12");
    assert.equal(patch.carga_horaria_minutos, 480);
    assert.match(String(patch.conteudo_programatico), /Identificação dos equipamentos/);
  }

  const nr20Generica = resolverPadraoCursoNr({ nome: "NR20" });
  assert.equal(nr20Generica.ok, false);
  if (!nr20Generica.ok) assert.match(nr20Generica.lacunas.join(" "), /curso oficial da NR-20/);
  const nr20SemClasse = resolverPadraoCursoNr({ nome: "NR20 - Curso Básico" });
  assert.equal(nr20SemClasse.ok, false);
  if (!nr20SemClasse.ok) assert.match(nr20SemClasse.lacunas.join(" "), /classe da instalação/);
  const nr20Classe = resolverPadraoCursoNr({ nome: "NR20 - Curso Básico Classe II" });
  assert.equal(nr20Classe.ok, true);
  if (nr20Classe.ok) {
    assert.equal(nr20Classe.padrao.cargaHorariaMinutos, 360);
    assert.equal(nr20Classe.padrao.classeInstalacaoNr20, "II");
  }

  const migration182 = readFileSync(
    join(process.cwd(), "supabase/migrations/182_certificados_nr_multinr_validade.sql"),
    "utf8"
  );
  assert.match(migration182, /emitido_em is not null or vencimento_em is null/);
  assert.match(migration182, /maquina_equipamento/);
  assert.match(migration182, /classe_instalacao_nr20/);

  console.log("test-gestao-plataforma-treinamentos: OK (automatizados)");
  console.log(`PDF de conferência: ${caminho}`);
  console.log(`PDF de conferência (docs): ${caminhoDocs}`);
}

main().catch((erro) => {
  console.error(erro);
  process.exit(1);
});
