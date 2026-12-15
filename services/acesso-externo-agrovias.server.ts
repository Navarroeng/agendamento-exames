import "server-only";

import {
  acessoExternoVigente,
  agendamentosVisiveisExternos,
  arquivoRhLiberado,
  colaboradorNoCadastro,
  cursosVisiveisExternos,
} from "@/lib/acesso-externo-agrovias";
import { montarLinhasAsoAssinadoFicha } from "@/lib/aso-assinado-ficha";
import {
  categoriaDocumentoRhValida,
  lerRemocaoDocumentoRh,
  nomeCategoriaDocumentoRh,
} from "@/lib/documentos-rh";
import { todayIsoSaoPaulo } from "@/lib/agendamento-datetime";
import {
  agruparPendenciasDocumentais,
  filtrarGruposPendencias,
  montarPendenciasCategoriasRh,
  totaisPendenciasDocumentais,
} from "@/lib/portal-documentos-pendentes";
import { montarVisaoPortal } from "@/lib/portal-agrovias-visao";
import {
  colaboradorDocumentacaoLiberada,
  exigenciasAtivasDoColaborador,
  type EstadoConfigExigenciasRh,
} from "@/lib/colaborador-exigencias-rh";
import type { DocumentoRhPendenciaFonte } from "@/lib/portal-documentos-pendentes";
import {
  rotuloSituacaoPeriodo,
  situacaoPeriodoAlocacao,
  type AlocacaoRegistro,
  type LiberacaoRegistro,
  type ObraRegistro,
  type PlataformaRegistro,
  type RequisitoRegistro,
  type SituacaoDocumentoRh,
} from "@/lib/gestao-plataformas";
import { montarHistoricoExamesColaborador, type ClienteColaboradorLinha } from "@/lib/portal-colaboradores";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  fecharPeriodosVencidos,
  resolverEscopoGestaoPlataformas,
} from "@/services/gestao-plataformas.server";
import { marcarDocumentoRhRemovido, registrarDocumentoRhArquivo } from "@/services/gestao-plataformas-anexos.server";
import { listarColaboradoresPortal } from "@/services/portal-colaboradores.server";
import {
  montarColaboradoresPortal,
  statusDocumentacaoListaPortal,
} from "@/lib/portal-agrovias-colaboradores";
import {
  detalheObraPortal,
  indexarDocumentosRhPorColaborador,
  montarListasPortal,
  type LiberacaoDocumentalPortal,
} from "@/lib/portal-agrovias-obras";
import {
  carregarExigenciasRhCliente,
  carregarExigenciasRhColaborador,
} from "@/services/colaborador-exigencias-rh.server";
import { montarAgendamentosListaPortal } from "@/lib/portal-agrovias-agendamentos-lista";
import {
  chaveClinicaPortal,
  formatarEnderecoAtendimentoPortal,
  isOrdemChegadaPortal,
  linhasEnderecoAtendimentoPortal,
  mapearEnderecoClinicaPortal,
  urlMapaEnderecoPortal,
  type EnderecoClinicaPortal,
} from "@/lib/portal-agrovias-agendamentos";
import type { AgendamentoFontePortal } from "@/lib/portal-agrovias-consulta";
import { collectExamesComPreparo } from "@/lib/exame-preparo";
import { isAgendamentoCancelado } from "@/lib/contrato-agendamentos";
import { formatHorarioDisplay } from "@/lib/format-datetime";
import { labelDataPortal } from "@/lib/portal-agrovias-consulta";
import {
  complementosFichaPortal,
  consultaAgendamentosPortal,
  consultaPortalAgrovias,
} from "@/services/portal-agrovias-publicacoes.server";
import {
  gravarRosterPortalCache,
  lerRosterPortalCache,
  podeFecharPeriodosPortal,
} from "@/lib/portal-agrovias-throttle.server";

const BUCKET = "gestao-plataformas-anexos";

export type SecaoPortalAgroviasApi =
  | "visao"
  | "colaboradores"
  | "documentos"
  | "periodicos"
  | "agendamentos"
  | "plataformas"
  | "obras";

export type AbaFichaPortalApi =
  | "obras"
  | "agendamentos"
  | "asos"
  | "esocial"
  | "cursos"
  | "rh";

export type AcessoExternoResolvido = {
  userId: string;
  nome: string;
  email: string;
  clienteId: string;
  clienteNome: string;
};

export async function resolverAcessoExternoAgrovias(): Promise<
  | { ok: true; acesso: AcessoExternoResolvido }
  | { ok: false; status: number; error: string }
> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, status: 401, error: "Não autenticado." };

  const escopo = await resolverEscopoGestaoPlataformas();
  if (!escopo.ok) return escopo;
  const admin = createAdminClient();
  const [{ data: perfil }, { data: concessao }] = await Promise.all([
    admin
      .from("perfis_usuarios")
      .select("perfil, ativo, nome, email")
      .eq("user_id", user.id)
      .maybeSingle(),
    admin
      .from("gestao_plataforma_acessos_externos")
      .select("cliente_id, revogado_em")
      .eq("user_id", user.id)
      .is("revogado_em", null)
      .maybeSingle(),
  ]);
  if (
    !acessoExternoVigente({
      perfil: perfil?.perfil,
      ativo: Boolean(perfil) && perfil?.ativo !== false,
      clienteId: concessao?.cliente_id ? String(concessao.cliente_id) : null,
      clienteEscopo: escopo.escopo.clienteId,
      revogadoEm: concessao?.revogado_em ? String(concessao.revogado_em) : null,
    })
  ) {
    return { ok: false, status: 403, error: "Acesso externo indisponível." };
  }
  return {
    ok: true,
    acesso: {
      userId: user.id,
      nome: String(perfil?.nome ?? user.email ?? "AGROVIAS"),
      email: String(perfil?.email ?? user.email ?? ""),
      clienteId: escopo.escopo.clienteId,
      clienteNome: escopo.escopo.clienteNome,
    },
  };
}

async function rosterDoCliente(clienteId: string): Promise<ClienteColaboradorLinha[]> {
  const cache = lerRosterPortalCache<ClienteColaboradorLinha[]>(clienteId);
  if (cache) return cache;
  const { colaboradores } = await listarColaboradoresPortal(clienteId);
  gravarRosterPortalCache(clienteId, colaboradores);
  return colaboradores;
}

async function colaboradorDoEscopo(clienteId: string, colaboradorId: string) {
  const colaboradores = await rosterDoCliente(clienteId);
  const colaborador = colaboradores.find((linha) => linha.id === colaboradorId.trim());
  if (!colaborador || !colaboradorNoCadastro(colaboradores.map((linha) => linha.id), colaboradorId)) {
    return null;
  }
  return colaborador;
}

async function fecharPeriodosSePreciso(
  admin: ReturnType<typeof createAdminClient>,
  clienteId: string,
  hoje: string
) {
  if (!podeFecharPeriodosPortal(clienteId)) return;
  await fecharPeriodosVencidos(admin, clienteId, hoje);
}

function mapearRequisitosPortal(rows: Record<string, unknown>[]): RequisitoRegistro[] {
  return rows.flatMap((row) => {
    const tipo = String(row.tipo ?? "");
    const situacao = String(row.situacao ?? "");
    const abrangencia = String(row.abrangencia ?? "");
    if (tipo !== "curso" && tipo !== "exame" && tipo !== "documento_sst") return [];
    if (
      situacao !== "pendente" &&
      situacao !== "pronto_para_postar" &&
      situacao !== "enviado" &&
      situacao !== "aprovado" &&
      situacao !== "recusado"
    ) {
      return [];
    }
    if (
      abrangencia !== "equipe" &&
      abrangencia !== "funcao" &&
      abrangencia !== "colaborador" &&
      abrangencia !== "empresa"
    ) {
      return [];
    }
    return [
      {
        id: String(row.id),
        obraId: String(row.obra_id),
        abrangencia,
        cargo: row.cargo ? String(row.cargo) : null,
        colaboradorId: row.colaborador_id ? String(row.colaborador_id) : null,
        tipo,
        titulo: String(row.titulo ?? "Documento"),
        recorrente: row.recorrente === true,
        competencia: row.competencia ? String(row.competencia) : null,
        responsavel: row.responsavel ? String(row.responsavel) : null,
        prazo: row.prazo ? String(row.prazo).slice(0, 10) : null,
        validade: row.validade ? String(row.validade).slice(0, 10) : null,
        postadoEm: row.postado_em ? String(row.postado_em).slice(0, 10) : null,
        situacao,
        motivoRecusa: row.motivo_recusa ? String(row.motivo_recusa) : null,
        agendamentoId: row.agendamento_id ? String(row.agendamento_id) : null,
        certificadoId: row.certificado_id ? String(row.certificado_id) : null,
      } satisfies RequisitoRegistro,
    ];
  });
}

const ATOR_SEED_EXIGENCIAS_PORTAL = "sistema";

const ESTADO_EXIGENCIAS_INDISPONIVEL: EstadoConfigExigenciasRh = { status: "indisponivel" };

function mapearDocumentosRhFonte(rows: Record<string, unknown>[]): DocumentoRhPendenciaFonte[] {
  return rows.flatMap((row) => {
    const id = String(row.id ?? "");
    const colaboradorId = String(row.colaborador_id ?? "");
    const identificacao = String(row.identificacao ?? "").trim();
    if (!id || !colaboradorId || identificacao.length < 2) return [];
    return [
      {
        id,
        colaboradorId,
        identificacao,
        categoria: row.categoria ? String(row.categoria) : null,
        situacao: String(row.situacao ?? ""),
        temArquivo: Boolean(row.arquivo_path),
        vigente: row.vigente !== false,
        removidoEm: row.removido_em ? String(row.removido_em) : null,
        substituidoEm: row.substituido_em ? String(row.substituido_em) : null,
      },
    ];
  });
}

