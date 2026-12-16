import { formatDateIsoToBR } from "@/lib/agendamento-datetime";
import {
  DIA_VENCIMENTO_MENSALIDADE_PENDENTE_MSG,
  buildClausulasContrato,
  centavosSalvosParaReais,
  diaVencimentoMensalidadeValido,
  renovacaoAutomaticaParaGeracao,
  redigirContratada,
  redigirContratante,
  textoPlanoContrato,
  valorExameClinicoAvulsoMensalidade,
  vencimentoMensalidadeQuintoDiaUtil,
  vigenciaContratualConfiavel,
  type ContratoClausula,
  type ContratoNavarroContexto,
  type ContratoParteContratante,
} from "@/lib/contrato-navarro";
import {
  CONTRATO_AET_TITULO_LINHAS,
  buildClausulasContratoAet,
  qualificacaoContratoAet,
} from "@/lib/contrato-aet";
import {
  CONTRATO_PARECER_TITULO_LINHAS,
  buildClausulasContratoParecer,
  qualificacaoContratoParecer,
  resolverPagamentoContratoParecer,
} from "@/lib/contrato-parecer-tecnico";
import {
  aplicarDatasNasParcelas,
  contratoUsaCronogramaVencimentos,
} from "@/lib/contrato-vencimentos";
import {
  centsToReais,
  montarDatasMensalidadesPlano,
  montarDatasMensalidadesQuintoDiaUtil,
  montarParcelasPontual,
  type ContratoParcela,
} from "@/lib/contrato-pagamento";
import { reaisParaCentavos, resolverMesesVigenciaMensalidade } from "@/lib/orcamento-mensalidade-pagamento";
import { valorMensalContratado } from "@/lib/mensalidade-parcelas";
import { versaoModeloContratoGravada } from "@/lib/renovacao-gestao-sst";
import { resolverModeloContratualParaGeracao } from "@/lib/contrato-modelo-rotulo";
import {
  CONTRATO_GESTAO_SST_PLATAFORMAS_TITULO_LINHAS,
  orcamentoUsaContratoGestaoSstPlataformas,
  textosPropostaDoOrcamento,
} from "@/lib/contrato-gestao-sst-plataformas";
import { resolveQuantidadeColaboradoresOrcamento } from "@/lib/orcamento-calculo";
import { formatCondicaoParcelasCentavos } from "@/lib/servico-parecer-tecnico";
import {
  formatValorMensalidade,
  isOrcamentoMensalidade,
  resolveOrcamentoModalidade,
  type OrcamentoModalidade,
} from "@/lib/orcamento-modalidade";
import {
  CONTRATO_EXIGE_ORCAMENTO_APROVADO_MSG,
  type OrcamentoAprovacaoRecord,
} from "@/lib/orcamento-aprovacao";
import type { OrcamentoComItens } from "@/lib/orcamento-types";
import { SERVICO_INSALUBRIDADE_CONTRATO_NAO_CONFIGURADO_MSG } from "@/lib/servico-insalubridade";
import {
  buildClausulasContratoPericulosidade,
  CONTRATO_PERICULOSIDADE_TITULO_LINHAS,
  qualificacaoContratoPericulosidade,
} from "@/lib/contrato-periculosidade";
import {
  buildClausulasContratoPgr,
  CONTRATO_PGR_TITULO_LINHAS,
  qualificacaoContratoPgr,
} from "@/lib/contrato-pgr";
import { SERVICO_LTCAT_CONTRATO_NAO_CONFIGURADO_MSG } from "@/lib/servico-ltcat";
import {
  resolveTipoDocumentoContrato,
  type TipoDocumentoContrato,
} from "@/lib/servico-aet";
import { formatCurrency } from "@/lib/money";

const SST_TITULO_LINHAS = [
  "INSTRUMENTO PARTICULAR DE PRESTAÇÃO DE SERVIÇOS",
  "DE SAÚDE E SEGURANÇA DO TRABALHO",
] as const;

