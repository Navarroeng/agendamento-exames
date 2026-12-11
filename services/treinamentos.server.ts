import "server-only";

import {
  AUDITORIA_ACOES,
  AUDITORIA_MODULOS,
  type AuditoriaUsuarioContext,
} from "@/lib/auditoria";
import { isPerfilAdmin } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  decidirRevisaoTreinamentoAntigo,
  exibirSituacaoFinanceira,
  nomeColaboradorTreinamento,
  treinamentoVisivelNaListagem,
  podeAjustarValorTreinamento,
  podeRevisarTreinamentoAntigo,
  precoCatalogoDefinido,
  resumirValoresListagem,
  dataCivilTreinamento,
  SITUACOES_FINANCEIRAS_TREINAMENTO,
  type SituacaoFinanceiraTreinamento,
  type TreinamentoCompetenciaFatura,
  type TreinamentoListaItem,
} from "@/lib/treinamento-financeiro";
import { registrarAuditoria } from "@/services/auditoria.service";
import {
  emitirCertificadoTreinamento,
  removerTreinamentoGestao,
  salvarTreinamentoGestao,
  baixarArquivoTreinamento,
  anexarArquivoTreinamento,
} from "@/services/gestao-plataforma-treinamentos.server";
import { listarColaboradoresPortal } from "@/services/portal-colaboradores.server";
import { resolverEscopoGestaoPlataformas } from "@/services/gestao-plataformas.server";

const PAGINA = 25;

export type FiltroTreinamentos = {
  empresaId?: string;
  colaborador?: string;
  nr?: string;
  inicio?: string;
  fim?: string;
  situacao?: string;
  pagina?: number;
};

function texto(valor: unknown): string {
  return String(valor ?? "").trim();
}

function nomeNoSnapshot(snapshot: unknown): string {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return "";
  return texto((snapshot as { colaboradorNome?: unknown }).colaboradorNome);
}

function dataIso(valor: unknown): string | null {
  const bruto = texto(valor);
  return /^\d{4}-\d{2}-\d{2}/.test(bruto) ? bruto.slice(0, 10) : null;
}

async function auditar(
  actor: AuditoriaUsuarioContext,
  input: {
    acao: (typeof AUDITORIA_ACOES)[keyof typeof AUDITORIA_ACOES];
    registroId: string;
    registroNome: string;
    descricao: string;
    dadosAntes?: Record<string, unknown> | null;
    dadosDepois?: Record<string, unknown> | null;
  }
) {
  await registrarAuditoria({
    usuarioId: actor.usuarioId,
    usuarioNome: actor.usuarioNome,
    usuarioEmail: actor.usuarioEmail,
    modulo: AUDITORIA_MODULOS.treinamentos,
    acao: input.acao,
    registroId: input.registroId,
    registroNome: input.registroNome,
    descricao: input.descricao,
    dadosAntes: input.dadosAntes,
    dadosDepois: input.dadosDepois,
  });
}

export async function listarPaginaTreinamentos(filtro: FiltroTreinamentos): Promise<
  | {
      ok: true;
      itens: TreinamentoListaItem[];
      total: number;
      pagina: number;
      paginas: number;
      totais: { quantidade: number; valorCentavos: number; aRevisar: number };
    }
  | { ok: false; status: number; error: string }
