/**
 * Lista de colaboradores da pesquisa, lida do cadastro de Clientes.
 * A exclusão vale só para a edição. Depois do início, a composição fica congelada.
 */

import {
  AUDITORIA_ACOES,
  AUDITORIA_MODULOS,
  type AuditoriaUsuarioContext,
} from "@/lib/auditoria";
import { normalizeCpfDigits } from "@/lib/cpf";
import { parseDataNascimentoBr } from "@/lib/date-br";
import type { ClienteColaboradorLinha } from "@/lib/portal-colaboradores";
import { isSituacaoEquipeAtual } from "@/lib/portal-colaboradores";
import { gerarCodigoAcessoParticipante } from "@/lib/riscos-campanha-participantes";
import {
  confirmacaoFicouObsoleta,
  exibirDadosColaboradorPesquisa,
  hashListaSelecionada,
  listaPesquisaCongelada,
  montarLinhasConferencia,
  MSG_CONFIRME_NOVAMENTE,
  MSG_LISTA_CONGELADA,
  MSG_SEM_COLABORADORES_ATIVOS,
  planejarSincronizacaoParticipantes,
  selecaoAposAtualizacao,
  selecionadosCompletos,
  validarConfirmacaoLista,
  type FichaColaboradorCadastro,
  type LinhaConferenciaPesquisa,
  type ParticipanteListaExistente,
  type PessoaListaPesquisa,
  type SelecaoColaboradorPesquisa,
} from "@/lib/riscos-lista-colaboradores";
import { createAdminClient } from "@/lib/supabase/admin";
import { registrarAuditoriaServer } from "@/services/auditoria.server";
import { assertProcessoRiscosNaoCanceladoNoServidor } from "@/services/riscos-campanha-cancelar.server";
import { assertProcessoRiscosNaoPausadoNoServidor } from "@/services/riscos-processo-pausa.server";
import { listarColaboradoresPortal } from "@/services/portal-colaboradores.server";
import { nascimentosRecuperadosDoCliente } from "@/services/colaborador-nascimento.server";

export type AlvoListaColaboradores = {
  orcamentoId: string | null;
  /** Chave da seleção no fluxo manual. Nula quando o processo tem orçamento. */
  campanhaChaveId: string | null;
  campanhaId: string | null;
  campanhaStatus: string | null;
  clienteId: string;
  empresaNome: string;
};

export type ConferenciaListaColaboradores = {
  clienteId: string;
  totalAtivos: number;
  linhas: LinhaConferenciaPesquisa[];
  confirmada: boolean;
  reconfirmacaoNecessaria: boolean;
  congelada: boolean;
  mensagem: string | null;
};

export type ColaboradorCadastroAdmin = ClienteColaboradorLinha & {
  colaboradorId: string | null;
  dataNascimento: string | null;
  nomeCadastro: string;
  cpfCadastro: string;
  cargoCadastro: string;
};

type FichaRow = {
  id: string;
  cpf_vinculo: string;
  nome: string | null;
  cargo: string | null;
  cpf_cadastro: string | null;
  data_nascimento: string | null;
  cadastro_editado_em: string | null;
};

function mapFicha(row: FichaRow): FichaColaboradorCadastro {
  return {
    id: row.id,
    cpfVinculo: row.cpf_vinculo,
    nome: row.nome,
    cargo: row.cargo,
    cpfCadastro: row.cpf_cadastro,
    dataNascimento: row.data_nascimento
      ? String(row.data_nascimento).slice(0, 10)
      : null,
    cadastroEditadoEm: row.cadastro_editado_em,
  };
}

