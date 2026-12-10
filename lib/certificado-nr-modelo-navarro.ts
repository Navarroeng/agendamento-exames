/** Dados fixos do modelo de certificado NR da Navarro e conteúdo operacional da NR06. */

export const CERTIFICADO_NR_ORG_NAVARRO = {
  nome: "NAVARRO ENGENHARIA",
  cnpj: "45.206.250/0001-10",
  endereco: "Rua Francisco Marengo, 500 - Tatuapé, São Paulo",
  responsavelNome: "PEDRO NAVARRO",
  crea: "5069206790",
} as const;

export const NR06_CODIGO = "NR06";

export const NR06_NOME_TREINAMENTO =
  "Equipamento de Proteção Individual (EPI)";

export const NR06_CARGA_HORARIA_MINUTOS = 240;

/** Horário sugerido do modelo de exemplo (4 h), editável antes da emissão. */
export const NR06_HORARIO_INICIO_SUGERIDO = "08:00";
export const NR06_HORARIO_FIM_SUGERIDO = "12:00";

export const NR06_CONTEUDO_TOPICOS = [
  "Apresentação da NR-06 – Equipamento de Proteção Individual (EPI)",
  "Conceitos e importância da utilização dos EPIs",
  "Responsabilidades da organização e dos trabalhadores",
  "Identificação dos riscos ocupacionais e EPIs aplicáveis",
  "Tipos de EPI e suas respectivas finalidades",
  "Certificado de Aprovação – CA",
  "Descrição dos equipamentos e seus componentes",
  "Riscos ocupacionais contra os quais os EPIs oferecem proteção",
  "Restrições e limitações de proteção dos EPIs",
  "Forma correta de utilização, colocação e ajuste",
  "Inspeção e identificação de EPI danificado ou impróprio para uso",
  "Limpeza, higienização, guarda e conservação",
  "Manutenção, substituição e descarte dos EPIs",
  "Orientações e demonstrações práticas de utilização",
  "Procedimentos para comunicação de perda, dano ou alteração do EPI",
  "Avaliação de aprendizagem e conclusão",
] as const;

export function conteudoProgramaticoNr06(): string {
  return NR06_CONTEUDO_TOPICOS.map((topico, indice) => `${indice + 1}. ${topico};`).join("\n");
}

export function ehCodigoNr06(codigo: string | null | undefined): boolean {
  const normalizado = String(codigo ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s._-]+/g, "");
  return normalizado === "NR06";
}

export function qualificacaoResponsavelNavarro(
  qualificacaoExistente: string | null | undefined
): string {
  const atual = String(qualificacaoExistente ?? "").trim();
  if (atual) return atual;
  return `CREA ${CERTIFICADO_NR_ORG_NAVARRO.crea}`;
}

export function dataPorExtensoPtBr(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || "—";
  const [ano, mes, dia] = isoDate.split("-").map(Number);
  const meses = [
    "janeiro",
    "fevereiro",
    "março",
    "abril",
    "maio",
    "junho",
    "julho",
    "agosto",
    "setembro",
    "outubro",
    "novembro",
    "dezembro",
  ];
  return `${dia} de ${meses[mes - 1] ?? ""} de ${ano}`;
}
