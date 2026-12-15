import "server-only";

import { erroConferenciaDocumento } from "@/lib/acesso-externo-agrovias";
import {
  categoriaClaraDocumentoRh,
  lerRemocaoDocumentoRh,
  nomeCategoriaDocumentoRh,
} from "@/lib/documentos-rh";
import { todayIsoSaoPaulo } from "@/lib/agendamento-datetime";
import { isPerfilAdmin } from "@/lib/permissions";
import type { AuditoriaUsuarioContext } from "@/lib/auditoria";
import {
  ABRANGENCIAS_REQUISITO,
  ORCAMENTO_GESTAO_PLATAFORMAS_NUMERO,
  SITUACOES_REQUISITO,
  TIPOS_REQUISITO,
  type AcaoGestaoPlataformas,
  type AbrangenciaRequisito,
  type AlocacaoRegistro,
  type CertificadoRegistro,
  type CursoCatalogo,
  type AcessoExternoRegistro,
  type DocumentoRhEvento,
  type DocumentoRhRegistro,
  type LiberacaoRegistro,
  type ObraRegistro,
  type PlataformaRegistro,
  type RequisitoRegistro,
  type SituacaoDocumentoRh,
  type SituacaoRequisito,
  type TipoRequisito,
  idsParaVincular,
  prepararEncerramento,
  prepararPeriodoCorrecao,
  prepararPeriodoNovo,
  validarCursoEntrada,
  completarObraGestao,
  plataformaIdParaGravar,
  validarObraEntrada,
  validarPlataformaEntrada,
  validarRequisitoEntrada,
  podeAtivarPlataforma,
} from "@/lib/gestao-plataformas";
import type { ClienteColaboradorLinha } from "@/lib/portal-colaboradores";
import { anexarNascimentoCadastro } from "@/lib/agendamento-nascimento";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  mapTreinamentoNrRow,
  parseInstrutoresNr,
} from "@/lib/gestao-plataforma-treinamentos";
import { listarColaboradoresPortal } from "@/services/portal-colaboradores.server";
import { listarPublicacoesInternas } from "@/services/portal-agrovias-publicacoes.server";
import type { ExigenciaRhRegistro } from "@/lib/colaborador-exigencias-rh";
import {
  carregarExigenciasRhCliente,
  incluirExigenciaRh,
  removerExigenciaRh,
  restaurarExigenciaRh,
} from "@/services/colaborador-exigencias-rh.server";

type ErroPostgrest = { code?: string; message?: string } | null;

export type EscopoGestaoPlataformas = {
  clienteId: string;
  clienteNome: string;
  orcamentoId: string;
  orcamentoNumero: string;
};

export type EventoRequisito = {
  id: string;
  requisitoId: string;
  situacao: SituacaoRequisito;
  motivoRecusa: string | null;
  postadoEm: string | null;
  responsavel: string | null;
  observacao: string | null;
  registradoEm: string;
};

export type AgendamentoVinculavel = {
  id: string;
  colaborador: string;
  cpf: string;
  data: string;
  aso: string;
};

export type PainelGestaoPlataformas = {
  escopo: EscopoGestaoPlataformas;
  hoje: string;
  responsavelSessao: string;
  plataformas: PlataformaRegistro[];
  obras: ObraRegistro[];
  alocacoes: AlocacaoRegistro[];
  requisitos: RequisitoRegistro[];
  eventos: EventoRequisito[];
  liberacoes: LiberacaoRegistro[];
  colaboradores: ClienteColaboradorLinha[];
  cursos: CursoCatalogo[];
  certificados: CertificadoRegistro[];
  treinamentos: import("@/lib/gestao-plataforma-treinamentos").TreinamentoNrRegistro[];
  documentosRh: DocumentoRhRegistro[];
  documentosRhEventos: DocumentoRhEvento[];
  /** Documentos de RH exigidos por colaborador (inclui removidos). null = indisponível. */
  exigenciasRh: ExigenciaRhRegistro[] | null;
  acessosExternos: AcessoExternoRegistro[];
  podeConcederAcesso: boolean;
  agendamentos: AgendamentoVinculavel[];
  /** Limite contratado de plataformas ativas; null se ainda não resolvido. */
  limitePlataformas: number | null;
  /** false até a aba Documentos e Publicações carregar as publicações. */
  publicacoesCarregadas: boolean;
  documentosSst: {
    id: string;
    tipo: string;
    tipoLabel: string;
    arquivoNome: string;
    publicadoEm: string;
    vigente: boolean;
    publicadoPorNome?: string | null;
  }[];
  asosPublicados: {
    id: string;
    agendamentoId: string;
    arquivoNome: string;
    publicadoEm: string;
    publicadoPorNome?: string | null;
  }[];
};

function texto(valor: unknown): string {
  return String(valor ?? "").trim();
}

function dataOuNull(valor: unknown): string | null {
  const bruto = texto(valor);
  return bruto ? bruto.slice(0, 10) : null;
}

function vinculoAbertoDuplicado(error: ErroPostgrest): boolean {
  const message = error?.message ?? "";
  return (
    error?.code === "23505" ||
    message.includes("idx_gestao_plataforma_alocacao_aberta")
  );
}

function mensagemBanco(error: ErroPostgrest, fallback: string): string {
  const message = error?.message ?? "";
  const util =
    message.includes("ORC-2026-0087") ||
    message.includes("plataformas ativas") ||
    message.includes("AGROVIAS") ||
    message.includes("alocação") ||
    message.includes("requisito") ||
    message.includes("liberação") ||
    message.includes("exame vinculado") ||
    message.includes("certificado") ||
    message.includes("curso");
  if (!util) return fallback;
  return message.replace(/^.*ERROR:\s*/i, "").split("\n")[0] || fallback;
}

function tabelaAusente(error: ErroPostgrest): boolean {
  return (
    error?.code === "42P01" ||
    error?.code === "42703" ||
    /does not exist|schema cache|não existe/i.test(error?.message ?? "")
  );
}

export async function resolverEscopoGestaoPlataformas(): Promise<
  | { ok: true; escopo: EscopoGestaoPlataformas }
  | { ok: false; status: number; error: string }
> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("orcamentos")
    .select("id, numero, cliente_id, cliente_nome")
    .eq("numero", ORCAMENTO_GESTAO_PLATAFORMAS_NUMERO)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    return {
      ok: false,
      status: 500,
      error: "Não foi possível localizar o orçamento da Gestão de Plataformas.",
    };
  }
  if (!data?.id || !data.cliente_id) {
    return {
      ok: false,
      status: 409,
      error: `O orçamento ${ORCAMENTO_GESTAO_PLATAFORMAS_NUMERO} ainda não está vinculado a um cliente.`,
    };
  }
  return {
    ok: true,
    escopo: {
      clienteId: String(data.cliente_id),
      clienteNome: texto(data.cliente_nome) || "AGROVIAS",
      orcamentoId: String(data.id),
      orcamentoNumero: String(data.numero),
    },
  };
}

function mapPlataforma(row: Record<string, unknown>): PlataformaRegistro {
  return {
    id: String(row.id),
    nome: texto(row.nome),
    linkAcesso: texto(row.link_acesso),
    arquivadaEm: row.arquivada_em ? String(row.arquivada_em) : null,
  };
}

function mapObra(row: Record<string, unknown>): ObraRegistro {
  return {
    id: String(row.id),
    plataformaId: row.plataforma_id ? String(row.plataforma_id) : null,
    nome: texto(row.nome),
    empresaResponsavel: texto(row.empresa_responsavel),
    inicioPrevisto: dataOuNull(row.inicio_previsto),
    responsavelAcompanhamento: texto(row.responsavel_acompanhamento),
  };
}

function mapAlocacao(row: Record<string, unknown>): AlocacaoRegistro {
  return {
    id: String(row.id),
    obraId: String(row.obra_id),
    colaboradorId: texto(row.colaborador_id),
    encerradaEm: row.encerrada_em ? String(row.encerrada_em) : null,
    inicioAtividades: dataOuNull(row.inicio_atividades),
    fimAtividades: dataOuNull(row.fim_atividades),
  };
}

export async function fecharPeriodosVencidos(
  admin: ReturnType<typeof createAdminClient>,
  clienteId: string,
  hoje: string
) {
  await admin
    .from("gestao_plataforma_alocacoes")
    .update({ encerrada_em: new Date().toISOString() })
    .eq("cliente_id", clienteId)
    .is("encerrada_em", null)
    .not("fim_atividades", "is", null)
    .lt("fim_atividades", hoje);
}

