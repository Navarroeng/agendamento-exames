import "server-only";

import { todayIsoSaoPaulo } from "@/lib/agendamento-datetime";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  aptoParaEmitirCertificado,
  calcularProximoTreinamento,
  calcularVencimentoCertificado,
  mapTreinamentoNrRow,
  parseInstrutoresNr,
  MENSAGEM_ERRO_TREINAMENTO_NR,
  patchRemocaoTreinamentoNr,
  pendenciasEmissaoCertificado,
  requestIdRegistroValido,
  situacaoAposEmissaoNr,
  type CodigoErroTreinamentoNr,
  pendenciasRascunhoTreinamento,
  type SituacaoTreinamentoNr,
  type SnapshotCertificadoNr,
  type TipoTreinamentoNr,
  type TreinamentoNrRegistro,
} from "@/lib/gestao-plataforma-treinamentos";
import { gerarPdfCertificadoNr } from "@/lib/certificado-nr-pdf";
import { nomeArquivoCertificadoNr } from "@/lib/certificado-nome-arquivo";
import { normalizarCodigoValidacao } from "@/lib/certificado-validacao";
import {
  buscarModeloCertificadoNr,
  codigoNrCanonico,
  inferirCursoNr20Explicito,
  NR18_AVISO_ESCOPO_BASICO,
  resumoFonteOficialNr,
  type ClasseInstalacaoNr20,
  type CursoNr20Tipo,
  type OrigemValidadeCertificado,
} from "@/lib/certificado-nr-modelos";
import {
  cpfCompletoParaCertificado,
  MENSAGEM_CPF_CERTIFICADO_INVALIDO,
} from "@/lib/cpf-certificado";
import { gerarCodigoValidacaoCertificado } from "@/services/certificado-validacao.server";
import {
  CERTIFICADO_NR_ORG_NAVARRO,
  ehCodigoNr06,
  NR06_CARGA_HORARIA_MINUTOS,
  NR06_HORARIO_FIM_SUGERIDO,
  NR06_HORARIO_INICIO_SUGERIDO,
  qualificacaoResponsavelNavarro,
} from "@/lib/certificado-nr-modelo-navarro";
import { decidirFinanceiroNovoTreinamento } from "@/lib/treinamento-financeiro";
import {
  mensagemLacunasCatalogo,
  patchCatalogoAusente,
  patchRegistroAusente,
  resolverPadraoCursoNr,
  type EntradaCursoModelo,
  type PadraoCursoNr,
} from "@/lib/treinamento-modelo-catalogo";
import { resolverEscopoGestaoPlataformas } from "@/services/gestao-plataformas.server";
import { listarColaboradoresPortal } from "@/services/portal-colaboradores.server";

const BUCKET = "gestao-plataformas-anexos";

function texto(valor: unknown): string {
  return String(valor ?? "").trim();
}

function dataOuNull(valor: unknown): string | null {
  const bruto = texto(valor);
  return /^\d{4}-\d{2}-\d{2}$/.test(bruto) ? bruto : null;
}

function tipoOuNull(valor: unknown): TipoTreinamentoNr | null {
  const bruto = texto(valor);
  return bruto === "inicial" || bruto === "periodico" || bruto === "eventual"
    ? bruto
    : null;
}

function entradaCursoDeLinha(row: Record<string, unknown>): EntradaCursoModelo {
  return {
    codigo: texto(row.codigo) || null,
    nome: texto(row.nome) || null,
    tituloTreinamento: texto(row.titulo_treinamento) || null,
    conteudoProgramatico: texto(row.conteudo_programatico) || null,
    cargaHorariaMinutos:
      row.carga_horaria_minutos == null ? null : Number(row.carga_horaria_minutos) || null,
    tipoTreinamento: tipoOuNull(row.tipo_treinamento),
    modalidade: texto(row.modalidade) || null,
    instrutores: parseInstrutoresNr(row.instrutores),
    responsavelTecnicoNome: texto(row.responsavel_tecnico_nome) || null,
    responsavelTecnicoQualificacao: texto(row.responsavel_tecnico_qualificacao) || null,
    organizacaoMinistrante: texto(row.organizacao_ministrante) || null,
  };
}

async function gravarPadraoNoCatalogo(
  admin: ReturnType<typeof createAdminClient>,
  cursoId: string,
  curso: EntradaCursoModelo,
  padrao: PadraoCursoNr
) {
  const patch = patchCatalogoAusente(curso, padrao);
  if (!patch) return;
  const { error } = await admin
    .from("gestao_plataforma_cursos")
    .update({ ...patch, atualizado_em: new Date().toISOString() })
    .eq("id", cursoId);
  if (error) {
    registrarFalhaTreinamento("catalogo.padrao", "REGISTRO", { treinamentoId: cursoId }, error);
  }
}

export async function listarTreinamentosGestao(colaboradorId?: string): Promise<
  | { ok: true; treinamentos: TreinamentoNrRegistro[] }
  | { ok: false; status: number; error: string }
> {
  const escopo = await resolverEscopoGestaoPlataformas();
  if (!escopo.ok) return escopo;
  const admin = createAdminClient();
  let consulta = admin
    .from("gestao_plataforma_treinamentos")
    .select("*")
    .eq("cliente_id", escopo.escopo.clienteId)
    .eq("vigente", true)
    .order("criado_em", { ascending: false });
  if (colaboradorId?.trim()) {
    consulta = consulta.eq("colaborador_id", colaboradorId.trim());
  }
  const { data, error } = await consulta;
  if (error) {
    if (/gestao_plataforma_treinamentos|does not exist|schema cache/i.test(error.message)) {
      return { ok: true, treinamentos: [] };
    }
    return { ok: false, status: 500, error: "Não foi possível carregar os treinamentos." };
  }
  const linhas = await completarTreinamentosIncompletos(
    admin,
    (data ?? []) as Record<string, unknown>[]
  );
  return {
    ok: true,
    treinamentos: linhas.map(mapTreinamentoNrRow),
  };
}

/**
 * Completa registros vigentes que ainda não têm os dados do modelo.
 * Atualiza só colunas vazias. Data, valor, cobrança, fatura, PDF e snapshot ficam como estão.
 */
export async function completarTreinamentosIncompletos(
  admin: ReturnType<typeof createAdminClient>,
  rows: Record<string, unknown>[]
): Promise<Record<string, unknown>[]> {
  const pendentes = rows.filter((row) => {
    if (row.vigente === false) return false;
    return !aptoParaEmitirCertificado(mapTreinamentoNrRow(row));
  });
  if (pendentes.length === 0) return rows;

  const cursoIds = Array.from(
    new Set(pendentes.map((row) => texto(row.curso_id)).filter(Boolean))
  );
  const cursos = new Map<string, Record<string, unknown>>();
  if (cursoIds.length > 0) {
    const { data } = await admin
      .from("gestao_plataforma_cursos")
      .select(
        "id, nome, codigo, titulo_treinamento, conteudo_programatico, carga_horaria_minutos, tipo_treinamento, modalidade, instrutores, responsavel_tecnico_nome, responsavel_tecnico_qualificacao, organizacao_ministrante"
      )
      .in("id", cursoIds);
    for (const curso of (data ?? []) as Record<string, unknown>[]) {
      cursos.set(String(curso.id), curso);
    }
  }

  const atualizados = new Map<string, Record<string, unknown>>();
  for (const row of pendentes) {
    const registro = mapTreinamentoNrRow(row);
    const curso = registro.cursoId ? cursos.get(registro.cursoId) : undefined;
    const entrada = curso
      ? entradaCursoDeLinha(curso)
      : {
          codigo: registro.codigoNr,
          nome: registro.nomeTreinamento,
          tituloTreinamento: registro.nomeTreinamento,
        };
    const resolucao = resolverPadraoCursoNr(entrada);
    if (!resolucao.ok) continue;
    const patch = patchRegistroAusente(registro, resolucao.padrao);
    if (Object.keys(patch).length === 0) continue;
    const { data, error } = await admin
      .from("gestao_plataforma_treinamentos")
      .update({ ...patch, atualizado_em: new Date().toISOString() })
      .eq("id", registro.id)
      .eq("cliente_id", texto(row.cliente_id))
      .eq("vigente", true)
      .select("*")
      .maybeSingle();
    if (error || !data) {
      registrarFalhaTreinamento(
        "completar.modelo",
        "REGISTRO",
        { clienteId: texto(row.cliente_id), treinamentoId: registro.id },
        error ?? new Error("registro não atualizado")
      );
      continue;
    }
    atualizados.set(registro.id, data as Record<string, unknown>);
    if (curso && registro.cursoId) {
      await gravarPadraoNoCatalogo(admin, registro.cursoId, entradaCursoDeLinha(curso), resolucao.padrao);
    }
  }

  return rows.map((row) => atualizados.get(String(row.id)) ?? row);
}