export async function resolverAlvoListaColaboradores(input: {
  orcamentoId?: string | null;
  campanhaId?: string | null;
}): Promise<AlvoListaColaboradores> {
  const orcamentoId = String(input.orcamentoId ?? "").trim() || null;
  const campanhaInformada = String(input.campanhaId ?? "").trim() || null;
  const admin = createAdminClient();

  if (orcamentoId) {
    const { data: orcamento, error } = await admin
      .from("orcamentos")
      .select("id, cliente_id, cliente_nome")
      .eq("id", orcamentoId)
      .maybeSingle();
    if (error) throw error;
    if (!orcamento) throw new Error("Processo não encontrado.");

    const { data: campanhas, error: campanhaErr } = await admin
      .from("riscos_campanhas")
      .select("id, cliente_id, empresa_nome, status, created_at")
      .eq("orcamento_id", orcamentoId)
      .order("created_at", { ascending: false });
    if (campanhaErr) throw campanhaErr;
    const campanha =
      (campanhas ?? []).find((item) => item.status !== "cancelada") ?? null;

    const clienteId = String(
      campanha?.cliente_id ?? orcamento.cliente_id ?? ""
    ).trim();
    if (!clienteId) {
      throw new Error(
        "Este processo não tem cliente vinculado. Vincule o cliente para conferir os colaboradores."
      );
    }
    return {
      orcamentoId,
      campanhaChaveId: null,
      campanhaId: campanha?.id ? String(campanha.id) : null,
      campanhaStatus: campanha?.status ? String(campanha.status) : null,
      clienteId,
      empresaNome: String(
        campanha?.empresa_nome ?? orcamento.cliente_nome ?? ""
      ),
    };
  }

  if (!campanhaInformada) {
    throw new Error("Informe o processo para conferir os colaboradores.");
  }

  const { data: campanha, error } = await admin
    .from("riscos_campanhas")
    .select("id, orcamento_id, cliente_id, empresa_nome, status")
    .eq("id", campanhaInformada)
    .maybeSingle();
  if (error) throw error;
  if (!campanha) throw new Error("Pesquisa não encontrada.");
  if (campanha.orcamento_id) {
    return resolverAlvoListaColaboradores({
      orcamentoId: String(campanha.orcamento_id),
    });
  }
  const clienteId = String(campanha.cliente_id ?? "").trim();
  if (!clienteId) {
    throw new Error(
      "Este processo não tem cliente vinculado. Vincule o cliente para conferir os colaboradores."
    );
  }
  return {
    orcamentoId: null,
    campanhaChaveId: String(campanha.id),
    campanhaId: String(campanha.id),
    campanhaStatus: campanha.status ? String(campanha.status) : null,
    clienteId,
    empresaNome: String(campanha.empresa_nome ?? ""),
  };
}

async function lerConfirmacao(alvo: AlvoListaColaboradores): Promise<{
  confirmada: boolean;
  hash: string | null;
}> {
  const admin = createAdminClient();
  if (alvo.orcamentoId) {
    const { data, error } = await admin
      .from("orcamento_riscos_psicossociais")
      .select("lista_confirmada, lista_confirmacao_hash")
      .eq("orcamento_id", alvo.orcamentoId)
      .maybeSingle();
    if (error) throw error;
    return {
      confirmada: data?.lista_confirmada === true,
      hash: data?.lista_confirmacao_hash
        ? String(data.lista_confirmacao_hash)
        : null,
    };
  }
  const { data, error } = await admin
    .from("riscos_campanha_fluxo")
    .select("lista_confirmada, lista_confirmacao_hash")
    .eq("campanha_id", alvo.campanhaChaveId)
    .maybeSingle();
  if (error) throw error;
  return {
    confirmada: data?.lista_confirmada === true,
    hash: data?.lista_confirmacao_hash
      ? String(data.lista_confirmacao_hash)
      : null,
  };
}

async function gravarConfirmacao(
  alvo: AlvoListaColaboradores,
  patch: {
    lista_confirmada: boolean;
    lista_confirmada_em: string | null;
    lista_confirmada_por: string | null;
    lista_confirmacao_hash: string | null;
  }
): Promise<void> {
  const admin = createAdminClient();
  if (alvo.orcamentoId) {
    const { data, error } = await admin
      .from("orcamento_riscos_psicossociais")
      .update(patch)
      .eq("orcamento_id", alvo.orcamentoId)
      .select("orcamento_id")
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      const { error: insertErr } = await admin
        .from("orcamento_riscos_psicossociais")
        .insert({
          orcamento_id: alvo.orcamentoId,
          etapa_atual: "lista_presenca",
          etapas_concluidas: 0,
          status: "em_andamento",
          entrada_em: new Date().toISOString(),
          ...patch,
        });
      if (insertErr) throw insertErr;
    }
    return;
  }
  const { data, error } = await admin
    .from("riscos_campanha_fluxo")
    .update(patch)
    .eq("campanha_id", alvo.campanhaChaveId)
    .select("campanha_id")
    .maybeSingle();
  if (error) throw error;
  if (!data && alvo.campanhaChaveId) {
    const { error: insertErr } = await admin.from("riscos_campanha_fluxo").insert({
      campanha_id: alvo.campanhaChaveId,
      etapa_atual: "lista_presenca",
      etapas_concluidas: 0,
      status: "em_andamento",
      entrada_em: new Date().toISOString(),
      ...patch,
    });
    if (insertErr) throw insertErr;
  }
}