function mapRequisito(row: Record<string, unknown>): RequisitoRegistro {
  return {
    id: String(row.id),
    obraId: String(row.obra_id),
    abrangencia: texto(row.abrangencia) as AbrangenciaRequisito,
    cargo: row.cargo ? texto(row.cargo) : null,
    colaboradorId: row.colaborador_id ? texto(row.colaborador_id) : null,
    tipo: texto(row.tipo) as TipoRequisito,
    titulo: texto(row.titulo),
    recorrente: Boolean(row.recorrente),
    competencia: row.competencia ? texto(row.competencia) : null,
    responsavel: row.responsavel ? texto(row.responsavel) : null,
    prazo: dataOuNull(row.prazo),
    validade: dataOuNull(row.validade),
    postadoEm: dataOuNull(row.postado_em),
    situacao: texto(row.situacao) as SituacaoRequisito,
    motivoRecusa: row.motivo_recusa ? texto(row.motivo_recusa) : null,
    agendamentoId: row.agendamento_id ? String(row.agendamento_id) : null,
    certificadoId: row.certificado_id ? String(row.certificado_id) : null,
  };
}

function mapEvento(row: Record<string, unknown>): EventoRequisito {
  return {
    id: String(row.id),
    requisitoId: String(row.requisito_id),
    situacao: texto(row.situacao) as SituacaoRequisito,
    motivoRecusa: row.motivo_recusa ? texto(row.motivo_recusa) : null,
    postadoEm: dataOuNull(row.postado_em),
    responsavel: row.responsavel ? texto(row.responsavel) : null,
    observacao: row.observacao ? texto(row.observacao) : null,
    registradoEm: String(row.registrado_em),
  };
}

function mapLiberacao(row: Record<string, unknown>): LiberacaoRegistro {
  return {
    id: String(row.id),
    obraId: String(row.obra_id),
    colaboradorId: texto(row.colaborador_id),
    liberadoEm: dataOuNull(row.liberado_em) ?? "",
    responsavel: texto(row.responsavel),
  };
}

const COLUNAS_DOCUMENTO_RH_GESTAO =
  "id, colaborador_id, identificacao, categoria, incluido_em, arquivo_nome, arquivo_path, situacao, observacao, enviado_em, enviado_por, origem, vigente, substituido_em, removido_em, removido_por, agendamento_id";
const COLUNAS_DOCUMENTO_RH_GESTAO_COM_REMOCAO =
  "id, colaborador_id, identificacao, categoria, incluido_em, arquivo_nome, arquivo_path, situacao, observacao, enviado_em, enviado_por, origem, vigente, substituido_em, removido_em, removido_por";
const COLUNAS_DOCUMENTO_RH_GESTAO_BASE =
  "id, colaborador_id, identificacao, categoria, incluido_em, arquivo_nome, arquivo_path, situacao, observacao, enviado_em, enviado_por, origem, vigente";

async function consultarDocumentosRhGestao(
  admin: ReturnType<typeof createAdminClient>,
  clienteId: string
) {
  const consultar = (colunas: string) =>
    admin
      .from("gestao_plataforma_documentos_rh")
      .select(colunas)
      .eq("cliente_id", clienteId)
      .order("incluido_em", { ascending: false });
  const completo = await consultar(COLUNAS_DOCUMENTO_RH_GESTAO);
  if (
    completo.error &&
    (completo.error.code === "42703" || /agendamento_id|schema cache/i.test(completo.error.message ?? ""))
  ) {
    const comRemocao = await consultar(COLUNAS_DOCUMENTO_RH_GESTAO_COM_REMOCAO);
    if (
      comRemocao.error &&
      (comRemocao.error.code === "42703" || /removido_|substituido_em|schema cache/i.test(comRemocao.error.message ?? ""))
    ) {
      return consultar(COLUNAS_DOCUMENTO_RH_GESTAO_BASE);
    }
    return comRemocao;
  }
  return completo;
}

async function carregarLimitePlataformasContrato(
  admin: ReturnType<typeof createAdminClient>,
  orcamentoId: string
): Promise<number | null> {
  const { data, error } = await admin
    .from("orcamento_aprovacoes")
    .select("mensalidade_plataformas_limite")
    .eq("orcamento_id", orcamentoId)
    .is("revertida_em", null)
    .order("aprovado_em", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    if (
      /mensalidade_plataformas_limite|schema cache|42703|does not exist/i.test(
        error.message ?? ""
      )
    ) {
      return null;
    }
    return null;
  }
  const limite = Number(data?.mensalidade_plataformas_limite);
  if (!Number.isFinite(limite) || limite <= 0) return null;
  return Math.floor(limite);
}

export async function carregarGestaoPlataformas(params: {
  actor: AuditoriaUsuarioContext;
  /** Quando true, inclui SST/ASOs publicados (aba Documentos). */
  incluirPublicacoes?: boolean;
}): Promise<
  | { ok: true; painel: PainelGestaoPlataformas }
  | { ok: false; status: number; error: string }