export async function listarPortalAgrovias(secao: SecaoPortalAgroviasApi = "visao") {
  const acesso = await resolverAcessoExternoAgrovias();
  if (!acesso.ok) return acesso;
  const admin = createAdminClient();
  const hoje = todayIsoSaoPaulo();
  const clienteId = acesso.acesso.clienteId;
  await fecharPeriodosSePreciso(admin, clienteId, hoje);

  const precisaRoster =
    secao === "visao" ||
    secao === "colaboradores" ||
    secao === "agendamentos" ||
    secao === "plataformas" ||
    secao === "obras";
  // Colaboradores precisa de alocações/obras/liberacoes, mas não de requisitos (só listas/visão).
  const precisaVinculosColaborador =
    secao === "visao" || secao === "colaboradores" || secao === "plataformas" || secao === "obras";
  const precisaListas = secao === "visao" || secao === "plataformas" || secao === "obras";
  const precisaConsultaCompleta = secao === "visao" || secao === "documentos" || secao === "periodicos";
  const precisaConsultaAgendamentos = secao === "agendamentos";
  const precisaVisaoExtra = secao === "visao";
  // Liberação por obra e pendências usam as exigências individuais de RH.
  const precisaDocumental = secao === "visao" || secao === "plataformas" || secao === "obras";
  const precisaRequisitos = precisaListas || precisaVisaoExtra;

  const colaboradores = precisaRoster ? await rosterDoCliente(clienteId) : [];

  const consultaPromise = precisaConsultaCompleta
    ? consultaPortalAgrovias(clienteId, acesso.acesso.clienteNome)
    : precisaConsultaAgendamentos
      ? consultaAgendamentosPortal(clienteId)
      : Promise.resolve(null);
  const exigenciasPromise = precisaDocumental
    ? carregarExigenciasRhCliente({
        admin,
        clienteId,
        colaboradorIds: colaboradores.map((linha) => linha.id),
        ator: ATOR_SEED_EXIGENCIAS_PORTAL,
      })
    : Promise.resolve({ estado: ESTADO_EXIGENCIAS_INDISPONIVEL, linhas: null });
  const [alocacoesResumo, consulta, plataformasRes, obrasRes, requisitosRes, liberacoesRes, rhRes, exigenciasRes] =
    await Promise.all([
      precisaVinculosColaborador
        ? admin
            .from("gestao_plataforma_alocacoes")
            .select("id, obra_id, colaborador_id, encerrada_em, inicio_atividades, fim_atividades")
            .eq("cliente_id", clienteId)
        : Promise.resolve({ data: [], error: null }),
      consultaPromise,
      precisaVinculosColaborador
        ? admin
            .from("gestao_plataformas")
            .select("id, nome, link_acesso, arquivada_em")
            .eq("cliente_id", clienteId)
            .order("nome")
        : Promise.resolve({ data: [], error: null }),
      precisaVinculosColaborador
        ? admin
            .from("gestao_plataforma_obras")
            .select("id, plataforma_id, nome, empresa_responsavel, inicio_previsto, responsavel_acompanhamento")
            .eq("cliente_id", clienteId)
            .order("nome")
        : Promise.resolve({ data: [], error: null }),
      precisaRequisitos
        ? admin
            .from("gestao_plataforma_requisitos")
            .select(
              "id, obra_id, abrangencia, cargo, colaborador_id, tipo, titulo, recorrente, competencia, responsavel, prazo, validade, postado_em, situacao, motivo_recusa, agendamento_id, certificado_id"
            )
            .eq("cliente_id", clienteId)
        : Promise.resolve({ data: [], error: null }),
      precisaVinculosColaborador
        ? admin
            .from("gestao_plataforma_liberacoes")
            .select("id, obra_id, colaborador_id, liberado_em, responsavel")
            .eq("cliente_id", clienteId)
        : Promise.resolve({ data: [], error: null }),
      precisaDocumental
        ? consultarDocumentosRhVisao(admin, clienteId)
        : Promise.resolve({ data: [], error: null }),
      exigenciasPromise,
    ]);

  const falhaPlataformas = [
    alocacoesResumo.error,
    plataformasRes.error,
    obrasRes.error,
    requisitosRes.error,
    liberacoesRes.error,
  ].find(Boolean);
  const plataformasRegistro = ((plataformasRes.data ?? []) as Record<string, unknown>[]).map(
    (row): PlataformaRegistro => ({
      id: String(row.id),
      nome: String(row.nome ?? "Plataforma"),
      linkAcesso: String(row.link_acesso ?? ""),
      arquivadaEm: row.arquivada_em ? String(row.arquivada_em) : null,
    })
  );
  const obrasRegistro = ((obrasRes.data ?? []) as Record<string, unknown>[]).map(
    (row): ObraRegistro => ({
      id: String(row.id),
      plataformaId: row.plataforma_id ? String(row.plataforma_id) : null,
      nome: String(row.nome ?? "Obra"),
      empresaResponsavel: String(row.empresa_responsavel ?? ""),
      inicioPrevisto: row.inicio_previsto ? String(row.inicio_previsto).slice(0, 10) : null,
      responsavelAcompanhamento: String(row.responsavel_acompanhamento ?? ""),
    })
  );
  const requisitosRegistro = mapearRequisitosPortal((requisitosRes.data ?? []) as Record<string, unknown>[]);
  const alocacoesRegistro: AlocacaoRegistro[] = ((alocacoesResumo.data ?? []) as Record<string, unknown>[]).map((row) => ({
    id: String(row.id),
    obraId: String(row.obra_id),
    colaboradorId: String(row.colaborador_id),
    encerradaEm: row.encerrada_em ? String(row.encerrada_em) : null,
    inicioAtividades: row.inicio_atividades ? String(row.inicio_atividades).slice(0, 10) : null,
    fimAtividades: row.fim_atividades ? String(row.fim_atividades).slice(0, 10) : null,
  }));
  const liberacoesRegistro: LiberacaoRegistro[] = ((liberacoesRes.data ?? []) as Record<string, unknown>[]).map((row) => ({
    id: String(row.id),
    obraId: String(row.obra_id),
    colaboradorId: String(row.colaborador_id),
    liberadoEm: String(row.liberado_em ?? "").slice(0, 10),
    responsavel: String(row.responsavel ?? ""),
  }));
  const documentosRh = rhRes.error
    ? null
    : mapearDocumentosRhFonte((rhRes.data ?? []) as unknown as Record<string, unknown>[]);
  // Sem documentos ou sem configuração, ninguém conta como liberado (nunca "completo por falta de dado").
  const estadoExigencias: EstadoConfigExigenciasRh =
    precisaDocumental && documentosRh !== null
      ? exigenciasRes.estado
      : ESTADO_EXIGENCIAS_INDISPONIVEL;
  const documental: LiberacaoDocumentalPortal | undefined = precisaDocumental
    ? {
        estadoExigencias,
        documentosPorColaborador: indexarDocumentosRhPorColaborador(documentosRh ?? []),
      }
    : undefined;
  const listas =
    !precisaListas || falhaPlataformas
      ? null
      : montarListasPortal({
          hoje,
          plataformas: plataformasRegistro,
          obras: obrasRegistro,
          alocacoes: alocacoesRegistro,
          liberacoes: liberacoesRegistro,
          requisitos: requisitosRegistro,
          documental,
        });
  const falhaColaboradores = Boolean(
    alocacoesResumo.error || plataformasRes.error || obrasRes.error || liberacoesRes.error
  );
  const consultaColaboradores =
    !precisaRoster || falhaColaboradores
      ? null
      : montarColaboradoresPortal({
          hoje,
          colaboradores: colaboradores.flatMap((linha) => {
            if (linha.situacao !== "ativo" && linha.situacao !== "demitido") return [];
            return [
              {
                id: linha.id,
                nome: linha.nome,
                cargo: linha.cargo,
                situacao: linha.situacao,
                situacaoLabel: linha.situacaoLabel,
                cpfDigits: linha.cpfDigits,
              },
            ];
          }),
          alocacoes: alocacoesRegistro,
          obras: obrasRegistro,
          plataformas: plataformasRegistro,
          liberacoes: liberacoesRegistro,
        });
  const pessoasVisao = colaboradores.flatMap((linha) => {
    if (linha.situacao !== "ativo" && linha.situacao !== "demitido") return [];
    return [
      {
        id: linha.id,
        nome: linha.nome,
        cargo: linha.cargo,
        situacao: linha.situacao,
        cpfDigits: linha.cpfDigits,
      },
    ];
  });
  const obrasVisaoOk = !alocacoesResumo.error && !obrasRes.error;
  const consultaOk = consulta?.examesOk === true;

  let agendamentosLista: ReturnType<typeof montarAgendamentosListaPortal> | null | undefined;
  if (secao === "agendamentos") {
    if (!consultaOk) {
      agendamentosLista = null;
    } else {
      const agendamentos = consulta?.agendamentos ?? [];
      const enderecos = await carregarEnderecosClinicasPortal(admin, agendamentos);
      agendamentosLista = montarAgendamentosListaPortal({
        agendamentos,
        pessoas: colaboradores.map((linha) => ({
          id: linha.id,
          nome: linha.nome,
          cpfDigits: linha.cpfDigits,
        })),
        enderecosPorId: enderecos.porId,
        enderecosPorNome: enderecos.porNome,
        erroConsultaEnderecos: enderecos.erroConsulta,
      });
    }
  }

  return {
    ok: true as const,
    secao,
    clienteId: acesso.acesso.clienteId,
    userId: acesso.acesso.userId,
    clienteNome: acesso.acesso.clienteNome,
    colaboradores: secao === "colaboradores" || secao === "visao" ? consultaColaboradores?.colaboradores ?? null : undefined,
    opcoesColaboradores:
      secao === "colaboradores" || secao === "visao" ? consultaColaboradores?.opcoes ?? null : undefined,
    documentosSst: secao === "documentos" || secao === "visao" ? consulta?.documentos ?? [] : undefined,
    periodicos: secao === "periodicos" || secao === "visao" ? consulta?.periodicos ?? [] : undefined,
    agendamentosLista,
    hoje: secao === "agendamentos" ? hoje : undefined,
    plataformas: secao === "plataformas" || secao === "obras" || secao === "visao" ? listas?.plataformas ?? null : undefined,
    obras: secao === "obras" || secao === "plataformas" || secao === "visao" ? listas?.obras ?? null : undefined,
    visao:
      secao === "visao"
        ? montarVisaoPortal({
            hoje,
            colaboradores: pessoasVisao,
            obras: obrasVisaoOk ? obrasRegistro : null,
            plataformas: plataformasRes.error ? null : plataformasRegistro,
            alocacoes: obrasVisaoOk ? alocacoesRegistro : null,
            requisitos: requisitosRes.error ? null : requisitosRegistro,
            documentosRh,
            estadoExigencias,
            periodicos: consultaOk ? consulta?.periodicos ?? null : null,
            agendamentos: consultaOk ? consulta?.agendamentos ?? null : null,
          })
        : undefined,
  };
}