function vinculoDaLinha(linha: Pick<ClienteColaboradorLinha, "id">): string {
  return linha.id.trim();
}

const SELECT_FICHA =
  "id, cpf_vinculo, nome, cargo, cpf_cadastro, data_nascimento, cadastro_editado_em";

async function lerFichasExistentes(
  clienteId: string,
  vinculos: string[]
): Promise<Map<string, FichaColaboradorCadastro>> {
  const mapa = new Map<string, FichaColaboradorCadastro>();
  const unicos = Array.from(new Set(vinculos.map((item) => item.trim()).filter(Boolean)));
  if (unicos.length === 0) return mapa;
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("cliente_colaboradores")
    .select(SELECT_FICHA)
    .eq("cliente_id", clienteId)
    .in("cpf_vinculo", unicos);
  if (error) throw error;
  for (const row of (data ?? []) as FichaRow[]) {
    mapa.set(row.cpf_vinculo, mapFicha(row));
  }
  return mapa;
}

async function listarAtivos(clienteId: string): Promise<ClienteColaboradorLinha[]> {
  const { colaboradores } = await listarColaboradoresPortal(clienteId);
  return colaboradores.filter((linha) => isSituacaoEquipeAtual(linha.situacao));
}

async function garantirFichas(
  clienteId: string,
  ativos: ClienteColaboradorLinha[]
): Promise<Map<string, FichaColaboradorCadastro>> {
  const admin = createAdminClient();
  const vinculos = ativos.map((linha) =>
    vinculoDaLinha(linha)
  );
  const unicos = Array.from(new Set(vinculos));
  const mapa = new Map<string, FichaColaboradorCadastro>();
  if (unicos.length === 0) return mapa;

  const { data, error } = await admin
    .from("cliente_colaboradores")
    .select(
      "id, cpf_vinculo, nome, cargo, cpf_cadastro, data_nascimento, cadastro_editado_em"
    )
    .eq("cliente_id", clienteId)
    .in("cpf_vinculo", unicos);
  if (error) throw error;

  for (const row of (data ?? []) as FichaRow[]) {
    mapa.set(row.cpf_vinculo, mapFicha(row));
  }

  const vistos = new Set<string>();
  const faltantes = ativos.filter((linha) => {
    const vinculo = vinculoDaLinha(linha);
    if (mapa.has(vinculo) || vistos.has(vinculo)) return false;
    vistos.add(vinculo);
    return true;
  });
  if (faltantes.length === 0) return mapa;

  const { data: criadas, error: insertErr } = await admin
    .from("cliente_colaboradores")
    .insert(
      faltantes.map((linha) => ({
        cliente_id: clienteId,
        cpf_vinculo: vinculoDaLinha(linha),
        nome: linha.nome,
        cargo: linha.cargo,
      }))
    )
    .select(
      "id, cpf_vinculo, nome, cargo, cpf_cadastro, data_nascimento, cadastro_editado_em"
    );
  if (insertErr) {
    if (insertErr.code !== "23505") throw insertErr;
    const deNovo = await admin
      .from("cliente_colaboradores")
      .select(
        "id, cpf_vinculo, nome, cargo, cpf_cadastro, data_nascimento, cadastro_editado_em"
      )
      .eq("cliente_id", clienteId)
      .in("cpf_vinculo", unicos);
    if (deNovo.error) throw deNovo.error;
    for (const row of (deNovo.data ?? []) as FichaRow[]) {
      mapa.set(row.cpf_vinculo, mapFicha(row));
    }
    return mapa;
  }
  for (const row of (criadas ?? []) as FichaRow[]) {
    mapa.set(row.cpf_vinculo, mapFicha(row));
  }
  return mapa;
}