> {
  const escopoResultado = await resolverEscopoGestaoPlataformas();
  if (!escopoResultado.ok) return escopoResultado;
  const escopo = escopoResultado.escopo;
  const admin = createAdminClient();
  const clienteId = escopo.clienteId;
  await fecharPeriodosVencidos(admin, clienteId, todayIsoSaoPaulo());

  const [
    plataformasRes,
    obrasRes,
    alocacoesRes,
    requisitosRes,
    eventosRes,
    liberacoesRes,
    cursosRes,
    certificadosRes,
    treinamentosRes,
    documentosRes,
    documentosEventosRes,
    acessosRes,
    adminPerfilRes,
    colaboradoresRes,
    agendamentosRes,
  ] = await Promise.all([
    admin
      .from("gestao_plataformas")
      .select("id, nome, link_acesso, arquivada_em")
      .eq("cliente_id", clienteId)
      .order("nome"),
    admin
      .from("gestao_plataforma_obras")
      .select(
        "id, plataforma_id, nome, empresa_responsavel, inicio_previsto, responsavel_acompanhamento"
      )
      .eq("cliente_id", clienteId)
      .order("inicio_previsto"),
    admin
      .from("gestao_plataforma_alocacoes")
      .select("id, obra_id, colaborador_id, encerrada_em, inicio_atividades, fim_atividades")
      .eq("cliente_id", clienteId)
      .order("criado_em", { ascending: false }),
    admin
      .from("gestao_plataforma_requisitos")
      .select(
        "id, obra_id, abrangencia, cargo, colaborador_id, tipo, titulo, recorrente, competencia, responsavel, prazo, validade, postado_em, situacao, motivo_recusa, agendamento_id, certificado_id"
      )
      .eq("cliente_id", clienteId)
      .order("titulo"),
    admin
      .from("gestao_plataforma_requisito_eventos")
      .select(
        "id, requisito_id, situacao, motivo_recusa, postado_em, responsavel, observacao, registrado_em"
      )
      .eq("cliente_id", clienteId)
      .order("registrado_em", { ascending: false })
      .limit(400),
    admin
      .from("gestao_plataforma_liberacoes")
      .select("id, obra_id, colaborador_id, liberado_em, responsavel")
      .eq("cliente_id", clienteId)
      .order("liberado_em", { ascending: false }),
    admin
      .from("gestao_plataforma_cursos")
      .select(
        "id, nome, valor_centavos, inativado_em, codigo, titulo_treinamento, conteudo_programatico, carga_horaria_minutos, carga_horaria_teoria_minutos, carga_horaria_pratica_minutos, tipo_treinamento, modalidade, periodicidade_meses, instrutores, responsavel_tecnico_nome, responsavel_tecnico_qualificacao, organizacao_ministrante"
      )
      .eq("cliente_id", clienteId)
      .order("nome"),
    admin
      .from("gestao_plataforma_certificados")
      .select(
        "id, colaborador_id, curso_id, realizado_em, validade, arquivo_nome, arquivo_path"
      )
      .eq("cliente_id", clienteId)
      .order("realizado_em", { ascending: false }),
    admin
      .from("gestao_plataforma_treinamentos")
      .select("*")
      .eq("cliente_id", clienteId)
      .eq("vigente", true)
      .order("criado_em", { ascending: false }),
    consultarDocumentosRhGestao(admin, clienteId),
    admin
      .from("gestao_plataforma_documento_rh_eventos")
      .select("id, documento_id, situacao, observacao, responsavel, registrado_em")
      .eq("cliente_id", clienteId)
      .order("registrado_em", { ascending: false })
      .limit(400),
    admin
      .from("gestao_plataforma_acessos_externos")
      .select("id, email, nome, concedido_em, revogado_em")
      .eq("cliente_id", clienteId)
      .order("concedido_em", { ascending: false }),
    admin
      .from("perfis_usuarios")
      .select("perfil, ativo")
      .eq("user_id", params.actor.usuarioId ?? "")
      .maybeSingle(),
    listarColaboradoresPortal(clienteId),
    admin
      .from("agendamentos")
      .select("id, colaborador, colaborador_cpf, data_agendamento, aso")
      .eq("cliente_id", clienteId)
      .order("data_agendamento", { ascending: false })
      .limit(120),
  ]);

  let documentosData = documentosRes.data as Record<string, unknown>[] | null;
  let documentosErro = documentosRes.error;
  if (documentosErro && tabelaAusente(documentosErro)) {
    const legado = await admin
      .from("gestao_plataforma_documentos_rh")
      .select("id, colaborador_id, identificacao, incluido_em, arquivo_nome, arquivo_path")
      .eq("cliente_id", clienteId)
      .order("incluido_em", { ascending: false });
    documentosData = (legado.data ?? null) as Record<string, unknown>[] | null;
    documentosErro = legado.error;
  }
  const eventosDocumento = documentosEventosRes.error
    ? tabelaAusente(documentosEventosRes.error)
      ? []
      : null
    : ((documentosEventosRes.data ?? []) as Record<string, unknown>[]);
  const acessos = acessosRes.error
    ? tabelaAusente(acessosRes.error)
      ? []
      : null
    : ((acessosRes.data ?? []) as Record<string, unknown>[]);

  let cursosData = (cursosRes.data ?? null) as Record<string, unknown>[] | null;
  let cursosErro = cursosRes.error;
  if (cursosErro && /codigo|titulo_treinamento|conteudo_programatico|schema cache|column/i.test(cursosErro.message ?? "")) {
    const legadoCursos = await admin
      .from("gestao_plataforma_cursos")
      .select("id, nome, valor_centavos, inativado_em")
      .eq("cliente_id", clienteId)
      .order("nome");
    cursosData = (legadoCursos.data ?? null) as Record<string, unknown>[] | null;
    cursosErro = legadoCursos.error;
  }
  const treinamentosData = treinamentosRes.error
    ? tabelaAusente(treinamentosRes.error)
      ? []
      : null
    : ((treinamentosRes.data ?? []) as Record<string, unknown>[]);

  const consulta = [
    plataformasRes.error,
    obrasRes.error,
    alocacoesRes.error,
    requisitosRes.error,
    eventosRes.error,
    liberacoesRes.error,
    cursosErro,
    certificadosRes.error,
    treinamentosData === null ? treinamentosRes.error : null,
    documentosErro,
    eventosDocumento === null ? documentosEventosRes.error : null,
    acessos === null ? acessosRes.error : null,
  ].find(Boolean);
  if (consulta) {
    if (tabelaAusente(consulta)) {
      return {
        ok: false,
        status: 503,
        error:
          "A estrutura da Gestão de Plataformas ainda não foi aplicada no banco.",
      };
    }
    return {
      ok: false,
      status: 500,
      error: "Não foi possível carregar a Gestão de Plataformas.",
    };
  }

  let treinamentosCompletos = treinamentosData ?? [];
  if (treinamentosCompletos.length > 0) {
    try {
      const { completarTreinamentosIncompletos } = await import(
        "@/services/gestao-plataforma-treinamentos.server"
      );
      treinamentosCompletos = await completarTreinamentosIncompletos(
        admin,
        treinamentosCompletos
      );
    } catch (completarErr) {
      console.error("[gestao-plataformas] modelo treinamento", completarErr);
    }
  }

  let colaboradoresPainel = colaboradoresRes.colaboradores;
  try {
    const { listarFichasNascimento } = await import(
      "@/services/agendamento-nascimento.server"
    );
    const fichas = await listarFichasNascimento(escopo.clienteId);
    colaboradoresPainel = anexarNascimentoCadastro(
      colaboradoresPainel,
      fichas.map((ficha) => ({
        cpfVinculo: ficha.cpfVinculo,
        cpfCadastro: ficha.cpfCadastro,
        dataNascimento: ficha.dataNascimento,
      }))
    );
  } catch (nascimentoErr) {
    console.error("[gestao-plataformas] nascimento", nascimentoErr);
  }

  // Colaborador novo na lista recebe as 8 exigências padrão (idempotente).
  const exigencias = await carregarExigenciasRhCliente({
    admin,
    clienteId,
    colaboradorIds: colaboradoresPainel.map((linha) => linha.id),
    ator: params.actor.usuarioNome,
  });

  const limitePlataformas = await carregarLimitePlataformasContrato(
    admin,
    escopo.orcamentoId
  );
  const incluirPublicacoes = params.incluirPublicacoes === true;
  const publicacoes = incluirPublicacoes
    ? await listarPublicacoesInternas(clienteId)
    : { documentosSst: [], asosPublicados: [] };

  return {
    ok: true,
    painel: {
      escopo,
      hoje: todayIsoSaoPaulo(),
      responsavelSessao: params.actor.usuarioNome,
      plataformas: ((plataformasRes.data ?? []) as Record<string, unknown>[]).map(
        mapPlataforma
      ),
      obras: ((obrasRes.data ?? []) as Record<string, unknown>[]).map(mapObra),
      alocacoes: ((alocacoesRes.data ?? []) as Record<string, unknown>[]).map(
        mapAlocacao
      ),
      requisitos: ((requisitosRes.data ?? []) as Record<string, unknown>[]).map(
        mapRequisito
      ),
      eventos: ((eventosRes.data ?? []) as Record<string, unknown>[]).map(
        mapEvento
      ),
      liberacoes: ((liberacoesRes.data ?? []) as Record<string, unknown>[]).map(
        mapLiberacao
      ),
      colaboradores: colaboradoresPainel,
      cursos: ((cursosData ?? []) as Record<string, unknown>[]).map((row) => ({
        id: String(row.id),
        nome: texto(row.nome),
        valorCentavos: Number(row.valor_centavos) || 0,
        inativadoEm: row.inativado_em ? String(row.inativado_em) : null,
        codigo: row.codigo ? texto(row.codigo) : null,
        tituloTreinamento: row.titulo_treinamento ? texto(row.titulo_treinamento) : null,
        conteudoProgramatico: row.conteudo_programatico
          ? texto(row.conteudo_programatico)
          : null,
        cargaHorariaMinutos:
          row.carga_horaria_minutos == null ? null : Number(row.carga_horaria_minutos) || null,
        cargaHorariaTeoriaMinutos:
          row.carga_horaria_teoria_minutos == null
            ? null
            : Number(row.carga_horaria_teoria_minutos) || null,
        cargaHorariaPraticaMinutos:
          row.carga_horaria_pratica_minutos == null
            ? null
            : Number(row.carga_horaria_pratica_minutos) || null,
        tipoTreinamento:
          row.tipo_treinamento === "inicial" ||
          row.tipo_treinamento === "periodico" ||
          row.tipo_treinamento === "eventual"
            ? row.tipo_treinamento
            : null,
        modalidade: row.modalidade ? texto(row.modalidade) : null,
        periodicidadeMeses:
          row.periodicidade_meses == null ? null : Number(row.periodicidade_meses) || null,
        instrutores: parseInstrutoresNr(row.instrutores),
        responsavelTecnicoNome: row.responsavel_tecnico_nome
          ? texto(row.responsavel_tecnico_nome)
          : null,
        responsavelTecnicoQualificacao: row.responsavel_tecnico_qualificacao
          ? texto(row.responsavel_tecnico_qualificacao)
          : null,
        organizacaoMinistrante: row.organizacao_ministrante
          ? texto(row.organizacao_ministrante)
          : null,
      })),
      certificados: ((certificadosRes.data ?? []) as Record<string, unknown>[]).map(
        (row) => ({
          id: String(row.id),
          colaboradorId: texto(row.colaborador_id),
          cursoId: String(row.curso_id),
          realizadoEm: dataOuNull(row.realizado_em) ?? "",
          validade: dataOuNull(row.validade),
          arquivoNome: row.arquivo_nome ? texto(row.arquivo_nome) : null,
          arquivoPath: row.arquivo_path ? texto(row.arquivo_path) : null,
        })
      ),
      treinamentos: treinamentosCompletos.map(mapTreinamentoNrRow),
      documentosRh: ((documentosData ?? []) as Record<string, unknown>[]).map(
        (row) => ({
          id: String(row.id),
          colaboradorId: texto(row.colaborador_id),
          identificacao: texto(row.identificacao),
          categoria: row.categoria ? texto(row.categoria) : null,
          incluidoEm: String(row.incluido_em ?? ""),
          arquivoNome: texto(row.arquivo_nome),
          arquivoPath: texto(row.arquivo_path),
          situacao: (texto(row.situacao) || "recebido") as SituacaoDocumentoRh,
          observacao: row.observacao ? texto(row.observacao) : null,
          enviadoEm: row.enviado_em ? String(row.enviado_em) : null,
          enviadoPor: row.enviado_por ? texto(row.enviado_por) || null : null,
          origem: row.origem === "navarro" || row.origem === "agrovias" ? row.origem : null,
          vigente: row.vigente !== false,
          agendamentoId: row.agendamento_id ? String(row.agendamento_id) : null,
          substituidoEm: row.substituido_em ? String(row.substituido_em) : null,
          ...lerRemocaoDocumentoRh(row),
        })
      ),
      exigenciasRh: exigencias.linhas,
      documentosRhEventos: (eventosDocumento ?? []).map(
        (row) => ({
          id: String(row.id),
          documentoId: String(row.documento_id),
          situacao: texto(row.situacao) as SituacaoDocumentoRh,
          observacao: row.observacao ? texto(row.observacao) : null,
          responsavel: row.responsavel ? texto(row.responsavel) : null,
          registradoEm: String(row.registrado_em),
        })
      ),
      acessosExternos: (acessos ?? []).map(
        (row) => ({
          id: String(row.id),
          email: texto(row.email),
          nome: texto(row.nome),
          concedidoEm: String(row.concedido_em),
          revogadoEm: row.revogado_em ? String(row.revogado_em) : null,
        })
      ),
      podeConcederAcesso:
        adminPerfilRes.data?.ativo !== false &&
        isPerfilAdmin(adminPerfilRes.data?.perfil),
      agendamentos: agendamentosRes.error
        ? []
        : ((agendamentosRes.data ?? []) as Record<string, unknown>[]).map(
            (row) => ({
              id: String(row.id),
              colaborador: texto(row.colaborador),
              cpf: texto(row.colaborador_cpf),
              data: dataOuNull(row.data_agendamento) ?? "",
              aso: texto(row.aso),
            })
          ),
      limitePlataformas,
      publicacoesCarregadas: incluirPublicacoes,
      documentosSst: publicacoes.documentosSst,
      asosPublicados: publicacoes.asosPublicados,
    },
  };
}

