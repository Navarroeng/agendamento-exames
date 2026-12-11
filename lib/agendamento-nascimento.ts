/**
 * Data de nascimento compartilhada entre o agendamento e o cadastro
 * do colaborador na empresa selecionada.
 * O vínculo é o CPF normalizado ou, sem CPF, o agendamento já ligado.
 * Nome igual e outra empresa não identificam a pessoa.
 */

import { isValidCPF, normalizeCpfDigits } from "@/lib/cpf";
import {
  classificarDataNascimento,
  type ClassificacaoNascimento,
} from "@/lib/colaborador-nascimento";
import { formatDataNascimentoBr } from "@/lib/date-br";

export const MSG_NASCIMENTO_OBRIGATORIA = "Informe a data de nascimento.";
export const MSG_NASCIMENTO_INVALIDA =
  "Informe uma data de nascimento válida no formato DD/MM/AAAA.";
export const MSG_NASCIMENTO_FUTURA = "A data de nascimento não pode ser futura.";
export const MSG_NASCIMENTO_SEM_VINCULO =
  "Não foi possível identificar o colaborador nesta empresa.";
export const MSG_NASCIMENTO_SEM_EMPRESA =
  "Selecione a empresa do colaborador antes de salvar a data de nascimento.";
export const MSG_NASCIMENTO_CADASTRO =
  "Não foi possível gravar a data de nascimento no cadastro do colaborador.";

export const NASCIMENTO_ATUALIZADO_EVENTO = "navarro-nascimento-atualizado";
export const NASCIMENTO_ATUALIZADO_STORAGE = "navarro-nascimento-atualizado";

export type NascimentoAtualizadoDetalhe = {
  clienteId: string;
  cpf: string;
  dataNascimento: string;
};

export type LinhaVinculoNascimento = {
  id: string;
  cpfDigits?: string | null;
  historicoAgendamentoId?: string | null;
  cadastroId?: string | null;
  colaboradorId?: string | null;
};

export type VinculoNascimento = {
  vinculo: string;
  cadastroId: string | null;
  colaboradorId: string | null;
};

export type FichaNascimentoFonte = {
  cpfVinculo: string;
  cpfCadastro?: string | null;
  dataNascimento?: string | null;
};

function cpfDaPessoa(value: string | null | undefined): string | null {
  const digits = normalizeCpfDigits(value);
  return isValidCPF(digits) ? digits : null;
}

export function mensagemDataNascimento(
  value: string | null | undefined,
  opcoes?: { obrigatoria?: boolean }
): string | null {
  const classe: ClassificacaoNascimento = classificarDataNascimento(value);
  if (classe.situacao === "vazia") {
    return opcoes?.obrigatoria ? MSG_NASCIMENTO_OBRIGATORIA : null;
  }
  if (classe.situacao === "futura") return MSG_NASCIMENTO_FUTURA;
  if (classe.situacao === "invalida") return MSG_NASCIMENTO_INVALIDA;
  return null;
}

export function dataNascimentoIso(
  value: string | null | undefined,
  opcoes?: { obrigatoria?: boolean }
): { iso: string | null; erro: string | null } {
  const erro = mensagemDataNascimento(value, opcoes);
  if (erro) return { iso: null, erro };
  const classe = classificarDataNascimento(value);
  return {
    iso: classe.situacao === "valida" ? classe.iso : null,
    erro: null,
  };
}

export function assertDataNascimentoAgendamento(
  value: string | null | undefined,
  opcoes: { obrigatoria: boolean }
): string | null {
  const resultado = dataNascimentoIso(value, opcoes);
  if (resultado.erro) throw new Error(resultado.erro);
  return resultado.iso;
}

export function resolverVinculoNascimento(input: {
  cpf?: string | null;
  agendamentoId?: string | null;
  linhas: readonly LinhaVinculoNascimento[];
}): VinculoNascimento | null {
  const cpf = cpfDaPessoa(input.cpf);
  const agendamentoId = String(input.agendamentoId ?? "").trim();

  if (cpf) {
    const linha = input.linhas.find((item) => cpfDaPessoa(item.cpfDigits) === cpf);
    return {
      vinculo: linha?.id?.trim() || cpf,
      cadastroId: linha?.cadastroId?.trim() || null,
      colaboradorId: linha?.colaboradorId?.trim() || null,
    };
  }

  if (!agendamentoId) return null;
  const chave = `semcpf:ag:${agendamentoId}`;
  const linha = input.linhas.find(
    (item) =>
      item.id.trim() === chave ||
      String(item.historicoAgendamentoId ?? "").trim() === agendamentoId
  );
  return {
    vinculo: linha?.id?.trim() || chave,
    cadastroId: linha?.cadastroId?.trim() || null,
    colaboradorId: linha?.colaboradorId?.trim() || null,
  };
}

