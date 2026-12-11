/** CPF impresso nos certificados NR: sempre completo, com dígitos verificadores válidos. */

import { isValidCPF, normalizeCpfDigits } from "@/lib/cpf";

export const MENSAGEM_CPF_CERTIFICADO_INVALIDO =
  "O CPF do colaborador está ausente ou inválido no cadastro. Corrija o cadastro antes de emitir o certificado.";

/** Retorna o CPF no formato 000.000.000-00, ou null se ausente, incompleto ou inválido. */
export function cpfCompletoParaCertificado(valor: unknown): string | null {
  const digitos = normalizeCpfDigits(typeof valor === "string" ? valor : String(valor ?? ""));
  if (!isValidCPF(digitos)) return null;
  return `${digitos.slice(0, 3)}.${digitos.slice(3, 6)}.${digitos.slice(6, 9)}-${digitos.slice(9)}`;
}

/** True quando o valor gravado no snapshot já é um CPF completo e válido (não mascarado). */
export function cpfImpressoCompletoNoCertificado(valor: unknown): boolean {
  return (
    typeof valor === "string" &&
    /^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(valor) &&
    isValidCPF(valor)
  );
}