/** Campos reais de clinicas — sem complemento (coluna inexistente; derrubava o SELECT). */
const SELECT_CLINICA_ENDERECO =
  "id, nome_fantasia, razao_social, rua, numero, bairro, cidade, estado, cep, tipo_atendimento";
const SELECT_CLINICA_ENDERECO_SEM_TIPO =
  "id, nome_fantasia, razao_social, rua, numero, bairro, cidade, estado, cep";

function colunaClinicaAusente(erro: { message?: string; code?: string } | null | undefined): boolean {
  const msg = String(erro?.message ?? "").toLowerCase();
  return erro?.code === "42703" || msg.includes("does not exist") || msg.includes("column");
}

async function selecionarClinicasPortal(
  admin: ReturnType<typeof createAdminClient>,
  filtro: { ids?: string[]; ativas?: boolean }
): Promise<{ data: Record<string, unknown>[]; error: { message?: string; code?: string } | null }> {
  const ids = (filtro.ids ?? []).filter(Boolean).slice(0, 200);
  if (!ids.length && !filtro.ativas) return { data: [], error: null };

  const primaria = ids.length
    ? admin.from("clinicas").select(SELECT_CLINICA_ENDERECO).in("id", ids)
    : admin.from("clinicas").select(SELECT_CLINICA_ENDERECO).eq("status", "ativa").limit(500);
  const res = await primaria;
  if (!res.error) {
    return { data: (res.data ?? []) as Record<string, unknown>[], error: null };
  }
  if (!colunaClinicaAusente(res.error)) {
    return { data: [], error: res.error };
  }
  console.error("[portal-agrovias] clinicas select fallback", res.error.message);
  const fallback = ids.length
    ? admin.from("clinicas").select(SELECT_CLINICA_ENDERECO_SEM_TIPO).in("id", ids)
    : admin.from("clinicas").select(SELECT_CLINICA_ENDERECO_SEM_TIPO).eq("status", "ativa").limit(500);
  const segundo = await fallback;
  return {
    data: (segundo.data ?? []) as Record<string, unknown>[],
    error: segundo.error,
  };
}

async function carregarEnderecosClinicasPortal(
  admin: ReturnType<typeof createAdminClient>,
  agendamentos: readonly AgendamentoFontePortal[]
): Promise<{
  porId: Map<string, EnderecoClinicaPortal | null>;
  porNome: Map<string, EnderecoClinicaPortal | null>;
  erroConsulta: boolean;
}> {
  const ids = Array.from(
    new Set(agendamentos.map((item) => String(item.clinicaId ?? "").trim()).filter(Boolean))
  );
  const nomes = Array.from(
    new Set(agendamentos.map((item) => String(item.clinicaNome ?? "").trim()).filter(Boolean))
  );

  const porId = new Map<string, EnderecoClinicaPortal | null>();
  for (const id of ids) porId.set(id, null);

  let erroConsulta = false;
  if (ids.length) {
    const porIdRes = await selecionarClinicasPortal(admin, { ids });
    if (porIdRes.error) {
      console.error("[portal-agrovias] clinicas por id", porIdRes.error.message);
      erroConsulta = true;
    }
    for (const row of porIdRes.data) {
      const id = String(row.id ?? "").trim();
      if (id) porId.set(id, mapearEnderecoClinicaPortal(row));
    }
  }

  // Fallback em lote por nome normalizado: muitos agendamentos têm clinica_nome sem clinica_id.
  const precisaNome =
    nomes.length > 0 &&
    agendamentos.some((item) => {
      const id = String(item.clinicaId ?? "").trim();
      if (id && porId.get(id)) return false;
      return Boolean(String(item.clinicaNome ?? "").trim());
    });

  const porNome = new Map<string, EnderecoClinicaPortal | null>();
  for (const nome of nomes) porNome.set(nome, null);

  if (precisaNome) {
    const porNomeRes = await selecionarClinicasPortal(admin, { ativas: true });
    if (porNomeRes.error) {
      console.error("[portal-agrovias] clinicas por nome", porNomeRes.error.message);
      erroConsulta = true;
    } else {
      const indice = porNomeRes.data.map((row) => ({
        fantasia: chaveClinicaPortal(row.nome_fantasia ? String(row.nome_fantasia) : ""),
        razao: chaveClinicaPortal(row.razao_social ? String(row.razao_social) : ""),
        endereco: mapearEnderecoClinicaPortal(row),
      }));
      for (const nome of nomes) {
        const alvo = chaveClinicaPortal(nome);
        if (!alvo) continue;
        const achada = indice.find((item) => item.fantasia === alvo || item.razao === alvo);
        porNome.set(nome, achada?.endereco ?? null);
      }
    }
  }

  return { porId, porNome, erroConsulta };
}

export async function detalheAgendamentoPortal(agendamentoId: string) {
  const acesso = await resolverAcessoExternoAgrovias();
  if (!acesso.ok) return acesso;
  const id = agendamentoId.trim();
  if (!id) return { ok: false as const, status: 400, error: "Agendamento não informado." };
  const admin = createAdminClient();
  const clienteId = acesso.acesso.clienteId;
  const { data, error } = await admin
    .from("agendamentos")
    .select(
      "id, colaborador, colaborador_cpf, aso, status, data_agendamento, horario, clinica_id, clinica_nome, agendamento_exames(id, tipo_exame)"
    )
    .eq("id", id)
    .eq("cliente_id", clienteId)
    .maybeSingle();
  if (error) {
    console.error("[portal-agrovias] detalhe agendamento", error.message);
    return { ok: false as const, status: 503, error: "Não foi possível abrir o agendamento." };
  }
  if (!data) return { ok: false as const, status: 404, error: "Agendamento não encontrado." };
  const row = data as Record<string, unknown>;
  if (isAgendamentoCancelado(row.status ? String(row.status) : null)) {
    return { ok: false as const, status: 404, error: "Agendamento não encontrado." };
  }
  const clinicaId = row.clinica_id ? String(row.clinica_id).trim() : "";
  const clinicaNome = row.clinica_nome ? String(row.clinica_nome).trim() : "";
  const enderecos = await carregarEnderecosClinicasPortal(admin, [
    {
      id: String(row.id),
      clinicaId: clinicaId || null,
      clinicaNome: clinicaNome || null,
    },
  ]);
  const enderecoFonte =
    (clinicaId ? enderecos.porId.get(clinicaId) : null) ??
    (clinicaNome ? enderecos.porNome.get(clinicaNome) : null) ??
    null;
  const examesBrutos = Array.isArray(row.agendamento_exames)
    ? (row.agendamento_exames as Record<string, unknown>[])
    : [];
  const exames = examesBrutos
    .map((exame) => ({
      id: String(exame.id ?? ""),
      nome: String(exame.tipo_exame ?? "").trim(),
    }))
    .filter((exame) => exame.id && exame.nome);
  const { data: catalogo } = await admin.from("exames").select("id, nome, preparo").eq("ativo", true).limit(500);
  const preparos = collectExamesComPreparo(
    exames.map((exame) => ({ exame_id: "", tipo_exame: exame.nome })),
    ((catalogo ?? []) as { id?: string; nome?: string; preparo?: string | null }[]).map((item) => ({
      id: String(item.id ?? ""),
      nome: String(item.nome ?? ""),
      preparo: item.preparo ?? null,
    })) as never
  );
  const endereco = formatarEnderecoAtendimentoPortal(enderecoFonte);
  const dataIso = String(row.data_agendamento ?? "").trim().slice(0, 10);
  const horarioBruto = row.horario ? String(row.horario).trim() : "";
  const horarioLabel = horarioBruto ? formatHorarioDisplay(horarioBruto).slice(0, 5) || horarioBruto : null;
  const colaboradores = await rosterDoCliente(clienteId);
  const cpfDigits = String(row.colaborador_cpf ?? "").replace(/\D/g, "");
  const nome = String(row.colaborador ?? "").trim();
  const colaboradorId =
    colaboradores.find((linha) => linha.cpfDigits === cpfDigits && cpfDigits.length === 11)?.id ??
    (nome
      ? colaboradores.filter((linha) => linha.nome.trim().toLocaleLowerCase("pt-BR") === nome.toLocaleLowerCase("pt-BR"))
          .length === 1
        ? colaboradores.find(
            (linha) => linha.nome.trim().toLocaleLowerCase("pt-BR") === nome.toLocaleLowerCase("pt-BR")
          )?.id ?? null
        : null
      : null);

  return {
    ok: true as const,
    detalhe: {
      id: String(row.id),
      colaborador: nome || "Colaborador",
      colaboradorId,
      dataIso: /^\d{4}-\d{2}-\d{2}$/.test(dataIso) ? dataIso : null,
      dataLabel: /^\d{4}-\d{2}-\d{2}$/.test(dataIso) ? labelDataPortal(dataIso) : null,
      horarioLabel,
      ordemChegada: isOrdemChegadaPortal(enderecoFonte),
      tipoExame: String(row.aso ?? "").trim() || "Exame",
      endereco: enderecos.erroConsulta && !endereco ? null : endereco,
      enderecoLinhas: linhasEnderecoAtendimentoPortal(enderecoFonte),
      mapaUrl: urlMapaEnderecoPortal(endereco),
      localErro: Boolean(enderecos.erroConsulta && !enderecoFonte),
      exames,
      preparos,
    },
  };
}