export function nascimentoDaFicha(
  linha: { id: string; cpfDigits?: string | null },
  fichas: readonly FichaNascimentoFonte[]
): string | null {
  const cpf = cpfDaPessoa(linha.cpfDigits) ?? cpfDaPessoa(linha.id);
  const id = linha.id.trim();
  const porVinculo = fichas.find((ficha) => {
    const vinculo = ficha.cpfVinculo.trim();
    return vinculo === id || (cpf !== null && cpfDaPessoa(vinculo) === cpf);
  });
  const escolhida =
    porVinculo ??
    (cpf
      ? fichas.find((ficha) => cpfDaPessoa(ficha.cpfCadastro) === cpf)
      : undefined);
  if (!escolhida) return null;
  const classe = classificarDataNascimento(escolhida.dataNascimento);
  return classe.situacao === "valida" ? classe.iso : null;
}

export function anexarNascimentoCadastro<
  T extends { id: string; cpfDigits?: string | null; dataNascimento?: string | null },
>(linhas: readonly T[], fichas: readonly FichaNascimentoFonte[]): T[] {
  return linhas.map((linha) => {
    const iso = nascimentoDaFicha(linha, fichas);
    if (!iso || iso === (linha.dataNascimento ?? null)) return linha;
    return { ...linha, dataNascimento: iso };
  });
}

export function aplicarNascimentoNasLinhas<
  T extends { id: string; cpfDigits?: string | null; dataNascimento?: string | null },
>(linhas: readonly T[], detalhe: { cpf: string; dataNascimento: string }): {
  linhas: T[];
  atualizou: boolean;
} {
  const cpf = cpfDaPessoa(detalhe.cpf);
  const iso = dataNascimentoIso(detalhe.dataNascimento).iso;
  if (!cpf || !iso) return { linhas: [...linhas], atualizou: false };
  let atualizou = false;
  const proximas = linhas.map((linha) => {
    const digits = cpfDaPessoa(linha.cpfDigits);
    const id = cpfDaPessoa(linha.id) ?? linha.id.trim();
    if (digits !== cpf && id !== cpf) return linha;
    atualizou = true;
    return { ...linha, dataNascimento: iso };
  });
  return { linhas: proximas, atualizou };
}

export function publicarNascimentoAtualizado(
  detalhe: NascimentoAtualizadoDetalhe
): void {
  if (typeof window === "undefined") return;
  const cpf = cpfDaPessoa(detalhe.cpf);
  const iso = dataNascimentoIso(detalhe.dataNascimento).iso;
  const clienteId = detalhe.clienteId.trim();
  if (!cpf || !iso || !clienteId) return;
  const payload: NascimentoAtualizadoDetalhe = {
    clienteId,
    cpf,
    dataNascimento: iso,
  };
  try {
    window.localStorage.setItem(
      NASCIMENTO_ATUALIZADO_STORAGE,
      JSON.stringify({ ...payload, em: Date.now() })
    );
  } catch {
    // A aba atual ainda recebe o evento abaixo.
  }
  window.dispatchEvent(
    new CustomEvent(NASCIMENTO_ATUALIZADO_EVENTO, { detail: payload })
  );
}

export function lerDetalheNascimentoAtualizado(
  valor: unknown
): NascimentoAtualizadoDetalhe | null {
  if (!valor || typeof valor !== "object") return null;
  const bruto = valor as Partial<NascimentoAtualizadoDetalhe>;
  const clienteId = String(bruto.clienteId ?? "").trim();
  const cpf = cpfDaPessoa(bruto.cpf);
  const iso = dataNascimentoIso(bruto.dataNascimento).iso;
  if (!clienteId || !cpf || !iso) return null;
  return { clienteId, cpf, dataNascimento: iso };
}

export function ouvirNascimentoAtualizado(
  ouvinte: (detalhe: NascimentoAtualizadoDetalhe) => void
): () => void {
  if (typeof window === "undefined") return () => undefined;

  function noEvento(event: Event) {
    const detalhe = lerDetalheNascimentoAtualizado(
      (event as CustomEvent<unknown>).detail
    );
    if (detalhe) ouvinte(detalhe);
  }

  function noStorage(event: StorageEvent) {
    if (event.key !== NASCIMENTO_ATUALIZADO_STORAGE || !event.newValue) return;
    try {
      const detalhe = lerDetalheNascimentoAtualizado(JSON.parse(event.newValue));
      if (detalhe) ouvinte(detalhe);
    } catch {
      // ignora valor ilegível
    }
  }

  window.addEventListener(NASCIMENTO_ATUALIZADO_EVENTO, noEvento);
  window.addEventListener("storage", noStorage);
  return () => {
    window.removeEventListener(NASCIMENTO_ATUALIZADO_EVENTO, noEvento);
    window.removeEventListener("storage", noStorage);
  };
}

export function textoNascimentoCadastro(iso: string | null | undefined): string {
  return formatDataNascimentoBr(iso);
}
