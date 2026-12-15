/**
 * Preenchimento da Lista de funcionários a partir da relação de Clientes.
 * Só vaga realmente livre recebe colaborador ainda não vinculado.
 * Se houver mais candidatos do que vagas livres, ninguém é escolhido automaticamente.
 * Vaga ocupada, programada, agendada, reservada ou em revisão permanece no mesmo ID.
 */

import {
  vagaComprometidaResidual,
  vagaTemColaboradorVinculado,
  vagaTemReservaValida,
} from "@/lib/contrato-vagas";
import { isValidCPF, normalizeCpfDigits } from "@/lib/cpf";

export type ColaboradorListaCliente = {
  id: string;
  cadastroId?: string | null;
  nome: string;
  cpfDigits: string;
  cargo: string;
  situacao: "ativo" | "demitido";
};

export type VagaListaCliente = {
  indice: number;
  vagaId?: string | null;
  status: string;
  colaborador: string | null;
  colaboradorCpf: string | null;
  colaboradorOrigemId: string | null;
  agendamentoId?: string | null;
  periodicoFuturoId?: string | null;
  creditoAsoId?: string | null;
};

export type AtribuicaoListaCliente = {
  indice: number;
  vagaId: string | null;
  nome: string;
  cpfDigits: string;
  cargo: string;
  origemId: string;
};

export type ResultadoUsoListaCliente =
  | {
      ok: true;
      atribuicoes: AtribuicaoListaCliente[];
      mensagem: string | null;
      /** Colaboradores da lista que não couberam nas vagas livres. */
      omitidos: number;
    }
  | { ok: false; mensagem: string };

export function mensagemQuantidadeListaCliente(
  ativos: number,
  contratada: number
): string {
  const lista =
    ativos === 1 ? "1 colaborador ativo" : `${ativos} colaboradores ativos`;
  return `A lista do cliente tem ${lista} e este contrato prevê ${contratada}. Revise a lista em Clientes → Colaboradores e tente novamente.`;
}

export const MENSAGEM_LISTA_SEM_CPF =
  "A lista do cliente tem colaborador ativo sem CPF. A vaga do contrato exige um CPF válido. Complete o cadastro em Clientes → Colaboradores e tente novamente.";

export const MENSAGEM_LISTA_NAO_APLICADA =
  "As vagas já preenchidas, programadas ou agendadas foram mantidas. A lista não foi aplicada porque isso duplicaria colaboradores ou ocuparia vagas extras. Revise a lista em Clientes → Colaboradores.";

export const MENSAGEM_LISTA_JA_VINCULADA =
  "As vagas deste contrato já estão vinculadas a estes colaboradores. Nenhum colaborador foi duplicado.";

export function mensagemCandidatosAcimaDasVagasLivres(
  candidatos: number,
  livres: number
): string {
  const pessoas =
    candidatos === 1
      ? "1 colaborador ativo ainda sem vaga"
      : `${candidatos} colaboradores ativos ainda sem vaga`;
  const vagas = livres === 1 ? "1 vaga livre" : `${livres} vagas livres`;
  return `Há ${pessoas} e ${vagas}. Escolha cada colaborador em Definir colaborador. Nenhuma pessoa foi escolhida automaticamente.`;
}

export function mensagemPreviaPreenchimentoLista(
  atribuicoes: AtribuicaoListaCliente[]
): string {
  const linhas = atribuicoes
    .slice()
    .sort((a, b) => a.indice - b.indice)
    .map((item) => `Vaga ${item.indice}: ${item.nome}`);
  return `${linhas.join(". ")}. A seleção só é gravada ao clicar em Salvar lista.`;
}

export function mensagemBloqueioSalvarListaCliente(
  ativos: number,
  contratada: number
): string | null {
  if (ativos > contratada) {
    return mensagemQuantidadeListaCliente(ativos, contratada);
  }
  return null;
}

export function mensagemListaIncompleta(
  incluidos: number,
  omitidos: number
): string {
  const incluidosTxt =
    incluidos === 0
      ? "Nenhum colaborador da lista pôde ser incluído"
      : incluidos === 1
        ? "1 colaborador da lista pôde ser incluído"
        : `${incluidos} colaboradores da lista puderam ser incluídos`;
  const omitidosTxt =
    omitidos === 1 ? "1 não coube" : `${omitidos} não couberam`;
  return `${incluidosTxt}. ${omitidosTxt} porque as vagas já preenchidas, comprometidas, programadas ou agendadas foram mantidas.`;
}

export function origemDoColaboradorLista(
  colaborador: ColaboradorListaCliente
): string {
  return origemDoColaborador(colaborador);
}

function origemDoColaborador(colaborador: ColaboradorListaCliente): string {
  const cadastroId = String(colaborador.cadastroId ?? "").trim();
  if (cadastroId) return cadastroId;
  return colaborador.id;
}

export function vagaListaRealmenteLivre(vaga: VagaListaCliente): boolean {
  return !vagaOcupada(vaga);
}

