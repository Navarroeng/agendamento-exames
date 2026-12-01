import { isEmailValido } from "@/lib/email-validacao";

/** Limite prático de um envio. O Resend aceita até 50 destinatários por mensagem. */
export const FATURA_ENVIO_MAX_DESTINATARIOS = 20;

export type CampoDestinatarioErro = {
  /** Índice do campo na lista informada, começando em 0. */
  index: number;
  /** Número do campo na tela, começando em 1. */
  campo: number;
  message: string;
};

export type DestinatariosFaturaEnvio =
  | { ok: true; destinatarios: string[] }
  | { ok: false; error: string; erros: CampoDestinatarioErro[] };

export class FaturaEnvioDestinatariosError extends Error {
  readonly campos: CampoDestinatarioErro[];

  constructor(message: string, campos: CampoDestinatarioErro[]) {
    super(message);
    this.name = "FaturaEnvioDestinatariosError";
    this.campos = campos;
  }
}

function juntarNumeros(numeros: number[]): string {
  if (numeros.length <= 1) return String(numeros[0] ?? "");
  if (numeros.length === 2) return `${numeros[0]} e ${numeros[1]}`;
  return `${numeros.slice(0, -1).join(", ")} e ${numeros[numeros.length - 1]}`;
}

function mensagemCamposInvalidos(erros: CampoDestinatarioErro[]): string {
  if (erros.length === 1) {
    return `O e-mail ${erros[0].campo} é inválido. Corrija este endereço.`;
  }
  return `Os e-mails ${juntarNumeros(erros.map((erro) => erro.campo))} são inválidos. Corrija esses endereços.`;
}

/**
 * Normaliza os campos da tela ou do corpo da API.
 * Campos em branco são ignorados. Duplicados (sem distinção de maiúsculas)
 * são eliminados, preservando a primeira grafia. Um endereço preenchido
 * e inválido impede o envio e aponta o campo.
 */
export function normalizarDestinatariosFaturaEnvio(
  campos: readonly string[],
  options?: { acao?: "envio" | "reenvio" }
): DestinatariosFaturaEnvio {
  const lista = campos.length > 0 ? campos : [""];
  const vazio =
    options?.acao === "reenvio"
      ? "Informe um e-mail válido para o reenvio da fatura."
      : "Informe um e-mail válido para o envio da fatura.";

  if (lista.length > FATURA_ENVIO_MAX_DESTINATARIOS) {
    const message = `Informe no máximo ${FATURA_ENVIO_MAX_DESTINATARIOS} e-mails por envio.`;
    return {
      ok: false,
      error: message,
      erros: [{ index: 0, campo: 1, message }],
    };
  }

  const erros: CampoDestinatarioErro[] = [];
  const destinatarios: string[] = [];
  const vistos = new Set<string>();

  lista.forEach((bruto, index) => {
    const email = bruto.trim();
    if (!email) return;
    if (!isEmailValido(email)) {
      erros.push({
        index,
        campo: index + 1,
        message: "Este e-mail é inválido.",
      });
      return;
    }
    const chave = email.toLowerCase();
    if (vistos.has(chave)) return;
    vistos.add(chave);
    destinatarios.push(email);
  });

  if (erros.length > 0) {
    return { ok: false, error: mensagemCamposInvalidos(erros), erros };
  }

  if (destinatarios.length === 0) {
    return {
      ok: false,
      error: vazio,
      erros: [{ index: 0, campo: 1, message: vazio }],
    };
  }

  return { ok: true, destinatarios };
}

/**
 * `emails` é a lista de campos (pode conter vazios). Quando ausente,
 * `email` mantém o envio de um único endereço.
 */
export function resolverDestinatariosFaturaEnvio(
  body: { email?: unknown; emails?: unknown },
  options?: { acao?: "envio" | "reenvio" }
): DestinatariosFaturaEnvio {
  if (Array.isArray(body.emails)) {
    const campos = body.emails.map((item) =>
      typeof item === "string" ? item : "invalido"
    );
    return normalizarDestinatariosFaturaEnvio(campos, options);
  }

  if (typeof body.email === "string") {
    return normalizarDestinatariosFaturaEnvio([body.email], options);
  }

  return normalizarDestinatariosFaturaEnvio([""], options);
}

/** Um único destinatário segue como string, o contrato atual do envio. */
export function destinoEmailResend(
  destinatarios: readonly string[]
): string | string[] {
  if (destinatarios.length === 1) return destinatarios[0];
  return [...destinatarios];
}

export function corpoDestinatariosFaturaEnvio(
  email: string | readonly string[]
): { email: string } | { emails: string[] } {
  if (typeof email !== "string") return { emails: [...email] };
  return { email };
}