export async function obraPortalAgrovias(obraId: string) {
  const acesso = await resolverAcessoExternoAgrovias();
  if (!acesso.ok) return acesso;
  const id = obraId.trim();
  if (!id) return { ok: false as const, status: 400, error: "Obra não informada." };
  const admin = createAdminClient();
  const clienteId = acesso.acesso.clienteId;
  const hoje = todayIsoSaoPaulo();
  await fecharPeriodosSePreciso(admin, clienteId, hoje);
  const colaboradores = await rosterDoCliente(clienteId);
  const exigenciasPromise = carregarExigenciasRhCliente({
    admin,
    clienteId,
    colaboradorIds: colaboradores.map((linha) => linha.id),
    ator: ATOR_SEED_EXIGENCIAS_PORTAL,
  });
  const [obraRes, plataformasRes, alocacoesRes, liberacoesRes, requisitosRes, documentosRes, asosRes, rhRes, exigenciasRes] =
    await Promise.all([
      admin
        .from("gestao_plataforma_obras")
        .select("id, plataforma_id, nome, inicio_previsto")
        .eq("id", id)
        .eq("cliente_id", clienteId)
        .maybeSingle(),
      admin.from("gestao_plataformas").select("id, nome").eq("cliente_id", clienteId),
      admin
        .from("gestao_plataforma_alocacoes")
        .select("id, obra_id, colaborador_id, encerrada_em, inicio_atividades, fim_atividades")
        .eq("cliente_id", clienteId)
        .eq("obra_id", id),
      admin
        .from("gestao_plataforma_liberacoes")
        .select("id, obra_id, colaborador_id, liberado_em")
        .eq("cliente_id", clienteId)
        .eq("obra_id", id),
      admin
        .from("gestao_plataforma_requisitos")
        .select("id, obra_id, abrangencia, cargo, colaborador_id, tipo, titulo, recorrente, competencia, prazo, validade, postado_em, situacao, motivo_recusa, agendamento_id")
        .eq("cliente_id", clienteId)
        .eq("obra_id", id),
      admin
        .from("gestao_plataforma_documentos_sst")
        .select("id, tipo, arquivo_nome, publicado_em, vigente")
        .eq("cliente_id", clienteId)
        .eq("vigente", true),
      admin
        .from("gestao_plataforma_asos_publicados")
        .select("id, agendamento_id, arquivo_nome, publicado_em")
        .eq("cliente_id", clienteId),
      consultarDocumentosRhVisao(admin, clienteId),
      exigenciasPromise,
    ]);
  if (obraRes.error || !obraRes.data) {
    return { ok: false as const, status: 404, error: "Obra não encontrada." };
  }
  if (alocacoesRes.error || liberacoesRes.error || requisitosRes.error) {
    return { ok: false as const, status: 500, error: "Não foi possível carregar a obra." };
  }
  const obra = obraRes.data;
  const plataformaId = obra.plataforma_id ? String(obra.plataforma_id) : null;
  const plataforma = plataformaId
    ? (plataformasRes.data ?? []).find((item) => String(item.id) === plataformaId)
    : null;
  const agendamentosDaObra = new Set(
    (requisitosRes.data ?? [])
      .map((row) => (row.agendamento_id ? String(row.agendamento_id) : ""))
      .filter(Boolean)
  );
  const documentos = [
    ...((documentosRes.error ? [] : documentosRes.data) ?? []).map((row) => ({
      id: String(row.id),
      nome: String(row.arquivo_nome ?? "Documento"),
      publicadoEm: String(row.publicado_em ?? "").slice(0, 10),
      caminho: `/api/portal-agrovias/sst?id=${encodeURIComponent(String(row.id))}`,
    })),
    ...((asosRes.error ? [] : asosRes.data) ?? [])
      .filter((row) => agendamentosDaObra.has(String(row.agendamento_id)))
      .map((row) => ({
        id: String(row.id),
        nome: String(row.arquivo_nome ?? "ASO"),
        publicadoEm: String(row.publicado_em ?? "").slice(0, 10),
        caminho: `/api/portal-agrovias/aso?id=${encodeURIComponent(String(row.id))}`,
      })),
  ];
  const pessoas = new Map(colaboradores.map((linha) => [linha.id, linha]));
  const documentosRhFonte = rhRes.error
    ? null
    : mapearDocumentosRhFonte((rhRes.data ?? []) as unknown as Record<string, unknown>[]);
  const documental: LiberacaoDocumentalPortal = {
    estadoExigencias:
      documentosRhFonte !== null ? exigenciasRes.estado : ESTADO_EXIGENCIAS_INDISPONIVEL,
    documentosPorColaborador: indexarDocumentosRhPorColaborador(documentosRhFonte ?? []),
  };
  const detalhe = detalheObraPortal({
    documental,
    obra: {
      id: String(obra.id),
      plataformaId,
      nome: String(obra.nome ?? "Obra"),
      empresaResponsavel: "",
      inicioPrevisto: obra.inicio_previsto ? String(obra.inicio_previsto).slice(0, 10) : null,
      responsavelAcompanhamento: "",
    },
    plataformaNome: plataforma ? String(plataforma.nome) : null,
    alocacoes: (alocacoesRes.data ?? []).map((row) => ({
      id: String(row.id),
      obraId: String(row.obra_id),
      colaboradorId: String(row.colaborador_id),
      encerradaEm: row.encerrada_em ? String(row.encerrada_em) : null,
      inicioAtividades: row.inicio_atividades ? String(row.inicio_atividades).slice(0, 10) : null,
      fimAtividades: row.fim_atividades ? String(row.fim_atividades).slice(0, 10) : null,
    })),
    liberacoes: (liberacoesRes.data ?? []).map((row) => ({
      id: String(row.id),
      obraId: String(row.obra_id),
      colaboradorId: String(row.colaborador_id),
      liberadoEm: String(row.liberado_em ?? "").slice(0, 10),
      responsavel: "",
    })),
    requisitos: (requisitosRes.data ?? []).flatMap((row) => {
      const tipo = String(row.tipo ?? "");
      const situacao = String(row.situacao ?? "");
      const abrangencia = String(row.abrangencia ?? "");
      if (tipo !== "curso" && tipo !== "exame" && tipo !== "documento_sst") return [];
      if (!["pendente", "pronto_para_postar", "enviado", "aprovado", "recusado"].includes(situacao)) return [];
      if (!["equipe", "funcao", "colaborador", "empresa"].includes(abrangencia)) return [];
      return [{
        id: String(row.id),
        obraId: String(row.obra_id),
        abrangencia: abrangencia as RequisitoRegistro["abrangencia"],
        cargo: row.cargo ? String(row.cargo) : null,
        colaboradorId: row.colaborador_id ? String(row.colaborador_id) : null,
        tipo: tipo as RequisitoRegistro["tipo"],
        titulo: String(row.titulo ?? "Requisito"),
        recorrente: false,
        competencia: row.competencia ? String(row.competencia) : null,
        responsavel: null,
        prazo: row.prazo ? String(row.prazo).slice(0, 10) : null,
        validade: row.validade ? String(row.validade).slice(0, 10) : null,
        postadoEm: row.postado_em ? String(row.postado_em).slice(0, 10) : null,
        situacao: situacao as RequisitoRegistro["situacao"],
        motivoRecusa: row.motivo_recusa ? String(row.motivo_recusa) : null,
        agendamentoId: row.agendamento_id ? String(row.agendamento_id) : null,
        certificadoId: null,
      }];
    }),
    colaboradores: colaboradores.map((linha) => ({
      id: linha.id,
      nome: linha.nome,
      cargo: linha.cargo,
    })),
    hoje,
    documentos: documentosRes.error || asosRes.error ? [] : documentos,
  });
  return {
    ok: true as const,
    documentosDisponiveis: !documentosRes.error && !asosRes.error,
    obra: {
      ...detalhe,
      equipe: detalhe.equipe.map((periodo) => ({
        ...periodo,
        podeAbrir: pessoas.has(periodo.colaboradorId),
      })),
      historico: detalhe.historico.map((periodo) => ({
        ...periodo,
        podeAbrir: pessoas.has(periodo.colaboradorId),
      })),
    },
  };
}

const COLUNAS_DOCUMENTO_RH =
  "id, identificacao, categoria, incluido_em, arquivo_nome, arquivo_path, situacao, observacao, enviado_em, enviado_por, origem, vigente, substituido_em, removido_em, removido_por, agendamento_id";
const COLUNAS_DOCUMENTO_RH_COM_REMOCAO =
  "id, identificacao, categoria, incluido_em, arquivo_nome, arquivo_path, situacao, observacao, enviado_em, enviado_por, origem, vigente, substituido_em, removido_em, removido_por";
const COLUNAS_DOCUMENTO_RH_BASE =
  "id, identificacao, categoria, incluido_em, arquivo_nome, arquivo_path, situacao, observacao, enviado_em, enviado_por, origem, vigente";
const COLUNAS_DOCUMENTO_RH_VISAO =
  "id, colaborador_id, identificacao, categoria, arquivo_path, situacao, vigente, substituido_em, removido_em";
const COLUNAS_DOCUMENTO_RH_VISAO_BASE =
  "id, colaborador_id, identificacao, arquivo_path, situacao";

async function consultarDocumentosRhVisao(
  admin: ReturnType<typeof createAdminClient>,
  clienteId: string
) {
  const completo = await admin
    .from("gestao_plataforma_documentos_rh")
    .select(COLUNAS_DOCUMENTO_RH_VISAO)
    .eq("cliente_id", clienteId);
  if (
    completo.error &&
    (completo.error.code === "42703" || /categoria|vigente|removido_|substituido_em|schema cache/i.test(completo.error.message ?? ""))
  ) {
    return admin
      .from("gestao_plataforma_documentos_rh")
      .select(COLUNAS_DOCUMENTO_RH_VISAO_BASE)
      .eq("cliente_id", clienteId);
  }
  return completo;
}