type EntradaTreinamento = {
  id?: string;
  colaboradorId: string;
  cursoId?: string | null;
  situacao: SituacaoTreinamentoNr;
  codigoNr?: string | null;
  nomeTreinamento?: string | null;
  conteudoProgramatico?: string | null;
  dataInicio?: string | null;
  dataConclusao?: string | null;
  cargaHorariaMinutos?: number | null;
  localRealizacao?: string | null;
  horarioInicio?: string | null;
  horarioFim?: string | null;
  tipoTreinamento?: TipoTreinamentoNr | null;
  modalidade?: string | null;
  instrutores?: { nome: string; qualificacao: string }[];
  responsavelTecnicoNome?: string | null;
  responsavelTecnicoQualificacao?: string | null;
  organizacaoMinistrante?: string | null;
  proximoTreinamentoEm?: string | null;
  periodicidadeMeses?: number | null;
  origemValidade?: OrigemValidadeCertificado | null;
  modeloNrId?: string | null;
  maquinaEquipamento?: string | null;
  atividadeDesenvolvida?: string | null;
  classeInstalacaoNr20?: ClasseInstalacaoNr20 | null;
  cursoNr20?: CursoNr20Tipo | null;
  confirmarConclusao?: boolean;
  requestId?: string | null;
  /** Empresa do treinamento. Sem valor, permanece o cliente da Gestão de Plataformas. */
  clienteId?: string | null;
  colaboradorNome?: string | null;
  semCobranca?: boolean;
  motivoSemCobranca?: string | null;
  valorCobradoCentavos?: number | null;
  podeAjustarValor?: boolean;
  usuarioNome?: string | null;
  observacao?: string | null;
};

function horarioOuNull(valor: unknown): string | null {
  const bruto = texto(valor);
  return /^\d{2}:\d{2}$/.test(bruto) ? bruto : null;
}

function origemValidadeOuNull(valor: unknown): OrigemValidadeCertificado | null {
  const bruto = texto(valor);
  return bruto === "normativo" || bruto === "interno" ? bruto : null;
}

function classeNr20OuNull(valor: unknown): ClasseInstalacaoNr20 | null {
  const bruto = texto(valor).toUpperCase();
  return bruto === "I" || bruto === "II" || bruto === "III" ? bruto : null;
}

function cursoNr20OuNull(valor: unknown): CursoNr20Tipo | null {
  const bruto = texto(valor);
  return bruto === "iniciacao" ||
    bruto === "basico" ||
    bruto === "intermediario" ||
    bruto === "avancado_1" ||
    bruto === "avancado_2" ||
    bruto === "especifico"
    ? bruto
    : null;
}

function resolverPeriodicidadeEOrigem(params: {
  periodicidadeEntrada: number | null | undefined;
  origemEntrada: OrigemValidadeCertificado | null;
}): {
  periodicidadeMeses: number;
  origemValidade: OrigemValidadeCertificado;
} {
  // Regra interna solicitada pela Navarro: validade padrão de 12 meses para todos os certificados NR
  // emitidos pelo gerador compartilhado, sem apresentá-la como prazo universal da norma.
  if (params.periodicidadeEntrada != null) {
    const val = Number(params.periodicidadeEntrada);
    if (Number.isFinite(val) && val > 0) {
      return {
        periodicidadeMeses: Math.trunc(val),
        origemValidade: params.origemEntrada ?? "interno",
      };
    }
  }
  return {
    periodicidadeMeses: 12,
    origemValidade: "interno",
  };
}

export async function salvarTreinamentoGestao(
  entrada: EntradaTreinamento
): Promise<
  | { ok: true; treinamento: TreinamentoNrRegistro; pendencias: string[] }
  | { ok: false; status: number; error: string; codigo?: CodigoErroTreinamentoNr }