function pessoasDosAtivos(
  ativos: ClienteColaboradorLinha[],
  fichas: Map<string, FichaColaboradorCadastro>,
  recuperados: ReadonlyMap<string, { iso: string | null; conflito: boolean }> = new Map()
): PessoaListaPesquisa[] {
  const pessoas: PessoaListaPesquisa[] = [];
  for (const ativo of ativos) {
    const vinculo = vinculoDaLinha(ativo);
    const ficha = fichas.get(vinculo);
    if (!ficha) continue;
    const dados = exibirDadosColaboradorPesquisa({
      nomeConsolidado: ativo.nome,
      cpfVinculo: ativo.cpfDigits || vinculo,
      cargoConsolidado: ativo.cargo,
      ficha,
    });
    const cadastro = parseDataNascimentoBr(dados.dataNascimento);
    const recuperado = recuperados.get(ativo.id);
    pessoas.push({
      colaboradorId: ficha.id,
      ...dados,
      dataNascimento: cadastro ?? recuperado?.iso ?? null,
      nascimentoConflito: cadastro ? false : recuperado?.conflito === true,
    });
  }
  return pessoas;
}

async function lerSelecao(
  alvo: AlvoListaColaboradores
): Promise<SelecaoColaboradorPesquisa[]> {
  const admin = createAdminClient();
  let query = admin
    .from("riscos_lista_colaboradores")
    .select("colaborador_id, selecionado, exclusao_manual");
  query = alvo.orcamentoId
    ? query.eq("orcamento_id", alvo.orcamentoId)
    : query.eq("campanha_id", alvo.campanhaChaveId);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map((row) => ({
    colaboradorId: String(row.colaborador_id),
    selecionado: row.selecionado !== false,
    exclusaoManual: row.exclusao_manual === true,
  }));
}

async function removerSelecaoInativa(
  alvo: AlvoListaColaboradores,
  ativosIds: string[]
): Promise<void> {
  const admin = createAdminClient();
  let query = admin.from("riscos_lista_colaboradores").delete();
  query = alvo.orcamentoId
    ? query.eq("orcamento_id", alvo.orcamentoId)
    : query.eq("campanha_id", alvo.campanhaChaveId);
  if (ativosIds.length > 0) {
    query = query.not("colaborador_id", "in", `(${ativosIds.join(",")})`);
  }
  const { error } = await query;
  if (error) throw error;
}

async function lerParticipantes(
  campanhaId: string
): Promise<ParticipanteListaExistente[]> {
  const admin = createAdminClient();
  const selectComId =
    "id, colaborador_id, nome_completo, cpf, data_nascimento, cargo, status, removido_em";
  const primeira = await admin
    .from("riscos_campanha_participantes")
    .select(selectComId)
    .eq("campanha_id", campanhaId);
  const { data, error } = /colaborador_id/i.test(primeira.error?.message ?? "")
    ? await admin
        .from("riscos_campanha_participantes")
        .select(
          "id, nome_completo, cpf, data_nascimento, cargo, status, removido_em"
        )
        .eq("campanha_id", campanhaId)
    : primeira;
  if (error) throw error;
  return (data ?? []).map((item) => {
    const row = item as {
      id: string;
      colaborador_id?: string | null;
      nome_completo?: string | null;
      cpf?: string | null;
      data_nascimento?: string | null;
      cargo?: string | null;
      status?: string | null;
      removido_em?: string | null;
    };
    return {
      id: String(row.id),
      colaboradorId: row.colaborador_id ? String(row.colaborador_id) : null,
      nome: String(row.nome_completo ?? ""),
      cpf: String(row.cpf ?? ""),
      dataNascimento: row.data_nascimento
        ? String(row.data_nascimento).slice(0, 10)
        : null,
      cargo: row.cargo ? String(row.cargo) : null,
      status: String(row.status ?? "pendente"),
      removidoEm: row.removido_em ? String(row.removido_em) : null,
    };
  });
}

function linhasCongeladas(
  participantes: ParticipanteListaExistente[]
): LinhaConferenciaPesquisa[] {
  return montarLinhasConferencia({
    pessoas: participantes
      .filter((item) => !item.removidoEm && item.status !== "removido")
      .map((item) => ({
        colaboradorId: item.colaboradorId || item.id,
        nome: item.nome,
        cpf: item.cpf,
        dataNascimento: item.dataNascimento,
        cargo: item.cargo ?? "",
      })),
    selecao: [],
  });
}