async function consultarDocumentosRhPortal(
  admin: ReturnType<typeof createAdminClient>,
  clienteId: string,
  colaboradorId: string
) {
  const consultar = (colunas: string) =>
    admin
      .from("gestao_plataforma_documentos_rh")
      .select(colunas)
      .eq("cliente_id", clienteId)
      .eq("colaborador_id", colaboradorId)
      .order("incluido_em", { ascending: false });
  const completo = await consultar(COLUNAS_DOCUMENTO_RH);
  if (
    completo.error &&
    (completo.error.code === "42703" || /agendamento_id|schema cache/i.test(completo.error.message ?? ""))
  ) {
    const comRemocao = await consultar(COLUNAS_DOCUMENTO_RH_COM_REMOCAO);
    if (
      comRemocao.error &&
      (comRemocao.error.code === "42703" || /removido_|substituido_em|schema cache/i.test(comRemocao.error.message ?? ""))
    ) {
      return consultar(COLUNAS_DOCUMENTO_RH_BASE);
    }
    return comRemocao;
  }
  return completo;
}

function mapDocumentosRhFicha(
  rows: Record<string, unknown>[],
  colaboradorId: string
) {
  return rows.map((row) => {
    const situacao = String(row.situacao || "recebido") as SituacaoDocumentoRh;
    const origem = row.origem === "navarro" || row.origem === "agrovias" ? row.origem : null;
    const remocao = lerRemocaoDocumentoRh(row);
    return {
      id: String(row.id),
      colaboradorId,
      identificacao: String(row.identificacao ?? ""),
      categoria: row.categoria ? String(row.categoria) : null,
      incluidoEm: String(row.incluido_em ?? ""),
      arquivoNome: row.arquivo_nome ? String(row.arquivo_nome) : "",
      temArquivo: Boolean(row.arquivo_path),
      situacao,
      observacao: row.observacao ? String(row.observacao) : null,
      enviadoEm: row.enviado_em ? String(row.enviado_em) : null,
      enviadoPor: row.enviado_por ? String(row.enviado_por) : null,
      origem,
      vigente: row.vigente !== false,
      agendamentoId: row.agendamento_id ? String(row.agendamento_id) : null,
      substituidoEm: row.substituido_em ? String(row.substituido_em) : null,
      removidoEm: remocao.removidoEm,
      removidoPor: remocao.removidoPor,
    };
  });
}

