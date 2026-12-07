import {
  ordenarContratosRecentes,
  selecionarContratoAtual,
  type ClienteContratoConsulta,
} from "@/lib/cliente-contrato-atual";

/** Leitura de `orcamento_aprovacoes` para o logo da contratação. */
export type LogoAprovacaoCliente = {
  possuiLogo: boolean | null;
  logoPath: string | null;
};

function caminho(logo: LogoAprovacaoCliente | null | undefined): string {
  return (logo?.logoPath ?? "").trim();
}

/**
 * Logo do modal do cliente.
 * A contratação atual com arquivo vence. Sem arquivo, usa o logo mais recente
 * das anteriores. `possuiLogo === false` na atual não herda logo antigo.
 */
export function resolverPathLogoCliente(input: {
  atual: LogoAprovacaoCliente | null;
  anteriores: LogoAprovacaoCliente[];
}): string | null {
  if (input.atual?.possuiLogo === false) return null;
  const atual = caminho(input.atual);
  if (atual) return atual;
  for (const anterior of input.anteriores) {
    if (anterior.possuiLogo === false) continue;
    const path = caminho(anterior);
    if (path) return path;
  }
  return null;
}

function logoDoContrato(
  contrato: Pick<ClienteContratoConsulta, "orcamento_id">,
  logos: ReadonlyMap<string, LogoAprovacaoCliente>
): LogoAprovacaoCliente {
  const orcamentoId = contrato.orcamento_id?.trim() ?? "";
  if (!orcamentoId) return { possuiLogo: null, logoPath: null };
  return logos.get(orcamentoId) ?? { possuiLogo: null, logoPath: null };
}

/** Escolhe o arquivo a partir da contratação atual e do histórico do cliente. */
export function pathLogoModalCliente(
  contratos: ClienteContratoConsulta[],
  logos: ReadonlyMap<string, LogoAprovacaoCliente>,
  hojeIso?: string
): string | null {
  const atual = selecionarContratoAtual(contratos, hojeIso);
  const anteriores = ordenarContratosRecentes(contratos).filter(
    (contrato) => contrato.id !== atual?.id
  );
  return resolverPathLogoCliente({
    atual: atual ? logoDoContrato(atual, logos) : null,
    anteriores: anteriores.map((contrato) => logoDoContrato(contrato, logos)),
  });
}
