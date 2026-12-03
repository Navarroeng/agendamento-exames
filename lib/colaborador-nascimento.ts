/**
 * Data de nascimento do colaborador na empresa.
 * O valor salvo no cadastro prevalece. Sem ele, vale a data válida
 * do exame mais recente da mesma pessoa neste cliente.
 */

import { isValidCPF, normalizeCpfDigits } from "@/lib/cpf";
import { hojeCivilIso, parseDataNascimentoBr } from "@/lib/date-br";

export type ExameNascimentoFonte = {
  id?: string | null;
  colaborador_cpf?: string | null;
  data_agendamento?: string | null;
  data_nascimento?: string | null;
};

export type LinhaNascimentoFonte = {
  id: string;
  cpfDigits?: string | null;
  historicoAgendamentoId?: string | null;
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

/**
 * Cadastro preenchido vence qualquer exame.
 * Sem cadastro, usa o exame mais recente desta pessoa que tenha data válida.
 * CPF só casa dentro dos exames recebidos (o mesmo cliente).
 * Sem CPF, só o agendamento já vinculado. Nome igual não une pessoas.
 */
export function resolverNascimentoColaborador(input: {
  cadastroIso?: string | null;
  cpf?: string | null;
  agendamentoId?: string | null;
  exames: readonly ExameNascimentoFonte[];
}): string | null {
  const cadastro = parseDataNascimentoBr(input.cadastroIso);
  if (cadastro) return cadastro;

  const cpf = cpfDaPessoa(input.cpf);
  const agendamentoId = String(input.agendamentoId ?? "").trim();
  const candidatos = input.exames.filter((exame) => {
    const id = String(exame.id ?? "").trim();
    if (!id) return false;
    if (cpf) return cpfDaPessoa(exame.colaborador_cpf) === cpf;
    return Boolean(agendamentoId) && id === agendamentoId;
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

/** Uma entrada por colaborador. Não devolve data quando o vínculo é ambíguo. */
export function nascimentosRecuperadosPorLinha(
  linhas: readonly LinhaNascimentoFonte[],
  exames: readonly ExameNascimentoFonte[]
): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const linha of linhas) {
    const iso = resolverNascimentoColaborador({
      cpf: linha.cpfDigits,
      agendamentoId: linha.historicoAgendamentoId,
      exames,
    });
    if (iso) mapa.set(linha.id, iso);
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