export async function fichaPortalAgrovias(
  colaboradorId: string,
  aba: AbaFichaPortalApi = "obras"
) {
  const acesso = await resolverAcessoExternoAgrovias();
  if (!acesso.ok) return acesso;
  const encontrado = await colaboradorDoEscopo(acesso.acesso.clienteId, colaboradorId);
  if (!encontrado) return { ok: false as const, status: 404, error: "Colaborador não encontrado." };

  const admin = createAdminClient();
  const clienteId = acesso.acesso.clienteId;
  const hoje = todayIsoSaoPaulo();
  await fecharPeriodosSePreciso(admin, clienteId, hoje);

  const precisaObras = aba === "obras";
  const precisaAgendamentos =
    aba === "agendamentos" || aba === "asos" || aba === "esocial" || aba === "rh";
  const precisaCursos = aba === "cursos";
  const precisaRh = aba === "rh" || aba === "asos";

  const precisaExigencias = precisaObras || aba === "rh";
  const cpfDigits =
    encontrado.cpfDigits && encontrado.cpfDigits.length === 11 ? encontrado.cpfDigits : "";

  const nascimentoPromise = (async () => {
    try {
      const { lerNascimentoDoCadastro } = await import("@/services/agendamento-nascimento.server");
      return await lerNascimentoDoCadastro({
        clienteId,
        cpf: encontrado.cpfDigits,
        colaboradorId: encontrado.id,
      });
    } catch (nascimentoErr) {
      console.error("[portal-agrovias] nascimento", nascimentoErr);
      return null;
    }
  })();

  const agendamentosPromise = precisaAgendamentos
    ? (() => {
        let consulta = admin
          .from("agendamentos")
          .select(
            "id, colaborador, colaborador_cpf, aso, status, data_agendamento, horario, clinica_id, clinica_nome, envio_esocial, data_envio_esocial, esocial_recibo, esocial_envio_cancelado, agendamento_exames(id, tipo_exame)"
          )
          .eq("cliente_id", clienteId)
          .order("data_agendamento", { ascending: false });
        // Índice em colaborador_cpf_digits — evita varrer todos os agendamentos do cliente.
        if (cpfDigits) {
          consulta = consulta.eq("colaborador_cpf_digits", cpfDigits).limit(80);
        } else {
          consulta = consulta.limit(200);
        }
        return consulta;
      })()
    : Promise.resolve({ data: [], error: null });

  const [
    dataCadastro,
    obrasRes,
    plataformasRes,
    alocacoesRes,
    agendamentosRes,
    cursosRes,
    certificadosRes,
    treinamentosRes,
    documentosRes,
    exigenciasRes,
  ] = await Promise.all([
    nascimentoPromise,
    precisaObras
      ? admin.from("gestao_plataforma_obras").select("id, plataforma_id, nome").eq("cliente_id", clienteId)
      : Promise.resolve({ data: [], error: null }),
    precisaObras
      ? admin.from("gestao_plataformas").select("id, nome").eq("cliente_id", clienteId)
      : Promise.resolve({ data: [], error: null }),
    precisaObras
      ? admin
          .from("gestao_plataforma_alocacoes")
          .select("id, obra_id, colaborador_id, encerrada_em, inicio_atividades, fim_atividades")
          .eq("cliente_id", clienteId)
          .eq("colaborador_id", encontrado.id)
      : Promise.resolve({ data: [], error: null }),
    agendamentosPromise,
    precisaCursos
      ? admin.from("gestao_plataforma_cursos").select("id, nome").eq("cliente_id", clienteId)
      : Promise.resolve({ data: [], error: null }),
    precisaCursos
      ? admin
          .from("gestao_plataforma_certificados")
          .select("id, curso_id, realizado_em, validade")
          .eq("cliente_id", clienteId)
          .eq("colaborador_id", encontrado.id)
      : Promise.resolve({ data: [], error: null }),
    precisaCursos
      ? admin
          .from("gestao_plataforma_treinamentos")
          .select(
            "id, codigo_nr, nome_treinamento, data_inicio, data_conclusao, carga_horaria_minutos, situacao, proximo_treinamento_em, emitido_em, vencimento_em, arquivo_gerado_path, arquivo_assinado_path, arquivo_externo_path, vigente"
          )
          .eq("cliente_id", clienteId)
          .eq("colaborador_id", encontrado.id)
          .eq("vigente", true)
      : Promise.resolve({ data: [], error: null }),
    consultarDocumentosRhPortal(admin, clienteId, encontrado.id),
    precisaExigencias
      ? carregarExigenciasRhColaborador({
          admin,
          clienteId,
          colaboradorId: encontrado.id,
          ator: ATOR_SEED_EXIGENCIAS_PORTAL,
        })
      : Promise.resolve({ estado: ESTADO_EXIGENCIAS_INDISPONIVEL, linhas: null }),
  ]);

  const colaborador = {
    ...encontrado,
    dataNascimento: dataCadastro ?? encontrado.dataNascimento ?? null,
  };
  const estadoExigenciasFicha = exigenciasRes.estado;
  const exigenciasAtivasFicha = exigenciasAtivasDoColaborador(estadoExigenciasFicha, colaborador.id);

  let fotoUrl: string | null = null;
  if (!documentosRes.error && Array.isArray(documentosRes.data) && documentosRes.data.length > 0) {
    const { encontrarFoto3x4Vigente } = await import("@/lib/documentos-rh");
    const linhasFoto = (documentosRes.data as unknown as Record<string, unknown>[]).map((row) => ({
      id: String(row.id ?? ""),
      colaboradorId: String(row.colaborador_id ?? colaborador.id),
      categoria: row.categoria ? String(row.categoria) : null,
      identificacao: row.identificacao ? String(row.identificacao) : null,
      vigente: row.vigente !== false && String(row.situacao ?? "") !== "removido",
      arquivoPath: row.arquivo_path ? String(row.arquivo_path) : null,
      arquivoNome: row.arquivo_nome ? String(row.arquivo_nome) : null,
      arquivoTipo: row.arquivo_tipo ? String(row.arquivo_tipo) : null,
      enviadoEm: row.enviado_em ? String(row.enviado_em) : null,
      incluidoEm: row.incluido_em ? String(row.incluido_em) : null,
    }));
    const fotoDoc = encontrarFoto3x4Vigente(linhasFoto, colaborador.id);
    if (fotoDoc?.arquivoPath && fotoDoc.arquivoPath.startsWith(`${clienteId}/`)) {
      const { data: assinado } = await admin.storage
        .from(BUCKET)
        .createSignedUrl(fotoDoc.arquivoPath, 300);
      if (assinado?.signedUrl) {
        fotoUrl = assinado.signedUrl;
      }
    }
  }

  const identidade = {
    id: colaborador.id,
    nome: colaborador.nome,
    cargo: colaborador.cargo,
    cpf: colaborador.cpfDigits || null,
    cpfDigits: colaborador.cpfDigits || null,
    dataNascimento: colaborador.dataNascimento ?? null,
    fotoUrl,
  };

  const base = {
    ok: true as const,
    aba,
    clienteId,
    userId: acesso.acesso.userId,
    ficha: {
      colaborador: identidade,
    } as {
      colaborador: typeof identidade;
      obras?: {
        id: string;
        nome: string;
        plataforma: string;
        liberado: boolean | null;
        inicio: string | null;
        fim: string | null;
        situacao: string;
        atual: boolean;
      }[];
      proximos?: ReturnType<typeof agendamentosVisiveisExternos>["proximos"];
      realizados?: ReturnType<typeof agendamentosVisiveisExternos>["realizados"];
      atendimentos?: { proximos: never[]; historico: never[] };
      exames?: never[];
      asos?: never[];
      asosAssinados?: ReturnType<typeof montarLinhasAsoAssinadoFicha>;
      esocial?: never[];
      cursos?: { id: string; nome: string; realizadoEm: string; validade: string | null }[];
      documentos?: ReturnType<typeof mapDocumentosRhFicha>;
      /** Documentos de RH exigidos deste colaborador. null = configuração indisponível. */
      exigenciasRh?: { chave: string; nome: string }[] | null;
      agendamentosAso?: {
        id: string;
        tipoExame: string;
        dataIso: string | null;
        situacao: string;
      }[];
    },
  };

  if (precisaObras) {
    const alocacoes: AlocacaoRegistro[] = (alocacoesRes.data ?? []).map((row) => ({
      id: String(row.id),
      obraId: String(row.obra_id),
      colaboradorId: String(row.colaborador_id),
      encerradaEm: row.encerrada_em ? String(row.encerrada_em) : null,
      inicioAtividades: row.inicio_atividades ? String(row.inicio_atividades).slice(0, 10) : null,
      fimAtividades: row.fim_atividades ? String(row.fim_atividades).slice(0, 10) : null,
    }));
    // Liberado = todas as exigências ativas do colaborador atendidas (regra documental).
    const documentosLiberacao = documentosRes.error
      ? null
      : mapDocumentosRhFicha(
          (documentosRes.data ?? []) as unknown as Record<string, unknown>[],
          colaborador.id
        );
    const documentacaoCompleta =
      documentosLiberacao !== null &&
      colaboradorDocumentacaoLiberada({
        exigencias: exigenciasAtivasFicha,
        documentos: documentosLiberacao,
      }) === true;
    const obras = (obrasRes.data ?? []).map((row) => ({
      id: String(row.id),
      nome: String(row.nome ?? "Obra"),
      plataformaId: row.plataforma_id ? String(row.plataforma_id) : null,
    }));
    const plataformas = new Map((plataformasRes.data ?? []).map((row) => [String(row.id), String(row.nome)]));
    base.ficha.obras = alocacoes.map((alocacao) => {
      const obra = obras.find((item) => item.id === alocacao.obraId);
      const situacao = situacaoPeriodoAlocacao(alocacao, hoje);
      return {
        id: alocacao.id,
        nome: obra?.nome ?? "Obra",
        plataforma: obra?.plataformaId
          ? plataformas.get(obra.plataformaId) ?? "Plataforma"
          : "Sem plataforma",
        liberado: situacao === "encerrada" ? null : documentacaoCompleta,
        inicio: alocacao.inicioAtividades,
        fim: alocacao.fimAtividades,
        situacao: rotuloSituacaoPeriodo(situacao),
        atual: situacao !== "encerrada",
      };
    });
  }

  const historicoAso = precisaAgendamentos
    ? montarHistoricoExamesColaborador({
        agendamentos: (agendamentosRes.data ?? []) as Parameters<
          typeof montarHistoricoExamesColaborador
        >[0]["agendamentos"],
        cpf: colaborador.cpfDigits,
        agendamentoId: colaborador.historicoAgendamentoId,
      })
    : [];

  if (precisaAgendamentos) {
    const exames = agendamentosVisiveisExternos({
      agendamentos: agendamentosRes.data ?? [],
      cpf: colaborador.cpfDigits,
      agendamentoId: colaborador.historicoAgendamentoId,
      hoje,
    });
    if (aba === "agendamentos") {
      base.ficha.proximos = exames.proximos;
      base.ficha.realizados = exames.realizados;
    }
    if (aba === "rh") {
      base.ficha.agendamentosAso = historicoAso.map((item) => ({
        id: item.id,
        tipoExame: item.tipoExame,
        dataIso: item.dataIso,
        situacao: item.situacao,
      }));
    }
    if (aba === "agendamentos" || aba === "asos" || aba === "esocial") {
      const abasComplemento =
        aba === "agendamentos"
          ? (["agendamentos"] as const)
          : aba === "asos"
            ? (["asos"] as const)
            : (["esocial"] as const);
      const complementos = await complementosFichaPortal({
        clienteId,
        clienteNome: acesso.acesso.clienteNome,
        cpf: colaborador.cpfDigits,
        nome: colaborador.nome,
        hoje,
        agendamentoId: colaborador.historicoAgendamentoId,
        agendamentosVisiveis: [...exames.proximos, ...exames.realizados],
        agendamentosDetalhe: (agendamentosRes.data ?? []) as {
          id?: string | null;
          colaborador?: string | null;
          colaborador_cpf?: string | null;
          aso?: string | null;
          status?: string | null;
          data_agendamento?: string | null;
          horario?: string | null;
          clinica_nome?: string | null;
          envio_esocial?: boolean | string | null;
          data_envio_esocial?: string | null;
          esocial_recibo?: string | null;
          esocial_envio_cancelado?: boolean | null;
          agendamento_exames?: { id?: string | null; tipo_exame?: string | null }[] | null;
        }[],
        abas: [...abasComplemento],
      });
      if (aba === "agendamentos") {
        base.ficha.atendimentos = complementos.atendimentos as NonNullable<typeof base.ficha.atendimentos>;
        base.ficha.exames = complementos.exames as NonNullable<typeof base.ficha.exames>;
      }
      if (aba === "asos") base.ficha.asos = complementos.asos as NonNullable<typeof base.ficha.asos>;
      if (aba === "esocial") base.ficha.esocial = complementos.esocial as NonNullable<typeof base.ficha.esocial>;
    }
  }

  if (precisaCursos) {
    const {
      rotuloCargaHorariaMinutos,
      SITUACAO_TREINAMENTO_NR_LABEL,
    } = await import("@/lib/gestao-plataforma-treinamentos");
    const treinamentosPublicados = (
      treinamentosRes.error ? [] : ((treinamentosRes.data ?? []) as Record<string, unknown>[])
    )
      .filter((row) => {
        const situacao = String(row.situacao ?? "");
        return (
          situacao === "aguardando_assinaturas" ||
          situacao === "assinado" ||
          situacao === "anexo_externo"
        );
      })
      .map((row) => {
        const situacao = String(row.situacao ?? "") as keyof typeof SITUACAO_TREINAMENTO_NR_LABEL;
        const codigo = row.codigo_nr ? String(row.codigo_nr) : "";
        const nome = String(row.nome_treinamento ?? "Treinamento");
        return {
          id: String(row.id),
          nome: codigo ? `${codigo} — ${nome}` : nome,
          realizadoEm: String(row.data_conclusao || row.data_inicio || "").slice(0, 10),
          validade: row.vencimento_em ? String(row.vencimento_em).slice(0, 10) : null,
          emitidoEm: row.emitido_em ? String(row.emitido_em).slice(0, 10) : null,
          proximoTreinamentoEm: row.proximo_treinamento_em
            ? String(row.proximo_treinamento_em).slice(0, 10)
            : null,
          situacaoLabel: SITUACAO_TREINAMENTO_NR_LABEL[situacao] || situacao,
          cargaHorariaLabel: rotuloCargaHorariaMinutos(
            row.carga_horaria_minutos == null ? null : Number(row.carga_horaria_minutos)
          ),
          temArquivo: Boolean(
            row.arquivo_assinado_path || row.arquivo_gerado_path || row.arquivo_externo_path
          ),
        };
      });
    base.ficha.cursos = cursosVisiveisExternos({
      cursos: (cursosRes.data ?? []).map((row) => ({ id: String(row.id), nome: String(row.nome) })),
      certificados: (certificadosRes.data ?? []).map((row) => ({
        id: String(row.id),
        cursoId: String(row.curso_id),
        realizadoEm: String(row.realizado_em ?? "").slice(0, 10),
        validade: row.validade ? String(row.validade).slice(0, 10) : null,
      })),
      treinamentos: treinamentosPublicados,
    });
  }

  if (precisaRh) {
    if (documentosRes.error) {
      return { ok: false as const, status: 503, error: "Não foi possível carregar os documentos de RH." };
    }
    const documentos = mapDocumentosRhFicha(
      (documentosRes.data ?? []) as unknown as Record<string, unknown>[],
      colaborador.id
    );
    if (aba === "rh") {
      base.ficha.documentos = documentos;
      base.ficha.exigenciasRh = exigenciasAtivasFicha
        ? exigenciasAtivasFicha.map((item) => ({ chave: item.chave, nome: item.nome }))
        : null;
    }
    if (aba === "asos") {
      base.ficha.asosAssinados = montarLinhasAsoAssinadoFicha({
        agendamentos: historicoAso,
        documentos: documentos.map((doc) => ({
          id: doc.id,
          agendamentoId: doc.agendamentoId,
          arquivoNome: doc.arquivoNome,
          vigente: doc.vigente,
          temArquivo: doc.temArquivo,
          removidoEm: doc.removidoEm,
          substituidoEm: doc.substituidoEm,
          enviadoEm: doc.enviadoEm,
          enviadoPor: doc.enviadoPor,
          origem: doc.origem === "navarro" || doc.origem === "agrovias" ? doc.origem : null,
        })),
      });
    }
  }

  return base;
}

