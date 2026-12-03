/**
 * Conferência dos colaboradores da pesquisa psicossocial.
 * A situação (ativo) vem da relação consolidada de Clientes.
 * A seleção é da edição da pesquisa e não altera o cadastro.
 */

import { isValidCPF, normalizeCpfDigits } from "@/lib/cpf";
import { parseDataNascimentoBr } from "@/lib/date-br";
import { isPesquisaEfetivamenteAberta } from "@/lib/riscos-campanha";

export const MSG_SEM_COLABORADORES_ATIVOS =
  "Não há colaboradores ativos neste cliente. Cadastre os colaboradores em Clientes para montar a lista da pesquisa.";

export const MSG_LISTA_SEM_SELECIONADOS =
  "Selecione pelo menos um colaborador para confirmar a lista da pesquisa.";

export const MSG_LISTA_CONGELADA =
  "A pesquisa já foi iniciada. A composição e os dados desta edição permanecem como foram registrados.";

export const MSG_CONFIRME_NOVAMENTE =
  "A lista dos colaboradores selecionados mudou. Confirme novamente antes de continuar.";

export const CAMPOS_LISTA_PESQUISA = [
  "nome_completo",
  "cpf",
  "data_nascimento",
  "cargo",
] as const;

export type CampoListaPesquisa = (typeof CAMPOS_LISTA_PESQUISA)[number];

export const CAMPO_LISTA_PESQUISA_LABEL: Record<CampoListaPesquisa, string> = {
  nome_completo: "Nome completo",
  cpf: "CPF",
  data_nascimento: "Data de nascimento",
  cargo: "Cargo",
};

export type SelecaoColaboradorPesquisa = {
  colaboradorId: string;
  selecionado: boolean;
  exclusaoManual: boolean;
};

export type PessoaListaPesquisa = {
  colaboradorId: string;
  nome: string;
  cpf: string;
  dataNascimento: string | null;
  cargo: string;
  /** Datas diferentes entre campanhas. A lista não escolhe uma delas. */
  nascimentoConflito?: boolean;
};

export type LinhaConferenciaPesquisa = PessoaListaPesquisa & {
  selecionado: boolean;
  exclusaoManual: boolean;
  camposFaltantes: CampoListaPesquisa[];
  /** Posição 1-based na lista exibida, depois da ordenação por nome. */
  linha: number;
};

export type ErroConfirmacaoLista = {
  linha: number;
  colaboradorId: string;
  nome: string;
  campos: CampoListaPesquisa[];
};

export type FichaColaboradorCadastro = {
  id: string;
  cpfVinculo: string;
  nome: string | null;
  cargo: string | null;
  cpfCadastro: string | null;
  dataNascimento: string | null;
  cadastroEditadoEm: string | null;
};

export type ParticipanteListaExistente = {
  id: string;
  colaboradorId: string | null;
  nome: string;
  cpf: string;
  dataNascimento: string | null;
  cargo: string | null;
  status: string;
  removidoEm: string | null;
};

export type PlanoSincronizacaoParticipantes = {
  atualizar: Array<{
    participanteId: string;
    desejado: PessoaListaPesquisa;
    reativar: boolean;
  }>;
  inserir: PessoaListaPesquisa[];
  remover: Array<{ participanteId: string }>;
};

export function cargoCadastroUtil(cargo: string | null | undefined): string {
  const texto = String(cargo ?? "").replace(/\s+/g, " ").trim();
  if (!texto || texto === "—" || texto === "-" || texto === "–") return "";
  return texto;
}

export function vinculoEstavelDeCpf(
  cpf: string | null | undefined,
  nome: string | null | undefined
): string {
  const digits = normalizeCpfDigits(cpf);
  if (digits) return digits;
  const nomeChave = String(nome ?? "")
    .trim()
    .toLocaleLowerCase("pt-BR")
    .replace(/\s+/g, "-");
  return `sem-cpf:${nomeChave || "sem-nome"}`;
}

export function exibirDadosColaboradorPesquisa(input: {
  nomeConsolidado: string;
  cpfVinculo: string;
  cargoConsolidado: string;
  ficha: FichaColaboradorCadastro;
}): Pick<PessoaListaPesquisa, "nome" | "cpf" | "dataNascimento" | "cargo"> {
  if (input.ficha.cadastroEditadoEm) {
    const cpfEditado = String(input.ficha.cpfCadastro ?? "").trim();
    return {
      nome: String(input.ficha.nome ?? "").replace(/\s+/g, " ").trim(),
      cpf: cpfEditado || input.cpfVinculo,
      dataNascimento: input.ficha.dataNascimento,
      cargo: cargoCadastroUtil(input.ficha.cargo),
    };
  }
  return {
    nome: String(input.nomeConsolidado ?? "").replace(/\s+/g, " ").trim(),
    cpf: input.cpfVinculo,
    dataNascimento: input.ficha.dataNascimento,
    cargo: cargoCadastroUtil(input.cargoConsolidado),
  };
}