export type ContratoNavarroDocumento = {
  modalidade: OrcamentoModalidade;
  tipoDocumento: TipoDocumentoContrato;
  numeroOrcamento: string;
  dataContrato: string;
  contratante: ContratoParteContratante;
  colaboradores: number;
  valor: number;
  condicaoPagamento: string | null;
  parcelas: ContratoParcela[];
  servicos: string[];
  clausulas: ContratoClausula[];
  texto: string;
  tituloLinhas: string[];
  qualificacao?: { titulo: string; paragrafos: string[] };
  pagamentoMensalidade?: ContratoNavarroContexto["pagamentoMensalidade"];
  /** 1, 2 ou 3 lidos da aprovação no momento da geração. */
  contratoModeloVersao?: number | null;
};

export function hojeIsoLocal(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function resolveColaboradores(
  orcamento: OrcamentoComItens,
  aprovacao: OrcamentoAprovacaoRecord | null
): number {
  const fromAprovacao = Number(aprovacao?.quantidade_colaboradores);
  if (Number.isFinite(fromAprovacao) && fromAprovacao >= 1) {
    return Math.round(fromAprovacao);
  }
  return resolveQuantidadeColaboradoresOrcamento(orcamento);
}

function resolveValor(
  orcamento: OrcamentoComItens,
  aprovacao: OrcamentoAprovacaoRecord | null
): number {
  const fromAprovacao = Number(aprovacao?.valor_final);
  if (Number.isFinite(fromAprovacao) && fromAprovacao > 0) {
    return fromAprovacao;
  }
  return Number(orcamento.valor_total) || 0;
}

function resolveParcelasQuantidade(
  orcamento: OrcamentoComItens,
  aprovacao: OrcamentoAprovacaoRecord | null
): number {
  const fromAprovacao = Number(aprovacao?.quantidade_parcelas);
  if (Number.isFinite(fromAprovacao) && fromAprovacao >= 1) {
    return Math.floor(fromAprovacao);
  }
  const fromOrcamento = Number(orcamento.quantidade_parcelas);
  if (Number.isFinite(fromOrcamento) && fromOrcamento >= 1) {
    return Math.floor(fromOrcamento);
  }
  return 1;
}

function resolveServicos(
  orcamento: OrcamentoComItens,
  aprovacao: OrcamentoAprovacaoRecord | null
): string[] {
  const itensAprov =
    aprovacao?.orcamento_aprovacao_itens?.slice().sort((a, b) => a.ordem - b.ordem) ??
    [];
  if (itensAprov.length > 0) {
    return itensAprov.map((i) => i.servico_nome).filter(Boolean);
  }
  return [...(orcamento.orcamento_itens ?? [])]
    .sort((a, b) => a.ordem - b.ordem)
    .map((i) => i.servico_nome)
    .filter(Boolean);
}

function resolveTipoDocumentoFromAprovacao(
  orcamento: OrcamentoComItens | null | undefined,
  aprovacao: OrcamentoAprovacaoRecord | null | undefined
): TipoDocumentoContrato | null {
  if (!orcamento) return null;
  const itens =
    (aprovacao?.orcamento_aprovacao_itens?.length
      ? aprovacao.orcamento_aprovacao_itens
      : orcamento.orcamento_itens) ?? [];
  return resolveTipoDocumentoContrato({
    itens,
    isMensalidade: isOrcamentoMensalidade(orcamento.modalidade),
  });
}

export function podeGerarContratoNavarro(
  orcamento: OrcamentoComItens | null | undefined,
  aprovacao: OrcamentoAprovacaoRecord | null | undefined
): boolean {
  if (!orcamento?.id || !orcamento.numero?.trim()) return false;
  if (!aprovacao?.id || aprovacao.revertida_em) return false;
  if (orcamento.status !== "aprovado") return false;
  if (!orcamento.cliente_nome?.trim()) return false;
  const tipo = resolveTipoDocumentoFromAprovacao(orcamento, aprovacao);
  if (tipo === "insalubridade" || tipo === "ltcat") {
    return false;
  }
  return true;
}

export function motivoBloqueioGeracaoContrato(
  orcamento: OrcamentoComItens | null | undefined,
  aprovacao: OrcamentoAprovacaoRecord | null | undefined
): string | null {
  const tipo = resolveTipoDocumentoFromAprovacao(orcamento, aprovacao);
  if (tipo === "insalubridade") {
    return SERVICO_INSALUBRIDADE_CONTRATO_NAO_CONFIGURADO_MSG;
  }
  if (tipo === "ltcat") {
    return SERVICO_LTCAT_CONTRATO_NAO_CONFIGURADO_MSG;
  }
  if (
    orcamento &&
    aprovacao &&
    (orcamento.status !== "aprovado" || aprovacao.revertida_em)
  ) {
    return CONTRATO_EXIGE_ORCAMENTO_APROVADO_MSG;
  }
  return null;
}

export function formatValorContratoResumo(
  modalidade: OrcamentoModalidade,
  valor: number
): string {
  return isOrcamentoMensalidade(modalidade)
    ? formatValorMensalidade(valor)
    : formatCurrency(valor);
}

function resolveValorParcela(
  aprovacao: OrcamentoAprovacaoRecord | null,
  parcelas: ContratoParcela[],
  valorTotal: number
): number {
  const fromAprovacao = Number(aprovacao?.valor_parcela);
  if (Number.isFinite(fromAprovacao) && fromAprovacao > 0) {
    return fromAprovacao;
  }
  const fromParcelas = parcelas[0]?.valor;
  if (Number.isFinite(fromParcelas) && (fromParcelas ?? 0) > 0) {
    return fromParcelas as number;
  }
  return valorTotal;
}

function alteracaoContratacaoDoAprovacao(
  aprovacao: OrcamentoAprovacaoRecord | null | undefined,
  vigenciaInicio: string | null | undefined
): ContratoNavarroContexto["alteracaoContratacao"] {
  const inicio = (vigenciaInicio ?? "").trim().slice(0, 10);
  const efeito = (aprovacao?.contratacao_efeito_vigencia_inicio ?? "")
    .trim()
    .slice(0, 10);
  const vencimento = (aprovacao?.contratacao_efeito_vencimento ?? "")
    .trim()
    .slice(0, 10);
  const numero = Number(aprovacao?.contratacao_efeito_numero);
  const quantidade = Number(aprovacao?.contratacao_quantidade_anterior);
  const valor = Number(aprovacao?.contratacao_valor_anterior);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio) || inicio !== efeito) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(vencimento)) return null;
  if (!Number.isInteger(numero) || numero < 2) return null;
  if (!Number.isFinite(quantidade) || quantidade < 0) return null;
  if (!Number.isFinite(valor) || valor <= 0) return null;
  return {
    vigenciaInicioIso: efeito,
    numeroParcela: numero,
    vencimentoIso: vencimento,
    quantidadeAnterior: quantidade,
    valorAnterior: valor,
  };
}