async function assertPodeAlterar(alvo: AlvoListaColaboradores): Promise<void> {
  await assertProcessoRiscosNaoCanceladoNoServidor({
    orcamentoId: alvo.orcamentoId,
    campanhaId: alvo.campanhaId,
  });
  await assertProcessoRiscosNaoPausadoNoServidor({
    orcamentoId: alvo.orcamentoId,
    campanhaId: alvo.campanhaId,
  });
  const participantes = alvo.campanhaId
    ? await lerParticipantes(alvo.campanhaId)
    : [];
  if (
    listaPesquisaCongelada({
      campanhaStatus: alvo.campanhaStatus,
      participantes,
    })
  ) {
    throw new Error(MSG_LISTA_CONGELADA);
  }
}

export async function resumirListaColaboradores(input: {
  orcamentoId?: string | null;
  campanhaId?: string | null;
}): Promise<{ totalAtivos: number; confirmada: boolean; congelada: boolean }> {
  const alvo = await resolverAlvoListaColaboradores(input);
  const ativos = await listarAtivos(alvo.clienteId);
  const confirmacao = await lerConfirmacao(alvo);
  const participantes = alvo.campanhaId
    ? await lerParticipantes(alvo.campanhaId)
    : [];
  return {
    totalAtivos: ativos.length,
    confirmada: confirmacao.confirmada,
    congelada: listaPesquisaCongelada({
      campanhaStatus: alvo.campanhaStatus,
      participantes,
    }),
  };
}

export async function reconciliarListaColaboradores(input: {
  orcamentoId?: string | null;
  campanhaId?: string | null;
}): Promise<ConferenciaListaColaboradores> {
  const alvo = await resolverAlvoListaColaboradores(input);
  const ativos = await listarAtivos(alvo.clienteId);
  const participantes = alvo.campanhaId
    ? await lerParticipantes(alvo.campanhaId)
    : [];
  const congelada = listaPesquisaCongelada({
    campanhaStatus: alvo.campanhaStatus,
    participantes,
  });

  if (congelada) {
    const confirmacao = await lerConfirmacao(alvo);
    return {
      clienteId: alvo.clienteId,
      totalAtivos: ativos.length,
      linhas: linhasCongeladas(participantes),
      confirmada: confirmacao.confirmada || true,
      reconfirmacaoNecessaria: false,
      congelada: true,
      mensagem: MSG_LISTA_CONGELADA,
    };
  }

  const fichas = await garantirFichas(alvo.clienteId, ativos);
  const recuperados = await nascimentosRecuperadosDoCliente(alvo.clienteId, ativos);
  const pessoas = pessoasDosAtivos(ativos, fichas, recuperados);
  const selecaoAtual = await lerSelecao(alvo);
  const selecao = selecaoAposAtualizacao({
    ativosIds: pessoas.map((pessoa) => pessoa.colaboradorId),
    selecao: selecaoAtual,
  });
  if (selecao.length !== selecaoAtual.length) {
    await removerSelecaoInativa(
      alvo,
      pessoas.map((pessoa) => pessoa.colaboradorId)
    );
  }
  const linhas = montarLinhasConferencia({ pessoas, selecao });
  const hashAtual = hashListaSelecionada(linhas);
  const confirmacao = await lerConfirmacao(alvo);
  const obsoleta = confirmacaoFicouObsoleta({
    confirmada: confirmacao.confirmada,
    hashConfirmado: confirmacao.hash,
    hashAtual,
  });
  if (obsoleta) {
    await gravarConfirmacao(alvo, {
      lista_confirmada: false,
      lista_confirmada_em: null,
      lista_confirmada_por: null,
      lista_confirmacao_hash: null,
    });
  }

  return {
    clienteId: alvo.clienteId,
    totalAtivos: ativos.length,
    linhas,
    confirmada: obsoleta ? false : confirmacao.confirmada,
    reconfirmacaoNecessaria: obsoleta,
    congelada: false,
    mensagem: ativos.length === 0 ? MSG_SEM_COLABORADORES_ATIVOS : null,
  };
}

