/**
 * Data de nascimento do colaborador na empresa.
 * O valor salvo no cadastro prevalece. Sem ele, vale uma única data
 * encontrada no exame ou na pesquisa da mesma pessoa neste cliente.
 * Datas diferentes entre campanhas ficam para conferência manual.
 */

import { isValidCPF, normalizeCpfDigits } from "@/lib/cpf";
import { hojeCivilIso, parseDataNascimentoBr } from "@/lib/date-br";

export const ROTULO_NASCIMENTO_CONFERIR = "Conferir";

export type ExameNascimentoFonte = {
  id?: string | null;
  colaborador_cpf?: string | null;
  data_agendamento?: string | null;
  data_nascimento?: string | null;
};

export type ParticipanteNascimentoFonte = {
  cliente_id?: string | null;
  cpf?: string | null;
  data_nascimento?: string | null;
};

export type LinhaNascimentoFonte = {
  id: string;
  cpfDigits?: string | null;
  historicoAgendamentoId?: string | null;
};

export type NascimentoResolvido = {
  iso: string | null;
  conflito: boolean;
};

export type ClassificacaoNascimento =
  | { situacao: "vazia" }
  | { situacao: "valida"; iso: string }
  | { situacao: "invalida" }
  | { situacao: "futura" };

function cpfDaPessoa(value: string | null | undefined): string | null {
  const digits = normalizeCpfDigits(value);
  return isValidCPF(digits) ? digits : null;
}

function ordemDoExame(exame: ExameNascimentoFonte): string {
  const data = String(exame.data_agendamento ?? "").trim().slice(0, 10);
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : "0000-00-00";
  return `${dia}|${String(exame.id ?? "").trim()}`;
}

function datasDeParticipantes(input: {
  cpf: string | null;
  clienteId?: string | null;
  participantes: readonly ParticipanteNascimentoFonte[];
}): Set<string> {
  const datas = new Set<string>();
  if (!input.cpf) return datas;
  const clienteId = String(input.clienteId ?? "").trim();
  for (const participante of input.participantes) {
    const cliente = String(participante.cliente_id ?? "").trim();
    if (clienteId && cliente && cliente !== clienteId) continue;
    if (cpfDaPessoa(participante.cpf) !== input.cpf) continue;
    const iso = parseDataNascimentoBr(participante.data_nascimento);
    if (iso) datas.add(iso);
  }
  return datas;
}

function dataDoExameMaisRecente(input: {
  cpf: string | null;
  agendamentoId: string;
  exames: readonly ExameNascimentoFonte[];
}): string | null {
  const candidatos = input.exames.filter((exame) => {
    const id = String(exame.id ?? "").trim();
    if (!id) return false;
    if (input.cpf) return cpfDaPessoa(exame.colaborador_cpf) === input.cpf;
    return Boolean(input.agendamentoId) && id === input.agendamentoId;
  });
  const validos = candidatos
    .map((exame) => ({
      iso: parseDataNascimentoBr(exame.data_nascimento),
      ordem: ordemDoExame(exame),
    }))
    .filter((exame): exame is { iso: string; ordem: string } => Boolean(exame.iso))
    .sort((a, b) => b.ordem.localeCompare(a.ordem));
  return validos[0]?.iso ?? null;
}

/**
 * Cadastro preenchido vence exame e campanha.
 * Sem cadastro, o CPF normalizado casa exame e participante do mesmo cliente.
 * Datas diferentes entre campanhas, ou entre campanha e exame, não são escolhidas.
 * Sem CPF, só o agendamento já vinculado. Nome igual não une pessoas.
 */
export function resolverNascimentoColaborador(input: {
  cadastroIso?: string | null;
  cpf?: string | null;
  clienteId?: string | null;
  agendamentoId?: string | null;
  exames: readonly ExameNascimentoFonte[];
  participantes?: readonly ParticipanteNascimentoFonte[];
}): NascimentoResolvido {
  const cadastro = parseDataNascimentoBr(input.cadastroIso);
  if (cadastro) return { iso: cadastro, conflito: false };

  const cpf = cpfDaPessoa(input.cpf);
  const agendamentoId = String(input.agendamentoId ?? "").trim();
  const datasCampanha = datasDeParticipantes({
    cpf,
    clienteId: input.clienteId,
    participantes: input.participantes ?? [],
  });
  if (datasCampanha.size > 1) return { iso: null, conflito: true };

  const dataExame = dataDoExameMaisRecente({ cpf, agendamentoId, exames: input.exames });
  const dataCampanha = datasCampanha.size === 1 ? Array.from(datasCampanha)[0] : null;
  if (dataCampanha && dataExame && dataCampanha !== dataExame) {
    return { iso: null, conflito: true };
  }
  return { iso: dataCampanha ?? dataExame, conflito: false };
}

/** Uma entrada por colaborador. Conflito não traz data automática. */
export function nascimentosRecuperadosPorLinha(
  linhas: readonly LinhaNascimentoFonte[],
  exames: readonly ExameNascimentoFonte[],
  participantes: readonly ParticipanteNascimentoFonte[] = [],
  clienteId?: string | null
): Map<string, NascimentoResolvido> {
  const mapa = new Map<string, NascimentoResolvido>();
  for (const linha of linhas) {
    const resolvido = resolverNascimentoColaborador({
      cpf: linha.cpfDigits,
      clienteId,
      agendamentoId: linha.historicoAgendamentoId,
      exames,
      participantes,
    });
    if (resolvido.iso || resolvido.conflito) mapa.set(linha.id, resolvido);
  }
  return mapa;
}

export function classificarDataNascimento(
  value: string | null | undefined
): ClassificacaoNascimento {
  const raw = String(value ?? "").trim();
  if (!raw) return { situacao: "vazia" };
  const valida = parseDataNascimentoBr(raw);
  if (valida) return { situacao: "valida", iso: valida };
  const civil = parseDataNascimentoBr(raw, { permitirFutura: true });
  if (civil && civil > hojeCivilIso()) return { situacao: "futura" };
  return { situacao: "invalida" };
}

/** ISO para gravar. Vazio devolve nulo e não apaga o que já está no cadastro. */
export function nascimentoImportadoGravavel(
  value: string | null | undefined
): string | null {
  const classe = classificarDataNascimento(value);
  return classe.situacao === "valida" ? classe.iso : null;
}