function vagaOcupada(vaga: VagaListaCliente): boolean {
  const sinais = {
    status: vaga.status,
    colaborador: vaga.colaborador,
    colaboradorCpf: vaga.colaboradorCpf,
    colaboradorOrigemId: vaga.colaboradorOrigemId,
    agendamentoId: vaga.agendamentoId,
    periodicoFuturoId: vaga.periodicoFuturoId,
    creditoAsoId: vaga.creditoAsoId,
  };
  if (vagaComprometidaResidual(sinais)) return false;
  if (vagaTemColaboradorVinculado(sinais) || vagaTemReservaValida(sinais)) {
    return true;
  }
  return vaga.status !== "aberta";
}

function vagaCorresponde(
  vaga: VagaListaCliente,
  colaborador: ColaboradorListaCliente
): boolean {
  const origem = String(vaga.colaboradorOrigemId ?? "").trim();
  const cadastroId = String(colaborador.cadastroId ?? "").trim();
  if (origem && cadastroId && origem === cadastroId) return true;
  if (origem && origem === colaborador.id) return true;
  const cpfVaga = normalizeCpfDigits(vaga.colaboradorCpf);
  const cpf = normalizeCpfDigits(colaborador.cpfDigits);
  return isValidCPF(cpf) && cpfVaga === cpf;
}

function marcarOcupantes(
  vagas: VagaListaCliente[],
  ativos: ColaboradorListaCliente[]
): Set<string> {
  const usados = new Set<string>();
  for (const vaga of vagas.filter(vagaOcupada)) {
    const pessoa = ativos.find(
      (item) => !usados.has(origemDoColaborador(item)) && vagaCorresponde(vaga, item)
    );
    if (!pessoa) continue;
    usados.add(origemDoColaborador(pessoa));
  }
  return usados;
}

function atribuirPessoa(
  vaga: VagaListaCliente,
  pessoa: ColaboradorListaCliente
): AtribuicaoListaCliente {
  return {
    indice: vaga.indice,
    vagaId: vaga.vagaId ?? null,
    nome: pessoa.nome,
    cpfDigits: normalizeCpfDigits(pessoa.cpfDigits),
    cargo: pessoa.cargo === "—" ? "" : pessoa.cargo,
    origemId: origemDoColaborador(pessoa),
  };
}

/**
 * Colaboradores ativos que ainda não ocupam outra vaga deste contrato.
 * A vaga alvo continua podendo mostrar a seleção que já está em revisão nela.
 */
export function colaboradoresParaDefinirVaga(input: {
  colaboradores: ColaboradorListaCliente[];
  vagas: VagaListaCliente[];
  indice: number;
}): ColaboradorListaCliente[] {
  const ativos = input.colaboradores.filter((item) => item.situacao === "ativo");
  const outras = input.vagas.filter((vaga) => vaga.indice !== input.indice);
  const usados = marcarOcupantes(outras, ativos);
  return ativos.filter((item) => !usados.has(origemDoColaborador(item)));
}

/**
 * Compara a lista ativa com as vagas do contrato.
 * Preenche todas as vagas livres só quando cada candidato ainda sem vaga cabe.
 * Mais candidatos do que vagas livres não escolhe ninguém.
 * Ocupante já gravado ou em revisão permanece na própria vaga.
 */
export function avaliarUsoListaColaboradoresCliente(input: {
  colaboradores: ColaboradorListaCliente[];
  quantidadeContratada: number;
  vagas: VagaListaCliente[];
}): ResultadoUsoListaCliente {
  const contratada = Math.max(0, Math.floor(Number(input.quantidadeContratada) || 0));
  const ativos = input.colaboradores.filter((item) => item.situacao === "ativo");
  const porIndice = input.vagas
    .filter((vaga) => vaga.indice >= 1 && vaga.indice <= contratada)
    .slice()
    .sort((a, b) => a.indice - b.indice);
  const livres = porIndice.filter((vaga) => !vagaOcupada(vaga));
  const usados = marcarOcupantes(porIndice, ativos);
  const restantes = ativos.filter(
    (item) => !usados.has(origemDoColaborador(item))
  );

  if (restantes.length === 0) {
    return {
      ok: true,
      atribuicoes: [],
      omitidos: 0,
      mensagem: usados.size > 0 ? MENSAGEM_LISTA_JA_VINCULADA : null,
    };
  }
  if (restantes.length > livres.length) {
    return {
      ok: true,
      atribuicoes: [],
      omitidos: restantes.length,
      mensagem: mensagemCandidatosAcimaDasVagasLivres(
        restantes.length,
        livres.length
      ),
    };
  }
  if (restantes.some((item) => !isValidCPF(normalizeCpfDigits(item.cpfDigits)))) {
    return { ok: false, mensagem: MENSAGEM_LISTA_SEM_CPF };
  }

  const atribuicoes = restantes.map((pessoa, index) =>
    atribuirPessoa(livres[index], pessoa)
  );
  return {
    ok: true,
    omitidos: 0,
    mensagem: mensagemPreviaPreenchimentoLista(atribuicoes),
    atribuicoes,
  };
}