export async function salvarSelecaoColaboradorPesquisa(
  input: {
    orcamentoId?: string | null;
    campanhaId?: string | null;
    colaboradorId: string;
    selecionado: boolean;
  },
  actor?: AuditoriaUsuarioContext
): Promise<ConferenciaListaColaboradores> {
  const alvo = await resolverAlvoListaColaboradores(input);
  await assertPodeAlterar(alvo);
  const colaboradorId = input.colaboradorId.trim();
  if (!colaboradorId) throw new Error("Colaborador inválido.");

  const admin = createAdminClient();
  const { data: ficha, error: fichaErr } = await admin
    .from("cliente_colaboradores")
    .select("id")
    .eq("id", colaboradorId)
    .eq("cliente_id", alvo.clienteId)
    .maybeSingle();
  if (fichaErr) throw fichaErr;
  if (!ficha) throw new Error("Colaborador não encontrado neste cliente.");

  let busca = admin
    .from("riscos_lista_colaboradores")
    .select("id")
    .eq("colaborador_id", colaboradorId);
  busca = alvo.orcamentoId
    ? busca.eq("orcamento_id", alvo.orcamentoId)
    : busca.eq("campanha_id", alvo.campanhaChaveId);
  const { data: existente, error: buscaErr } = await busca.maybeSingle();
  if (buscaErr) throw buscaErr;

  const payload = {
    selecionado: input.selecionado,
    exclusao_manual: !input.selecionado,
  };
  if (existente?.id) {
    const { error } = await admin
      .from("riscos_lista_colaboradores")
      .update(payload)
      .eq("id", existente.id);
    if (error) throw error;
  } else {
    const { error } = await admin.from("riscos_lista_colaboradores").insert({
      orcamento_id: alvo.orcamentoId,
      campanha_id: alvo.campanhaChaveId,
      colaborador_id: colaboradorId,
      ...payload,
    });
    if (error) throw error;
  }

  await gravarConfirmacao(alvo, {
    lista_confirmada: false,
    lista_confirmada_em: null,
    lista_confirmada_por: null,
    lista_confirmacao_hash: null,
  });
  void actor;
  return reconciliarListaColaboradores(input);
}

async function gerarCodigoParticipante(): Promise<string> {
  const admin = createAdminClient();
  for (let tentativa = 0; tentativa < 12; tentativa += 1) {
    const codigo = gerarCodigoAcessoParticipante(8);
    const { data, error } = await admin
      .from("riscos_campanha_participantes")
      .select("id")
      .eq("codigo_acesso", codigo)
      .maybeSingle();
    if (error) throw error;
    if (!data) return codigo;
  }
  throw new Error("Não foi possível gerar o identificador do participante.");
}

async function sincronizarParticipantes(
  alvo: AlvoListaColaboradores,
  desejados: PessoaListaPesquisa[],
  usuarioNome: string | null
): Promise<void> {
  if (!alvo.campanhaId) return;
  const admin = createAdminClient();
  const existentes = await lerParticipantes(alvo.campanhaId);
  if (
    listaPesquisaCongelada({
      campanhaStatus: alvo.campanhaStatus,
      participantes: existentes,
    })
  ) {
    throw new Error(MSG_LISTA_CONGELADA);
  }

  const plano = planejarSincronizacaoParticipantes({ desejados, existentes });
  const agora = new Date().toISOString();

  for (const item of plano.remover) {
    const { error } = await admin
      .from("riscos_campanha_participantes")
      .update({
        status: "removido",
        removido_em: agora,
        removido_por: usuarioNome,
        motivo_remocao: "Retirado da lista confirmada da pesquisa.",
      })
      .eq("id", item.participanteId)
      .eq("campanha_id", alvo.campanhaId);
    if (error) throw error;
  }

  for (const item of plano.atualizar) {
    const desejado = item.desejado;
    const { error } = await admin
      .from("riscos_campanha_participantes")
      .update({
        colaborador_id: desejado.colaboradorId,
        nome_completo: desejado.nome,
        cpf: normalizeCpfDigits(desejado.cpf),
        data_nascimento: parseDataNascimentoBr(desejado.dataNascimento),
        cargo: desejado.cargo,
        origem: "cadastro_cliente",
        ...(item.reativar
          ? {
              status: "pendente",
              removido_em: null,
              removido_por: null,
              motivo_remocao: null,
            }
          : {}),
      })
      .eq("id", item.participanteId)
      .eq("campanha_id", alvo.campanhaId);
    if (error) throw error;
  }

  for (const desejado of plano.inserir) {
    const codigo = await gerarCodigoParticipante();
    const { error } = await admin.from("riscos_campanha_participantes").insert({
      campanha_id: alvo.campanhaId,
      orcamento_id: alvo.orcamentoId,
      cliente_id: alvo.clienteId,
      colaborador_id: desejado.colaboradorId,
      nome_completo: desejado.nome,
      cpf: normalizeCpfDigits(desejado.cpf),
      data_nascimento: parseDataNascimentoBr(desejado.dataNascimento),
      cargo: desejado.cargo,
      status: "pendente",
      codigo_acesso: codigo,
      origem: "cadastro_cliente",
      criado_por: usuarioNome,
    });
    if (error) throw error;
  }

  const depois = await lerParticipantes(alvo.campanhaId);
  const ativos = depois.filter(
    (item) => !item.removidoEm && item.status !== "removido"
  );
  const ids = new Set(ativos.map((item) => item.colaboradorId));
  if (ativos.length !== desejados.length) {
    throw new Error(
      "A lista de participantes não ficou igual à confirmação. Tente confirmar de novo."
    );
  }
  for (const desejado of desejados) {
    if (!ids.has(desejado.colaboradorId)) {
      throw new Error(
        "A lista de participantes não ficou igual à confirmação. Tente confirmar de novo."
      );
    }
  }
}

