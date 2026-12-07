import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  pathLogoModalCliente,
  resolverPathLogoCliente,
  type LogoAprovacaoCliente,
} from "../lib/cliente-logo-modal";
import type { ClienteContratoConsulta } from "../lib/cliente-contrato-atual";

const HOJE = "2026-12-07";

function logo(
  possuiLogo: boolean | null,
  logoPath: string | null
): LogoAprovacaoCliente {
  return { possuiLogo, logoPath };
}

assert.equal(
  resolverPathLogoCliente({
    atual: logo(true, "atual/logo.png"),
    anteriores: [logo(true, "antigo/logo.png")],
  }),
  "atual/logo.png"
);

assert.equal(
  resolverPathLogoCliente({
    atual: logo(null, "legado/logo.svg"),
    anteriores: [logo(true, "antigo/logo.png")],
  }),
  "legado/logo.svg"
);

assert.equal(
  resolverPathLogoCliente({
    atual: logo(true, null),
    anteriores: [
      logo(false, "recente-sem-uso.png"),
      logo(true, "orc-2026-0095/logo.png"),
    ],
  }),
  "orc-2026-0095/logo.png"
);

assert.equal(
  resolverPathLogoCliente({
    atual: logo(false, "atual/ainda-no-storage.png"),
    anteriores: [logo(true, "antigo/logo.png")],
  }),
  null
);

assert.equal(
  resolverPathLogoCliente({
    atual: logo(null, "  "),
    anteriores: [logo(null, null)],
  }),
  null
);

assert.equal(
  resolverPathLogoCliente({
    atual: null,
    anteriores: [logo(true, "ultimo/logo.png")],
  }),
  "ultimo/logo.png"
);

function contrato(
  partial: Partial<ClienteContratoConsulta> & { id: string }
): ClienteContratoConsulta {
  return {
    cliente_id: "cli",
    data_inicio: "2025-01-01",
    data_fim: "2025-12-31",
    quantidade_colaboradores: 10,
    valor_contrato: 1000,
    condicao_pagamento: "Anual",
    tipo_contrato: "anual",
    reajuste_percentual: null,
    observacoes: null,
    status: "ativo",
    orcamento_id: null,
    ...partial,
  };
}

const logos = new Map<string, LogoAprovacaoCliente>([
  ["orc-2026-0095", logo(true, "mil-bolhas/logo.png")],
  ["orc-renovacao", logo(true, null)],
  ["orc-sem-logo", logo(false, null)],
]);

const renovacao = pathLogoModalCliente(
  [
    contrato({
      id: "anterior",
      orcamento_id: "orc-2026-0095",
      data_inicio: "2025-01-01",
      data_fim: "2025-12-31",
      status: "encerrado",
    }),
    contrato({
      id: "atual",
      orcamento_id: "orc-renovacao",
      data_inicio: "2026-01-01",
      data_fim: "2026-12-31",
      status: "ativo",
    }),
  ],
  logos,
  HOJE
);
assert.equal(renovacao, "mil-bolhas/logo.png");

const recusa = pathLogoModalCliente(
  [
    contrato({
      id: "anterior",
      orcamento_id: "orc-2026-0095",
      data_inicio: "2025-01-01",
      data_fim: "2025-12-31",
      status: "encerrado",
    }),
    contrato({
      id: "atual",
      orcamento_id: "orc-sem-logo",
      data_inicio: "2026-01-01",
      data_fim: "2026-12-31",
      status: "ativo",
    }),
  ],
  logos,
  HOJE
);
assert.equal(recusa, null);

const atualComArquivo = pathLogoModalCliente(
  [
    contrato({
      id: "anterior",
      orcamento_id: "orc-2026-0095",
      data_inicio: "2025-01-01",
      data_fim: "2025-12-31",
      status: "encerrado",
    }),
    contrato({
      id: "atual",
      orcamento_id: "orc-novo",
      data_inicio: "2026-01-01",
      data_fim: "2026-12-31",
      status: "ativo",
    }),
  ],
  new Map([
    ["orc-2026-0095", logo(true, "mil-bolhas/logo.png")],
    ["orc-novo", logo(true, "renovacao/logo-horizontal.png")],
  ]),
  HOJE
);
assert.equal(atualComArquivo, "renovacao/logo-horizontal.png");

const servico = readFileSync(
  join(process.cwd(), "services/cliente-logo-modal.service.ts"),
  "utf8"
);
const modal = readFileSync(
  join(process.cwd(), "components/modals/ClienteViewModal.tsx"),
  "utf8"
);
assert.match(servico, /orcamento_aprovacoes/);
assert.match(servico, /possui_logo/);
assert.match(servico, /logo_path/);
assert.match(servico, /obterUrlOrcamentoOnboarding/);
assert.match(modal, /urlLogoModalCliente/);
assert.match(modal, /object-contain/);
assert.match(modal, /IconUsers/);
assert.doesNotMatch(modal, /from\("orcamentos"\)/);
assert.doesNotMatch(modal, /from\("orcamento_aprovacoes"\)/);

console.log("test-cliente-logo-modal: ok");