> {
  const escopo = await resolverEscopoGestaoPlataformas();
  if (!escopo.ok) return escopo;
  const catalogoClienteId = escopo.escopo.clienteId;
  const clienteId = entrada.clienteId?.trim() || catalogoClienteId;
  const colaboradorId = entrada.colaboradorId.trim();
  if (!colaboradorId) {
    return { ok: false, status: 400, error: "Informe o colaborador." };
  }

  const admin = createAdminClient();
  if (clienteId !== catalogoClienteId) {
    const { data: empresa } = await admin
      .from("clientes")
      .select("id")
      .eq("id", clienteId)
      .maybeSingle();
    if (!empresa) {
      return { ok: false, status: 400, error: "Selecione uma empresa cadastrada." };
    }
  }

  const { colaboradores } = await listarColaboradoresPortal(clienteId);
  const colaborador = colaboradores.find((linha) => linha.id === colaboradorId);
  if (!colaborador) {
    return {
      ok: false,
      status: 400,
      error: "Colaborador não encontrado no cadastro desta empresa.",
    };
  }

  let curso: Record<string, unknown> | null = null;
  if (entrada.cursoId) {
    const { data } = await admin
      .from("gestao_plataforma_cursos")
      .select("*")
      .eq("id", entrada.cursoId)
      .eq("cliente_id", catalogoClienteId)
      .maybeSingle();
    curso = (data as Record<string, unknown> | null) ?? null;
    if (!curso) {
      return { ok: false, status: 400, error: "Selecione um treinamento do catálogo." };
    }
  }

  const cursoModelo = curso ? entradaCursoDeLinha(curso) : null;
  const resolucao = cursoModelo ? resolverPadraoCursoNr(cursoModelo) : null;
  if (!entrada.id) {
    if (!curso || !resolucao) {
      return { ok: false, status: 400, error: "Selecione um treinamento do catálogo." };
    }
    if (!resolucao.ok) {
      return { ok: false, status: 400, error: mensagemLacunasCatalogo(resolucao.lacunas) };
    }
  }
  const padrao = resolucao && resolucao.ok && !entrada.id ? resolucao.padrao : null;
  const hoje = todayIsoSaoPaulo();

  let datasGravadas: { inicio: string | null; conclusao: string | null } | null = null;
  if (entrada.id) {
    const { data: existenteDatas } = await admin
      .from("gestao_plataforma_treinamentos")
      .select("id, vigente, data_inicio, data_conclusao")
      .eq("id", entrada.id)
      .eq("cliente_id", clienteId)
      .maybeSingle();
    if (!existenteDatas) {
      return { ok: false, status: 404, error: "Treinamento não encontrado." };
    }
    if (existenteDatas.vigente === false) {
      return {
        ok: false,
        status: 409,
        error: "Este treinamento foi removido da ficha e não pode ser alterado.",
      };
    }
    datasGravadas = {
      inicio: dataOuNull(existenteDatas.data_inicio),
      conclusao: dataOuNull(existenteDatas.data_conclusao),
    };
  }

  const codigoNr = padrao?.codigoNr || texto(entrada.codigoNr) || texto(curso?.codigo) || null;
  const nomeTreinamento =
    padrao?.nomeTreinamento ||
    texto(entrada.nomeTreinamento) ||
    texto(curso?.titulo_treinamento) ||
    texto(curso?.nome);
  const situacao: SituacaoTreinamentoNr = entrada.confirmarConclusao
    ? "concluido"
    : entrada.situacao === "anexo_externo"
      ? "anexo_externo"
      : entrada.situacao === "concluido"
        ? "concluido"
        : "rascunho";

  const dataRealizacao = datasGravadas
    ? datasGravadas.inicio
    : padrao
      ? hoje
      : (dataOuNull(entrada.dataInicio) ?? dataOuNull(entrada.dataConclusao));
  const dataConclusao = datasGravadas
    ? (datasGravadas.conclusao ?? datasGravadas.inicio)
    : padrao
      ? hoje
      : (dataOuNull(entrada.dataConclusao) ?? dataRealizacao);

  const ehNr06 = ehCodigoNr06(codigoNr);
  const modeloNrId = padrao?.modeloNrId || texto(entrada.modeloNrId) || null;
  const maquinaEquipamento = texto(entrada.maquinaEquipamento) || null;
  const atividadeDesenvolvida = texto(entrada.atividadeDesenvolvida) || null;
  const classeInstalacaoNr20 =
    padrao?.classeInstalacaoNr20 ?? classeNr20OuNull(entrada.classeInstalacaoNr20);
  const cursoNr20 =
    padrao?.cursoNr20 ??
    cursoNr20OuNull(entrada.cursoNr20) ??
    buscarModeloCertificadoNr(modeloNrId)?.cursoNr20 ??
    (codigoNrCanonico(codigoNr) === "NR20" ? inferirCursoNr20Explicito(nomeTreinamento) : null);
  const tipoTreinamentoResolvido =
    padrao?.tipoTreinamento ||
    entrada.tipoTreinamento ||
    tipoOuNull(curso?.tipo_treinamento) ||
    (ehNr06 ? "inicial" : null);

  const { periodicidadeMeses, origemValidade } = padrao
    ? { periodicidadeMeses: padrao.periodicidadeMeses, origemValidade: padrao.origemValidade }
    : resolverPeriodicidadeEOrigem({
        periodicidadeEntrada: entrada.periodicidadeMeses,
        origemEntrada: origemValidadeOuNull(entrada.origemValidade),
      });

  const proximo = padrao
    ? calcularProximoTreinamento(dataConclusao, periodicidadeMeses)
    : (dataOuNull(entrada.proximoTreinamentoEm) ??
      calcularProximoTreinamento(dataConclusao, periodicidadeMeses));

  const cargaPadrao = padrao
    ? padrao.cargaHorariaMinutos
    : (entrada.cargaHorariaMinutos ??
      (curso?.carga_horaria_minutos == null ? null : Number(curso.carga_horaria_minutos)));
  const horarioInicioPadrao = padrao
    ? padrao.horarioInicio
    : horarioOuNull(entrada.horarioInicio) || (ehNr06 ? NR06_HORARIO_INICIO_SUGERIDO : null);
  const horarioFimPadrao = padrao
    ? padrao.horarioFim
    : horarioOuNull(entrada.horarioFim) || (ehNr06 ? NR06_HORARIO_FIM_SUGERIDO : null);

  const instrutoresEntrada = (entrada.instrutores ?? []).filter((item) => item.nome.trim());
  const instrutoresCatalogo = parseInstrutoresNr(curso?.instrutores);
  const instrutoresResolvidos = padrao
    ? padrao.instrutores
    : instrutoresEntrada.length > 0
      ? instrutoresEntrada
      : instrutoresCatalogo.length > 0
        ? instrutoresCatalogo
        : ehNr06
          ? [
              {
                nome: CERTIFICADO_NR_ORG_NAVARRO.responsavelNome,
                qualificacao: `CREA ${CERTIFICADO_NR_ORG_NAVARRO.crea}`,
              },
            ]
          : [];

  const metadadosExtrasSnapshot: Record<string, unknown> = {
    periodicidadeMeses,
    origemValidade,
    modeloNrId,
    maquinaEquipamento,
    atividadeDesenvolvida,
    classeInstalacaoNr20,
    cursoNr20,
  };

  const payload = {
    cliente_id: clienteId,
    colaborador_id: colaboradorId,
    curso_id: entrada.cursoId || curso?.id || null,
    situacao,
    codigo_nr: codigoNr,
    nome_treinamento: nomeTreinamento,
    conteudo_programatico:
      padrao?.conteudoProgramatico ||
      texto(entrada.conteudoProgramatico) ||
      texto(curso?.conteudo_programatico) ||
      null,
    data_inicio: dataRealizacao,
    data_conclusao: dataConclusao,
    carga_horaria_minutos:
      cargaPadrao ?? (ehNr06 ? NR06_CARGA_HORARIA_MINUTOS : null),
    local_realizacao:
      padrao?.localRealizacao ||
      texto(entrada.localRealizacao) ||
      CERTIFICADO_NR_ORG_NAVARRO.endereco,
    horario_inicio: horarioInicioPadrao,
    horario_fim: horarioFimPadrao,
    tipo_treinamento: tipoTreinamentoResolvido,
    modalidade:
      padrao?.modalidade ||
      texto(entrada.modalidade) ||
      texto(curso?.modalidade) ||
      (ehNr06 ? "Presencial" : null),
    instrutores: instrutoresResolvidos,
    responsavel_tecnico_nome:
      padrao?.responsavelTecnicoNome ||
      texto(entrada.responsavelTecnicoNome) ||
      texto(curso?.responsavel_tecnico_nome) ||
      CERTIFICADO_NR_ORG_NAVARRO.responsavelNome,
    responsavel_tecnico_qualificacao: qualificacaoResponsavelNavarro(
      padrao?.responsavelTecnicoQualificacao ||
        texto(entrada.responsavelTecnicoQualificacao) ||
        texto(curso?.responsavel_tecnico_qualificacao) ||
        null
    ),
    organizacao_ministrante:
      padrao?.organizacaoMinistrante ||
      texto(entrada.organizacaoMinistrante) ||
      texto(curso?.organizacao_ministrante) ||
      CERTIFICADO_NR_ORG_NAVARRO.nome,
    proximo_treinamento_em: proximo,
    periodicidade_meses: periodicidadeMeses,
    origem_validade: origemValidade,
    modelo_nr_id: modeloNrId,
    maquina_equipamento: maquinaEquipamento,
    atividade_desenvolvida: atividadeDesenvolvida,
    classe_instalacao_nr20: classeInstalacaoNr20,
    curso_nr20: cursoNr20,
    atualizado_em: new Date().toISOString(),
    vigente: true,
  };

  if (situacao === "rascunho") {
    const faltas = pendenciasRascunhoTreinamento({
      cursoId: payload.curso_id ? String(payload.curso_id) : null,
      nomeTreinamento: payload.nome_treinamento,
      dataInicio: payload.data_inicio,
    });
    if (faltas.length > 0 && !entrada.id) {
      // permite rascunho mínimo, mas exige ao menos nome e início para criar
      if (!payload.nome_treinamento || payload.nome_treinamento.length < 2) {
        return { ok: false, status: 400, error: faltas[0] };
      }
    }
  }

  const requestId = !entrada.id ? requestIdRegistroValido(entrada.requestId) : null;

  // Mesma tentativa repetida (ex.: resposta perdida): devolve o registro já criado.
  if (requestId) {
    const jaCriado = await buscarRegistroDaTentativa(admin, clienteId, requestId);
    if (jaCriado) {
      return {
        ok: true,
        treinamento: jaCriado,
        pendencias: pendenciasEmissaoCertificado(jaCriado),
      };
    }
  }

  async function gravar(dados: Record<string, unknown>) {
    return entrada.id
      ? await admin
          .from("gestao_plataforma_treinamentos")
          .update(dados)
          .eq("id", entrada.id)
          .eq("cliente_id", clienteId)
          .eq("vigente", true)
          .select("*")
          .maybeSingle()
      : await admin
          .from("gestao_plataforma_treinamentos")
          .insert(dados)
          .select("*")
          .maybeSingle();
  }

  let dados: Record<string, unknown> = requestId
    ? { ...payload, registro_request_id: requestId }
    : { ...payload };

  if (!entrada.id) {
    if (curso?.inativado_em) {
      return { ok: false, status: 400, error: "Esta NR está inativa no catálogo." };
    }
    const precoCatalogo =
      curso?.valor_centavos == null ? null : Number(curso.valor_centavos);
    const financeiro = decidirFinanceiroNovoTreinamento({
      precoCatalogoCentavos: Number.isFinite(precoCatalogo) ? precoCatalogo : null,
      semCobranca: entrada.semCobranca === true,
      motivoSemCobranca: entrada.motivoSemCobranca,
      valorInformadoCentavos:
        entrada.valorCobradoCentavos == null ? null : entrada.valorCobradoCentavos,
      podeAjustarValor: entrada.podeAjustarValor === true,
      usuarioNome: entrada.usuarioNome?.trim() || "Equipe Navarro",
    });
    if (!financeiro.ok) {
      return { ok: false, status: 400, error: financeiro.error };
    }
    Object.assign(dados, financeiro.patch, {
      colaborador_nome: texto(entrada.colaboradorNome) || colaborador.nome,
      observacao: texto(entrada.observacao) || null,
    });
  }

  let { data, error } = await gravar(dados);
  // Banco sem a migration 181 (novas colunas multi-NR): guarda metadados no snapshot parcial.
  if (
    error &&
    /periodicidade_meses|origem_validade|modelo_nr_id|maquina_equipamento|atividade_desenvolvida|classe_instalacao_nr20|curso_nr20|schema cache|column/i.test(
      error.message ?? ""
    )
  ) {
    const {
      periodicidade_meses: _pm,
      origem_validade: _ov,
      modelo_nr_id: _mid,
      maquina_equipamento: _me,
      atividade_desenvolvida: _ad,
      classe_instalacao_nr20: _cl,
      curso_nr20: _c20,
      ...semExtras
    } = dados;
    dados = {
      ...semExtras,
      snapshot: metadadosExtrasSnapshot,
    };
    ({ data, error } = await gravar(dados));
  }
  // Banco sem a migration 180: grava sem o identificador (sem idempotência).
  if (error && /registro_request_id/i.test(error.message ?? "")) {
    const { registro_request_id: _rid, ...semRid } = dados;
    dados = semRid;
    ({ data, error } = await gravar(dados));
  }
  if (
    error &&
    /situacao_financeira|valor_cobrado_centavos|colaborador_nome|fatura_ativa_id/i.test(
      error.message ?? ""
    )
  ) {
    return {
      ok: false,
      status: 503,
      error:
        "A cobrança de treinamentos ainda não está disponível neste banco. Aplique a migration 181 antes de registrar.",
    };
  }
  // Banco sem as colunas de horário: grava sem elas.
  if (error && /horario_inicio|horario_fim|schema cache|column/i.test(error.message ?? "")) {
    const { horario_inicio: _hi, horario_fim: _hf, ...semHorario } = dados;
    ({ data, error } = await gravar(semHorario));
  }
  // Corrida entre duas tentativas iguais: a segunda devolve o registro da primeira.
  if (error?.code === "23505" && requestId) {
    const jaCriado = await buscarRegistroDaTentativa(admin, clienteId, requestId);
    if (jaCriado) {
      return {
        ok: true,
        treinamento: jaCriado,
        pendencias: pendenciasEmissaoCertificado(jaCriado),
      };
    }
  }

  if (error || !data) {
    registrarFalhaTreinamento(
      entrada.id ? "salvar.atualizar" : "salvar.inserir",
      "REGISTRO",
      { clienteId, treinamentoId: entrada.id ?? null },
      error ?? new Error("banco não devolveu o registro")
    );
    return falhaTreinamento(500, "REGISTRO");
  }

  if (!entrada.id && padrao && curso?.id) {
    await gravarPadraoNoCatalogo(admin, String(curso.id), entradaCursoDeLinha(curso), padrao);
  }

  const treinamento = mapTreinamentoNrRow(data as Record<string, unknown>);
  return {
    ok: true,
    treinamento,
    pendencias: pendenciasEmissaoCertificado(treinamento),
  };
}

