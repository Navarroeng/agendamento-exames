/**
 * Destinatários do envio de fatura: um, vários, duplicados e inválido.
 * Executar: npx tsx scripts/test-fatura-envio-destinatarios.ts
 *
 * O Resend fica mockado. Os endereços são destinatários de teste.
 */
import assert from "node:assert/strict";

process.env.AVALIACAO_SESSION_SECRET ??= "test-fatura-envio-secret";

import {
  corpoDestinatariosFaturaEnvio,
  destinoEmailResend,
  FaturaEnvioDestinatariosError,
  normalizarDestinatariosFaturaEnvio,
  resolverDestinatariosFaturaEnvio,
} from "../lib/fatura-envio-destinatarios";
import { buildFaturaEnvioIdempotencyKey } from "../lib/fatura-envio-idempotency";
import { criarFaturaReenvioIntentToken } from "../lib/fatura-reenvio-intent-token";
import { buildFaturaEnvioVersaoIdentidade } from "../lib/fatura-envio";
import type { FaturaComItens, FaturaItemRecord } from "../lib/types";
import { enviarFaturaClientePorEmailResend } from "../services/fatura-envio-email.server";
import { reenviarFaturaClientePorEmailResend } from "../services/fatura-reenvio-email.server";

const TESTE_1 = "destinatario.teste.1@example.com";
const TESTE_2 = "destinatario.teste.2@example.com";
const TESTE_3 = "destinatario.teste.3@example.com";
const TESTE_INVALIDO = "destinatario-teste-invalido";

function run(name: string, fn: () => void | Promise<void>) {
  return (async () => {
    await fn();
    console.log(`OK  ${name}`);
  })();
}

function item(): FaturaItemRecord {
  return {
    id: "item-1",
    fatura_id: "fat-1",
    agendamento_id: "ag-1",
    data_agendamento: "2026-08-15",
    colaborador: "Colaborador Teste",
    cliente_nome: "Cliente Teste",
    clinica_nome: "Clínica",
    tipo_aso: "Admissional",
    exame_nome: "ASO",
    valor_unitario: 50,
    quantidade: 1,
    valor_total: 50,
  };
}

function faturaBase(overrides: Partial<FaturaComItens> = {}): FaturaComItens {
  return {
    id: "fat-teste-destinatarios",
    numero: "FAT-CLI-2026-00999",
    tipo: "cliente",
    referencia_id: "cli-teste",
    referencia_nome: "CLIENTE TESTE",
    periodo_inicio: "2026-08-01",
    periodo_fim: "2026-08-31",
    mes_referencia: "2026-08",
    data_emissao: "2026-08-31T12:00:00.000Z",
    data_vencimento: "2026-09-30",
    valor_total: 50,
    total_exames: 1,
    status: "emitida",
    gerado_por: "Staff",
    pago: false,
    data_pagamento: null,
    observacao_pagamento: null,
    comprovante_pagamento_path: null,
    comprovante_pagamento_nome: null,
    conferido_em: null,
    conferido_por: null,
    fatura_clinica_path: null,
    fatura_clinica_nome: null,
    fatura_clinica_tipo: null,
    fatura_clinica_tamanho: null,
    observacao_conferencia: null,
    conferencia_registrada_em: null,
    fatura_origem_id: null,
    fatura_substituta_id: null,
    fatura_enviada_em: null,
    fatura_enviada_email: null,
    fatura_enviada_por: null,
    fatura_enviada_por_user_id: null,
    fatura_envio_resend_id: null,
    fatura_envio_reenvio_count: 0,
    created_at: "2026-08-31T12:00:00.000Z",
    updated_at: "2026-08-31T12:00:00.000Z",
    fatura_itens: [item()],
    ...overrides,
  };
}

type EnvioCapturado = {
  to: string | string[];
  idempotencyKey: string;
  chamadas: number;
};

