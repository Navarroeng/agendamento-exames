import "server-only";

import {
  acessoExternoVigente,
  agendamentosVisiveisExternos,
  arquivoRhLiberado,
  colaboradorNoCadastro,
  cursosVisiveisExternos,
} from "@/lib/acesso-externo-agrovias";
import { categoriaDocumentoRhValida, lerRemocaoDocumentoRh } from "@/lib/documentos-rh";
import { todayIsoSaoPaulo } from "@/lib/agendamento-datetime";
import {
  rotuloSituacaoPeriodo,
  situacaoPeriodoAlocacao,
  liberacoesVigentes,
  type AlocacaoRegistro,
  type LiberacaoRegistro,
  type ObraRegistro,
  type PlataformaRegistro,
  type RequisitoRegistro,
  type SituacaoDocumentoRh,
} from "@/lib/gestao-plataformas";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  fecharPeriodosVencidos,
  resolverEscopoGestaoPlataformas,
} from "@/services/gestao-plataformas.server";
import { marcarDocumentoRhRemovido, registrarDocumentoRhArquivo } from "@/services/gestao-plataformas-anexos.server";
import { listarColaboradoresPortal } from "@/services/portal-colaboradores.server";
import { montarColaboradoresPortal } from "@/lib/portal-agrovias-colaboradores";
import { montarVisaoPortal } from "@/lib/portal-agrovias-visao";
import { detalheObraPortal, montarListasPortal } from "@/lib/portal-agrovias-obras";
import {
  complementosFichaPortal,
  consultaPortalAgrovias,
} from "@/services/portal-agrovias-publicacoes.server";

const BUCKET = "gestao-plataformas-anexos";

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

async function colaboradorDoEscopo(clienteId: string, colaboradorId: string) {
  const { colaboradores } = await listarColaboradoresPortal(clienteId);
  const colaborador = colaboradores.find((linha) => linha.id === colaboradorId.trim());
  if (!colaborador || !colaboradorNoCadastro(colaboradores.map((linha) => linha.id), colaboradorId)) {
    return null;
  }
  return colaborador;
}

