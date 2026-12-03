"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CardIndicador,
  type ItemDetalheIndicador,
} from "@/components/gestao-comercial/GestaoComercialCardDetalhe";
import { GestaoComercialMensalidadesModal } from "@/components/gestao-comercial/GestaoComercialMensalidadesModal";
import { formatDateIsoToBR } from "@/lib/agendamento-datetime";
import {
  formatComparacaoDiferenca,
  formatMensalidadesContratosFechados,
  GESTAO_COMERCIAL_DISCLAIMER,
  labelOrigemGestaoComercial,
  MESES_PT,
  type GestaoComercialFechamentoRow,
  type GestaoComercialDashboard,
} from "@/lib/gestao-comercial";
import type {
  LinhaMensalidadePrevista,
  ResumoMensalidadesPrevistas,
} from "@/lib/gestao-comercial-mensalidades";
import { formatCurrency } from "@/lib/money";

function itemFechamento(
  row: GestaoComercialFechamentoRow,
  info: string | null
): ItemDetalheIndicador {
  const numero = row.numeroOrcamento.trim();
  return {
    chave: row.aprovacaoId || row.orcamentoId || numero,
    cliente: row.clienteNome.trim() || "—",
    numeroOrcamento: numero || null,
    orcamentoId: row.orcamentoId.trim() || null,
    info,
  };
}

function infoValor(row: GestaoComercialFechamentoRow): string {
  const total = formatCurrency(row.valorFechado);
  if (row.valorMensalContratado != null && row.valorMensalContratado > 0) {
    return `${total} · ${formatMensalidadesContratosFechados(row.valorMensalContratado)}`;
  }
  return total;
}

function infoParcela(linha: LinhaMensalidadePrevista): string | null {
  if (linha.valor == null && !linha.vencimentoIso) return null;
  const valor = linha.valor == null ? "—" : formatCurrency(linha.valor);
  const vencimento = linha.vencimentoIso
    ? formatDateIsoToBR(linha.vencimentoIso)
    : "sem vencimento";
  return `${valor} · vence ${vencimento}`;
}