/**
 * Chamado depois de criar/importar colaboradores. Só age na empresa da Gestão de
 * Plataformas; quem já tem exigências configuradas (inclusive removidas) é preservado.
 * Best-effort: falha aqui não desfaz o cadastro (a próxima leitura semeia o que faltar).
 */
export async function garantirExigenciasNovosColaboradores(params: {
  clienteId: string;
  ator: string;
}): Promise<void> {
  try {
    const escopo = await resolverEscopoGestaoPlataformas();
    if (!escopo.ok || escopo.escopo.clienteId !== params.clienteId.trim()) return;
    const { colaboradores } = await listarColaboradoresPortal(escopo.escopo.clienteId);
    await carregarExigenciasRhCliente({
      admin: createAdminClient(),
      clienteId: escopo.escopo.clienteId,
      colaboradorIds: colaboradores.map((linha) => linha.id),
      ator: params.ator,
    });
  } catch (erro) {
    console.error("[gestao-plataformas] exigências padrão", erro);
  }
}

async function registrarEvento(params: {
  clienteId: string;
  requisitoId: string;
  situacao: SituacaoRequisito;
  motivoRecusa: string | null;
  postadoEm: string | null;
  responsavel: string;
  observacao: string | null;
}): Promise<ErroPostgrest> {
  const admin = createAdminClient();
  const { error } = await admin.from("gestao_plataforma_requisito_eventos").insert({
    cliente_id: params.clienteId,
    requisito_id: params.requisitoId,
    situacao: params.situacao,
    motivo_recusa: params.motivoRecusa,
    postado_em: params.postadoEm,
    responsavel: params.responsavel,
    observacao: params.observacao,
  });
  return error;
}

function observacaoTransicao(
  anterior: SituacaoRequisito | null,
  proxima: SituacaoRequisito
): string | null {
  if (anterior === "recusado" && proxima !== "recusado") {
    return "Reenvio após recusa";
  }
  if (anterior === "aprovado" && proxima !== "aprovado") {
    return "Nova entrega após aprovação anterior";
  }
  if (!anterior) return "Requisito registrado";
  return null;
}