function depsEnvio(f: FaturaComItens, captura: EnvioCapturado) {
  const confirmacao = { email: "", emails: [] as string[] };
  const deps = {
    buscarFatura: async () => ({ ...f, fatura_itens: [...(f.fatura_itens ?? [])] }),
    gerarPdfBuffer: async () => ({
      buffer: Buffer.from("%PDF-teste"),
      filename: "fatura-teste.pdf",
    }),
    enviarEmailResend: async (params: {
      to: string | string[];
      idempotencyKey: string;
      attachmentContent: Buffer;
    }) => {
      assert.ok(params.attachmentContent.length > 0);
      captura.chamadas += 1;
      captura.to = params.to;
      captura.idempotencyKey = params.idempotencyKey;
      return { id: "resend-teste" };
    },
    confirmarPrimeiroEnvio: async (params: {
      email: string;
      emails?: readonly string[];
    }) => {
      confirmacao.email = params.email;
      confirmacao.emails = params.emails ? [...params.emails] : [];
      return {
        ...f,
        fatura_enviada_em: "2026-09-02T15:00:00.000Z",
        fatura_enviada_email: params.email,
        valor_total: f.valor_total,
        status: f.status,
      };
    },
    registrarAuditoriaFalha: async () => {
      throw new Error("Auditoria de falha não deveria rodar neste caso.");
    },
  };
  return { deps, confirmacao };
}

function novaCaptura(): EnvioCapturado {
  return { to: "", idempotencyKey: "", chamadas: 0 };
}

const tests: Promise<void>[] = [];

tests.push(
  run("Corpo da API — um e-mail continua no campo email", () => {
    assert.deepEqual(corpoDestinatariosFaturaEnvio(TESTE_1), { email: TESTE_1 });
  })
);

tests.push(
  run("Corpo da API — lista vai no campo emails", () => {
    assert.deepEqual(corpoDestinatariosFaturaEnvio([TESTE_1, "  ", TESTE_2]), {
      emails: [TESTE_1, "  ", TESTE_2],
    });
  })
);

tests.push(
  run("Normalização — campo adicional em branco é ignorado", () => {
    const resultado = normalizarDestinatariosFaturaEnvio([TESTE_1, "  ", ""]);
    assert.equal(resultado.ok, true);
    if (!resultado.ok) return;
    assert.deepEqual(resultado.destinatarios, [TESTE_1]);
  })
);

tests.push(
  run("Normalização — duplicados são eliminados", () => {
    const resultado = normalizarDestinatariosFaturaEnvio([
      TESTE_1,
      TESTE_1.toUpperCase(),
      `  ${TESTE_1}  `,
      TESTE_2,
    ]);
    assert.equal(resultado.ok, true);
    if (!resultado.ok) return;
    assert.deepEqual(resultado.destinatarios, [TESTE_1, TESTE_2]);
  })
);

tests.push(
  run("Normalização — e-mail inválido aponta o campo e não descarta os válidos", () => {
    const resultado = normalizarDestinatariosFaturaEnvio([
      TESTE_1,
      TESTE_INVALIDO,
      "",
    ]);
    assert.equal(resultado.ok, false);
    if (resultado.ok) return;
    assert.equal(resultado.erros.length, 1);
    assert.equal(resultado.erros[0].index, 1);
    assert.equal(resultado.erros[0].campo, 2);
    assert.match(resultado.error, /e-mail 2/);
    assert.match(resultado.erros[0].message, /inválido/);
  })
);

tests.push(
  run("Normalização — sem nenhum endereço válido exige o primeiro campo", () => {
    const resultado = normalizarDestinatariosFaturaEnvio(["", "   "]);
    assert.equal(resultado.ok, false);
    if (resultado.ok) return;
    assert.equal(resultado.erros[0].campo, 1);
    assert.match(resultado.error, /e-mail válido/);
  })
);

tests.push(
  run("Compatibilidade — API de um único e-mail", () => {
    const resultado = resolverDestinatariosFaturaEnvio({ email: TESTE_1 });
    assert.equal(resultado.ok, true);
    if (!resultado.ok) return;
    assert.deepEqual(resultado.destinatarios, [TESTE_1]);
    assert.equal(destinoEmailResend(resultado.destinatarios), TESTE_1);
  })
);

tests.push(
  run("Envio com um endereço de teste", async () => {
    const f = faturaBase();
    const captura = novaCaptura();
    const { deps, confirmacao } = depsEnvio(f, captura);
    const result = await enviarFaturaClientePorEmailResend(
      { faturaId: f.id, email: TESTE_1 },
      deps
    );
    assert.equal(captura.chamadas, 1);
    assert.equal(captura.to, TESTE_1);
    assert.equal(typeof captura.to, "string");
    assert.equal(
      captura.idempotencyKey,
      buildFaturaEnvioIdempotencyKey({
        faturaId: f.id,
        versaoIdentidade: buildFaturaEnvioVersaoIdentidade(f),
      })
    );
    assert.equal(confirmacao.email, TESTE_1);
    assert.deepEqual(confirmacao.emails, [TESTE_1]);
    assert.equal(result.resendMessageId, "resend-teste");
  })
);