> {
  const admin = createAdminClient();
  const acumulado: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 500) {
    let consulta = admin
      .from("gestao_plataforma_treinamentos")
      .select(
        "id, cliente_id, colaborador_id, colaborador_nome, codigo_nr, nome_treinamento, data_inicio, curso_id, valor_cobrado_centavos, situacao_financeira, observacao, vigente, fatura_ativa_id, numero_certificado, situacao, snapshot"
      )
      .order("data_inicio", { ascending: false, nullsFirst: false })
      .order("id", { ascending: false })
      .range(from, from + 499);
    if (filtro.empresaId) consulta = consulta.eq("cliente_id", filtro.empresaId);
    if (filtro.inicio) consulta = consulta.gte("data_inicio", filtro.inicio);
    if (filtro.fim) consulta = consulta.lte("data_inicio", filtro.fim);
    const { data, error } = await consulta;
    if (error) {
      if (/situacao_financeira|fatura_ativa_id|schema cache|column/i.test(error.message)) {
        return {
          ok: false,
          status: 503,
          error:
            "A página de Treinamentos depende da migration 181 no banco. Aplique o SQL antes de usar a cobrança.",
        };
      }
      return { ok: false, status: 500, error: "Não foi possível listar os treinamentos." };
    }
    acumulado.push(...((data ?? []) as Record<string, unknown>[]));
    if (!data || data.length < 500) break;
  }

  const clienteIds = Array.from(new Set(acumulado.map((row) => texto(row.cliente_id)).filter(Boolean)));
  const faturaIds = Array.from(
    new Set(acumulado.map((row) => texto(row.fatura_ativa_id)).filter(Boolean))
  );
  const nomes = new Map<string, string>();
  if (clienteIds.length > 0) {
    const { data } = await admin.from("clientes").select("id, nome").in("id", clienteIds);
    for (const row of data ?? []) nomes.set(String(row.id), texto(row.nome));
  }
  const faturas = new Map<string, { numero: string; status: string; pago: boolean }>();
  if (faturaIds.length > 0) {
    const { data } = await admin.from("faturas").select("id, numero, status, pago").in("id", faturaIds);
    for (const row of data ?? []) {
      faturas.set(String(row.id), {
        numero: texto(row.numero),
        status: texto(row.status),
        pago: row.pago === true,
      });
    }
  }

  const cursosIds = Array.from(new Set(acumulado.map((row) => texto(row.curso_id)).filter(Boolean)));
  const precoCatalogo = new Map<string, number | null>();
  if (cursosIds.length > 0) {
    const { data } = await admin
      .from("gestao_plataforma_cursos")
      .select("id, valor_centavos")
      .in("id", cursosIds);
    for (const row of data ?? []) {
      precoCatalogo.set(
        String(row.id),
        row.valor_centavos == null ? null : Number(row.valor_centavos)
      );
    }
  }

  const clientesSemNome = Array.from(
    new Set(
      acumulado
        .filter((row) => !texto(row.colaborador_nome))
        .map((row) => texto(row.cliente_id))
        .filter(Boolean)
    )
  );
  const nomesPorEmpresa = new Map<string, Map<string, string>>();
  await Promise.all(
    clientesSemNome.map(async (clienteId) => {
      const mapa = new Map<string, string>();
      try {
        const { colaboradores } = await listarColaboradoresPortal(clienteId);
        for (const pessoa of colaboradores) {
          const id = texto(pessoa.id);
          const nome = texto(pessoa.nome);
          if (id && nome) mapa.set(id, nome);
        }
      } catch {
        mapa.clear();
      }
      nomesPorEmpresa.set(clienteId, mapa);
    })
  );

  const colaboradorBusca = texto(filtro.colaborador).toLocaleLowerCase("pt-BR");
  const nrBusca = texto(filtro.nr).toLocaleLowerCase("pt-BR");
  const situacaoBusca = texto(filtro.situacao);

  const linhas = acumulado
    .map((row) => {
      const faturaId = texto(row.fatura_ativa_id) || null;
      const fatura = faturaId ? faturas.get(faturaId) : undefined;
      const situacao = exibirSituacaoFinanceira({
        situacao: (texto(row.situacao_financeira) || null) as SituacaoFinanceiraTreinamento | null,
        faturaAtivaId: faturaId,
        faturaStatus: fatura?.status ?? null,
        faturaPaga: fatura?.pago === true,
      });
      if (!treinamentoVisivelNaListagem({ vigente: row.vigente !== false, situacao })) {
        return null;
      }
      const valorCentavos =
        row.valor_cobrado_centavos == null ? null : Number(row.valor_cobrado_centavos);
      const preco = precoCatalogo.get(texto(row.curso_id)) ?? null;
      const item: TreinamentoListaItem = {
        id: texto(row.id),
        clienteId: texto(row.cliente_id),
        empresaNome: nomes.get(texto(row.cliente_id)) || "Empresa",
        colaboradorId: texto(row.colaborador_id),
        colaboradorNome: nomeColaboradorTreinamento({
          nomeGravado: texto(row.colaborador_nome),
          colaboradorId: texto(row.colaborador_id),
          nomePorId: nomesPorEmpresa.get(texto(row.cliente_id)) ?? null,
          nomeNoSnapshot: nomeNoSnapshot(row.snapshot),
        }),
        codigoNr: texto(row.codigo_nr) || null,
        nomeTreinamento: texto(row.nome_treinamento),
        dataRealizacao: dataIso(row.data_inicio),
        valorCentavos,
        sugestaoCentavos:
          situacao === "a_revisar" && precoCatalogoDefinido(preco) ? preco : null,
        situacao,
        faturaId,
        faturaNumero: fatura?.numero ?? null,
        numeroCertificado: texto(row.numero_certificado) || null,
        situacaoCertificado: texto(row.situacao),
        observacao: texto(row.observacao) || null,
      };
      return item;
    })
    .filter((item): item is TreinamentoListaItem => {
      if (!item) return false;
      if (colaboradorBusca && !item.colaboradorNome.toLocaleLowerCase("pt-BR").includes(colaboradorBusca)) {
        return false;
      }
      if (nrBusca) {
        const alvo = `${item.codigoNr ?? ""} ${item.nomeTreinamento}`.toLocaleLowerCase("pt-BR");
        if (!alvo.includes(nrBusca)) return false;
      }
      if (situacaoBusca && item.situacao !== situacaoBusca) return false;
      return true;
    });

  const pagina = Math.max(1, filtro.pagina || 1);
  const paginas = Math.max(1, Math.ceil(linhas.length / PAGINA));
  const inicio = (pagina - 1) * PAGINA;
  const resumo = resumirValoresListagem(linhas);
  return {
    ok: true,
    itens: linhas.slice(inicio, inicio + PAGINA),
    total: linhas.length,
    pagina,
    paginas,
    totais: {
      quantidade: linhas.length,
      valorCentavos: resumo.valorCentavos,
      aRevisar: resumo.aRevisar,
    },
  };
}