export async function executarGestaoPlataformas(params: {
  acao: AcaoGestaoPlataformas;
  actor: AuditoriaUsuarioContext;
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const escopoResultado = await resolverEscopoGestaoPlataformas();
  if (!escopoResultado.ok) return escopoResultado;
  const escopo = escopoResultado.escopo;
  const admin = createAdminClient();
  const agora = new Date().toISOString();
  const acao = params.acao;

  if (
    acao.acao === "solicitar_documento" ||
    acao.acao === "marcar_documento_nao_aplicavel" ||
    acao.acao === "conferir_documento" ||
    acao.acao === "solicitar_reenvio"
  ) {
    return tratarDocumentoRh({ admin, escopoClienteId: escopo.clienteId, acao, responsavel: params.actor.usuarioNome, agora });
  }

  if (
    acao.acao === "incluir_exigencia_rh" ||
    acao.acao === "remover_exigencia_rh" ||
    acao.acao === "restaurar_exigencia_rh"
  ) {
    const colaboradorId = texto(acao.colaboradorId);
    const { colaboradores } = await listarColaboradoresPortal(escopo.clienteId);
    if (!colaboradorId || !colaboradores.some((linha) => linha.id === colaboradorId)) {
      return { ok: false, status: 404, error: "Colaborador não encontrado." };
    }
    const base = {
      admin,
      clienteId: escopo.clienteId,
      colaboradorId,
      ator: params.actor.usuarioNome,
    };
    if (acao.acao === "incluir_exigencia_rh") {
      return incluirExigenciaRh({ ...base, chave: acao.chave, nome: acao.nome });
    }
    if (acao.acao === "remover_exigencia_rh") {
      return removerExigenciaRh({ ...base, chave: acao.chave });
    }
    return restaurarExigenciaRh({ ...base, chave: acao.chave });
  }

  if (acao.acao === "conceder_acesso" || acao.acao === "revogar_acesso") {
    return tratarAcessoExterno({ admin, escopoClienteId: escopo.clienteId, acao, actor: params.actor, agora });
  }

  if (acao.acao === "salvar_plataforma") {
    const erroEntrada = validarPlataformaEntrada(acao);
    if (erroEntrada) return { ok: false, status: 400, error: erroEntrada };
    if (!acao.id) {
      const { data: atuais, error: leituraErro } = await admin
        .from("gestao_plataformas")
        .select("id, nome, link_acesso, arquivada_em")
        .eq("cliente_id", escopo.clienteId);
      if (leituraErro) {
        return { ok: false, status: 500, error: "Não foi possível validar o limite." };
      }
      const limiteContrato = await carregarLimitePlataformasContrato(
        admin,
        escopo.orcamentoId
      );
      const limite = podeAtivarPlataforma({
        plataformas: ((atuais ?? []) as Record<string, unknown>[]).map(mapPlataforma),
        limite: limiteContrato,
      });
      if (!limite.ok) return { ok: false, status: 409, error: limite.erro };
    }
    const payload = {
      nome: acao.nome.trim(),
      link_acesso: acao.linkAcesso.trim(),
      atualizado_em: agora,
    };
    const { error } = acao.id
      ? await admin
          .from("gestao_plataformas")
          .update(payload)
          .eq("id", acao.id)
          .eq("cliente_id", escopo.clienteId)
      : await admin.from("gestao_plataformas").insert({
          ...payload,
          cliente_id: escopo.clienteId,
          orcamento_id: escopo.orcamentoId,
          criado_por: params.actor.usuarioId,
        });
    if (error) {
      return {
        ok: false,
        status: 409,
        error: mensagemBanco(error, "Não foi possível salvar a plataforma."),
      };
    }
    return { ok: true };
  }

  if (acao.acao === "arquivar_plataforma" || acao.acao === "reativar_plataforma") {
    if (acao.acao === "reativar_plataforma") {
      const { data: atuais, error: leituraErro } = await admin
        .from("gestao_plataformas")
        .select("id, nome, link_acesso, arquivada_em")
        .eq("cliente_id", escopo.clienteId);
      if (leituraErro) {
        return { ok: false, status: 500, error: "Não foi possível validar o limite." };
      }
      const limiteContrato = await carregarLimitePlataformasContrato(
        admin,
        escopo.orcamentoId
      );
      const limite = podeAtivarPlataforma({
        plataformas: ((atuais ?? []) as Record<string, unknown>[]).map(mapPlataforma),
        plataformaId: acao.id,
        limite: limiteContrato,
      });
      if (!limite.ok) return { ok: false, status: 409, error: limite.erro };
    }
    const { error } = await admin
      .from("gestao_plataformas")
      .update({
        arquivada_em: acao.acao === "arquivar_plataforma" ? agora : null,
        atualizado_em: agora,
      })
      .eq("id", acao.id)
      .eq("cliente_id", escopo.clienteId);
    if (error) {
      return {
        ok: false,
        status: 409,
        error: mensagemBanco(error, "Não foi possível atualizar a plataforma."),
      };
    }
    return { ok: true };
  }

  if (acao.acao === "salvar_obra") {
    const erroEntrada = validarObraEntrada(acao);
    if (erroEntrada) return { ok: false, status: 400, error: erroEntrada };
    const plataformaId = plataformaIdParaGravar(acao.plataformaId);
    if (plataformaId) {
      const { data: plataforma, error: plataformaErro } = await admin
        .from("gestao_plataformas")
        .select("id")
        .eq("id", plataformaId)
        .eq("cliente_id", escopo.clienteId)
        .maybeSingle();
      if (plataformaErro || !plataforma) {
        return { ok: false, status: 400, error: "Selecione uma plataforma da AGROVIAS." };
      }
    }
    const { data: cliente, error: clienteErro } = await admin
      .from("clientes")
      .select("nome")
      .eq("id", escopo.clienteId)
      .maybeSingle();
    if (clienteErro) {
      return {
        ok: false,
        status: 500,
        error: "Não foi possível ler o cadastro do cliente.",
      };
    }
    let existente: {
      empresaResponsavel: string;
      responsavelAcompanhamento: string;
    } | null = null;
    if (acao.id) {
      const { data: atual, error: atualErro } = await admin
        .from("gestao_plataforma_obras")
        .select("id, empresa_responsavel, responsavel_acompanhamento")
        .eq("id", acao.id)
        .eq("cliente_id", escopo.clienteId)
        .maybeSingle();
      if (atualErro || !atual) {
        return {
          ok: false,
          status: 400,
          error: "Obra não encontrada na gestão da AGROVIAS.",
        };
      }
      existente = {
        empresaResponsavel: texto(atual.empresa_responsavel),
        responsavelAcompanhamento: texto(atual.responsavel_acompanhamento),
      };
    }
    const completos = completarObraGestao({
      razaoSocialCliente: texto(cliente?.nome) || escopo.clienteNome,
      responsavelSessao: params.actor.usuarioNome,
      existente,
    });
    if (!completos.ok) return { ok: false, status: 400, error: completos.erro };
    const payload = {
      plataforma_id: plataformaId,
      nome: acao.nome.trim(),
      empresa_responsavel: completos.empresaResponsavel,
      inicio_previsto: acao.inicioPrevisto,
      responsavel_acompanhamento: completos.responsavelAcompanhamento,
      atualizado_em: agora,
    };
    const { error } = acao.id
      ? await admin
          .from("gestao_plataforma_obras")
          .update(payload)
          .eq("id", acao.id)
          .eq("cliente_id", escopo.clienteId)
      : await admin.from("gestao_plataforma_obras").insert({
          ...payload,
          cliente_id: escopo.clienteId,
        });
    if (error) {
      return {
        ok: false,
        status: 409,
        error: mensagemBanco(error, "Não foi possível salvar a obra."),
      };
    }
    return { ok: true };
  }

  if (acao.acao === "vincular") {
    const colaboradorId = texto(acao.colaboradorId);
    const obraIds = Array.from(new Set(acao.obraIds.map((id) => texto(id)).filter(Boolean)));
    const hoje = todayIsoSaoPaulo();
    const periodo = prepararPeriodoNovo({
      inicio: acao.inicioAtividades,
      fim: acao.fimAtividades,
      hoje,
    });
    if (!periodo.ok) return { ok: false, status: 400, error: periodo.erro };
    if (!colaboradorId || obraIds.length === 0) {
      return { ok: false, status: 400, error: "Selecione o colaborador e ao menos uma obra." };
    }
    await fecharPeriodosVencidos(admin, escopo.clienteId, hoje);
    const { colaboradores } = await listarColaboradoresPortal(escopo.clienteId);
    if (!colaboradores.some((linha) => linha.id === colaboradorId)) {
      return {
        ok: false,
        status: 400,
        error: "Colaborador não encontrado no cadastro da AGROVIAS.",
      };
    }
    const { data: obras, error: obrasErro } = await admin
      .from("gestao_plataforma_obras")
      .select("id")
      .eq("cliente_id", escopo.clienteId)
      .in("id", obraIds);
    if (obrasErro) {
      return { ok: false, status: 500, error: "Não foi possível validar as obras." };
    }
    const obrasValidas = new Set((obras ?? []).map((obra) => String(obra.id)));
    if (obrasValidas.size !== obraIds.length) {
      return { ok: false, status: 400, error: "Uma das obras não pertence à AGROVIAS." };
    }
    const { data: abertas, error: abertasErro } = await admin
      .from("gestao_plataforma_alocacoes")
      .select("obra_id")
      .eq("cliente_id", escopo.clienteId)
      .eq("colaborador_id", colaboradorId)
      .is("encerrada_em", null)
      .in("obra_id", obraIds);
    if (abertasErro) {
      return { ok: false, status: 500, error: "Não foi possível consultar as alocações." };
    }
    const jaVinculadas = new Set((abertas ?? []).map((item) => String(item.obra_id)));
    const novas = obraIds.filter((obraId) => !jaVinculadas.has(obraId));
    if (novas.length === 0) {
      return {
        ok: false,
        status: 409,
        error: "Este colaborador já está vinculado às obras selecionadas.",
      };
    }
    const { error } = await admin.from("gestao_plataforma_alocacoes").insert(
      novas.map((obraId) => ({
        cliente_id: escopo.clienteId,
        obra_id: obraId,
        colaborador_id: colaboradorId,
        inicio_atividades: periodo.inicio,
        fim_atividades: periodo.fim,
        encerrada_em: periodo.encerrar ? agora : null,
      }))
    );
    if (error) {
      return {
        ok: false,
        status: 409,
        error: vinculoAbertoDuplicado(error)
          ? "Este colaborador já está vinculado a esta obra."
          : mensagemBanco(error, "Não foi possível vincular o colaborador."),
      };
    }
    return { ok: true };
  }

  if (acao.acao === "vincular_lote") {
    const obraId = texto(acao.obraId);
    const hoje = todayIsoSaoPaulo();
    const periodo = prepararPeriodoNovo({
      inicio: acao.inicioAtividades,
      fim: acao.fimAtividades,
      hoje,
    });
    if (!periodo.ok) return { ok: false, status: 400, error: periodo.erro };
    await fecharPeriodosVencidos(admin, escopo.clienteId, hoje);
    const { colaboradores } = await listarColaboradoresPortal(escopo.clienteId);
    const conhecidos = new Set(colaboradores.map((linha) => linha.id));
    const pedidos = acao.colaboradorIds.map((id) => texto(id)).filter(Boolean);
    if (!obraId || pedidos.length === 0) {
      return { ok: false, status: 400, error: "Selecione a obra e ao menos um colaborador." };
    }
    if (pedidos.some((id) => !conhecidos.has(id))) {
      return {
        ok: false,
        status: 400,
        error: "Um dos colaboradores não está no cadastro da AGROVIAS.",
      };
    }
    const { data: obra, error: obraErro } = await admin
      .from("gestao_plataforma_obras")
      .select("id")
      .eq("id", obraId)
      .eq("cliente_id", escopo.clienteId)
      .maybeSingle();
    if (obraErro || !obra) {
      return { ok: false, status: 400, error: "A obra não pertence à AGROVIAS." };
    }
    const { data: abertas, error: abertasErro } = await admin
      .from("gestao_plataforma_alocacoes")
      .select("id, obra_id, colaborador_id, encerrada_em")
      .eq("cliente_id", escopo.clienteId)
      .eq("obra_id", obraId)
      .is("encerrada_em", null);
    if (abertasErro) {
      return { ok: false, status: 500, error: "Não foi possível consultar as alocações." };
    }
    const novas = idsParaVincular({
      alocacoes: ((abertas ?? []) as Record<string, unknown>[]).map(mapAlocacao),
      obraId,
      colaboradorIds: pedidos,
      hoje,
    });
    if (novas.length === 0) {
      return {
        ok: false,
        status: 409,
        error: "Todos os colaboradores disponíveis já estão vinculados a esta obra.",
      };
    }
    const { error } = await admin.from("gestao_plataforma_alocacoes").insert(
      novas.map((colaboradorId) => ({
        cliente_id: escopo.clienteId,
        obra_id: obraId,
        colaborador_id: colaboradorId,
        inicio_atividades: periodo.inicio,
        fim_atividades: periodo.fim,
        encerrada_em: periodo.encerrar ? agora : null,
      }))
    );
    if (error) {
      return {
        ok: false,
        status: 409,
        error: vinculoAbertoDuplicado(error)
          ? "Este colaborador já está vinculado a esta obra."
          : mensagemBanco(error, "Não foi possível vincular os colaboradores."),
      };
    }
    return { ok: true };
  }

  if (acao.acao === "salvar_curso" || acao.acao === "inativar_curso" || acao.acao === "reativar_curso") {
    if (acao.acao === "inativar_curso" || acao.acao === "reativar_curso") {
      const { error } = await admin
        .from("gestao_plataforma_cursos")
        .update({
          inativado_em: acao.acao === "inativar_curso" ? agora : null,
          atualizado_em: agora,
        })
        .eq("id", acao.id)
        .eq("cliente_id", escopo.clienteId);
      if (error) {
        return {
          ok: false,
          status: 409,
          error: mensagemBanco(error, "Não foi possível atualizar o curso."),
        };
      }
      return { ok: true };
    }
    const erroCurso = validarCursoEntrada(acao);
    if (erroCurso) return { ok: false, status: 400, error: erroCurso };
    const payload = {
      nome: acao.nome.trim(),
      valor_centavos: acao.valorCentavos,
      codigo: acao.codigo?.trim() || null,
      titulo_treinamento: acao.tituloTreinamento?.trim() || null,
      conteudo_programatico: acao.conteudoProgramatico?.trim() || null,
      carga_horaria_minutos: acao.cargaHorariaMinutos ?? null,
      carga_horaria_teoria_minutos: acao.cargaHorariaTeoriaMinutos ?? null,
      carga_horaria_pratica_minutos: acao.cargaHorariaPraticaMinutos ?? null,
      tipo_treinamento: acao.tipoTreinamento ?? null,
      modalidade: acao.modalidade?.trim() || null,
      periodicidade_meses: acao.periodicidadeMeses ?? null,
      instrutores: acao.instrutores ?? [],
      responsavel_tecnico_nome: acao.responsavelTecnicoNome?.trim() || null,
      responsavel_tecnico_qualificacao:
        acao.responsavelTecnicoQualificacao?.trim() || null,
      organizacao_ministrante: acao.organizacaoMinistrante?.trim() || null,
      atualizado_em: agora,
    };
    const { error } = acao.id
      ? await admin
          .from("gestao_plataforma_cursos")
          .update(payload)
          .eq("id", acao.id)
          .eq("cliente_id", escopo.clienteId)
      : await admin.from("gestao_plataforma_cursos").insert({
          ...payload,
          cliente_id: escopo.clienteId,
        });
    if (error) {
      if (/codigo|titulo_treinamento|schema cache|column/i.test(error.message ?? "")) {
        return {
          ok: false,
          status: 503,
          error:
            "Aplique a migration 177 antes de cadastrar os campos enriquecidos das NRs.",
        };
      }
      return {
        ok: false,
        status: 409,
        error: mensagemBanco(error, "Não foi possível salvar o curso."),
      };
    }
    return { ok: true };
  }

  if (acao.acao === "corrigir_alocacao") {
    const hoje = todayIsoSaoPaulo();
    const { data, error: leituraErro } = await admin
      .from("gestao_plataforma_alocacoes")
      .select("id, encerrada_em, inicio_atividades, fim_atividades")
      .eq("id", acao.id)
      .eq("cliente_id", escopo.clienteId)
      .maybeSingle();
    if (leituraErro || !data) {
      return { ok: false, status: 404, error: "Alocação não encontrada." };
    }
    const periodo = prepararPeriodoCorrecao({
      inicio: acao.inicioAtividades,
      fim: acao.fimAtividades,
      hoje,
      encerrada: Boolean(data.encerrada_em),
    });
    if (!periodo.ok) return { ok: false, status: 400, error: periodo.erro };
    const { error } = await admin
      .from("gestao_plataforma_alocacoes")
      .update({
        inicio_atividades: periodo.inicio,
        fim_atividades: periodo.fim,
        ...(periodo.encerrar && !data.encerrada_em ? { encerrada_em: agora } : {}),
      })
      .eq("id", acao.id)
      .eq("cliente_id", escopo.clienteId);
    if (error) {
      return {
        ok: false,
        status: 409,
        error: mensagemBanco(error, "Não foi possível corrigir as datas da alocação."),
      };
    }
    return { ok: true };
  }

  if (acao.acao === "encerrar_alocacao") {
    const hoje = todayIsoSaoPaulo();
    const { data, error: leituraErro } = await admin
      .from("gestao_plataforma_alocacoes")
      .select("id, encerrada_em, inicio_atividades")
      .eq("id", acao.id)
      .eq("cliente_id", escopo.clienteId)
      .maybeSingle();
    if (leituraErro || !data) {
      return { ok: false, status: 404, error: "Alocação não encontrada." };
    }
    if (data.encerrada_em) {
      return { ok: false, status: 409, error: "Esta alocação já está encerrada." };
    }
    const periodo = prepararEncerramento({
      inicioAtual: dataOuNull(data.inicio_atividades),
      fim: acao.fimAtividades,
      hoje,
    });
    if (!periodo.ok) return { ok: false, status: 400, error: periodo.erro };
    const { error } = await admin
      .from("gestao_plataforma_alocacoes")
      .update({
        fim_atividades: periodo.fim,
        ...(periodo.encerrar ? { encerrada_em: agora } : {}),
      })
      .eq("id", acao.id)
      .eq("cliente_id", escopo.clienteId)
      .is("encerrada_em", null);
    if (error) {
      return {
        ok: false,
        status: 409,
        error: mensagemBanco(error, "Não foi possível encerrar a alocação."),
      };
    }
    return { ok: true };
  }

  if (acao.acao === "salvar_requisito" || acao.acao === "situacao_requisito") {
    const adminAtual = createAdminClient();
    let atual: RequisitoRegistro | null = null;
    if (acao.id) {
      const { data, error } = await adminAtual
        .from("gestao_plataforma_requisitos")
        .select(
          "id, obra_id, abrangencia, cargo, colaborador_id, tipo, titulo, recorrente, competencia, responsavel, prazo, validade, postado_em, situacao, motivo_recusa, agendamento_id, certificado_id"
        )
        .eq("id", acao.id)
        .eq("cliente_id", escopo.clienteId)
        .maybeSingle();
      if (error || !data) {
        return { ok: false, status: 404, error: "Requisito não encontrado." };
      }
      atual = mapRequisito(data as Record<string, unknown>);
    }

    const entrada =
      acao.acao === "salvar_requisito"
        ? acao
        : {
            abrangencia: atual?.abrangencia ?? "equipe",
            cargo: atual?.cargo ?? null,
            colaboradorId: atual?.colaboradorId ?? null,
            tipo: atual?.tipo ?? "documento_sst",
            titulo: atual?.titulo ?? "",
            recorrente: atual?.recorrente ?? false,
            competencia: atual?.competencia ?? null,
            situacao: acao.situacao,
            motivoRecusa: acao.motivoRecusa ?? null,
          };
    if (
      !ABRANGENCIAS_REQUISITO.includes(entrada.abrangencia) ||
      !TIPOS_REQUISITO.includes(entrada.tipo) ||
      !SITUACOES_REQUISITO.includes(entrada.situacao)
    ) {
      return { ok: false, status: 400, error: "Requisito inválido." };
    }
    const erroEntrada = validarRequisitoEntrada(entrada);
    if (erroEntrada) return { ok: false, status: 400, error: erroEntrada };

    if (acao.acao === "situacao_requisito") {
      const postadoEm =
        acao.postadoEm !== undefined ? dataOuNull(acao.postadoEm) : atual?.postadoEm ?? null;
      const { error } = await admin
        .from("gestao_plataforma_requisitos")
        .update({
          situacao: acao.situacao,
          motivo_recusa:
            acao.situacao === "recusado" ? texto(acao.motivoRecusa) : null,
          postado_em: postadoEm,
          atualizado_em: agora,
        })
        .eq("id", acao.id)
        .eq("cliente_id", escopo.clienteId);
      if (error) {
        return {
          ok: false,
          status: 409,
          error: mensagemBanco(error, "Não foi possível atualizar a situação."),
        };
      }
      const eventoErro = await registrarEvento({
        clienteId: escopo.clienteId,
        requisitoId: acao.id,
        situacao: acao.situacao,
        motivoRecusa: acao.situacao === "recusado" ? texto(acao.motivoRecusa) : null,
        postadoEm,
        responsavel: params.actor.usuarioNome,
        observacao: observacaoTransicao(atual?.situacao ?? null, acao.situacao),
      });
      if (eventoErro) {
        return {
          ok: false,
          status: 500,
          error: "A situação foi salva, mas o histórico não pôde ser registrado.",
        };
      }
      return { ok: true };
    }

    const payload = {
      obra_id: acao.obraId,
      abrangencia: acao.abrangencia,
      cargo: acao.abrangencia === "funcao" ? texto(acao.cargo) : null,
      colaborador_id:
        acao.abrangencia === "colaborador" ? texto(acao.colaboradorId) : null,
      tipo: acao.tipo,
      titulo: acao.titulo.trim(),
      recorrente: acao.recorrente,
      competencia: acao.recorrente ? texto(acao.competencia) : null,
      responsavel: texto(acao.responsavel) || null,
      prazo: dataOuNull(acao.prazo),
      validade: dataOuNull(acao.validade),
      postado_em: dataOuNull(acao.postadoEm),
      situacao: acao.situacao,
      motivo_recusa: acao.situacao === "recusado" ? texto(acao.motivoRecusa) : null,
      agendamento_id: texto(acao.agendamentoId) || null,
      certificado_id: texto(acao.certificadoId) || null,
      atualizado_em: agora,
    };
    if (acao.id) {
      const { error } = await admin
        .from("gestao_plataforma_requisitos")
        .update(payload)
        .eq("id", acao.id)
        .eq("cliente_id", escopo.clienteId);
      if (error) {
        return {
          ok: false,
          status: 409,
          error: mensagemBanco(error, "Não foi possível salvar o requisito."),
        };
      }
      if (atual && atual.situacao !== acao.situacao) {
        await registrarEvento({
          clienteId: escopo.clienteId,
          requisitoId: acao.id,
          situacao: acao.situacao,
          motivoRecusa: payload.motivo_recusa,
          postadoEm: payload.postado_em,
          responsavel: params.actor.usuarioNome,
          observacao: observacaoTransicao(atual.situacao, acao.situacao),
        });
      }
      return { ok: true };
    }

    const { data: criado, error } = await admin
      .from("gestao_plataforma_requisitos")
      .insert({ ...payload, cliente_id: escopo.clienteId })
      .select("id")
      .single();
    if (error || !criado?.id) {
      return {
        ok: false,
        status: 409,
        error: mensagemBanco(error, "Não foi possível salvar o requisito."),
      };
    }
    await registrarEvento({
      clienteId: escopo.clienteId,
      requisitoId: String(criado.id),
      situacao: acao.situacao,
      motivoRecusa: payload.motivo_recusa,
      postadoEm: payload.postado_em,
      responsavel: params.actor.usuarioNome,
      observacao: "Requisito registrado",
    });
    return { ok: true };
  }

  const liberadoEm = dataOuNull(acao.liberadoEm);
  const responsavel = texto(acao.responsavel);
  if (!liberadoEm || responsavel.length < 2) {
    return {
      ok: false,
      status: 400,
      error: "Informe a data e o responsável pela liberação.",
    };
  }
  const { data: alocacao, error: alocacaoErro } = await admin
    .from("gestao_plataforma_alocacoes")
    .select("id")
    .eq("cliente_id", escopo.clienteId)
    .eq("obra_id", acao.obraId)
    .eq("colaborador_id", acao.colaboradorId)
    .is("encerrada_em", null)
    .maybeSingle();
  if (alocacaoErro || !alocacao) {
    return {
      ok: false,
      status: 409,
      error: "A liberação exige uma alocação em aberto nesta obra.",
    };
  }
  const { error } = await admin.from("gestao_plataforma_liberacoes").insert({
    cliente_id: escopo.clienteId,
    obra_id: acao.obraId,
    colaborador_id: acao.colaboradorId,
    liberado_em: liberadoEm,
    responsavel,
  });
  if (error) {
    return {
      ok: false,
      status: 409,
      error: mensagemBanco(error, "Não foi possível registrar a liberação."),
    };
  }
  return { ok: true };
}

type AdminGestao = ReturnType<typeof createAdminClient>;

async function registrarEventoDocumento(params: {
  admin: AdminGestao;
  clienteId: string;
  documentoId: string;
  situacao: SituacaoDocumentoRh;
  observacao?: string | null;
  responsavel: string;
}): Promise<void> {
  await params.admin.from("gestao_plataforma_documento_rh_eventos").insert({
    cliente_id: params.clienteId,
    documento_id: params.documentoId,
    situacao: params.situacao,
    observacao: params.observacao?.trim() || null,
    responsavel: params.responsavel,
  });
}

async function tratarDocumentoRh(params: {
  admin: AdminGestao;
  escopoClienteId: string;
  acao: Extract<
    AcaoGestaoPlataformas,
    {
      acao:
        | "solicitar_documento"
        | "marcar_documento_nao_aplicavel"
        | "conferir_documento"
        | "solicitar_reenvio";
    }
  >;
  responsavel: string;
  agora: string;
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const { admin, escopoClienteId, acao, responsavel } = params;
  if (acao.acao === "marcar_documento_nao_aplicavel") {
    if (acao.categoria !== "cnh") {
      return { ok: false, status: 400, error: "Somente a CNH pode ser marcada como não se aplica." };
    }
    const { colaboradores } = await listarColaboradoresPortal(escopoClienteId);
    if (!colaboradores.some((linha) => linha.id === acao.colaboradorId.trim())) {
      return { ok: false, status: 404, error: "Colaborador não encontrado." };
    }
    const { data, error } = await admin
      .from("gestao_plataforma_documentos_rh")
      .insert({
        cliente_id: escopoClienteId,
        colaborador_id: acao.colaboradorId.trim(),
        identificacao: nomeCategoriaDocumentoRh("cnh") ?? "CNH",
        categoria: "cnh",
        origem: "navarro",
        vigente: true,
        situacao: "nao_aplicavel",
        arquivo_path: null,
        arquivo_nome: null,
        enviado_em: params.agora,
        enviado_por: responsavel,
      })
      .select("id")
      .single();
    if (error || !data) {
      if (/nao_aplicavel|situacao/i.test(error?.message ?? "")) {
        return {
          ok: false,
          status: 503,
          error: "A estrutura de “Não se aplica” ainda não está aplicada no banco.",
        };
      }
      return { ok: false, status: 409, error: "Não foi possível marcar a CNH como não se aplica." };
    }
    await registrarEventoDocumento({
      admin,
      clienteId: escopoClienteId,
      documentoId: String(data.id),
      situacao: "nao_aplicavel",
      responsavel,
    });
    return { ok: true };
  }
  if (acao.acao === "solicitar_documento") {
    const identificacaoInformada = acao.identificacao.trim();
    if (identificacaoInformada.length < 2) {
      return { ok: false, status: 400, error: "Informe o documento solicitado." };
    }
    const categoriaPedido = categoriaClaraDocumentoRh(identificacaoInformada);
    const identificacao = categoriaPedido
      ? nomeCategoriaDocumentoRh(categoriaPedido) ?? identificacaoInformada
      : identificacaoInformada;
    const { colaboradores } = await listarColaboradoresPortal(escopoClienteId);
    if (!colaboradores.some((linha) => linha.id === acao.colaboradorId.trim())) {
      return { ok: false, status: 404, error: "Colaborador não encontrado." };
    }
    const { data, error } = await admin
      .from("gestao_plataforma_documentos_rh")
      .insert({
        cliente_id: escopoClienteId,
        colaborador_id: acao.colaboradorId.trim(),
        identificacao,
        categoria: categoriaPedido,
        situacao: "aguardando_envio",
        arquivo_path: null,
        arquivo_nome: null,
      })
      .select("id")
      .single();
    if (error || !data) {
      return { ok: false, status: 409, error: "Não foi possível solicitar o documento." };
    }
    await registrarEventoDocumento({
      admin,
      clienteId: escopoClienteId,
      documentoId: String(data.id),
      situacao: "aguardando_envio",
      responsavel,
    });
    return { ok: true };
  }

  const { data: documento, error } = await admin
    .from("gestao_plataforma_documentos_rh")
    .select("id, situacao")
    .eq("id", acao.id)
    .eq("cliente_id", escopoClienteId)
    .maybeSingle();
  if (error || !documento) {
    return { ok: false, status: 404, error: "Documento não encontrado." };
  }
  const situacao = String(documento.situacao) as SituacaoDocumentoRh;
  const erroRegra = erroConferenciaDocumento({
    situacao,
    acao: acao.acao === "conferir_documento" ? "conferir" : "reenvio",
    observacao: acao.acao === "solicitar_reenvio" ? acao.observacao : null,
  });
  if (erroRegra) return { ok: false, status: 409, error: erroRegra };

  if (acao.acao === "conferir_documento") {
    const { error: updateErro } = await admin
      .from("gestao_plataforma_documentos_rh")
      .update({
        situacao: "conferido",
        conferido_em: params.agora,
        conferido_por: responsavel,
        observacao: null,
      })
      .eq("id", acao.id)
      .eq("cliente_id", escopoClienteId);
    if (updateErro) {
      return { ok: false, status: 409, error: "Não foi possível conferir o documento." };
    }
    await registrarEventoDocumento({
      admin,
      clienteId: escopoClienteId,
      documentoId: acao.id,
      situacao: "conferido",
      responsavel,
    });
    try {
      const { marcarRecebimentoConferidoPorDocumento } = await import(
        "@/services/gestao-docs-cliente-recebidos.server"
      );
      await marcarRecebimentoConferidoPorDocumento({
        admin,
        clienteId: escopoClienteId,
        documentoId: acao.id,
        conferidoPorUserId: null,
        conferidoPorNome: responsavel,
        quando: params.agora,
      });
    } catch (erro) {
      console.error("[docs-cliente-recebidos] sync conferência ficha", erro);
    }
    return { ok: true };
  }

  const observacao = acao.observacao.trim();
  const { error: updateErro } = await admin
    .from("gestao_plataforma_documentos_rh")
    .update({
      situacao: "reenvio_solicitado",
      observacao,
    })
    .eq("id", acao.id)
    .eq("cliente_id", escopoClienteId);
  if (updateErro) {
    return { ok: false, status: 409, error: "Não foi possível pedir o reenvio." };
  }
  await registrarEventoDocumento({
    admin,
    clienteId: escopoClienteId,
    documentoId: acao.id,
    situacao: "reenvio_solicitado",
    observacao,
    responsavel,
  });
  return { ok: true };
}

async function usuarioAuthPorEmail(
  admin: AdminGestao,
  email: string
): Promise<{ id: string; email: string } | null> {
  const direto = await admin.schema("auth").from("users").select("id, email").ilike("email", email).maybeSingle();
  if (!direto.error && direto.data?.id) {
    return { id: String(direto.data.id), email: String(direto.data.email ?? email) };
  }
  for (let pagina = 1; pagina <= 5; pagina += 1) {
    const lista = await admin.auth.admin.listUsers({ page: pagina, perPage: 200 });
    const encontrado = lista.data.users.find(
      (usuario) => String(usuario.email ?? "").toLowerCase() === email
    );
    if (encontrado) return { id: encontrado.id, email: encontrado.email ?? email };
    if (lista.data.users.length < 200) break;
  }
  return null;
}

async function tratarAcessoExterno(params: {
  admin: AdminGestao;
  escopoClienteId: string;
  acao: Extract<AcaoGestaoPlataformas, { acao: "conceder_acesso" | "revogar_acesso" }>;
  actor: AuditoriaUsuarioContext;
  agora: string;
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const { data: perfilAtor } = await params.admin
    .from("perfis_usuarios")
    .select("perfil, ativo")
    .eq("user_id", params.actor.usuarioId ?? "")
    .maybeSingle();
  if (perfilAtor?.ativo === false || !isPerfilAdmin(perfilAtor?.perfil)) {
    return { ok: false, status: 403, error: "Somente um administrador Navarro concede ou revoga este acesso." };
  }

  if (params.acao.acao === "revogar_acesso") {
    const { data: acesso } = await params.admin
      .from("gestao_plataforma_acessos_externos")
      .select("id, user_id")
      .eq("id", params.acao.id)
      .eq("cliente_id", params.escopoClienteId)
      .is("revogado_em", null)
      .maybeSingle();
    if (!acesso) return { ok: false, status: 404, error: "Acesso ativo não encontrado." };
    const { error } = await params.admin
      .from("gestao_plataforma_acessos_externos")
      .update({ revogado_em: params.agora, revogado_por: params.actor.usuarioId })
      .eq("id", acesso.id);
    if (error) return { ok: false, status: 409, error: "Não foi possível revogar o acesso." };
    await params.admin
      .from("perfis_usuarios")
      .update({ ativo: false })
      .eq("user_id", acesso.user_id)
      .eq("perfil", "portal_agrovias");
    return { ok: true };
  }

  const email = params.acao.email.trim().toLowerCase();
  const nome = params.acao.nome.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, status: 400, error: "Informe um e-mail válido." };
  }
  if (nome.length < 2) {
    return { ok: false, status: 400, error: "Informe o nome de quem vai acessar." };
  }
  const usuario = await usuarioAuthPorEmail(params.admin, email);
  if (!usuario) {
    return {
      ok: false,
      status: 404,
      error: "Crie o usuário no Auth do Supabase antes de conceder o acesso. O convite real fica para depois da revisão.",
    };
  }
  const { data: perfilAlvo } = await params.admin
    .from("perfis_usuarios")
    .select("perfil, ativo")
    .eq("user_id", usuario.id)
    .maybeSingle();
  if (
    perfilAlvo &&
    perfilAlvo.ativo !== false &&
    (perfilAlvo.perfil === "admin" || perfilAlvo.perfil === "operacional")
  ) {
    return { ok: false, status: 409, error: "Esta conta já é da equipe Navarro e não pode virar acesso externo." };
  }
  const { data: aberto } = await params.admin
    .from("gestao_plataforma_acessos_externos")
    .select("id")
    .eq("user_id", usuario.id)
    .is("revogado_em", null)
    .maybeSingle();
  if (aberto) {
    return { ok: false, status: 409, error: "Este usuário já tem um acesso externo ativo." };
  }
  const { error: perfilErro } = await params.admin.from("perfis_usuarios").upsert(
    {
      user_id: usuario.id,
      nome,
      email: usuario.email,
      perfil: "portal_agrovias",
      ativo: true,
    },
    { onConflict: "user_id" }
  );
  if (perfilErro) {
    return { ok: false, status: 409, error: "Não foi possível gravar o perfil externo." };
  }
  const { error: acessoErro } = await params.admin.from("gestao_plataforma_acessos_externos").insert({
    user_id: usuario.id,
    email: usuario.email,
    nome,
    cliente_id: params.escopoClienteId,
    concedido_por: params.actor.usuarioId,
  });
  if (acessoErro) {
    return { ok: false, status: 409, error: "Não foi possível conceder o acesso." };
  }
  return { ok: true };
}