export function buildContratoNavarroDocumento(params: {
  orcamento: OrcamentoComItens;
  aprovacao: OrcamentoAprovacaoRecord | null;
  dataContrato: string;
  vencimentosIso?: string[] | null;
  /** Datas já gravadas na contratação. A data de emissão do PDF não entra no lugar delas. */
  vigenciaInicio?: string | null;
  vigenciaFim?: string | null;
  diaVencimentoMensalidade?: number | null;
  /**
   * `quinto_dia_util` força o 5º dia útil.
   * `null` escolhe dia fixo. Ausente lê a aprovação.
   */
  vencimentoRegraMensalidade?: "quinto_dia_util" | null;
}): ContratoNavarroDocumento {
  const { orcamento, aprovacao, dataContrato } = params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataContrato)) {
    throw new Error("Informe a data do contrato no formato AAAA-MM-DD.");
  }

  const itens =
    (aprovacao?.orcamento_aprovacao_itens?.length
      ? aprovacao.orcamento_aprovacao_itens
      : orcamento.orcamento_itens) ?? [];
  const modalidade = resolveOrcamentoModalidade(orcamento.modalidade);
  const mensalidade = isOrcamentoMensalidade(modalidade);
  const tipoDocumento = resolveTipoDocumentoContrato({
    itens,
    isMensalidade: mensalidade,
  });
  const valorAprovado = resolveValor(orcamento, aprovacao);
  const valor = mensalidade
    ? (valorMensalContratado({
        mensalidadeValorMensal: aprovacao?.mensalidade_valor_mensal,
        valorFinal: valorAprovado,
      }) ?? valorAprovado)
    : valorAprovado;
  const colaboradores =
    tipoDocumento === "aet" ||
    tipoDocumento === "insalubridade" ||
    tipoDocumento === "parecer_tecnico" ||
    tipoDocumento === "periculosidade" ||
    tipoDocumento === "pgr"
      ? 0
      : resolveColaboradores(orcamento, aprovacao);
  const mesesMensalidade = resolverMesesVigenciaMensalidade({
    mesesSalvos: aprovacao?.mensalidade_meses,
  });
  const pagamentoAvista =
    mensalidade && aprovacao?.mensalidade_pagamento === "avista";
  const valorAvistaCentavos = reaisParaCentavos(Number(aprovacao?.valor_avista) || 0);
  const vigencia = mensalidade
    ? vigenciaContratualConfiavel(params.vigenciaInicio, params.vigenciaFim)
    : null;
  const quintoDiaUtil =
    mensalidade &&
    (params.vencimentoRegraMensalidade === "quinto_dia_util" ||
      (params.vencimentoRegraMensalidade === undefined &&
        vencimentoMensalidadeQuintoDiaUtil(
          aprovacao?.mensalidade_vencimento_regra
        )));
  const diaPlano =
    mensalidade && !quintoDiaUtil
      ? diaVencimentoMensalidadeValido(params.diaVencimentoMensalidade) ??
        diaVencimentoMensalidadeValido(aprovacao?.mensalidade_dia_vencimento)
      : null;
  if (
    tipoDocumento === "mensalidade" &&
    !pagamentoAvista &&
    !diaPlano &&
    !quintoDiaUtil
  ) {
    throw new Error(DIA_VENCIMENTO_MENSALIDADE_PENDENTE_MSG);
  }

  let parcelas: ContratoParcela[] = pagamentoAvista
    ? [
        {
          indice: 1,
          dataIso: dataContrato,
          valorCentavos: valorAvistaCentavos,
          valor: centsToReais(valorAvistaCentavos),
        },
      ]
    : tipoDocumento === "mensalidade" && vigencia && (quintoDiaUtil || diaPlano)
      ? (quintoDiaUtil
          ? montarDatasMensalidadesQuintoDiaUtil({
              inicioVigenciaIso: vigencia.inicio,
              quantidade: mesesMensalidade,
            })
          : montarDatasMensalidadesPlano({
              inicioVigenciaIso: vigencia.inicio,
              dia: diaPlano as 10 | 20,
              quantidade: mesesMensalidade,
            })
        ).map((dataIso, indice) => {
          const valorCentavos = Math.round(valor * 100);
          return {
            indice: indice + 1,
            dataIso,
            valorCentavos,
            valor: centsToReais(valorCentavos),
          };
        })
      : tipoDocumento === "mensalidade"
        ? []
        : montarParcelasPontual({
            valorTotal: valor,
            quantidadeParcelas: resolveParcelasQuantidade(orcamento, aprovacao),
            dataContrato,
          });

  if (
    tipoDocumento !== "parecer_tecnico" &&
    contratoUsaCronogramaVencimentos(tipoDocumento) &&
    params.vencimentosIso &&
    params.vencimentosIso.length > 0
  ) {
    parcelas = aplicarDatasNasParcelas(parcelas, params.vencimentosIso);
  }

  const contratante: ContratoParteContratante = {
    razaoSocial: orcamento.cliente_nome.trim(),
    cnpj: orcamento.cliente_cnpj?.trim() || null,
    endereco: orcamento.cliente_endereco?.trim() || null,
    // E-mail e telefone: o chamador aplica o cadastro atual do cliente vinculado.
    // Aqui não há fallback para outro contato.
    telefone: orcamento.telefone?.trim() || null,
    email: orcamento.email?.trim() || null,
    setor: orcamento.cliente_setor?.trim() || null,
  };

  if (tipoDocumento === "insalubridade") {
    throw new Error(SERVICO_INSALUBRIDADE_CONTRATO_NAO_CONFIGURADO_MSG);
  }
  if (tipoDocumento === "ltcat") {
    throw new Error(SERVICO_LTCAT_CONTRATO_NAO_CONFIGURADO_MSG);
  }

  if (tipoDocumento === "parecer_tecnico") {
    const pagamento = resolverPagamentoContratoParecer({
      orcamento,
      dataContrato,
    });
    if (pagamento.pendente) {
      throw new Error(pagamento.pendente);
    }
    let parcelasParecer = pagamento.parcelas;
    if (params.vencimentosIso && params.vencimentosIso.length > 0) {
      parcelasParecer = aplicarDatasNasParcelas(
        parcelasParecer,
        params.vencimentosIso
      );
    }
    const clausulas = buildClausulasContratoParecer({
      numeroOrcamento: orcamento.numero.trim(),
      contratante,
      forma: pagamento.forma,
      valor: pagamento.valor,
      parcelas: parcelasParecer,
    });
    const qualificacao = qualificacaoContratoParecer(contratante);
    const textoQualificacao = [
      qualificacao.titulo,
      ...qualificacao.paragrafos,
    ].join("\n");
    const condicaoPagamento =
      pagamento.forma === "avista"
        ? "À vista"
        : formatCondicaoParcelasCentavos(
            pagamento.valor,
            pagamento.parcelas.length
          );
    return {
      modalidade,
      tipoDocumento,
      numeroOrcamento: orcamento.numero.trim(),
      dataContrato,
      contratante,
      colaboradores: 0,
      valor: pagamento.valor,
      condicaoPagamento,
      parcelas: parcelasParecer,
      servicos: resolveServicos(orcamento, aprovacao),
      clausulas,
      texto: `${textoQualificacao}\n\n${textoPlanoContrato(clausulas, "aet")}`,
      tituloLinhas: [...CONTRATO_PARECER_TITULO_LINHAS],
      qualificacao,
    };
  }

  if (tipoDocumento === "periculosidade") {
    const quantidadeParcelas = Math.max(1, parcelas.length);
    const clausulas = buildClausulasContratoPericulosidade({
      numeroOrcamento: orcamento.numero.trim(),
      contratante,
      valor,
      quantidadeParcelas,
      valorParcela: resolveValorParcela(aprovacao, parcelas, valor),
      parcelas,
    });
    const qualificacao = qualificacaoContratoPericulosidade(contratante);
    const textoQualificacao = [
      qualificacao.titulo,
      ...qualificacao.paragrafos,
    ].join("\n");
    return {
      modalidade,
      tipoDocumento,
      numeroOrcamento: orcamento.numero.trim(),
      dataContrato,
      contratante,
      colaboradores: 0,
      valor,
      condicaoPagamento:
        aprovacao?.condicao_pagamento?.trim() ||
        orcamento.forma_pagamento?.trim() ||
        null,
      parcelas,
      servicos: resolveServicos(orcamento, aprovacao),
      clausulas,
      texto: `${textoQualificacao}\n\n${textoPlanoContrato(clausulas, "aet")}`,
      tituloLinhas: [...CONTRATO_PERICULOSIDADE_TITULO_LINHAS],
      qualificacao,
    };
  }

  if (tipoDocumento === "pgr") {
    const quantidadeParcelas = Math.max(1, parcelas.length);
    const clausulas = buildClausulasContratoPgr({
      numeroOrcamento: orcamento.numero.trim(),
      contratante,
      valor,
      quantidadeParcelas,
      valorParcela: resolveValorParcela(aprovacao, parcelas, valor),
      parcelas,
    });
    const qualificacao = qualificacaoContratoPgr(contratante);
    const textoQualificacao = [
      qualificacao.titulo,
      ...qualificacao.paragrafos,
    ].join("\n");
    return {
      modalidade,
      tipoDocumento,
      numeroOrcamento: orcamento.numero.trim(),
      dataContrato,
      contratante,
      colaboradores: 0,
      valor,
      condicaoPagamento:
        aprovacao?.condicao_pagamento?.trim() ||
        orcamento.forma_pagamento?.trim() ||
        null,
      parcelas,
      servicos: resolveServicos(orcamento, aprovacao),
      clausulas,
      texto: `${textoQualificacao}\n\n${textoPlanoContrato(clausulas, "aet")}`,
      tituloLinhas: [...CONTRATO_PGR_TITULO_LINHAS],
      qualificacao,
    };
  }

  if (tipoDocumento === "aet") {
    const quantidadeParcelas = Math.max(1, parcelas.length);
    const clausulas = buildClausulasContratoAet({
      numeroOrcamento: orcamento.numero.trim(),
      contratante,
      valor,
      quantidadeParcelas,
      valorParcela: resolveValorParcela(aprovacao, parcelas, valor),
      parcelas,
    });
    const qualificacao = qualificacaoContratoAet(contratante);
    const textoQualificacao = [
      qualificacao.titulo,
      ...qualificacao.paragrafos,
    ].join("\n");
    return {
      modalidade,
      tipoDocumento,
      numeroOrcamento: orcamento.numero.trim(),
      dataContrato,
      contratante,
      colaboradores: 0,
      valor,
      condicaoPagamento:
        aprovacao?.condicao_pagamento?.trim() ||
        orcamento.forma_pagamento?.trim() ||
        null,
      parcelas,
      servicos: resolveServicos(orcamento, aprovacao),
      clausulas,
      texto: `${textoQualificacao}\n\n${textoPlanoContrato(clausulas, "aet")}`,
      tituloLinhas: [...CONTRATO_AET_TITULO_LINHAS],
      qualificacao,
    };
  }

  const exameCatalogo = mensalidade ? valorExameClinicoAvulsoMensalidade() : null;
  const exameAdmissionalSalvo = mensalidade
    ? centavosSalvosParaReais(aprovacao?.mensalidade_exame_avulso_centavos)
    : null;
  const exameDemissionalSalvo = mensalidade
    ? centavosSalvosParaReais(aprovacao?.mensalidade_exame_demissional_centavos)
    : null;
  const exameAvulso = mensalidade
    ? {
        admissional: exameAdmissionalSalvo ?? exameCatalogo?.admissional ?? null,
        demissional:
          exameDemissionalSalvo ??
          exameCatalogo?.demissional ??
          exameAdmissionalSalvo ??
          null,
      }
    : null;
  const renovacaoBase = mensalidade
    ? centavosSalvosParaReais(aprovacao?.mensalidade_renovacao_base_centavos)
    : null;
  const renovacaoIncremento = mensalidade
    ? centavosSalvosParaReais(aprovacao?.mensalidade_renovacao_incremento_centavos)
    : null;
  const administracaoPlataformas = orcamentoUsaContratoGestaoSstPlataformas({
    numero: orcamento.numero,
    itens,
  });
  const ctx: ContratoNavarroContexto = {
    modalidade,
    numeroOrcamento: orcamento.numero.trim(),
    orcamentoId: orcamento.id,
    clienteId: orcamento.cliente_id,
    aprovacaoId: aprovacao?.id,
    dataContrato,
    contratante,
    colaboradores,
    valor,
    condicaoPagamento: mensalidade
      ? pagamentoAvista
        ? "À vista"
        : `${mesesMensalidade} mensalidades`
      : aprovacao?.condicao_pagamento?.trim() ||
        orcamento.forma_pagamento?.trim() ||
        null,
    parcelas,
    servicos: resolveServicos(orcamento, aprovacao),
    pagamentoMensalidade: mensalidade
      ? {
          forma: pagamentoAvista ? "avista" : "mensal",
          meses: mesesMensalidade,
          valorMensal: valor,
          valorBruto: Number(aprovacao?.mensalidade_valor_bruto) || 0,
          desconto: Number(aprovacao?.mensalidade_desconto_valor) || 0,
          valorFinal: centsToReais(valorAvistaCentavos),
          vencimentoIso: pagamentoAvista
            ? dataContrato
            : (aprovacao?.mensalidade_vencimento ?? "").trim().slice(0, 10),
          valorPontual: Number(aprovacao?.mensalidade_valor_pontual) || 0,
        }
      : null,
    valorExameClinicoAvulso: exameAvulso?.admissional ?? null,
    valorExameClinicoDemissional:
      exameAvulso &&
      exameAvulso.demissional != null &&
      exameAvulso.demissional !== exameAvulso.admissional
        ? exameAvulso.demissional
        : null,
    vigenciaInicioIso: vigencia?.inicio ?? null,
    vigenciaFimIso: vigencia?.fim ?? null,
    diaVencimentoMensalidade: pagamentoAvista || quintoDiaUtil ? null : diaPlano,
    vencimentoRegraMensalidade:
      !pagamentoAvista && quintoDiaUtil ? "quinto_dia_util" : null,
    modeloVersao: resolverModeloContratualParaGeracao(modalidade),
    contratoModeloVersao: versaoModeloContratoGravada(
      aprovacao?.contrato_modelo_versao
    ),
    renovacaoBaseReais: renovacaoBase,
    renovacaoIncrementoReais: renovacaoIncremento,
    renovacaoAutomatica: renovacaoAutomaticaParaGeracao({
      salva: aprovacao?.mensalidade_renovacao_automatica,
      pagamento: aprovacao?.mensalidade_pagamento,
      mensalidade,
    }),
    alteracaoContratacao: alteracaoContratacaoDoAprovacao(aprovacao, vigencia?.inicio),
    administracaoPlataformas,
    textosProposta: administracaoPlataformas
      ? textosPropostaDoOrcamento({
          numero: orcamento.numero,
          observacoesOrcamento: orcamento.observacoes,
          observacoesAprovacao: aprovacao?.observacoes,
        })
      : null,
  };

  const clausulas = buildClausulasContrato(ctx);
  return {
    ...ctx,
    tipoDocumento,
    clausulas,
    texto: textoPlanoContrato(clausulas, "sst"),
    tituloLinhas: administracaoPlataformas
      ? [...CONTRATO_GESTAO_SST_PLATAFORMAS_TITULO_LINHAS]
      : [...SST_TITULO_LINHAS],
  };
}