function numeroCertificado(clienteId: string): string {
  const agora = new Date();
  const y = agora.getFullYear();
  const m = String(agora.getMonth() + 1).padStart(2, "0");
  const d = String(agora.getDate()).padStart(2, "0");
  const sufixo = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `NR-${y}${m}${d}-${clienteId.slice(0, 4).toUpperCase()}-${sufixo}`;
}

type AdminClienteGestao = ReturnType<typeof createAdminClient>;

/**
 * Registra a falha no servidor com a etapa e a categoria. Não grava nomes, CPF nem o
 * conteúdo das linhas: só a mensagem técnica truncada, para diagnóstico.
 */
function registrarFalhaTreinamento(
  etapa: string,
  codigo: CodigoErroTreinamentoNr,
  contexto: { clienteId?: string | null; treinamentoId?: string | null },
  erro: unknown
) {
  const mensagem =
    erro instanceof Error
      ? `${erro.name}: ${erro.message}`
      : typeof erro === "object" && erro !== null && "message" in erro
        ? String((erro as { message: unknown }).message)
        : String(erro);
  const codigoBanco =
    typeof erro === "object" && erro !== null && "code" in erro
      ? String((erro as { code: unknown }).code)
      : null;
  console.error("[gestao-plataformas/treinamentos]", {
    etapa,
    codigo,
    clienteId: contexto.clienteId ?? null,
    treinamentoId: contexto.treinamentoId ?? null,
    codigoBanco,
    detalhe: mensagem.slice(0, 300),
  });
}

function falhaTreinamento(
  status: number,
  codigo: CodigoErroTreinamentoNr,
  error?: string
): { ok: false; status: number; error: string; codigo: CodigoErroTreinamentoNr } {
  return {
    ok: false,
    status,
    error: error ?? MENSAGEM_ERRO_TREINAMENTO_NR[codigo],
    codigo,
  };
}

async function buscarRegistroDaTentativa(
  admin: AdminClienteGestao,
  clienteId: string,
  requestId: string
): Promise<TreinamentoNrRegistro | null> {
  const { data, error } = await admin
    .from("gestao_plataforma_treinamentos")
    .select("*")
    .eq("cliente_id", clienteId)
    .eq("registro_request_id", requestId)
    .maybeSingle();
  if (error || !data) return null;
  return mapTreinamentoNrRow(data as Record<string, unknown>);
}

/**
 * Reserva número, emissão e vencimento uma única vez, de forma condicional. Repetir a
 * emissão depois de uma falha reutiliza esses valores, sem gerar outro número.
 */
async function reservarNumeroCertificado(
  admin: AdminClienteGestao,
  clienteId: string,
  registro: TreinamentoNrRegistro,
  snapshotAtual: Record<string, unknown> | null
): Promise<
  | {
      ok: true;
      numero: string;
      emitidoEm: string;
      vencimentoEm: string | null;
      codigoValidacao: string;
    }
  | { ok: false; erro: unknown }
