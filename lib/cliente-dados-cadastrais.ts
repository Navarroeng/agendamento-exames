import { isEmailValido } from "@/lib/email-validacao";
import { onlyDigits } from "@/lib/cnpj";
import { normalizeUppercaseField } from "@/lib/text-normalize";
import type { ClienteUpdate } from "@/lib/types";

/** Texto de leitura quando o cadastro e os orçamentos aprovados não têm o campo. */
export const CLIENTE_DADO_NAO_INFORMADO = "Não informado";

/** Mesmo limite do campo Setor no formulário de orçamento. */
export const CLIENTE_SETOR_MAX_LENGTH = 30;

export const CLIENTE_NOME_OBRIGATORIO_MSG = "Informe o nome ou a razão social.";
export const CLIENTE_CNPJ_INCOMPLETO_MSG = "Informe o CNPJ completo.";
export const CLIENTE_EMAIL_INVALIDO_MSG = "Informe um e-mail válido.";
export const CLIENTE_SETOR_LIMITE_MSG = "O setor aceita no máximo 30 caracteres.";

export type ClienteCampoCadastral =
  | "nome"
  | "cnpj"
  | "setor"
  | "contato"
  | "endereco"
  | "email"
  | "telefone";

export type ClienteDadosCadastrais = Record<ClienteCampoCadastral, string>;

export type ClienteDadosCadastraisErros = Partial<
  Record<ClienteCampoCadastral | "form", string>
>;

/**
 * Cópia cadastral de um orçamento vinculado.
 * A leitura não altera o orçamento nem documentos já emitidos.
 */
export type OrcamentoDadosCadastraisFonte = {
  id: string;
  numero?: string | null;
  status?: string | null;
  cliente_nome?: string | null;
  cliente_cnpj?: string | null;
  cliente_setor?: string | null;
  contato?: string | null;
  cliente_endereco?: string | null;
  email?: string | null;
  telefone?: string | null;
  aprovado_em?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
  data_proposta?: string | null;
};

type CadastroFonte = {
  nome?: string | null;
  cnpj?: string | null;
  setor?: string | null;
  contato?: string | null;
  endereco?: string | null;
  email?: string | null;
  telefone?: string | null;
};

const CAMPOS_ORCAMENTO: Array<{
  destino: ClienteCampoCadastral;
  origem: keyof OrcamentoDadosCadastraisFonte;
}> = [
  { destino: "nome", origem: "cliente_nome" },
  { destino: "cnpj", origem: "cliente_cnpj" },
  { destino: "setor", origem: "cliente_setor" },
  { destino: "contato", origem: "contato" },
  { destino: "endereco", origem: "cliente_endereco" },
  { destino: "email", origem: "email" },
  { destino: "telefone", origem: "telefone" },
];

export function textoCadastral(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

export function exibirDadoCadastral(value: string | null | undefined): string {
  return textoCadastral(value) || CLIENTE_DADO_NAO_INFORMADO;
}

function recenciaOrcamento(orcamento: OrcamentoDadosCadastraisFonte): number {
  const bruto =
    orcamento.aprovado_em ||
    orcamento.updated_at ||
    orcamento.created_at ||
    orcamento.data_proposta ||
    "";
  const ms = Date.parse(bruto);
  return Number.isNaN(ms) ? 0 : ms;
}

function compararOrcamentosRecentes(
  a: OrcamentoDadosCadastraisFonte,
  b: OrcamentoDadosCadastraisFonte
): number {
  const porData = recenciaOrcamento(b) - recenciaOrcamento(a);
  if (porData !== 0) return porData;
  return textoCadastral(b.numero).localeCompare(textoCadastral(a.numero), "pt-BR");
}

function orcamentosAprovados(
  orcamentos: OrcamentoDadosCadastraisFonte[]
): OrcamentoDadosCadastraisFonte[] {
  return orcamentos
    .filter((orcamento) => orcamento.status === "aprovado")
    .sort(compararOrcamentosRecentes);
}

function valorDoOrcamento(
  orcamento: OrcamentoDadosCadastraisFonte,
  origem: keyof OrcamentoDadosCadastraisFonte
): string {
  const valor = orcamento[origem];
  return typeof valor === "string" ? textoCadastral(valor) : "";
}

/**
 * O cadastro do cliente prevalece. Cada campo vazio recebe o valor do
 * orçamento aprovado mais recente que o tenha preenchido.
 */
export function completarDadosCadastraisCliente(
  cliente: CadastroFonte,
  orcamentos: OrcamentoDadosCadastraisFonte[]
): ClienteDadosCadastrais {
  const aprovados = orcamentosAprovados(orcamentos);
  const dados: ClienteDadosCadastrais = {
    nome: textoCadastral(cliente.nome),
    cnpj: textoCadastral(cliente.cnpj),
    setor: textoCadastral(cliente.setor),
    contato: textoCadastral(cliente.contato),
    endereco: textoCadastral(cliente.endereco),
    email: textoCadastral(cliente.email),
    telefone: textoCadastral(cliente.telefone),
  };

  for (const campo of CAMPOS_ORCAMENTO) {
    if (dados[campo.destino]) continue;
    for (const orcamento of aprovados) {
      const valor = valorDoOrcamento(orcamento, campo.origem);
      if (!valor) continue;
      dados[campo.destino] = valor;
      break;
    }
  }

  return dados;
}

export function validarFormularioDadosCliente(form: {
  nome: string;
  cnpj: string;
  setor: string;
  email: string;
}): ClienteDadosCadastraisErros {
  const erros: ClienteDadosCadastraisErros = {};
  if (!textoCadastral(form.nome)) {
    erros.nome = CLIENTE_NOME_OBRIGATORIO_MSG;
  }
  if (onlyDigits(form.cnpj).length !== 14) {
    erros.cnpj = CLIENTE_CNPJ_INCOMPLETO_MSG;
  }
  const email = textoCadastral(form.email);
  if (email && !isEmailValido(email)) {
    erros.email = CLIENTE_EMAIL_INVALIDO_MSG;
  }
  if (normalizeUppercaseField(form.setor).length > CLIENTE_SETOR_MAX_LENGTH) {
    erros.setor = CLIENTE_SETOR_LIMITE_MSG;
  }
  return erros;
}

export function formularioDadosClienteValido(form: {
  nome: string;
  cnpj: string;
  setor: string;
  email: string;
}): boolean {
  return Object.keys(validarFormularioDadosCliente(form)).length === 0;
}

function opcional(value: string): string | null {
  return textoCadastral(value) || null;
}

/** Campos cadastrais gravados em `clientes`. Não inclui snapshot de orçamento. */
export function camposCadastraisParaCliente(form: ClienteDadosCadastrais): Pick<
  ClienteUpdate,
  "nome" | "cnpj" | "setor" | "contato" | "endereco" | "email" | "telefone"
> {
  return {
    nome: normalizeUppercaseField(form.nome),
    cnpj: textoCadastral(form.cnpj),
    setor: opcional(
      normalizeUppercaseField(form.setor).slice(0, CLIENTE_SETOR_MAX_LENGTH)
    ),
    contato: opcional(normalizeUppercaseField(form.contato)),
    endereco: opcional(form.endereco),
    email: opcional(form.email),
    telefone: opcional(form.telefone),
  };
}