export function camposFaltantesListaPesquisa(
  pessoa: Pick<PessoaListaPesquisa, "nome" | "cpf" | "dataNascimento" | "cargo">
): CampoListaPesquisa[] {
  const faltantes: CampoListaPesquisa[] = [];
  if (!pessoa.nome.trim()) faltantes.push("nome_completo");
  if (!isValidCPF(pessoa.cpf)) faltantes.push("cpf");
  if (!parseDataNascimentoBr(pessoa.dataNascimento)) {
    faltantes.push("data_nascimento");
  }
  if (!cargoCadastroUtil(pessoa.cargo)) faltantes.push("cargo");
  return faltantes;
}

function compararNome(a: string, b: string): number {
  return a.localeCompare(b, "pt-BR", { sensitivity: "base" });
}

/**
 * Primeira conferência (sem linhas salvas) seleciona todos os ativos.
 * Linha ausente na seleção continua selecionada (admissão nova).
 * Exclusão manual permanece só para quem continua na relação ativa.
 */
export function montarLinhasConferencia(input: {
  pessoas: PessoaListaPesquisa[];
  selecao: readonly SelecaoColaboradorPesquisa[];
}): LinhaConferenciaPesquisa[] {
  const porId = new Map(
    input.selecao.map((item) => [item.colaboradorId, item])
  );
  const linhas = input.pessoas
    .map((pessoa) => {
      const salva = porId.get(pessoa.colaboradorId);
      const selecionado = salva ? salva.selecionado : true;
      return {
        ...pessoa,
        selecionado,
        exclusaoManual: salva?.exclusaoManual === true && !selecionado,
        camposFaltantes: camposFaltantesListaPesquisa(pessoa),
        linha: 0,
      };
    })
    .sort((a, b) => compararNome(a.nome, b.nome) || a.colaboradorId.localeCompare(b.colaboradorId));

  return linhas.map((linha, index) => ({ ...linha, linha: index + 1 }));
}

/**
 * Reaplica os dados novos sem reordenar a conferência.
 * A seleção vem da lista atualizada; quem saiu da relação sai da posição.
 */
export function mesclarConferenciaPreservandoOrdem(
  anterior: readonly LinhaConferenciaPesquisa[],
  atualizada: readonly LinhaConferenciaPesquisa[]
): LinhaConferenciaPesquisa[] {
  const porId = new Map(atualizada.map((linha) => [linha.colaboradorId, linha]));
  const usadas = new Set<string>();
  const linhas: LinhaConferenciaPesquisa[] = [];
  for (const linha of anterior) {
    const nova = porId.get(linha.colaboradorId);
    if (!nova) continue;
    linhas.push(nova);
    usadas.add(linha.colaboradorId);
  }
  for (const linha of atualizada) {
    if (usadas.has(linha.colaboradorId)) continue;
    linhas.push(linha);
  }
  return linhas.map((linha, index) => ({ ...linha, linha: index + 1 }));
}

/** Descarta seleção de quem deixou de estar ativo. Mantém exclusão de quem continua. */
export function selecaoAposAtualizacao(input: {
  ativosIds: readonly string[];
  selecao: readonly SelecaoColaboradorPesquisa[];
}): SelecaoColaboradorPesquisa[] {
  const ativos = new Set(input.ativosIds);
  return input.selecao.filter((item) => ativos.has(item.colaboradorId));
}