> {
  const codigoExistente = normalizarCodigoValidacao(snapshotAtual?.codigoValidacao);
  if (registro.numeroCertificado && registro.emitidoEm) {
    return {
      ok: true,
      numero: registro.numeroCertificado,
      emitidoEm: registro.emitidoEm,
      vencimentoEm: registro.vencimentoEm,
      codigoValidacao: codigoExistente ?? gerarCodigoValidacaoCertificado(),
    };
  }

  const agora = new Date().toISOString();
  const vencimento = calcularVencimentoCertificado({
    emitidoEmIso: agora,
    dataConclusao: registro.dataConclusao || registro.dataInicio,
    periodicidadeMeses: registro.periodicidadeMeses,
    codigoNr: registro.codigoNr,
  });
  const numero = numeroCertificado(clienteId);
  const codigoValidacao = codigoExistente ?? gerarCodigoValidacaoCertificado();

  const { data: reservado, error: reservaErro } = await admin
    .from("gestao_plataforma_treinamentos")
    .update({
      numero_certificado: numero,
      emitido_em: agora,
      vencimento_em: vencimento,
      snapshot: { ...(snapshotAtual ?? {}), codigoValidacao },
      atualizado_em: agora,
    })
    .eq("id", registro.id)
    .eq("cliente_id", clienteId)
    .eq("vigente", true)
    .is("numero_certificado", null)
    .select("numero_certificado, emitido_em, vencimento_em, snapshot")
    .maybeSingle();
  if (reservaErro) return { ok: false, erro: reservaErro };
  if (reservado) {
    const snapReservado = snapshotGuardado(reservado as Record<string, unknown>);
    return {
      ok: true,
      numero: String(reservado.numero_certificado),
      emitidoEm: String(reservado.emitido_em),
      vencimentoEm: reservado.vencimento_em ? String(reservado.vencimento_em).slice(0, 10) : null,
      codigoValidacao: normalizarCodigoValidacao(snapReservado?.codigoValidacao) ?? codigoValidacao,
    };
  }

  // Outra tentativa reservou primeiro: usa o que ficou gravado (inclusive o mesmo código de validação).
  const { data: gravado, error: releituraErro } = await admin
    .from("gestao_plataforma_treinamentos")
    .select("numero_certificado, emitido_em, vencimento_em, snapshot")
    .eq("id", registro.id)
    .eq("cliente_id", clienteId)
    .maybeSingle();
  if (releituraErro || !gravado?.numero_certificado || !gravado.emitido_em) {
    return { ok: false, erro: releituraErro ?? new Error("reserva de número sem valores gravados") };
  }
  const snapGravado = snapshotGuardado(gravado as Record<string, unknown>);
  return {
    ok: true,
    numero: String(gravado.numero_certificado),
    emitidoEm: String(gravado.emitido_em),
    vencimentoEm: gravado.vencimento_em ? String(gravado.vencimento_em).slice(0, 10) : null,
    codigoValidacao: normalizarCodigoValidacao(snapGravado?.codigoValidacao) ?? codigoValidacao,
  };
}

/** Dados congelados no PDF. O CPF entra sempre completo (já validado pelo chamador). */
function montarSnapshotEmissao(params: {
  registro: TreinamentoNrRegistro;
  colaboradorNome: string;
  colaboradorCargo: string;
  colaboradorCpf: string;
  empresaNome: string;
  numero: string;
  codigoValidacao: string;
  emitidoEm: string;
  vencimentoEm: string | null;
}): SnapshotCertificadoNr {
  const registro = params.registro;
  const dataRealizacao = registro.dataInicio || registro.dataConclusao || "";
  const ehNr06 = ehCodigoNr06(registro.codigoNr);
  const canonico = codigoNrCanonico(registro.codigoNr);
  const modelo = buscarModeloCertificadoNr(registro.modeloNrId);
  const escopoAviso =
    modelo?.escopoAviso ??
    (canonico === "NR18" && /\bb[aá]sic[oa]\b/i.test(registro.nomeTreinamento)
      ? NR18_AVISO_ESCOPO_BASICO
      : null);

  return {
    codigoNr: registro.codigoNr || "NR",
    nomeTreinamento: registro.nomeTreinamento,
    conteudoProgramatico: registro.conteudoProgramatico || "",
    dataInicio: dataRealizacao,
    dataConclusao: registro.dataConclusao || dataRealizacao,
    dataRealizacao,
    cargaHorariaMinutos: registro.cargaHorariaMinutos || 0,
    localRealizacao: registro.localRealizacao || CERTIFICADO_NR_ORG_NAVARRO.endereco,
    horarioInicio:
      registro.horarioInicio ||
      (ehNr06 ? NR06_HORARIO_INICIO_SUGERIDO : ""),
    horarioFim:
      registro.horarioFim ||
      (ehNr06 ? NR06_HORARIO_FIM_SUGERIDO : ""),
    tipoTreinamento: registro.tipoTreinamento || "inicial",
    modalidade: registro.modalidade || "Presencial",
    instrutores: registro.instrutores,
    responsavelTecnicoNome:
      registro.responsavelTecnicoNome || CERTIFICADO_NR_ORG_NAVARRO.responsavelNome,
    responsavelTecnicoQualificacao: qualificacaoResponsavelNavarro(
      registro.responsavelTecnicoQualificacao
    ),
    organizacaoMinistrante:
      registro.organizacaoMinistrante || CERTIFICADO_NR_ORG_NAVARRO.nome,
    organizacaoCnpj: CERTIFICADO_NR_ORG_NAVARRO.cnpj,
    organizacaoEndereco: CERTIFICADO_NR_ORG_NAVARRO.endereco,
    colaboradorNome: params.colaboradorNome,
    colaboradorCpf: params.colaboradorCpf,
    colaboradorCargo: params.colaboradorCargo,
    empresaNome: params.empresaNome,
    empresaDocumento: "",
    numeroCertificado: params.numero,
    codigoValidacao: params.codigoValidacao,
    emitidoEm: params.emitidoEm,
    vencimentoEm: params.vencimentoEm,
    periodicidadeMeses: registro.periodicidadeMeses ?? null,
    origemValidade: registro.origemValidade ?? null,
    proximoTreinamentoEm: registro.proximoTreinamentoEm ?? null,
    modeloNrId: registro.modeloNrId ?? null,
    maquinaEquipamento: registro.maquinaEquipamento ?? null,
    atividadeDesenvolvida: registro.atividadeDesenvolvida ?? null,
    classeInstalacaoNr20: registro.classeInstalacaoNr20 ?? null,
    cursoNr20: registro.cursoNr20 ?? null,
    escopoAviso,
    fonteNormativa: resumoFonteOficialNr(registro.codigoNr),
    aviso:
      "Este certificado aguarda assinaturas e não autoriza, por si só, a execução de atividades.",
  };
}

function snapshotGuardado(raw: Record<string, unknown>): Record<string, unknown> | null {
  const valor = raw.snapshot;
  return valor && typeof valor === "object" && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : null;
}

/**
 * Reemissão (correção de dados, como o CPF mascarado). Não toca o PDF anterior: gera uma nova
 * versão em caminho próprio, mantém número e datas da emissão original e arquiva a versão
 * substituída (inclusive assinatura e anexo) em `emissoesAnteriores`.
 */
async function reemitirCertificado(params: {
  admin: AdminClienteGestao;
  clienteId: string;
  clienteNome: string;
  registro: TreinamentoNrRegistro;
  snapshotAtual: Record<string, unknown> | null;
  colaboradorNome: string;
  colaboradorCargo: string;
  colaboradorCpf: string;
}): Promise<
  | {
      ok: true;
      treinamento: TreinamentoNrRegistro;
      pdfBase64: string;
      numeroCertificado: string;
      nomeArquivo: string;
    }
  | { ok: false; status: number; error: string; codigo: CodigoErroTreinamentoNr }