export async function listarOpcoesTreinamento(): Promise<
  | {
      ok: true;
      empresas: { id: string; nome: string }[];
      cursos: {
        id: string;
        nome: string;
        codigo: string | null;
        titulo: string | null;
        valorCentavos: number | null;
        inativadoEm: string | null;
      }[];
    }
  | { ok: false; status: number; error: string }
> {
  const admin = createAdminClient();
  const escopo = await resolverEscopoGestaoPlataformas();
  const [{ data: empresas, error: erroEmpresas }, cursos] = await Promise.all([
    admin.from("clientes").select("id, nome").order("nome", { ascending: true }),
    escopo.ok
      ? admin
          .from("gestao_plataforma_cursos")
          .select("id, nome, codigo, titulo_treinamento, valor_centavos, inativado_em")
          .eq("cliente_id", escopo.escopo.clienteId)
          .order("nome", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (erroEmpresas) return { ok: false, status: 500, error: "Não foi possível carregar as empresas." };
  return {
    ok: true,
    empresas: (empresas ?? []).map((row) => ({ id: String(row.id), nome: texto(row.nome) })),
    cursos: (cursos.data ?? []).map((row) => ({
      id: String(row.id),
      nome: texto(row.nome),
      codigo: texto(row.codigo) || null,
      titulo: texto(row.titulo_treinamento) || null,
      valorCentavos: row.valor_centavos == null ? null : Number(row.valor_centavos),
      inativadoEm: row.inativado_em ? String(row.inativado_em) : null,
    })),
  };
}

export async function listarColaboradoresDaEmpresa(clienteId: string) {
  const { colaboradores } = await listarColaboradoresPortal(clienteId);
  return colaboradores
    .filter((linha) => linha.situacao === "ativo")
    .map((linha) => ({ id: linha.id, nome: linha.nome, cargo: linha.cargo }));
}

export async function registrarTreinamentoEmpresa(input: {
  actor: AuditoriaUsuarioContext;
  perfil: string;
  clienteId: string;
  colaboradorId: string;
  colaboradorNome: string;
  cursoId: string;
  dataRealizacao: string;
  semCobranca: boolean;
  motivoSemCobranca: string | null;
  valorCobradoCentavos: number | null;
  observacao: string | null;
  requestId: string | null;
  conteudoProgramatico?: string | null;
  tipoTreinamento?: "inicial" | "periodico" | "eventual" | null;
  modalidade?: string | null;
  cargaHorariaMinutos?: number | null;
  localRealizacao?: string | null;
}) {
  const resultado = await salvarTreinamentoGestao({
    clienteId: input.clienteId,
    colaboradorId: input.colaboradorId,
    colaboradorNome: input.colaboradorNome,
    cursoId: input.cursoId,
    situacao: "concluido",
    confirmarConclusao: true,
    dataInicio: input.dataRealizacao,
    dataConclusao: input.dataRealizacao,
    semCobranca: input.semCobranca,
    motivoSemCobranca: input.motivoSemCobranca,
    valorCobradoCentavos: input.valorCobradoCentavos,
    podeAjustarValor: podeAjustarValorTreinamento(input.perfil),
    usuarioNome: input.actor.usuarioNome,
    observacao: input.observacao,
    requestId: input.requestId,
    conteudoProgramatico: input.conteudoProgramatico,
    tipoTreinamento: input.tipoTreinamento,
    modalidade: input.modalidade,
    cargaHorariaMinutos: input.cargaHorariaMinutos,
    localRealizacao: input.localRealizacao,
  });
  if (!resultado.ok) return resultado;
  await auditar(input.actor, {
    acao: AUDITORIA_ACOES.criacao,
    registroId: resultado.treinamento.id,
    registroNome: resultado.treinamento.nomeTreinamento,
    descricao: `${input.actor.usuarioNome} registrou o treinamento ${resultado.treinamento.nomeTreinamento}.`,
    dadosDepois: {
      clienteId: input.clienteId,
      semCobranca: input.semCobranca,
      valorCobradoCentavos: input.valorCobradoCentavos,
    },
  });
  return resultado;
}

export async function revisarTreinamentoAntigo(input: {
  actor: AuditoriaUsuarioContext;
  perfil: string;
  id: string;
  acao: "liberar" | "sem_cobranca" | "ja_cobrado";
  valorCentavos?: number | null;
  motivo?: string | null;
}) {
  if (!podeRevisarTreinamentoAntigo(input.perfil) || !isPerfilAdmin(input.perfil)) {
    return { ok: false as const, status: 403, error: "Somente um administrador pode revisar registros antigos." };
  }
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("gestao_plataforma_treinamentos")
    .select("id, situacao_financeira, fatura_ativa_id, nome_treinamento, vigente")
    .eq("id", input.id)
    .maybeSingle();
  if (error || !data) return { ok: false as const, status: 404, error: "Treinamento não encontrado." };
  const decisao = decidirRevisaoTreinamentoAntigo({
    situacaoAtual: texto(data.situacao_financeira) as SituacaoFinanceiraTreinamento,
    faturaAtivaId: data.fatura_ativa_id ? String(data.fatura_ativa_id) : null,
    acao: input.acao,
    valorCentavos: input.valorCentavos,
    motivo: input.motivo,
    usuarioNome: input.actor.usuarioNome,
  });
  if (!decisao.ok) return { ok: false as const, status: 400, error: decisao.error };
  const { error: updateError } = await admin
    .from("gestao_plataforma_treinamentos")
    .update({ ...decisao.patch, atualizado_em: new Date().toISOString() })
    .eq("id", input.id)
    .eq("situacao_financeira", "a_revisar")
    .is("fatura_ativa_id", null);
  if (updateError) {
    return { ok: false as const, status: 500, error: "Não foi possível revisar o treinamento." };
  }
  await auditar(input.actor, {
    acao: input.acao === "liberar" ? AUDITORIA_ACOES.alteracao_preco : AUDITORIA_ACOES.edicao,
    registroId: input.id,
    registroNome: texto(data.nome_treinamento),
    descricao: `${input.actor.usuarioNome} revisou a cobrança do treinamento ${texto(data.nome_treinamento)} (${input.acao}).`,
    dadosAntes: { situacao_financeira: data.situacao_financeira },
    dadosDepois: decisao.patch,
  });
  return { ok: true as const };
}

export async function emitirCertificadoDeQualquerEmpresa(id: string, forcarNovaVersao: boolean) {
  const clienteId = await clienteDoTreinamento(id);
  if (!clienteId) return { ok: false as const, status: 404, error: "Treinamento não encontrado." };
  return emitirCertificadoTreinamento({ id, forcarNovaVersao, clienteId });
}

export async function baixarCertificadoDeQualquerEmpresa(
  id: string,
  kind: "gerado" | "assinado" | "externo"
) {
  const clienteId = await clienteDoTreinamento(id);
  if (!clienteId) return { ok: false as const, status: 404, error: "Treinamento não encontrado." };
  return baixarArquivoTreinamento({ id, kind, clienteId });
}

export async function anexarCertificadoDeQualquerEmpresa(input: {
  id: string;
  tipo: "assinado" | "externo";
  arquivo: { nome: string; tipo: string; bytes: Uint8Array };
}) {
  const clienteId = await clienteDoTreinamento(input.id);
  if (!clienteId) return { ok: false as const, status: 404, error: "Treinamento não encontrado." };
  return anexarArquivoTreinamento({ ...input, clienteId });
}

export async function removerTreinamentoDeQualquerEmpresa(id: string, responsavel: string) {
  const clienteId = await clienteDoTreinamento(id);
  if (!clienteId) return { ok: false as const, status: 404, error: "Treinamento não encontrado." };
  return removerTreinamentoGestao({ id, responsavel, clienteId });
}

function situacaoFinanceiraRegistro(valor: string): SituacaoFinanceiraTreinamento | null {
  return (SITUACOES_FINANCEIRAS_TREINAMENTO as readonly string[]).includes(valor)
    ? (valor as SituacaoFinanceiraTreinamento)
    : null;
}

/**
 * Mesma origem da aba Registros: nome pelo registro, pelo ID exato ou pelo
 * snapshot do certificado. A elegibilidade da fatura é aplicada depois, no
 * mesmo critério da prévia e da emissão.
 */
export async function listarTreinamentosNoPeriodo(input: {
  inicio: string;
  fim: string;
  clienteId?: string;
}): Promise<
  | { ok: true; treinamentos: TreinamentoCompetenciaFatura[] }
  | { ok: false; status: number; error: string }
> {
  const inicio = input.inicio.slice(0, 10);
  const fim = input.fim.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio) || !/^\d{4}-\d{2}-\d{2}$/.test(fim)) {
    return { ok: false, status: 400, error: "Competência inválida." };
  }
  const admin = createAdminClient();
  const acumulado: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 500) {
    let consulta = admin
      .from("gestao_plataforma_treinamentos")
      .select(
        "id, cliente_id, colaborador_id, colaborador_nome, codigo_nr, nome_treinamento, data_inicio, valor_cobrado_centavos, situacao_financeira, vigente, fatura_ativa_id, snapshot"
      )
      .gte("data_inicio", inicio)
      .lte("data_inicio", fim)
      .order("data_inicio", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + 499);
    if (input.clienteId) consulta = consulta.eq("cliente_id", input.clienteId);
    const { data, error } = await consulta;
    if (error) {
      if (/situacao_financeira|fatura_ativa_id|schema cache|column/i.test(error.message)) {
        return {
          ok: false,
          status: 503,
          error: "A cobrança de treinamentos depende da migration 181 no banco.",
        };
      }
      return { ok: false, status: 500, error: "Não foi possível consultar os treinamentos da competência." };
    }
    acumulado.push(...((data ?? []) as Record<string, unknown>[]));
    if (!data || data.length < 500) break;
  }

  const clienteIds = Array.from(
    new Set(acumulado.map((row) => texto(row.cliente_id)).filter(Boolean))
  );
  const nomesEmpresa = new Map<string, string>();
  if (clienteIds.length > 0) {
    const { data } = await admin.from("clientes").select("id, nome").in("id", clienteIds);
    for (const row of data ?? []) nomesEmpresa.set(String(row.id), texto(row.nome));
  }
  const semNome = Array.from(
    new Set(
      acumulado
        .filter((row) => !texto(row.colaborador_nome))
        .map((row) => texto(row.cliente_id))
        .filter(Boolean)
    )
  );
  const nomesPorEmpresa = new Map<string, Map<string, string>>();
  await Promise.all(
    semNome.map(async (clienteId) => {
      const mapa = new Map<string, string>();
      try {
        const { colaboradores } = await listarColaboradoresPortal(clienteId);
        for (const pessoa of colaboradores) {
          const id = texto(pessoa.id);
          const nome = texto(pessoa.nome);
          if (id && nome) mapa.set(id, nome);
        }
      } catch {
        mapa.clear();
      }
      nomesPorEmpresa.set(clienteId, mapa);
    })
  );

  return {
    ok: true,
    treinamentos: acumulado.map((row) => {
      const clienteId = texto(row.cliente_id);
      const centavos =
        row.valor_cobrado_centavos == null ? null : Number(row.valor_cobrado_centavos);
      return {
        id: texto(row.id),
        clienteId,
        clienteNome: nomesEmpresa.get(clienteId) || "",
        colaboradorNome: nomeColaboradorTreinamento({
          nomeGravado: texto(row.colaborador_nome),
          colaboradorId: texto(row.colaborador_id),
          nomePorId: nomesPorEmpresa.get(clienteId) ?? null,
          nomeNoSnapshot: nomeNoSnapshot(row.snapshot),
        }),
        codigoNr: texto(row.codigo_nr) || null,
        nomeTreinamento: texto(row.nome_treinamento) || "Treinamento",
        dataRealizacao: dataCivilTreinamento(texto(row.data_inicio)),
        valorCentavos: centavos != null && Number.isFinite(centavos) ? centavos : null,
        situacao: situacaoFinanceiraRegistro(texto(row.situacao_financeira)),
        vigente: row.vigente !== false,
        faturaAtivaId: texto(row.fatura_ativa_id) || null,
      };
    }),
  };
}

async function clienteDoTreinamento(id: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("gestao_plataforma_treinamentos")
    .select("cliente_id")
    .eq("id", id)
    .maybeSingle();
  return data?.cliente_id ? String(data.cliente_id) : null;
}