export function resumoConferenciaContrato(doc: ContratoNavarroDocumento): {
  cliente: string;
  cnpj: string;
  orcamento: string;
  modalidade: string;
  colaboradores: string;
  valor: string;
  dataContrato: string;
  condicaoPagamento: string | null;
  contratanteRedacao: string;
  contratadaRedacao: string;
  pagamentoAvista: {
    bruto: string;
    desconto: string;
    final: string;
    vencimento: string;
    meses: string;
  } | null;
} {
  return {
    cliente: doc.contratante.razaoSocial,
    cnpj: doc.contratante.cnpj?.trim() || "—",
    orcamento: doc.numeroOrcamento,
    modalidade:
      doc.tipoDocumento === "aet"
        ? "Laudo AET"
        : doc.tipoDocumento === "parecer_tecnico"
          ? "Laudo de Parecer Técnico"
          : doc.tipoDocumento === "periculosidade"
            ? "Laudo de Periculosidade (NR16)"
            : doc.tipoDocumento === "pgr"
              ? "PGR - Programa de Gerenciamento de Riscos"
          : doc.modalidade === "mensalidade"
            ? "Mensalidade"
            : "Pontual",
    colaboradores:
      doc.tipoDocumento === "aet" ||
      doc.tipoDocumento === "parecer_tecnico" ||
      doc.tipoDocumento === "periculosidade" ||
      doc.tipoDocumento === "pgr" ||
      doc.colaboradores < 1
        ? "—"
        : String(doc.colaboradores),
    valor: formatValorContratoResumo(doc.modalidade, doc.valor),
    dataContrato: formatDateIsoToBR(doc.dataContrato),
    condicaoPagamento:
      doc.tipoDocumento === "parecer_tecnico"
        ? doc.condicaoPagamento
        : null,
    contratanteRedacao: redigirContratante(doc.contratante),
    contratadaRedacao: redigirContratada(),
    pagamentoAvista:
      doc.pagamentoMensalidade?.forma === "avista"
        ? {
            meses: String(doc.pagamentoMensalidade.meses),
            bruto: formatCurrency(doc.pagamentoMensalidade.valorBruto ?? 0),
            desconto: formatCurrency(doc.pagamentoMensalidade.desconto ?? 0),
            final: formatCurrency(doc.pagamentoMensalidade.valorFinal ?? 0),
            vencimento: doc.pagamentoMensalidade.vencimentoIso
              ? formatDateIsoToBR(doc.pagamentoMensalidade.vencimentoIso)
              : "—",
          }
        : null,
  };
}