> {
  const { admin, clienteId, registro } = params;
  const numero = registro.numeroCertificado as string;
  const emitidoEm = registro.emitidoEm as string;
  const vencimentoEm =
    registro.vencimentoEm ??
    calcularVencimentoCertificado({
      emitidoEmIso: emitidoEm,
      dataConclusao: registro.dataConclusao || registro.dataInicio,
      periodicidadeMeses: registro.periodicidadeMeses,
      codigoNr: registro.codigoNr,
    });
  const agora = new Date().toISOString();

  const historicoAnterior = Array.isArray(params.snapshotAtual?.emissoesAnteriores)
    ? (params.snapshotAtual?.emissoesAnteriores as Record<string, unknown>[])
    : [];
  const { emissoesAnteriores: _historico, ...snapshotSubstituido } = (params.snapshotAtual ??
    {}) as Record<string, unknown>;
  // A versão 1 é a emissão original; cada reemissão incrementa a versão e gera código próprio.
  const versao = historicoAnterior.length + 2;
  const codigoAnterior = normalizarCodigoValidacao(params.snapshotAtual?.codigoValidacao);
  const novoCodigoValidacao = gerarCodigoValidacaoCertificado(codigoAnterior);

  const entradaHistorico = {
    versao: versao - 1,
    numeroCertificado: numero,
    codigoValidacao: codigoAnterior,
    emitidoEm,
    vencimentoEm,
    arquivoGeradoPath: registro.arquivoGeradoPath,
    arquivoGeradoNome: registro.arquivoGeradoNome,
    arquivoAssinadoPath: registro.arquivoAssinadoPath,
    arquivoAssinadoNome: registro.arquivoAssinadoNome,
    arquivoExternoPath: registro.arquivoExternoPath,
    arquivoExternoNome: registro.arquivoExternoNome,
    situacao: registro.situacao,
    snapshot: snapshotSubstituido,
    substituidoEm: agora,
  };

  const snapshot = {
    ...montarSnapshotEmissao({
      registro,
      colaboradorNome: params.colaboradorNome,
      colaboradorCargo: params.colaboradorCargo,
      colaboradorCpf: params.colaboradorCpf,
      empresaNome: params.clienteNome,
      numero,
      codigoValidacao: novoCodigoValidacao,
      emitidoEm,
      vencimentoEm,
    }),
    emissoesAnteriores: [...historicoAnterior, entradaHistorico],
  };

  let pdf: Uint8Array;
  try {
    pdf = await gerarPdfCertificadoNr(snapshot);
  } catch (erro) {
    registrarFalhaTreinamento("reemitir.pdf", "PDF", { clienteId, treinamentoId: registro.id }, erro);
    return falhaTreinamento(500, "PDF");
  }

  // Caminho próprio da versão no Storage: o PDF anterior nunca é sobrescrito.
  const nomeStorage = `${numero}-v${versao}.pdf`;
  const path = `${clienteId}/treinamentos/${registro.id}/${nomeStorage}`;
  const nomeDownload = nomeArquivoCertificadoNr({
    codigoNr: snapshot.codigoNr,
    colaboradorNome: snapshot.colaboradorNome,
    dataTreinamento: snapshot.dataRealizacao || snapshot.dataInicio || snapshot.dataConclusao,
  });
  const upload = await admin.storage.from(BUCKET).upload(path, pdf, {
    contentType: "application/pdf",
    upsert: true,
  });
  if (upload.error) {
    registrarFalhaTreinamento("reemitir.armazenar", "ARMAZENAMENTO", { clienteId, treinamentoId: registro.id }, upload.error);
    return falhaTreinamento(500, "ARMAZENAMENTO");
  }

  // Confirmação condicionada à versão atual: duas reemissões simultâneas não se sobrepõem.
  const { data: salvo, error: salvarErro } = await admin
    .from("gestao_plataforma_treinamentos")
    .update({
      snapshot,
      arquivo_gerado_path: path,
      arquivo_gerado_nome: nomeDownload,
      arquivo_tipo: "application/pdf",
      arquivo_tamanho: pdf.byteLength,
      arquivo_assinado_path: null,
      arquivo_assinado_nome: null,
      arquivo_externo_path: null,
      arquivo_externo_nome: null,
      situacao: "aguardando_assinaturas",
      atualizado_em: agora,
    })
    .eq("id", registro.id)
    .eq("cliente_id", clienteId)
    .eq("vigente", true)
    .eq("arquivo_gerado_path", registro.arquivoGeradoPath as string)
    .select("*")
    .maybeSingle();
  if (salvarErro || !salvo) {
    registrarFalhaTreinamento(
      "reemitir.finalizar",
      "REGISTRO",
      { clienteId, treinamentoId: registro.id },
      salvarErro ?? new Error("versão atual alterada durante a reemissão")
    );
    return falhaTreinamento(500, "REGISTRO");
  }

  return {
    ok: true,
    treinamento: mapTreinamentoNrRow(salvo as Record<string, unknown>),
    pdfBase64: Buffer.from(pdf).toString("base64"),
    numeroCertificado: numero,
    nomeArquivo: nomeDownload,
  };
}

export async function emitirCertificadoTreinamento(params: {
  id: string;
  forcarNovaVersao?: boolean;
  clienteId?: string | null;
}): Promise<
  | {
      ok: true;
      treinamento: TreinamentoNrRegistro;
      pdfBase64: string;
      numeroCertificado: string;
      nomeArquivo: string;
    }
  | { ok: false; status: number; error: string; codigo?: CodigoErroTreinamentoNr }
