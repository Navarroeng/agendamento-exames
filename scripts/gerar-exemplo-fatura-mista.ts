/**
 * PDF fictício de fatura mista (exames + treinamentos). Não grava fatura nem envia e-mail.
 * Executar: npx tsx scripts/gerar-exemplo-fatura-mista.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gerarPdfFaturaClienteBuffer } from "../lib/fatura-pdf";
import { itemFaturaDeTreinamento } from "../lib/treinamento-financeiro";
import type { FaturaComItens, FaturaItemRecord } from "../lib/types";

function itemExame(): FaturaItemRecord {
  return {
    id: "item-exame-ficticio",
    fatura_id: "fatura-mista-ficticia",
    agendamento_id: null,
    tipo_item: "exame",
    data_agendamento: "2026-12-11",
    colaborador: "Francisco Oliveira",
    cliente_nome: "Empresa Exemplo Ltda",
    clinica_nome: "Clínica Exemplo",
    tipo_aso: "Periódico",
    exame_nome: "Exame clínico",
    valor_unitario: 50,
    quantidade: 1,
    valor_total: 50,
  };
}

function itemTreinamento(): FaturaItemRecord {
  const base = itemFaturaDeTreinamento({
    treinamentoId: "treino-ficticio",
    dataRealizacao: "2026-12-11",
    colaboradorNome: "Francisco Oliveira",
    clienteNome: "Empresa Exemplo Ltda",
    codigoNr: "NR06",
    nomeTreinamento: "Equipamento de Proteção Individual (EPI)",
    valorCentavos: 20000,
  });
  return {
    id: "item-treino-ficticio",
    fatura_id: "fatura-mista-ficticia",
    ...base,
  };
}

async function main() {
  const exame = itemExame();
  const treinamento = itemTreinamento();
  const fatura: FaturaComItens = {
    id: "fatura-mista-ficticia",
    numero: "FAT-EXEMPLO-MISTA",
    tipo: "cliente",
    referencia_id: null,
    referencia_nome: "Empresa Exemplo Ltda",
    periodo_inicio: "2026-12-01",
    periodo_fim: "2026-12-31",
    mes_referencia: null,
    data_emissao: "2026-12-11T12:00:00.000Z",
    data_vencimento: "2027-01-10",
    valor_total: 250,
    total_exames: 2,
    status: "emitida",
    gerado_por: "Exemplo",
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
    created_at: "2026-12-11T12:00:00.000Z",
    updated_at: "2026-12-11T12:00:00.000Z",
    fatura_itens: [exame, treinamento],
  };

  const { buffer, filename } = await gerarPdfFaturaClienteBuffer(fatura, {
    empresa: "Empresa Exemplo Ltda",
    cnpj: "00.000.000/0001-00",
    endereco: "Rua Fictícia, 100 — São Paulo/SP",
  });
  const pasta = join(process.cwd(), "docs", "faturas");
  mkdirSync(pasta, { recursive: true });
  const destino = join(pasta, "exemplo-fatura-mista-ficticia.pdf");
  writeFileSync(destino, buffer);
  console.log("PDF_OK", destino, filename, buffer.length);
}

main().catch((erro) => {
  console.error(erro);
  process.exit(1);
});