tests.push(
  run("Envio com vários endereços de teste em um clique", async () => {
    const f = faturaBase();
    const captura = novaCaptura();
    const { deps, confirmacao } = depsEnvio(f, captura);
    await enviarFaturaClientePorEmailResend(
      {
        faturaId: f.id,
        emails: [TESTE_1, "  ", TESTE_2, TESTE_3],
      },
      deps
    );
    assert.equal(captura.chamadas, 1);
    assert.deepEqual(captura.to, [TESTE_1, TESTE_2, TESTE_3]);
    assert.equal(confirmacao.email, TESTE_1);
    assert.deepEqual(confirmacao.emails, [TESTE_1, TESTE_2, TESTE_3]);
  })
);

tests.push(
  run("Envio com duplicados — a mesma fatura sai uma vez para cada endereço", async () => {
    const f = faturaBase();
    const captura = novaCaptura();
    const { deps, confirmacao } = depsEnvio(f, captura);
    await enviarFaturaClientePorEmailResend(
      {
        faturaId: f.id,
        email: "ignorado@example.com",
        emails: [TESTE_1, TESTE_1, TESTE_2.toUpperCase(), ` ${TESTE_2} `, ""],
      },
      deps
    );
    assert.equal(captura.chamadas, 1);
    assert.deepEqual(captura.to, [TESTE_1, TESTE_2.toUpperCase()]);
    assert.equal(confirmacao.email, TESTE_1);
  })
);

tests.push(
  run("Envio com endereço inválido — não dispara e indica o campo", async () => {
    const f = faturaBase();
    const captura = novaCaptura();
    const { deps } = depsEnvio(f, captura);
    await assert.rejects(
      () =>
        enviarFaturaClientePorEmailResend(
          {
            faturaId: f.id,
            emails: [TESTE_1, TESTE_INVALIDO, TESTE_2],
          },
          deps
        ),
      (err: unknown) => {
        assert.ok(err instanceof FaturaEnvioDestinatariosError);
        assert.match(err.message, /e-mail 2/);
        assert.equal(err.campos[0]?.index, 1);
        assert.equal(err.campos[0]?.campo, 2);
        return true;
      }
    );
    assert.equal(captura.chamadas, 0);
  })
);

tests.push(
  run("Reenvio com vários endereços de teste", async () => {
    const f = faturaBase({
      fatura_enviada_em: "2026-09-01T10:00:00.000Z",
      fatura_enviada_email: TESTE_1,
    });
    const token = criarFaturaReenvioIntentToken({
      faturaId: f.id,
      versaoIdentidade: buildFaturaEnvioVersaoIdentidade(f),
    });
    const captura = novaCaptura();
    let emailsAuditoria: string[] = [];
    await reenviarFaturaClientePorEmailResend(
      {
        faturaId: f.id,
        emails: [TESTE_2, "", TESTE_2, TESTE_3],
        reenvioIntentToken: token,
      },
      {
        buscarFatura: async () => ({ ...f }),
        gerarPdfBuffer: async () => ({
          buffer: Buffer.from("%PDF-teste"),
          filename: "fatura-teste.pdf",
        }),
        enviarEmailResend: async (params) => {
          captura.chamadas += 1;
          captura.to = params.to;
          return { id: "resend-reenvio-teste" };
        },
        registrarAuditoriaReenvio: async (params) => {
          emailsAuditoria = params.emails ? [...params.emails] : [];
          assert.equal(params.email, TESTE_2);
          return {
            ...f,
            fatura_enviada_email: params.email,
            fatura_envio_reenvio_count: 1,
            valor_total: f.valor_total,
            status: f.status,
            pago: f.pago,
            data_emissao: f.data_emissao,
          };
        },
      }
    );
    assert.equal(captura.chamadas, 1);
    assert.deepEqual(captura.to, [TESTE_2, TESTE_3]);
    assert.deepEqual(emailsAuditoria, [TESTE_2, TESTE_3]);
  })
);

Promise.all(tests)
  .then(() => {
    console.log(`\n${tests.length} verificações de destinatários concluídas.`);
  })
  .catch((err) => {
    console.error("FALHA", err);
    process.exit(1);
  });