> {
  const clienteInformado = params.clienteId?.trim() || "";
  const escopo = clienteInformado ? null : await resolverEscopoGestaoPlataformas();
  if (!clienteInformado && escopo && !escopo.ok) return escopo;
  const clienteId = clienteInformado || (escopo && escopo.ok ? escopo.escopo.clienteId : "");
  if (!clienteId) {
    return falhaTreinamento(400, "VALIDACAO", "Informe o treinamento.");
  }
  const admin = createAdminClient();

  const { data: atual, error } = await admin
    .from("gestao_plataforma_treinamentos")
    .select("*")
    .eq("id", params.id)
    .eq("cliente_id", clienteId)
    .maybeSingle();
  if (error) {
    registrarFalhaTreinamento("emitir.ler", "REGISTRO", { clienteId, treinamentoId: params.id }, error);
    return falhaTreinamento(500, "REGISTRO");
  }
  if (!atual) {
    return falhaTreinamento(404, "NAO_ENCONTRADO", "Treinamento não encontrado.");
  }
  const completos = await completarTreinamentosIncompletos(admin, [
    atual as Record<string, unknown>,
  ]);
  const registro = mapTreinamentoNrRow(completos[0] ?? (atual as Record<string, unknown>));
  let clienteNome = escopo && escopo.ok ? escopo.escopo.clienteNome : "";
  if (!clienteNome) {
    const { data: cliente } = await admin
      .from("clientes")
      .select("nome")
      .eq("id", clienteId)
      .maybeSingle();
    clienteNome = texto((cliente as { nome?: string } | null)?.nome);
  }
  if (!registro.vigente) {
    return falhaTreinamento(
      409,
      "VALIDACAO",
      "Este treinamento foi removido da ficha e não permite nova emissão."
    );
  }
  if (!aptoParaEmitirCertificado(registro)) {
    const faltas = pendenciasEmissaoCertificado(registro);
    return falhaTreinamento(
      400,
      "VALIDACAO",
      faltas[0] || "Preencha os dados necessários antes de emitir o certificado."
    );
  }

  const reemitir = Boolean(
    params.forcarNovaVersao &&
      registro.arquivoGeradoPath &&
      registro.numeroCertificado &&
      registro.emitidoEm
  );

  // PDF já emitido e não substituído: devolve o mesmo arquivo, sem alterá-lo.
  if (!reemitir && registro.arquivoGeradoPath && registro.numeroCertificado) {
    const { data: arquivo, error: downloadErro } = await admin.storage
      .from(BUCKET)
      .download(registro.arquivoGeradoPath);
    if (arquivo) {
      const bytes = new Uint8Array(await arquivo.arrayBuffer());
      const snap = snapshotGuardado(atual as Record<string, unknown>);
      const nomeDownload = nomeArquivoCertificadoNr({
        codigoNr: texto(snap?.codigoNr) || registro.codigoNr,
        colaboradorNome: texto(snap?.colaboradorNome) || null,
        dataTreinamento:
          texto(snap?.dataRealizacao) ||
          texto(snap?.dataInicio) ||
          registro.dataInicio ||
          registro.dataConclusao,
      });
      return {
        ok: true,
        treinamento: registro,
        pdfBase64: Buffer.from(bytes).toString("base64"),
        numeroCertificado: registro.numeroCertificado,
        nomeArquivo: nomeDownload,
      };
    }
    // Arquivo ausente no storage: regenera com o mesmo número abaixo.
    registrarFalhaTreinamento(
      "emitir.baixar_existente",
      "ARMAZENAMENTO",
      { clienteId, treinamentoId: registro.id },
      downloadErro ?? new Error("arquivo guardado não encontrado")
    );
  }

  const { colaboradores } = await listarColaboradoresPortal(clienteId);
  const pessoa = colaboradores.find((item) => item.id === registro.colaboradorId);
  if (!pessoa) {
    return falhaTreinamento(404, "NAO_ENCONTRADO", "Colaborador não encontrado no cadastro da AGROVIAS.");
  }
  // CPF completo e válido é obrigatório: sem ele não há certificado.
  const cpfCertificado = cpfCompletoParaCertificado(pessoa.cpfDigits);
  if (!cpfCertificado) {
    return falhaTreinamento(400, "VALIDACAO", MENSAGEM_CPF_CERTIFICADO_INVALIDO);
  }

  if (reemitir) {
    return reemitirCertificado({
      admin,
      clienteId,
      clienteNome,
      registro,
      snapshotAtual: snapshotGuardado(atual as Record<string, unknown>),
      colaboradorNome: pessoa.nome,
      colaboradorCargo: pessoa.cargo || "",
      colaboradorCpf: cpfCertificado,
    });
  }

  const reserva = await reservarNumeroCertificado(
    admin,
    clienteId,
    registro,
    snapshotGuardado(atual as Record<string, unknown>)
  );
  if (!reserva.ok) {
    registrarFalhaTreinamento("emitir.reservar", "REGISTRO", { clienteId, treinamentoId: registro.id }, reserva.erro);
    return falhaTreinamento(500, "REGISTRO");
  }
  const { numero, emitidoEm, vencimentoEm, codigoValidacao } = reserva;

  const snapshot = montarSnapshotEmissao({
    registro,
    colaboradorNome: pessoa.nome,
    colaboradorCargo: pessoa.cargo || "",
    colaboradorCpf: cpfCertificado,
    empresaNome: clienteNome,
    numero,
    codigoValidacao,
    emitidoEm,
    vencimentoEm,
  });

  // Sem logo ou fontes oficiais o gerador falha: nunca emite certificado sem a identidade aprovada.
  let pdf: Uint8Array;
  try {
    pdf = await gerarPdfCertificadoNr(snapshot);
  } catch (erro) {
    registrarFalhaTreinamento("emitir.pdf", "PDF", { clienteId, treinamentoId: registro.id }, erro);
    return falhaTreinamento(500, "PDF");
  }

  // Caminho determinístico: repetir a tentativa sobrescreve o mesmo arquivo.
  const path = `${clienteId}/treinamentos/${registro.id}/${numero}.pdf`;
  const upload = await admin.storage.from(BUCKET).upload(path, pdf, {
    contentType: "application/pdf",
    upsert: true,
  });
  if (upload.error) {
    registrarFalhaTreinamento("emitir.armazenar", "ARMAZENAMENTO", { clienteId, treinamentoId: registro.id }, upload.error);
    return falhaTreinamento(500, "ARMAZENAMENTO");
  }

  const agora = new Date().toISOString();
  const nomeDownload = nomeArquivoCertificadoNr({
    codigoNr: snapshot.codigoNr,
    colaboradorNome: snapshot.colaboradorNome,
    dataTreinamento: snapshot.dataRealizacao || snapshot.dataInicio || snapshot.dataConclusao,
  });
  const { data: salvo, error: salvarErro } = await admin
    .from("gestao_plataforma_treinamentos")
    .update({
      situacao: situacaoAposEmissaoNr(registro.situacao),
      snapshot,
      arquivo_gerado_path: path,
      arquivo_gerado_nome: nomeDownload,
      arquivo_tipo: "application/pdf",
      arquivo_tamanho: pdf.byteLength,
      atualizado_em: agora,
    })
    .eq("id", registro.id)
    .eq("cliente_id", clienteId)
    .eq("vigente", true)
    .select("*")
    .maybeSingle();
  if (salvarErro || !salvo) {
    registrarFalhaTreinamento("emitir.finalizar", "REGISTRO", { clienteId, treinamentoId: registro.id }, salvarErro ?? new Error("registro não atualizado"));
    return falhaTreinamento(500, "REGISTRO");
  }

  return {
    ok: true,
    treinamento: mapTreinamentoNrRow(salvo as Record<string, unknown>),
    pdfBase64: Buffer.from(pdf).toString("base64"),
    numeroCertificado: numero,
    nomeArquivo: nomeDownload,
  };
}

export async function anexarArquivoTreinamento(params: {
  id: string;
  tipo: "externo" | "assinado";
  arquivo: { nome: string; tipo: string; bytes: Uint8Array };
  clienteId?: string | null;
}): Promise<
  | { ok: true; treinamento: TreinamentoNrRegistro }
  | { ok: false; status: number; error: string }
> {
  const clienteInformado = params.clienteId?.trim() || "";
  const escopo = clienteInformado ? null : await resolverEscopoGestaoPlataformas();
  if (!clienteInformado && escopo && !escopo.ok) return escopo;
  const clienteId = clienteInformado || (escopo && escopo.ok ? escopo.escopo.clienteId : "");
  if (!clienteId) return { ok: false, status: 400, error: "Treinamento não encontrado." };
  const admin = createAdminClient();
  const { data: atual } = await admin
    .from("gestao_plataforma_treinamentos")
    .select("*")
    .eq("id", params.id)
    .eq("cliente_id", clienteId)
    .maybeSingle();
  if (!atual) return { ok: false, status: 404, error: "Treinamento não encontrado." };
  if (atual.vigente === false) {
    return {
      ok: false,
      status: 409,
      error: "Este treinamento foi removido da ficha e não permite anexos.",
    };
  }

  const path = `${clienteId}/treinamentos/${params.id}/${params.tipo}-${Date.now()}-${params.arquivo.nome}`;
  const upload = await admin.storage.from(BUCKET).upload(path, params.arquivo.bytes, {
    contentType: params.arquivo.tipo || "application/pdf",
    upsert: false,
  });
  if (upload.error) {
    return { ok: false, status: 500, error: "Não foi possível guardar o arquivo." };
  }

  const patch =
    params.tipo === "assinado"
      ? {
          situacao: "assinado",
          arquivo_assinado_path: path,
          arquivo_assinado_nome: params.arquivo.nome,
          arquivo_tipo: params.arquivo.tipo || "application/pdf",
          arquivo_tamanho: params.arquivo.bytes.byteLength,
          atualizado_em: new Date().toISOString(),
        }
      : {
          situacao: "anexo_externo",
          arquivo_externo_path: path,
          arquivo_externo_nome: params.arquivo.nome,
          arquivo_tipo: params.arquivo.tipo || "application/pdf",
          arquivo_tamanho: params.arquivo.bytes.byteLength,
          atualizado_em: new Date().toISOString(),
        };

  const { data, error } = await admin
    .from("gestao_plataforma_treinamentos")
    .update(patch)
    .eq("id", params.id)
    .eq("cliente_id", clienteId)
    .select("*")
    .maybeSingle();
  if (error || !data) {
    return { ok: false, status: 500, error: "Não foi possível vincular o arquivo." };
  }
  return { ok: true, treinamento: mapTreinamentoNrRow(data as Record<string, unknown>) };
}

async function resolverArquivoTreinamentoParaEntrega(params: {
  id: string;
  kind: "gerado" | "assinado" | "externo";
  versao?: number | null;
  clienteId?: string | null;
}): Promise<
  | {
      ok: true;
      admin: AdminClienteGestao;
      path: string;
      nomeArquivo: string;
      contentType: string;
    }
  | { ok: false; status: number; error: string }