export async function confirmarListaColaboradores(
  input: {
    orcamentoId?: string | null;
    campanhaId?: string | null;
  },
  actor?: AuditoriaUsuarioContext
): Promise<ConferenciaListaColaboradores> {
  const alvo = await resolverAlvoListaColaboradores(input);
  await assertPodeAlterar(alvo);
  const conferencia = await reconciliarListaColaboradores(input);
  if (conferencia.congelada) throw new Error(MSG_LISTA_CONGELADA);

  const validacao = validarConfirmacaoLista(conferencia.linhas);
  if (!validacao.ok) {
    const erro = new Error(validacao.mensagem) as Error & {
      detalhes?: unknown;
    };
    erro.detalhes = validacao;
    throw erro;
  }

  const desejados = selecionadosCompletos(conferencia.linhas);
  const usuarioNome = actor?.usuarioNome?.trim() || null;
  if (alvo.campanhaId) {
    await sincronizarParticipantes(alvo, desejados, usuarioNome);
  }

  const hash = hashListaSelecionada(conferencia.linhas);
  const agora = new Date().toISOString();
  await gravarConfirmacao(alvo, {
    lista_confirmada: true,
    lista_confirmada_em: agora,
    lista_confirmada_por: usuarioNome,
    lista_confirmacao_hash: hash,
  });

  await registrarAuditoriaServer({
    contexto: actor,
    modulo: AUDITORIA_MODULOS.riscos_psicossociais,
    acao: AUDITORIA_ACOES.riscos_lista_colaboradores_confirmada,
    registroId: alvo.orcamentoId ?? alvo.campanhaId,
    registroNome: alvo.empresaNome,
    descricao: `${usuarioNome ?? "Sistema"} confirmou a lista de ${desejados.length} colaborador(es) da pesquisa de ${alvo.empresaNome}.`,
    dadosDepois: {
      quantidade: desejados.length,
      colaborador_ids: desejados.map((item) => item.colaboradorId),
    },
  });

  return {
    ...conferencia,
    confirmada: true,
    reconfirmacaoNecessaria: false,
    mensagem: null,
  };
}

export async function preencherParticipantesDaListaConfirmada(input: {
  orcamentoId: string;
  campanhaId: string;
  clienteId: string | null;
  empresaNome: string;
  actor?: AuditoriaUsuarioContext;
}): Promise<void> {
  const alvo = await resolverAlvoListaColaboradores({
    orcamentoId: input.orcamentoId,
  });
  const confirmacao = await lerConfirmacao(alvo);
  if (!confirmacao.confirmada) return;

  const conferencia = await reconciliarListaColaboradores({
    orcamentoId: input.orcamentoId,
  });
  if (!conferencia.confirmada) {
    throw new Error(MSG_CONFIRME_NOVAMENTE);
  }
  const validacao = validarConfirmacaoLista(conferencia.linhas);
  if (!validacao.ok) throw new Error(validacao.mensagem);
  await sincronizarParticipantes(
    { ...alvo, campanhaId: input.campanhaId, campanhaStatus: "em_preparacao" },
    selecionadosCompletos(conferencia.linhas),
    input.actor?.usuarioNome?.trim() || null
  );
}