export function GestaoComercialCards({
  dashboard,
  mensalidades,
}: {
  dashboard: GestaoComercialDashboard;
  mensalidades: ResumoMensalidadesPrevistas;
}) {
  const raizRef = useRef<HTMLElement>(null);
  const fecharTimer = useRef<number | null>(null);
  const [aberto, setAberto] = useState<{ id: string; pinned: boolean } | null>(
    null
  );
  const [mensalidadesAbertas, setMensalidadesAbertas] = useState(false);
  const { comparacao, indicadoresDetalhadosDisponiveis, detalhesIndicadores } =
    dashboard;
  const tone =
    comparacao.tendencia === "alta"
      ? "text-emerald-700"
      : comparacao.tendencia === "baixa"
        ? "text-rose-700"
        : comparacao.tendencia === "sem_base"
          ? "text-app-muted"
          : "text-[#5b6577]";

  const mesLabel = MESES_PT[dashboard.filtrosEfetivos.mesRef - 1] ?? "";
  const origemLabel = labelOrigemGestaoComercial(dashboard.origemValorPeriodo);
  const semDados = "Sem dados";
  const indisponivelContagem = indicadoresDetalhadosDisponiveis
    ? null
    : dashboard.mensagemDetalhesIndisponiveis ?? semDados;

  function cancelarFechamento() {
    if (fecharTimer.current != null) {
      window.clearTimeout(fecharTimer.current);
      fecharTimer.current = null;
    }
  }

  function hover(id: string) {
    cancelarFechamento();
    setAberto((atual) =>
      atual?.id === id && atual.pinned ? atual : { id, pinned: false }
    );
  }

  function leave(id: string) {
    cancelarFechamento();
    fecharTimer.current = window.setTimeout(() => {
      setAberto((atual) =>
        atual?.id === id && !atual.pinned ? null : atual
      );
    }, 180);
  }

  function toggle(id: string) {
    cancelarFechamento();
    setAberto((atual) =>
      atual?.id === id && atual.pinned ? null : { id, pinned: true }
    );
  }

  const fechar = useCallback(() => {
    cancelarFechamento();
    setAberto(null);
  }, []);

  useEffect(() => {
    if (!aberto) return;
    function fora(event: PointerEvent) {
      const alvo = event.target;
      if (!(alvo instanceof Node)) return;
      if (raizRef.current?.contains(alvo)) return;
      fechar();
    }
    document.addEventListener("pointerdown", fora);
    return () => document.removeEventListener("pointerdown", fora);
  }, [aberto, fechar]);

  const parcelas = mensalidades.linhas.filter((linha) => linha.compoeTotal);
  const itensPrevistas: ItemDetalheIndicador[] = parcelas.map((linha) => ({
    chave: linha.chave,
    cliente: linha.clienteNome,
    numeroOrcamento: linha.numeroOrcamento.trim() || null,
    orcamentoId: linha.orcamentoId,
    info: infoParcela(linha),
  }));

  const comum = {
    onHover: hover,
    onLeave: leave,
    onToggle: toggle,
    onFechar: fechar,
  };

  return (
    <section ref={raizRef} className="space-y-2">
      <p className="text-xs font-medium leading-snug text-app-muted">
        {GESTAO_COMERCIAL_DISCLAIMER} · Referência: {mesLabel}/
        {dashboard.filtrosEfetivos.anoRef}
        {dashboard.origemValorPeriodo ? ` · Origem: ${origemLabel}` : ""}
      </p>
      {!indicadoresDetalhadosDisponiveis &&
      dashboard.mensagemDetalhesIndisponiveis ? (
        <p className="rounded-xl border border-[#fde68a] bg-[#fffbeb] px-3 py-2 text-xs font-semibold text-[#92400e]">
          {dashboard.mensagemDetalhesIndisponiveis}
        </p>
      ) : null}
      <div className="grid grid-cols-1 items-start gap-2 min-[480px]:grid-cols-2 min-[1100px]:grid-cols-12 min-[1100px]:gap-2.5">
        <div className="min-w-0 min-[1100px]:col-span-4">
          <CardIndicador
            {...comum}
            onHover={() => hover("valor")}
            onLeave={() => leave("valor")}
            onToggle={() => toggle("valor")}
            label="Valor fechado no mês"
            value={formatCurrency(dashboard.valorFechado)}
            hint={`${comparacao.label}${
              comparacao.tendencia !== "sem_base"
                ? ` · ${formatComparacaoDiferenca(comparacao)}`
                : ""
            }`}
            hintClassName={tone}
            extra={
              <p className="mt-1 text-xs font-semibold leading-snug text-[#5b6577]">
                Mensalidades dos contratos fechados
                <span className="mt-0.5 block font-extrabold text-navy">
                  {dashboard.mensalidadesContratosFechados == null
                    ? semDados
                    : formatMensalidadesContratosFechados(
                        dashboard.mensalidadesContratosFechados
                      )}
                </span>
              </p>
            }
            itens={detalhesIndicadores.valorFechado.map((row) =>
              itemFechamento(row, infoValor(row))
            )}
            indisponivel={
              detalhesIndicadores.valorFechado.length === 0 &&
              dashboard.origemValorPeriodo === "historico_manual"
                ? dashboard.mensagemDetalhesIndisponiveis ?? semDados
                : null
            }
            aberto={aberto?.id === "valor"}
          />
        </div>
        <div className="min-w-0 min-[1100px]:col-span-4">
          <CardIndicador
            {...comum}
            onHover={() => hover("previstas")}
            onLeave={() => leave("previstas")}
            onToggle={() => toggle("previstas")}
            label={`Mensalidades previstas — ${mensalidades.periodoLabel}`}
            value={
              mensalidades.disponivel
                ? formatCurrency(mensalidades.valor)
                : semDados
            }
            extra={
              <>
                <p className="mt-1 text-xs font-semibold leading-snug text-[#5b6577]">
                  {mensalidades.disponivel
                    ? mensalidades.contratosLabel
                    : mensalidades.mensagemIndisponivel}
                </p>
                <p className="mt-1 text-[11px] font-medium leading-snug text-app-muted">
                  Por vencimento da mensalidade · inclui pagas e em aberto
                </p>
                {mensalidades.disponivel && mensalidades.pendencias > 0 ? (
                  <p className="mt-1 text-[11px] font-semibold text-[#92400e]">
                    {mensalidades.pendencias === 1
                      ? "1 contratação sem dados para calcular as parcelas"
                      : `${mensalidades.pendencias} contratações sem dados para calcular as parcelas`}
                  </p>
                ) : null}
              </>
            }
            rodape={
              <button
                type="button"
                className="mt-1 px-2 text-[11px] font-bold text-[#4354e8] hover:underline"
                onClick={() => setMensalidadesAbertas(true)}
              >
                Relação completa
              </button>
            }
            itens={itensPrevistas}
            indisponivel={
              mensalidades.disponivel
                ? null
                : mensalidades.mensagemIndisponivel ?? semDados
            }
            aberto={aberto?.id === "previstas"}
          />
        </div>
        <div className="min-w-0 min-[1100px]:col-span-4">
          <CardIndicador
            {...comum}
            onHover={() => hover("ticket")}
            onLeave={() => leave("ticket")}
            onToggle={() => toggle("ticket")}
            label="Ticket médio"
            value={
              indicadoresDetalhadosDisponiveis
                ? formatCurrency(dashboard.ticketMedio)
                : semDados
            }
            itens={detalhesIndicadores.ticket.map((row) =>
              itemFechamento(row, formatCurrency(row.valorFechado))
            )}
            indisponivel={indisponivelContagem}
            aberto={aberto?.id === "ticket"}
          />
        </div>
        <div className="min-w-0 min-[1100px]:col-span-3">
          <CardIndicador
            {...comum}
            count
            onHover={() => hover("novos")}
            onLeave={() => leave("novos")}
            onToggle={() => toggle("novos")}
            label="Novos clientes"
            value={
              indicadoresDetalhadosDisponiveis
                ? String(dashboard.novosClientes)
                : semDados
            }
            itens={detalhesIndicadores.novos.map((row) =>
              itemFechamento(row, null)
            )}
            indisponivel={indisponivelContagem}
            aberto={aberto?.id === "novos"}
          />
        </div>
        <div className="min-w-0 min-[1100px]:col-span-3">
          <CardIndicador
            {...comum}
            count
            onHover={() => hover("renovacoes")}
            onLeave={() => leave("renovacoes")}
            onToggle={() => toggle("renovacoes")}
            label="Renovações"
            value={
              indicadoresDetalhadosDisponiveis
                ? String(dashboard.renovacoes)
                : semDados
            }
            itens={detalhesIndicadores.renovacoes.map((row) =>
              itemFechamento(row, null)
            )}
            indisponivel={indisponivelContagem}
            aberto={aberto?.id === "renovacoes"}
          />
        </div>
        <div className="min-w-0 min-[1100px]:col-span-3">
          <CardIndicador
            {...comum}
            count
            onHover={() => hover("aprovados")}
            onLeave={() => leave("aprovados")}
            onToggle={() => toggle("aprovados")}
            label="Contratos Aprovados"
            value={
              indicadoresDetalhadosDisponiveis
                ? String(dashboard.contratosFechados)
                : semDados
            }
            itens={detalhesIndicadores.aprovados.map((row) =>
              itemFechamento(row, null)
            )}
            indisponivel={indisponivelContagem}
            aberto={aberto?.id === "aprovados"}
          />
        </div>
        <div className="min-w-0 min-[1100px]:col-span-3">
          <CardIndicador
            {...comum}
            count
            onHover={() => hover("encerrados")}
            onLeave={() => leave("encerrados")}
            onToggle={() => toggle("encerrados")}
            label="Contratos encerrados"
            value={
              indicadoresDetalhadosDisponiveis
                ? String(dashboard.contratosEncerrados)
                : semDados
            }
            itens={detalhesIndicadores.encerrados.map((row) =>
              itemFechamento(row, null)
            )}
            indisponivel={indisponivelContagem}
            aberto={aberto?.id === "encerrados"}
          />
        </div>
      </div>
      <GestaoComercialMensalidadesModal
        open={mensalidadesAbertas}
        onClose={() => setMensalidadesAbertas(false)}
        resumo={mensalidades}
      />
    </section>
  );
}