/** Aviso quando a lista da Implantação não consegue ler o cargo atual em Clientes. */
export const MENSAGEM_CARGO_CADASTRO_INDISPONIVEL =
  "Não foi possível ler o cargo atual em Clientes. O cargo antigo da vaga não foi exibido como atual. Use Atualizar lista ou reabra a aba.";

export type VagaCargoExibicao = {
  colaboradorCpf: string | null | undefined;
  colaboradorOrigemId: string | null | undefined;
  cargoNome: string;
};

export function cargoUtilListaCliente(
  cargo: string | null | undefined
): string {
  const texto = String(cargo ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (!texto || texto === "—" || texto === "-" || texto === "–") return "";
  return texto;
}

/**
 * Vaga com vínculo resolvível: ID de origem ou CPF válido.
 * Nome sozinho não conta.
 */
export function vagaTemVinculoResolvivelParaCargo(
  vaga: Pick<VagaCargoExibicao, "colaboradorCpf" | "colaboradorOrigemId">
): boolean {
  if (String(vaga.colaboradorOrigemId ?? "").trim()) return true;
  return isValidCPF(normalizeCpfDigits(vaga.colaboradorCpf));
}

function indiceColaboradoresPorOrigem(
  colaboradores: ColaboradorListaCliente[]
): Map<string, ColaboradorListaCliente> {
  const mapa = new Map<string, ColaboradorListaCliente>();
  for (const pessoa of colaboradores) {
    const cadastroId = String(pessoa.cadastroId ?? "").trim();
    if (cadastroId) mapa.set(cadastroId, pessoa);
    const id = String(pessoa.id ?? "").trim();
    if (id) mapa.set(id, pessoa);
  }
  return mapa;
}

function indiceColaboradoresPorCpf(
  colaboradores: ColaboradorListaCliente[]
): Map<string, ColaboradorListaCliente[]> {
  const mapa = new Map<string, ColaboradorListaCliente[]>();
  for (const pessoa of colaboradores) {
    const cpf = normalizeCpfDigits(pessoa.cpfDigits);
    if (!isValidCPF(cpf)) continue;
    const lista = mapa.get(cpf) ?? [];
    lista.push(pessoa);
    mapa.set(cpf, lista);
  }
  return mapa;
}

/**
 * Resolve o colaborador do cadastro (Clientes) para a vaga.
 * 1) colaborador_origem ↔ cadastroId / id
 * 2) CPF normalizado com correspondência inequívoca na empresa
 * Nunca usa só o nome.
 */
export function resolverColaboradorCadastroDaVaga(
  vaga: Pick<VagaCargoExibicao, "colaboradorCpf" | "colaboradorOrigemId">,
  colaboradores: ColaboradorListaCliente[]
): ColaboradorListaCliente | null {
  const porOrigem = indiceColaboradoresPorOrigem(colaboradores);
  const origem = String(vaga.colaboradorOrigemId ?? "").trim();
  if (origem) {
    const porId = porOrigem.get(origem);
    if (porId) return porId;
  }

  const cpf = normalizeCpfDigits(vaga.colaboradorCpf);
  if (!isValidCPF(cpf)) return null;
  const candidatos = indiceColaboradoresPorCpf(colaboradores).get(cpf) ?? [];
  if (candidatos.length === 1) return candidatos[0];
  return null;
}

/**
 * Para vagas vinculadas, o cargo exibido vem do cadastro atual em Clientes.
 * Não usa o snapshot antigo da vaga/orçamento quando o vínculo resolve.
 */
export function aplicarCargoAtualDoCadastroNasVagas<T extends VagaCargoExibicao>(
  drafts: T[],
  colaboradores: ColaboradorListaCliente[]
): { drafts: T[]; atualizados: number } {
  let atualizados = 0;
  const next = drafts.map((row) => {
    if (!vagaTemVinculoResolvivelParaCargo(row)) return row;
    const pessoa = resolverColaboradorCadastroDaVaga(row, colaboradores);
    if (!pessoa) return row;
    atualizados += 1;
    return {
      ...row,
      cargoNome: cargoUtilListaCliente(pessoa.cargo),
    };
  });
  return { drafts: next, atualizados };
}

/**
 * Se a consulta ao cadastro falhar, não apresentar o cargo antigo da vaga
 * como se fosse o atual.
 */
export function ocultarCargoSnapshotQuandoCadastroIndisponivel<
  T extends VagaCargoExibicao,
>(drafts: T[]): T[] {
  return drafts.map((row) => {
    if (!vagaTemVinculoResolvivelParaCargo(row)) return row;
    if (!cargoUtilListaCliente(row.cargoNome)) return row;
    return { ...row, cargoNome: "" };
  });
}