export async function listarPortalAgrovias() {
  const acesso = await resolverAcessoExternoAgrovias();
  if (!acesso.ok) return acesso;
  const admin = createAdminClient();
  const hoje = todayIsoSaoPaulo();
  await fecharPeriodosVencidos(admin, acesso.acesso.clienteId, hoje);
  const { colaboradores } = await listarColaboradoresPortal(acesso.acesso.clienteId);
  const alocacoesResumo = await admin
    .from("gestao_plataforma_alocacoes")
    .select("id, obra_id, colaborador_id, encerrada_em, inicio_atividades, fim_atividades")
    .eq("cliente_id", acesso.acesso.clienteId);
  const alocacoes = alocacoesResumo.data;
  const consulta = await consultaPortalAgrovias(acesso.acesso.clienteId, acesso.acesso.clienteNome);
  const clienteId = acesso.acesso.clienteId;
  const [plataformasRes, obrasRes, requisitosRes, liberacoesRes, rhRes, certificadosRes, cursosRes] = await Promise.all([
    admin.from("gestao_plataformas").select("id, nome, link_acesso, arquivada_em").eq("cliente_id", clienteId).order("nome"),
    admin
      .from("gestao_plataforma_obras")
      .select("id, plataforma_id, nome, empresa_responsavel, inicio_previsto, responsavel_acompanhamento")
      .eq("cliente_id", clienteId)
      .order("nome"),
    admin
      .from("gestao_plataforma_requisitos")
      .select("id, obra_id, abrangencia, cargo, colaborador_id, tipo, titulo, recorrente, competencia, responsavel, prazo, validade, postado_em, situacao, motivo_recusa, agendamento_id, certificado_id")
      .eq("cliente_id", clienteId),
    admin
      .from("gestao_plataforma_liberacoes")
      .select("id, obra_id, colaborador_id, liberado_em, responsavel")
      .eq("cliente_id", clienteId),
    admin
      .from("gestao_plataforma_documentos_rh")
      .select("id, colaborador_id, identificacao, arquivo_path, situacao")
      .eq("cliente_id", clienteId),
    admin
      .from("gestao_plataforma_certificados")
      .select("id, colaborador_id, curso_id, validade")
      .eq("cliente_id", clienteId),
    admin.from("gestao_plataforma_cursos").select("id, nome").eq("cliente_id", clienteId),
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
  const requisitosRegistro = ((requisitosRes.data ?? []) as Record<string, unknown>[]).flatMap((row) => {
          const tipo = String(row.tipo ?? "");
          const situacao = String(row.situacao ?? "");
          const abrangencia = String(row.abrangencia ?? "");
          if (
            tipo !== "curso" && tipo !== "exame" && tipo !== "documento_sst"
          ) return [];
          if (
            situacao !== "pendente" &&
            situacao !== "pronto_para_postar" &&
            situacao !== "enviado" &&
            situacao !== "aprovado" &&
            situacao !== "recusado"
          ) return [];
          if (
            abrangencia !== "equipe" &&
            abrangencia !== "funcao" &&
            abrangencia !== "colaborador" &&
            abrangencia !== "empresa"
          ) return [];
          const registro: RequisitoRegistro = {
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
          };
          return [registro];
        });
  const alocacoesRegistro: AlocacaoRegistro[] = ((alocacoes ?? []) as Record<string, unknown>[]).map((row) => ({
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
  const listas = falhaPlataformas
    ? null
    : montarListasPortal({
        hoje,
        plataformas: plataformasRegistro,
        obras: obrasRegistro,
        alocacoes: alocacoesRegistro,
        liberacoes: liberacoesRegistro,
        requisitos: requisitosRegistro,
      });
  const falhaColaboradores = Boolean(
    alocacoesResumo.error || plataformasRes.error || obrasRes.error || liberacoesRes.error
  );
  const consultaColaboradores = falhaColaboradores
    ? null
    : montarColaboradoresPortal({
        hoje,
        colaboradores: colaboradores.flatMap((linha) => {
          if (linha.situacao !== "ativo" && linha.situacao !== "demitido") return [];
          return [{
            id: linha.id,
            nome: linha.nome,
            cargo: linha.cargo,
            situacao: linha.situacao,
            situacaoLabel: linha.situacaoLabel,
            cpfDigits: linha.cpfDigits,
          }];
        }),
        alocacoes: alocacoesRegistro,
        obras: obrasRegistro,
        plataformas: plataformasRegistro,
        liberacoes: liberacoesRegistro,
      });
  const pessoasVisao = colaboradores.flatMap((linha) => {
    if (linha.situacao !== "ativo" && linha.situacao !== "demitido") return [];
    return [{
      id: linha.id,
      nome: linha.nome,
      situacao: linha.situacao,
      cpfDigits: linha.cpfDigits,
    }];
  });
  const documentosRh = rhRes.error
    ? null
    : ((rhRes.data ?? []) as Record<string, unknown>[]).flatMap((row) => {
        const id = String(row.id ?? "");
        const colaboradorId = String(row.colaborador_id ?? "");
        const identificacao = String(row.identificacao ?? "").trim();
        if (!id || !colaboradorId || identificacao.length < 2) return [];
        return [{ id, colaboradorId, identificacao, situacao: String(row.situacao ?? "") }];
      });
  const cursosPorId = new Map(
    ((cursosRes.data ?? []) as Record<string, unknown>[]).map((row) => [String(row.id), String(row.nome ?? "Curso")])
  );
  const certificados = certificadosRes.error
    ? null
    : ((certificadosRes.data ?? []) as Record<string, unknown>[]).flatMap((row) => {
        const id = String(row.id ?? "");
        const colaboradorId = String(row.colaborador_id ?? "");
        if (!id || !colaboradorId) return [];
        return [{
          id,
          colaboradorId,
          validade: row.validade ? String(row.validade).slice(0, 10) : null,
          cursoNome: cursosPorId.get(String(row.curso_id ?? "")) ?? "Curso",
        }];
      });
  const obrasVisaoOk = !alocacoesResumo.error && !obrasRes.error && !liberacoesRes.error;
  return {
    ok: true as const,
    clienteNome: acesso.acesso.clienteNome,
    colaboradores: consultaColaboradores?.colaboradores ?? null,
    opcoesColaboradores: consultaColaboradores?.opcoes ?? null,
    documentosSst: consulta.documentos,
    periodicos: consulta.periodicos,
    plataformas: listas?.plataformas ?? null,
    obras: listas?.obras ?? null,
    visao: montarVisaoPortal({
      hoje,
      colaboradores: pessoasVisao,
      obras: obrasVisaoOk ? obrasRegistro : null,
      plataformas: plataformasRes.error ? null : plataformasRegistro,
      alocacoes: obrasVisaoOk ? alocacoesRegistro : null,
      liberacoes: obrasVisaoOk ? liberacoesRegistro : null,
      requisitos: requisitosRes.error ? null : requisitosRegistro,
      documentosRh,
      certificados,
      periodicos: consulta.examesOk ? consulta.periodicos : null,
      agendamentos: consulta.examesOk ? consulta.agendamentos : null,
    }),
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
  await fecharPeriodosVencidos(admin, clienteId, hoje);
  const { colaboradores } = await listarColaboradoresPortal(clienteId);
  const [obraRes, plataformasRes, alocacoesRes, liberacoesRes, requisitosRes, documentosRes, asosRes] =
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
  const detalhe = detalheObraPortal({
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
  "id, identificacao, categoria, incluido_em, arquivo_nome, arquivo_path, situacao, observacao, enviado_em, enviado_por, origem, vigente, substituido_em, removido_em, removido_por";
const COLUNAS_DOCUMENTO_RH_BASE =
  "id, identificacao, categoria, incluido_em, arquivo_nome, arquivo_path, situacao, observacao, enviado_em, enviado_por, origem, vigente";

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
    (completo.error.code === "42703" || /removido_|substituido_em|schema cache/i.test(completo.error.message ?? ""))
  ) {
    return consultar(COLUNAS_DOCUMENTO_RH_BASE);
  }
  return completo;
}

export async function fichaPortalAgrovias(colaboradorId: string) {
  const acesso = await resolverAcessoExternoAgrovias();
  if (!acesso.ok) return acesso;
  const colaborador = await colaboradorDoEscopo(acesso.acesso.clienteId, colaboradorId);
  if (!colaborador) return { ok: false as const, status: 404, error: "Colaborador não encontrado." };

  const admin = createAdminClient();
  const clienteId = acesso.acesso.clienteId;
  const hoje = todayIsoSaoPaulo();
  await fecharPeriodosVencidos(admin, clienteId, hoje);
  const [obrasRes, plataformasRes, alocacoesRes, liberacoesRes, agendamentosRes, cursosRes, certificadosRes, documentosRes] =
    await Promise.all([
      admin.from("gestao_plataforma_obras").select("id, plataforma_id, nome").eq("cliente_id", clienteId),
      admin.from("gestao_plataformas").select("id, nome").eq("cliente_id", clienteId),
      admin
        .from("gestao_plataforma_alocacoes")
        .select("id, obra_id, colaborador_id, encerrada_em, inicio_atividades, fim_atividades")
        .eq("cliente_id", clienteId)
        .eq("colaborador_id", colaborador.id),
      admin
        .from("gestao_plataforma_liberacoes")
        .select("id, obra_id, colaborador_id, liberado_em, responsavel")
        .eq("cliente_id", clienteId)
        .eq("colaborador_id", colaborador.id),
      admin
        .from("agendamentos")
        .select(
          "id, colaborador, colaborador_cpf, aso, status, data_agendamento, horario, clinica_nome, envio_esocial, data_envio_esocial, esocial_recibo, esocial_envio_cancelado, agendamento_exames(id, tipo_exame)"
        )
        .eq("cliente_id", clienteId)
        .order("data_agendamento", { ascending: false })
        .limit(200),
      admin.from("gestao_plataforma_cursos").select("id, nome").eq("cliente_id", clienteId),
      admin
        .from("gestao_plataforma_certificados")
        .select("id, curso_id, realizado_em, validade")
        .eq("cliente_id", clienteId)
        .eq("colaborador_id", colaborador.id),
      consultarDocumentosRhPortal(admin, clienteId, colaborador.id),
    ]);

  const alocacoes: AlocacaoRegistro[] = (alocacoesRes.data ?? []).map((row) => ({
    id: String(row.id),
    obraId: String(row.obra_id),
    colaboradorId: String(row.colaborador_id),
    encerradaEm: row.encerrada_em ? String(row.encerrada_em) : null,
    inicioAtividades: row.inicio_atividades ? String(row.inicio_atividades).slice(0, 10) : null,
    fimAtividades: row.fim_atividades ? String(row.fim_atividades).slice(0, 10) : null,
  }));
  const liberacoes: LiberacaoRegistro[] = (liberacoesRes.data ?? []).map((row) => ({
    id: String(row.id),
    obraId: String(row.obra_id),
    colaboradorId: String(row.colaborador_id),
    liberadoEm: String(row.liberado_em ?? "").slice(0, 10),
    responsavel: String(row.responsavel ?? ""),
  }));
  const vigentes = new Set(
    liberacoesVigentes({ liberacoes, alocacoes }).map((item) => item.obraId)
  );
  const obras = (obrasRes.data ?? []).map((row) => ({
    id: String(row.id),
    nome: String(row.nome ?? "Obra"),
    plataformaId: row.plataforma_id ? String(row.plataforma_id) : null,
  }));
  const plataformas = new Map((plataformasRes.data ?? []).map((row) => [String(row.id), String(row.nome)]));
  const exames = agendamentosVisiveisExternos({
    agendamentos: agendamentosRes.data ?? [],
    cpf: colaborador.cpfDigits,
    agendamentoId: colaborador.historicoAgendamentoId,
    hoje,
  });
  const cursos = cursosVisiveisExternos({
    cursos: (cursosRes.data ?? []).map((row) => ({ id: String(row.id), nome: String(row.nome) })),
    certificados: (certificadosRes.data ?? []).map((row) => ({
      id: String(row.id),
      cursoId: String(row.curso_id),
      realizadoEm: String(row.realizado_em ?? "").slice(0, 10),
      validade: row.validade ? String(row.validade).slice(0, 10) : null,
    })),
  });
  if (documentosRes.error) {
    return { ok: false as const, status: 503, error: "Não foi possível carregar os documentos de RH." };
  }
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
      agendamento_exames?: { id?: string | null; tipo_exame?: string | null }[] | null;
    }[],
  });
  return {
    ok: true as const,
    ficha: {
      colaborador: {
        id: colaborador.id,
        nome: colaborador.nome,
        cargo: colaborador.cargo,
        cpfMascarado: colaborador.cpfMascarado,
        dataNascimento: colaborador.dataNascimento ?? null,
      },
      obras: alocacoes.map((alocacao) => {
        const obra = obras.find((item) => item.id === alocacao.obraId);
        const situacao = situacaoPeriodoAlocacao(alocacao, hoje);
        return {
          id: alocacao.id,
          nome: obra?.nome ?? "Obra",
          plataforma: obra?.plataformaId
            ? plataformas.get(obra.plataformaId) ?? "Plataforma"
            : "Sem plataforma",
          liberado: situacao === "encerrada" ? null : vigentes.has(alocacao.obraId),
          inicio: alocacao.inicioAtividades,
          fim: alocacao.fimAtividades,
          situacao: rotuloSituacaoPeriodo(situacao),
          atual: situacao !== "encerrada",
        };
      }),
      proximos: exames.proximos,
      realizados: exames.realizados,
      atendimentos: complementos.atendimentos,
      exames: complementos.exames,
      asos: complementos.asos,
      esocial: complementos.esocial,
      cursos,
      documentos: ((documentosRes.data ?? []) as unknown as Record<string, unknown>[]).map((row) => {
        const situacao = (String(row.situacao || "recebido") as SituacaoDocumentoRh);
        const origem = row.origem === "navarro" || row.origem === "agrovias" ? row.origem : null;
        const remocao = lerRemocaoDocumentoRh(row);
        return {
          id: String(row.id),
          colaboradorId: colaborador.id,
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
          removidoEm: remocao.removidoEm,
          removidoPor: remocao.removidoPor,
        };
      }),
    },
  };
}

export async function enviarDocumentoPortalAgrovias(params: {
  colaboradorId?: string | null;
  documentoId?: string | null;
  categoria?: string | null;
  identificacao?: string | null;
  substituirId?: string | null;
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