export async function enviarDocumentoPortalAgrovias(params: {
  colaboradorId?: string | null;
  documentoId?: string | null;
  categoria?: string | null;
  identificacao?: string | null;
  substituirId?: string | null;
  agendamentoId?: string | null;
  semAgendamento?: boolean;
  arquivo: { nome: string; tipo: string; bytes: Uint8Array };
}) {
  const acesso = await resolverAcessoExternoAgrovias();
  if (!acesso.ok) return acesso;
  const categoriaBruta = String(params.categoria ?? "").trim();
  const categoria = categoriaBruta && categoriaDocumentoRhValida(categoriaBruta) ? categoriaBruta : null;
  if (categoriaBruta && !categoria) {
    return { ok: false as const, status: 400, error: "Categoria de documento inválida." };
  }
  const admin = createAdminClient();
  let colaboradorId = String(params.colaboradorId ?? "").trim();
  const documentoId = String(params.documentoId ?? "").trim();
  if (!colaboradorId && documentoId) {
    const { data } = await admin
      .from("gestao_plataforma_documentos_rh")
      .select("colaborador_id")
      .eq("id", documentoId)
      .eq("cliente_id", acesso.acesso.clienteId)
      .maybeSingle();
    colaboradorId = data?.colaborador_id ? String(data.colaborador_id) : "";
  }
  const colaborador = await colaboradorDoEscopo(acesso.acesso.clienteId, colaboradorId);
  if (!colaborador) return { ok: false as const, status: 404, error: "Colaborador não encontrado." };
  return registrarDocumentoRhArquivo({
    admin,
    clienteId: acesso.acesso.clienteId,
    colaboradorId,
    categoria,
    identificacao: params.identificacao ?? null,
    documentoId: documentoId || null,
    substituirId: String(params.substituirId ?? "").trim() || null,
    agendamentoId: params.semAgendamento ? null : String(params.agendamentoId ?? "").trim() || null,
    semAgendamento: Boolean(params.semAgendamento),
    origem: "agrovias",
    responsavel: acesso.acesso.nome,
    arquivo: params.arquivo,
  });
}

export async function removerDocumentoPortalAgrovias(documentoId: string) {
  const acesso = await resolverAcessoExternoAgrovias();
  if (!acesso.ok) return acesso;
  const admin = createAdminClient();
  const { data } = await admin
    .from("gestao_plataforma_documentos_rh")
    .select("colaborador_id")
    .eq("id", documentoId)
    .eq("cliente_id", acesso.acesso.clienteId)
    .maybeSingle();
  if (!data?.colaborador_id) return { ok: false as const, status: 404, error: "Documento não encontrado." };
  const colaborador = await colaboradorDoEscopo(acesso.acesso.clienteId, String(data.colaborador_id));
  if (!colaborador) return { ok: false as const, status: 404, error: "Colaborador não encontrado." };
  return marcarDocumentoRhRemovido({
    admin,
    clienteId: acesso.acesso.clienteId,
    colaboradorId: colaborador.id,
    documentoId,
    responsavel: acesso.acesso.nome,
  });
}

export async function urlDocumentoPortalAgrovias(documentoId: string, baixar = false) {
  const acesso = await resolverAcessoExternoAgrovias();
  if (!acesso.ok) return acesso;
  const admin = createAdminClient();

  if (documentoId.startsWith("treinamento:")) {
    const id = documentoId.slice("treinamento:".length);
    const { data } = await admin
      .from("gestao_plataforma_treinamentos")
      .select(
        "codigo_nr, data_inicio, data_conclusao, snapshot, arquivo_assinado_path, arquivo_assinado_nome, arquivo_gerado_path, arquivo_gerado_nome, arquivo_externo_path, arquivo_externo_nome, colaborador_id, situacao, vigente"
      )
      .eq("id", id)
      .eq("cliente_id", acesso.acesso.clienteId)
      .maybeSingle();
    if (!data || data.vigente === false) {
      return { ok: false as const, status: 404, error: "Certificado não encontrado." };
    }
    const situacao = String(data.situacao ?? "");
    if (
      situacao !== "aguardando_assinaturas" &&
      situacao !== "assinado" &&
      situacao !== "anexo_externo"
    ) {
      return { ok: false as const, status: 403, error: "Certificado ainda não publicado." };
    }
    const colaborador = await colaboradorDoEscopo(
      acesso.acesso.clienteId,
      String(data.colaborador_id)
    );
    if (!colaborador) {
      return { ok: false as const, status: 404, error: "Colaborador não encontrado." };
    }
    const ehAssinado = Boolean(data.arquivo_assinado_path);
    const path = String(
      data.arquivo_assinado_path || data.arquivo_gerado_path || data.arquivo_externo_path || ""
    );
    const snap =
      data.snapshot && typeof data.snapshot === "object" && !Array.isArray(data.snapshot)
        ? (data.snapshot as Record<string, unknown>)
        : null;
    const { nomeArquivoCertificadoNr } = await import("@/lib/certificado-nome-arquivo");
    const nome = nomeArquivoCertificadoNr({
      codigoNr: String(snap?.codigoNr ?? data.codigo_nr ?? ""),
      colaboradorNome: String(snap?.colaboradorNome ?? colaborador.nome ?? ""),
      dataTreinamento: String(
        snap?.dataRealizacao ??
          snap?.dataInicio ??
          data.data_inicio ??
          data.data_conclusao ??
          ""
      ),
      assinado: ehAssinado,
    });
    if (!path || !path.startsWith(`${acesso.acesso.clienteId}/`)) {
      return { ok: false as const, status: 404, error: "Arquivo não encontrado." };
    }
    const { data: assinado, error } = await admin.storage
      .from(BUCKET)
      .createSignedUrl(path, 120, baixar ? { download: nome } : undefined);
    if (error || !assinado?.signedUrl) {
      return { ok: false as const, status: 404, error: "Arquivo não encontrado." };
    }
    return { ok: true as const, url: assinado.signedUrl };
  }

  const { data } = await admin
    .from("gestao_plataforma_documentos_rh")
    .select("arquivo_path, arquivo_nome, colaborador_id, cliente_id")
    .eq("id", documentoId)
    .eq("cliente_id", acesso.acesso.clienteId)
    .maybeSingle();
  if (!data?.arquivo_path) return { ok: false as const, status: 404, error: "Arquivo não encontrado." };
  const colaborador = await colaboradorDoEscopo(acesso.acesso.clienteId, String(data.colaborador_id));
  if (!colaborador) return { ok: false as const, status: 404, error: "Colaborador não encontrado." };
  const path = String(data.arquivo_path);
  if (!arquivoRhLiberado({ path, clienteId: acesso.acesso.clienteId })) {
    return { ok: false as const, status: 403, error: "Arquivo fora do envio de RH." };
  }
  const nome = String(data.arquivo_nome ?? "").trim() || "documento";
  const { data: assinado, error } = await admin.storage
    .from(BUCKET)
    .createSignedUrl(path, 120, baixar ? { download: nome } : undefined);
  if (error || !assinado?.signedUrl) {
    return { ok: false as const, status: 404, error: "Arquivo não encontrado." };
  }
  return { ok: true as const, url: assinado.signedUrl };
}

export async function listarDocumentosPendentesPortal(params?: {
  busca?: string;
  categorias?: string[];
  obraIds?: string[];
  plataformaIds?: string[];
  incluirDemitidos?: boolean;
  pagina?: number;
  porPagina?: number;
}) {
  const acesso = await resolverAcessoExternoAgrovias();
  if (!acesso.ok) return acesso;
  const admin = createAdminClient();
  const clienteId = acesso.acesso.clienteId;
  const hoje = todayIsoSaoPaulo();
  const colaboradores = await rosterDoCliente(clienteId);
  const [rhRes, exigenciasRes, alocacoesRes, obrasRes, plataformasRes] = await Promise.all([
    consultarDocumentosRhVisao(admin, clienteId),
    carregarExigenciasRhCliente({
      admin,
      clienteId,
      colaboradorIds: colaboradores.map((linha) => linha.id),
      ator: ATOR_SEED_EXIGENCIAS_PORTAL,
    }),
    admin
      .from("gestao_plataforma_alocacoes")
      .select("id, obra_id, colaborador_id, encerrada_em, inicio_atividades, fim_atividades")
      .eq("cliente_id", clienteId),
    admin
      .from("gestao_plataforma_obras")
      .select("id, plataforma_id, nome, empresa_responsavel, inicio_previsto, responsavel_acompanhamento")
      .eq("cliente_id", clienteId),
    admin.from("gestao_plataformas").select("id, nome, link_acesso, arquivada_em").eq("cliente_id", clienteId),
  ]);
  if (
    rhRes.error ||
    exigenciasRes.estado.status !== "ok" ||
    alocacoesRes.error ||
    obrasRes.error ||
    plataformasRes.error
  ) {
    return { ok: false as const, status: 503, error: "Não foi possível carregar os documentos pendentes." };
  }

  const documentosRh = mapearDocumentosRhFonte((rhRes.data ?? []) as unknown as Record<string, unknown>[]);
  const alocacoes: AlocacaoRegistro[] = ((alocacoesRes.data ?? []) as Record<string, unknown>[]).map((row) => ({
    id: String(row.id),
    obraId: String(row.obra_id),
    colaboradorId: String(row.colaborador_id),
    encerradaEm: row.encerrada_em ? String(row.encerrada_em) : null,
    inicioAtividades: row.inicio_atividades ? String(row.inicio_atividades).slice(0, 10) : null,
    fimAtividades: row.fim_atividades ? String(row.fim_atividades).slice(0, 10) : null,
  }));
  const obras: ObraRegistro[] = ((obrasRes.data ?? []) as Record<string, unknown>[]).map((row) => ({
    id: String(row.id),
    plataformaId: row.plataforma_id ? String(row.plataforma_id) : null,
    nome: String(row.nome ?? "Obra"),
    empresaResponsavel: String(row.empresa_responsavel ?? ""),
    inicioPrevisto: row.inicio_previsto ? String(row.inicio_previsto).slice(0, 10) : null,
    responsavelAcompanhamento: String(row.responsavel_acompanhamento ?? ""),
  }));
  const plataformas: PlataformaRegistro[] = ((plataformasRes.data ?? []) as Record<string, unknown>[]).map(
    (row) => ({
      id: String(row.id),
      nome: String(row.nome ?? "Plataforma"),
      linkAcesso: String(row.link_acesso ?? ""),
      arquivadaEm: row.arquivada_em ? String(row.arquivada_em) : null,
    })
  );
  const pessoas = colaboradores.flatMap((linha) => {
    if (linha.situacao !== "ativo" && linha.situacao !== "demitido") return [];
    return [
      {
        id: linha.id,
        nome: linha.nome,
        cargo: linha.cargo,
        situacao: linha.situacao as "ativo" | "demitido",
        cpfDigits: linha.cpfDigits,
        cpfMascarado: linha.cpfMascarado,
      },
    ];
  });
  const categorias = montarPendenciasCategoriasRh({
    colaboradores: pessoas,
    documentosRh,
    estadoExigencias: exigenciasRes.estado,
    incluirDemitidos: true,
  });
  const itens = categorias;
  const grupos = agruparPendenciasDocumentais({
    itens,
    colaboradores: pessoas,
    alocacoes,
    obras,
    plataformas,
    hoje,
  });
  const filtrados = filtrarGruposPendencias({
    grupos,
    busca: String(params?.busca ?? ""),
    categorias: params?.categorias ?? [],
    obraIds: params?.obraIds ?? [],
    plataformaIds: params?.plataformaIds ?? [],
    incluirDemitidos: Boolean(params?.incluirDemitidos),
  });
  const porPagina = Math.min(50, Math.max(10, Number(params?.porPagina) || 20));
  const pagina = Math.max(1, Number(params?.pagina) || 1);
  const inicio = (pagina - 1) * porPagina;
  const fatia = filtrados.slice(inicio, inicio + porPagina);
  const totais = totaisPendenciasDocumentais(filtrados);
  const totaisGerais = totaisPendenciasDocumentais(
    filtrarGruposPendencias({
      grupos,
      busca: "",
      categorias: [],
      obraIds: [],
      plataformaIds: [],
      incluirDemitidos: false,
    })
  );
  return {
    ok: true as const,
    hoje,
    totais,
    totaisGerais,
    pagina,
    porPagina,
    totalGrupos: filtrados.length,
    temMais: inicio + porPagina < filtrados.length,
    grupos: fatia,
    filtros: {
      obras: obras
        .map((obra) => ({
          id: obra.id,
          nome: obra.nome,
          plataformaId: obra.plataformaId,
        }))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
      plataformas: plataformas
        .map((plataforma) => ({ id: plataforma.id, nome: plataforma.nome }))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    },
  };
}