export function hashListaSelecionada(
  linhas: readonly Pick<
    LinhaConferenciaPesquisa,
    "colaboradorId" | "nome" | "cpf" | "dataNascimento" | "cargo" | "selecionado"
  >[]
): string {
  const selecionados = linhas
    .filter((linha) => linha.selecionado)
    .map((linha) => ({
      id: linha.colaboradorId,
      nome: linha.nome.trim(),
      cpf: normalizeCpfDigits(linha.cpf),
      nascimento: parseDataNascimentoBr(linha.dataNascimento) ?? "",
      cargo: cargoCadastroUtil(linha.cargo),
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
  return JSON.stringify(selecionados);
}

export function confirmacaoFicouObsoleta(input: {
  confirmada: boolean;
  hashConfirmado: string | null;
  hashAtual: string;
}): boolean {
  if (!input.confirmada) return false;
  return (input.hashConfirmado ?? "") !== input.hashAtual;
}

export function validarConfirmacaoLista(
  linhas: readonly LinhaConferenciaPesquisa[]
):
  | { ok: true }
  | {
      ok: false;
      codigo: "sem_ativos" | "sem_selecionados" | "incompletos";
      mensagem: string;
      erros: ErroConfirmacaoLista[];
    } {
  if (linhas.length === 0) {
    return {
      ok: false,
      codigo: "sem_ativos",
      mensagem: MSG_SEM_COLABORADORES_ATIVOS,
      erros: [],
    };
  }

  const selecionados = linhas.filter((linha) => linha.selecionado);
  if (selecionados.length === 0) {
    return {
      ok: false,
      codigo: "sem_selecionados",
      mensagem: MSG_LISTA_SEM_SELECIONADOS,
      erros: [],
    };
  }

  const erros: ErroConfirmacaoLista[] = selecionados
    .filter((linha) => linha.camposFaltantes.length > 0)
    .map((linha) => ({
      linha: linha.linha,
      colaboradorId: linha.colaboradorId,
      nome: linha.nome.trim(),
      campos: linha.camposFaltantes,
    }));

  if (erros.length === 0) return { ok: true };

  const detalhe = erros
    .map((erro) => {
      const quem = erro.nome ? `${erro.nome}` : "sem nome";
      const campos = erro.campos
        .map((campo) => CAMPO_LISTA_PESQUISA_LABEL[campo])
        .join(", ");
      return `Linha ${erro.linha} (${quem}): ${campos}.`;
    })
    .join(" ");

  return {
    ok: false,
    codigo: "incompletos",
    mensagem: `Complete os dados dos colaboradores selecionados antes de confirmar. ${detalhe}`,
    erros,
  };
}

export function listaPesquisaCongelada(input: {
  campanhaStatus?: string | null;
  participantes?: readonly Pick<
    ParticipanteListaExistente,
    "status" | "removidoEm"
  >[];
}): boolean {
  if (isPesquisaEfetivamenteAberta(input.campanhaStatus)) return true;
  return (input.participantes ?? []).some((participante) => {
    if (participante.removidoEm) return false;
    return participante.status !== "pendente" && participante.status !== "removido";
  });
}

function participanteAtivo(
  participante: ParticipanteListaExistente
): boolean {
  return !participante.removidoEm && participante.status !== "removido";
}

/**
 * Atualiza a mesma pesquisa sem duplicar.
 * Casa pelo identificador do colaborador e, só na falta dele, pelo CPF.
 */
export function planejarSincronizacaoParticipantes(input: {
  desejados: readonly PessoaListaPesquisa[];
  existentes: readonly ParticipanteListaExistente[];
}): PlanoSincronizacaoParticipantes {
  const usados = new Set<string>();
  const atualizar: PlanoSincronizacaoParticipantes["atualizar"] = [];
  const inserir: PessoaListaPesquisa[] = [];

  for (const desejado of input.desejados) {
    const porId = input.existentes.find(
      (item) =>
        item.colaboradorId === desejado.colaboradorId && !usados.has(item.id)
    );
    const cpf = normalizeCpfDigits(desejado.cpf);
    const porCpf = input.existentes.find(
      (item) =>
        !usados.has(item.id) && normalizeCpfDigits(item.cpf) === cpf && cpf.length === 11
    );
    const match = porId ?? porCpf;
    if (!match) {
      inserir.push(desejado);
      continue;
    }
    usados.add(match.id);
    const reativar = !participanteAtivo(match);
    const igual =
      !reativar &&
      match.colaboradorId === desejado.colaboradorId &&
      match.nome.trim() === desejado.nome.trim() &&
      normalizeCpfDigits(match.cpf) === cpf &&
      (parseDataNascimentoBr(match.dataNascimento) ?? "") ===
        (parseDataNascimentoBr(desejado.dataNascimento) ?? "") &&
      cargoCadastroUtil(match.cargo) === cargoCadastroUtil(desejado.cargo) &&
      match.status === "pendente";
    if (!igual) {
      atualizar.push({
        participanteId: match.id,
        desejado,
        reativar,
      });
    }
  }

  const remover = input.existentes
    .filter(
      (item) =>
        participanteAtivo(item) &&
        !usados.has(item.id) &&
        item.status === "pendente"
    )
    .map((item) => ({ participanteId: item.id }));

  return { atualizar, inserir, remover };
}

export function selecionadosCompletos(
  linhas: readonly LinhaConferenciaPesquisa[]
): PessoaListaPesquisa[] {
  return linhas
    .filter((linha) => linha.selecionado && linha.camposFaltantes.length === 0)
    .map((linha) => ({
      colaboradorId: linha.colaboradorId,
      nome: linha.nome.trim(),
      cpf: normalizeCpfDigits(linha.cpf),
      dataNascimento: parseDataNascimentoBr(linha.dataNascimento) ?? "",
      cargo: cargoCadastroUtil(linha.cargo),
    }));
}