> {
  const clienteInformado = params.clienteId?.trim() || "";
  const escopo = clienteInformado ? null : await resolverEscopoGestaoPlataformas();
  if (!clienteInformado && escopo && !escopo.ok) return escopo;
  const clienteId = clienteInformado || (escopo && escopo.ok ? escopo.escopo.clienteId : "");
  if (!clienteId) return { ok: false, status: 400, error: "Treinamento não encontrado." };
  const admin = createAdminClient();
  const { data } = await admin
    .from("gestao_plataforma_treinamentos")
    .select(
      "colaborador_id, codigo_nr, data_inicio, data_conclusao, snapshot, arquivo_tipo, arquivo_gerado_path, arquivo_assinado_path, arquivo_externo_path, vigente"
    )
    .eq("id", params.id)
    .eq("cliente_id", clienteId)
    .maybeSingle();
  if (!data || data.vigente === false) {
    return { ok: false, status: 404, error: "Arquivo não encontrado." };
  }

  const snapAtual = snapshotGuardado(data as Record<string, unknown>);
  let snapParaNome: Record<string, unknown> | null = snapAtual;
  let pathBruto: unknown =
    params.kind === "gerado"
      ? data.arquivo_gerado_path
      : params.kind === "assinado"
        ? data.arquivo_assinado_path
        : data.arquivo_externo_path;
  let versaoHistorica: number | null = null;

  if (typeof params.versao === "number" && Number.isInteger(params.versao) && params.versao >= 1) {
    const anteriores = Array.isArray(snapAtual?.emissoesAnteriores)
      ? (snapAtual.emissoesAnteriores as Record<string, unknown>[])
      : [];
    const entrada = anteriores.find((item) => Number(item.versao) === params.versao);
    if (!entrada) {
      return { ok: false, status: 404, error: "Versão histórica do arquivo não encontrada." };
    }
    versaoHistorica = params.versao;
    snapParaNome =
      entrada.snapshot && typeof entrada.snapshot === "object" && !Array.isArray(entrada.snapshot)
        ? (entrada.snapshot as Record<string, unknown>)
        : snapAtual;
    pathBruto =
      params.kind === "gerado"
        ? entrada.arquivoGeradoPath
        : params.kind === "assinado"
          ? entrada.arquivoAssinadoPath
          : entrada.arquivoExternoPath;
  }

  const path = pathBruto ? String(pathBruto) : "";
  if (!path) return { ok: false, status: 404, error: "Arquivo não encontrado." };

  let colaboradorNome = texto(snapParaNome?.colaboradorNome);
  if (!colaboradorNome && data.colaborador_id) {
    const { colaboradores } = await listarColaboradoresPortal(clienteId);
    colaboradorNome =
      colaboradores.find((item) => item.id === String(data.colaborador_id))?.nome ?? "";
  }

  const nomeArquivo = nomeArquivoCertificadoNr({
    codigoNr: texto(snapParaNome?.codigoNr) || (data.codigo_nr ? String(data.codigo_nr) : null),
    colaboradorNome,
    dataTreinamento:
      texto(snapParaNome?.dataRealizacao) ||
      texto(snapParaNome?.dataInicio) ||
      (data.data_inicio ? String(data.data_inicio).slice(0, 10) : null) ||
      (data.data_conclusao ? String(data.data_conclusao).slice(0, 10) : null),
    assinado: params.kind === "assinado",
    versaoHistorica,
  });

  const contentType =
    params.kind === "gerado"
      ? "application/pdf"
      : data.arquivo_tipo
        ? String(data.arquivo_tipo)
        : "application/pdf";

  return { ok: true, admin, path, nomeArquivo, contentType };
}

export async function urlArquivoTreinamento(params: {
  id: string;
  kind: "gerado" | "assinado" | "externo";
  baixar?: boolean;
  versao?: number | null;
  clienteId?: string | null;
}): Promise<
  { ok: true; url: string; nomeArquivo: string } | { ok: false; status: number; error: string }
> {
  const resolvido = await resolverArquivoTreinamentoParaEntrega(params);
  if (!resolvido.ok) return resolvido;
  const { data: assinado, error } = await resolvido.admin.storage
    .from(BUCKET)
    .createSignedUrl(resolvido.path, 120, {
      download: params.baixar ? resolvido.nomeArquivo : undefined,
    });
  if (error || !assinado?.signedUrl) {
    return { ok: false, status: 500, error: "Não foi possível abrir o arquivo." };
  }
  return { ok: true, url: assinado.signedUrl, nomeArquivo: resolvido.nomeArquivo };
}

export async function baixarArquivoTreinamento(params: {
  id: string;
  kind: "gerado" | "assinado" | "externo";
  versao?: number | null;
  clienteId?: string | null;
}): Promise<
  | { ok: true; bytes: Uint8Array; nomeArquivo: string; contentType: string }
  | { ok: false; status: number; error: string }
> {
  const resolvido = await resolverArquivoTreinamentoParaEntrega(params);
  if (!resolvido.ok) return resolvido;
  const { data: arquivo, error } = await resolvido.admin.storage
    .from(BUCKET)
    .download(resolvido.path);
  if (error || !arquivo) {
    return { ok: false, status: 500, error: "Não foi possível baixar o arquivo." };
  }
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  return {
    ok: true,
    bytes,
    nomeArquivo: resolvido.nomeArquivo,
    contentType: resolvido.contentType,
  };
}

/**
 * Exclusão lógica do treinamento na ficha.
 * Funciona com ou sem certificado emitido / versão assinada.
 * Não apaga arquivos do storage nem PDFs já baixados pelo usuário.
 */
export async function removerTreinamentoGestao(params: {
  id: string;
  responsavel: string;
  clienteId?: string | null;
}): Promise<
  | { ok: true; treinamento: TreinamentoNrRegistro }
  | { ok: false; status: number; error: string }
> {
  const clienteInformado = params.clienteId?.trim() || "";
  const escopo = clienteInformado ? null : await resolverEscopoGestaoPlataformas();
  if (!clienteInformado && escopo && !escopo.ok) return escopo;
  const clienteId = clienteInformado || (escopo && escopo.ok ? escopo.escopo.clienteId : "");
  const id = params.id.trim();
  if (!id || !clienteId) return { ok: false, status: 400, error: "Informe o treinamento." };

  const admin = createAdminClient();
  const { data: atual, error } = await admin
    .from("gestao_plataforma_treinamentos")
    .select("*")
    .eq("id", id)
    .eq("cliente_id", clienteId)
    .maybeSingle();
  if (error || !atual) {
    return { ok: false, status: 404, error: "Treinamento não encontrado." };
  }
  if (atual.vigente === false) {
    return { ok: false, status: 409, error: "Este treinamento já foi removido da ficha." };
  }
  if (atual.fatura_ativa_id) {
    return {
      ok: false,
      status: 409,
      error:
        "Este treinamento está vinculado a uma fatura. Cancele ou reabra a emissão da fatura antes de remover. A fatura e o histórico não são apagados.",
    };
  }

  const patch = {
    ...patchRemocaoTreinamentoNr(params.responsavel),
    ...(atual.situacao_financeira === "pendente" || atual.situacao_financeira === "a_revisar"
      ? { situacao_financeira: "cancelado" }
      : {}),
  };
  let resultado = await admin
    .from("gestao_plataforma_treinamentos")
    .update(patch)
    .eq("id", id)
    .eq("cliente_id", clienteId)
    .eq("vigente", true)
    .select("*")
    .maybeSingle();

  // Fallback se a migration 179 ainda não adicionou as colunas de auditoria.
  if (
    resultado.error &&
    /removido_em|removido_por|schema cache|column/i.test(resultado.error.message ?? "")
  ) {
    resultado = await admin
      .from("gestao_plataforma_treinamentos")
      .update({
        vigente: false,
        atualizado_em: patch.atualizado_em,
      })
      .eq("id", id)
      .eq("cliente_id", clienteId)
      .eq("vigente", true)
      .select("*")
      .maybeSingle();
  }

  if (resultado.error || !resultado.data) {
    return {
      ok: false,
      status: 500,
      error: resultado.error?.message || "Não foi possível remover o treinamento.",
    };
  }

  return {
    ok: true,
    treinamento: mapTreinamentoNrRow(resultado.data as Record<string, unknown>),
  };
}