export async function marcarCategoriaRhNaoAplicavelPortal(params: {
  colaboradorId: string;
  categoria: string;
}) {
  const acesso = await resolverAcessoExternoAgrovias();
  if (!acesso.ok) return acesso;
  if (params.categoria !== "cnh") {
    return { ok: false as const, status: 400, error: "Somente a CNH pode ser marcada como não se aplica." };
  }
  const colaborador = await colaboradorDoEscopo(acesso.acesso.clienteId, params.colaboradorId);
  if (!colaborador) return { ok: false as const, status: 404, error: "Colaborador não encontrado." };
  const admin = createAdminClient();
  const { data: existentes } = await admin
    .from("gestao_plataforma_documentos_rh")
    .select("id, categoria, identificacao, arquivo_path, vigente, situacao")
    .eq("cliente_id", acesso.acesso.clienteId)
    .eq("colaborador_id", colaborador.id);
  const ja = (existentes ?? []).some(
    (row) =>
      String(row.categoria ?? "") === "cnh" &&
      String(row.situacao ?? "") === "nao_aplicavel" &&
      row.vigente !== false
  );
  if (ja) return { ok: true as const };
  const { randomUUID } = await import("node:crypto");
  const id = randomUUID();
  const { error } = await admin.from("gestao_plataforma_documentos_rh").insert({
    id,
    cliente_id: acesso.acesso.clienteId,
    colaborador_id: colaborador.id,
    identificacao: nomeCategoriaDocumentoRh("cnh") ?? "CNH",
    categoria: "cnh",
    origem: "agrovias",
    vigente: true,
    arquivo_path: null,
    arquivo_nome: null,
    situacao: "nao_aplicavel",
    enviado_em: new Date().toISOString(),
    enviado_por: acesso.acesso.nome,
  });
  if (error) {
    if (/nao_aplicavel|situacao/i.test(error.message ?? "")) {
      return {
        ok: false as const,
        status: 503,
        error: "A estrutura de “Não se aplica” ainda não está aplicada no banco.",
      };
    }
    return { ok: false as const, status: 409, error: "Não foi possível marcar a CNH como não se aplica." };
  }
  await admin.from("gestao_plataforma_documento_rh_eventos").insert({
    cliente_id: acesso.acesso.clienteId,
    documento_id: id,
    situacao: "nao_aplicavel",
    responsavel: acesso.acesso.nome,
  });
  return { ok: true as const };
}

const MAX_IDS_RESUMO_COLABORADORES = 40;
const COLUNAS_DOCUMENTO_RH_RESUMO_LISTA =
  "id, colaborador_id, identificacao, categoria, arquivo_path, arquivo_nome, arquivo_tipo, situacao, vigente, substituido_em, removido_em, enviado_em, incluido_em";
const COLUNAS_DOCUMENTO_RH_RESUMO_LISTA_BASE =
  "id, colaborador_id, identificacao, arquivo_path, arquivo_nome, situacao";

/**
 * Enriquece a página visível da lista: documentação (regra canônica) + foto 3×4 assinada.
 * Não abre a ficha. Só aceita IDs do roster do cliente autenticado.
 */
export async function resumoLinhasColaboradoresPortal(idsBrutos: readonly string[]) {
  const acesso = await resolverAcessoExternoAgrovias();
  if (!acesso.ok) return acesso;
  const admin = createAdminClient();
  const clienteId = acesso.acesso.clienteId;
  const idsPedidos = Array.from(
    new Set(
      idsBrutos
        .map((id) => String(id ?? "").trim())
        .filter(Boolean)
        .slice(0, MAX_IDS_RESUMO_COLABORADORES)
    )
  );
  if (idsPedidos.length === 0) {
    return { ok: true as const, itens: [] as ResumoLinhaColaboradorPortal[] };
  }

  const roster = await rosterDoCliente(clienteId);
  const permitidos = new Set(roster.map((linha) => linha.id));
  const ids = idsPedidos.filter((id) => permitidos.has(id));
  if (ids.length === 0) {
    return { ok: true as const, itens: [] as ResumoLinhaColaboradorPortal[] };
  }

  const [rhRes, exigenciasRes] = await Promise.all([
    consultarDocumentosRhResumoLista(admin, clienteId, ids),
    carregarExigenciasRhCliente({
      admin,
      clienteId,
      colaboradorIds: ids,
      ator: ATOR_SEED_EXIGENCIAS_PORTAL,
    }),
  ]);

  const documentosOk = !rhRes.error;
  const rows = documentosOk ? ((rhRes.data ?? []) as unknown as Record<string, unknown>[]) : [];
  const documentosRh = documentosOk ? mapearDocumentosRhFonte(rows) : [];
  const porColaborador = indexarDocumentosRhPorColaborador(documentosRh);
  const estadoExigencias =
    documentosOk && exigenciasRes.estado.status === "ok"
      ? exigenciasRes.estado
      : ESTADO_EXIGENCIAS_INDISPONIVEL;

  const { encontrarFoto3x4Vigente } = await import("@/lib/documentos-rh");

  const linhasFoto = rows.map((row) => ({
    id: String(row.id ?? ""),
    colaboradorId: String(row.colaborador_id ?? ""),
    categoria: row.categoria ? String(row.categoria) : null,
    identificacao: row.identificacao ? String(row.identificacao) : null,
    vigente: row.vigente !== false && String(row.situacao ?? "") !== "removido",
    arquivoPath: row.arquivo_path ? String(row.arquivo_path) : null,
    arquivoNome: row.arquivo_nome ? String(row.arquivo_nome) : null,
    arquivoTipo: row.arquivo_tipo ? String(row.arquivo_tipo) : null,
    enviadoEm: row.enviado_em ? String(row.enviado_em) : null,
    incluidoEm: row.incluido_em ? String(row.incluido_em) : null,
  }));

  const fotoPorId = new Map<string, string>();
  for (const colaboradorId of ids) {
    const fotoDoc = encontrarFoto3x4Vigente(linhasFoto, colaboradorId);
    if (fotoDoc?.arquivoPath && fotoDoc.arquivoPath.startsWith(`${clienteId}/`)) {
      fotoPorId.set(colaboradorId, fotoDoc.arquivoPath);
    }
  }

  const urlsAssinadas = new Map<string, string>();
  await Promise.all(
    Array.from(fotoPorId.entries()).map(async ([colaboradorId, path]) => {
      const { data: assinado } = await admin.storage.from(BUCKET).createSignedUrl(path, 300);
      if (assinado?.signedUrl) urlsAssinadas.set(colaboradorId, assinado.signedUrl);
    })
  );

  const itens: ResumoLinhaColaboradorPortal[] = ids.map((colaboradorId) => {
    const liberado = documentosOk
      ? colaboradorDocumentacaoLiberada({
          exigencias: exigenciasAtivasDoColaborador(estadoExigencias, colaboradorId),
          documentos: porColaborador.get(colaboradorId) ?? [],
        })
      : null;
    return {
      id: colaboradorId,
      documentacao: statusDocumentacaoListaPortal(liberado),
      fotoUrl: urlsAssinadas.get(colaboradorId) ?? null,
    };
  });

  return { ok: true as const, itens };
}

export type ResumoLinhaColaboradorPortal = {
  id: string;
  documentacao: "liberado" | "pendente" | null;
  fotoUrl: string | null;
};

async function consultarDocumentosRhResumoLista(
  admin: ReturnType<typeof createAdminClient>,
  clienteId: string,
  colaboradorIds: readonly string[]
) {
  const consultar = (colunas: string) =>
    admin
      .from("gestao_plataforma_documentos_rh")
      .select(colunas)
      .eq("cliente_id", clienteId)
      .in("colaborador_id", [...colaboradorIds]);
  const completo = await consultar(COLUNAS_DOCUMENTO_RH_RESUMO_LISTA);
  if (
    completo.error &&
    (completo.error.code === "42703" ||
      /categoria|vigente|removido_|substituido_em|arquivo_tipo|enviado_em|incluido_em|schema cache/i.test(
        completo.error.message ?? ""
      ))
  ) {
    return consultar(COLUNAS_DOCUMENTO_RH_RESUMO_LISTA_BASE);
  }
  return completo;
}