export async function enriquecerColaboradoresComCadastro(
  clienteId: string,
  linhas: ClienteColaboradorLinha[]
): Promise<ColaboradorCadastroAdmin[]> {
  const ativos = linhas.filter((linha) => isSituacaoEquipeAtual(linha.situacao));
  const fichas = await garantirFichas(clienteId, ativos);
  const demais = await lerFichasExistentes(
    clienteId,
    linhas
      .filter((linha) => !fichas.has(vinculoDaLinha(linha)))
      .map((linha) => vinculoDaLinha(linha))
  );
  for (const [vinculo, ficha] of Array.from(demais.entries())) {
    fichas.set(vinculo, ficha);
  }
  const recuperados = await nascimentosRecuperadosDoCliente(clienteId, linhas);
  return linhas.map((linha) => {
    const vinculo = vinculoDaLinha(linha);
    const ficha = fichas.get(vinculo);
    const recuperado = recuperados.get(linha.id);
    if (!ficha || !isSituacaoEquipeAtual(linha.situacao)) {
      const fichaNascimento = parseDataNascimentoBr(ficha?.dataNascimento ?? null);
      return {
        ...linha,
        colaboradorId: ficha?.id ?? linha.colaboradorId ?? null,
        dataNascimento: fichaNascimento ?? recuperado?.iso ?? null,
        nascimentoConflito: fichaNascimento ? false : recuperado?.conflito === true,
        nomeCadastro: linha.nome,
        cpfCadastro: linha.cpfDigits,
        cargoCadastro: linha.cargo,
      };
    }
    const dados = exibirDadosColaboradorPesquisa({
      nomeConsolidado: linha.nome,
      cpfVinculo: linha.cpfDigits || vinculo,
      cargoConsolidado: linha.cargo,
      ficha,
    });
    return {
      ...linha,
      colaboradorId: ficha.id,
      dataNascimento:
        parseDataNascimentoBr(dados.dataNascimento) ?? recuperado?.iso ?? null,
      nascimentoConflito: parseDataNascimentoBr(dados.dataNascimento)
        ? false
        : recuperado?.conflito === true,
      nomeCadastro: dados.nome,
      cpfCadastro: dados.cpf,
      cargoCadastro: dados.cargo,
    };
  });
}

/**
 * Acompanha o colaborador quando o cadastro corrige o CPF.
 * O identificador da ficha não muda; a chave de encontro passa a ser a linha nova.
 * Nome, CPF e cargo continuam vindo da relação consolidada.
 */
export async function sincronizarFichaAposEdicao(input: {
  clienteId: string;
  vinculoAnterior: string;
  colaboradorId?: string | null;
  dataNascimento: string | null;
  linhas: ClienteColaboradorLinha[];
  cadastroId?: string | null;
  cpfNovo?: string | null;
}): Promise<void> {
  const admin = createAdminClient();
  const vinculoAnterior = input.vinculoAnterior.trim();
  let fichaId = String(input.colaboradorId ?? "").trim();
  if (!fichaId && vinculoAnterior) {
    const { data, error } = await admin
      .from("cliente_colaboradores")
      .select("id")
      .eq("cliente_id", input.clienteId)
      .eq("cpf_vinculo", vinculoAnterior)
      .maybeSingle();
    if (error) throw error;
    fichaId = data?.id ? String(data.id) : "";
  }

  const cpfNovo = normalizeCpfDigits(input.cpfNovo);
  const cadastroId = String(input.cadastroId ?? "").trim();
  const linha =
    (cadastroId
      ? input.linhas.find((item) => item.cadastroId === cadastroId)
      : undefined) ??
    (cpfNovo
      ? input.linhas.find((item) => item.cpfDigits === cpfNovo)
      : undefined) ??
    (vinculoAnterior
      ? input.linhas.find((item) => item.id === vinculoAnterior)
      : undefined) ??
    null;
  const vinculoNovo = linha ? vinculoDaLinha(linha) : vinculoAnterior;
  if (!vinculoNovo) return;

  if (!fichaId) {
    const { error } = await admin.from("cliente_colaboradores").insert({
      cliente_id: input.clienteId,
      cpf_vinculo: vinculoNovo,
      data_nascimento: input.dataNascimento,
    });
    if (error && error.code !== "23505") throw error;
    return;
  }

  const { error } = await admin
    .from("cliente_colaboradores")
    .update({
      cpf_vinculo: vinculoNovo,
      data_nascimento: input.dataNascimento,
    })
    .eq("id", fichaId)
    .eq("cliente_id", input.clienteId);
  if (error) throw error;
}
