"use client";

import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatCurrency } from "@/lib/money";
import {
  formatCelulaQuantidadeEvolucaoMensal,
  formatCelulaValorEvolucaoMensal,
  labelOrigemGestaoComercial,
  montarTabelaEvolucaoMensal,
  type GestaoComercialSerieMes,
} from "@/lib/gestao-comercial";

const NAVY = "#082b63";
const HIST = "#94a3b8";

type ModoVisualizacao = "grafico" | "tabela";

export function GestaoComercialEvolucaoChart({
  data,
  ano,
  totalAnual,
}: {
  data: GestaoComercialSerieMes[];
  ano: number;
  totalAnual?: number;
}) {
  const [modo, setModo] = useState<ModoVisualizacao>("grafico");
  const chartData = useMemo(
    () =>
      data.map((d) => ({
        ...d,
        valorPlot: d.valorFechado ?? 0,
      })),
    [data]
  );
  const tabela = useMemo(() => montarTabelaEvolucaoMensal(data), [data]);
  const totalExibido = totalAnual ?? tabela.totalValor;

  return (
    <div className="rounded-2xl border border-[#e8edf5] bg-white p-5 shadow-[0_4px_18px_rgba(15,23,42,0.04)]">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="text-sm font-extrabold text-navy">
            Evolução mensal {ano}
          </h4>
          <p className="mt-1 text-xs font-semibold text-app-muted">
            Total anual: {formatCurrency(totalExibido)}
          </p>
        </div>
        <div
          className="inline-flex rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-1 text-xs font-bold"
          role="tablist"
          aria-label={`Visualização da evolução mensal ${ano}`}
        >
          <button
            type="button"
            role="tab"
            aria-selected={modo === "grafico"}
            className={`rounded-lg px-3 py-1.5 ${
              modo === "grafico"
                ? "bg-white text-navy shadow-sm"
                : "text-[#64748b]"
            }`}
            onClick={() => setModo("grafico")}
          >
            Gráfico
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={modo === "tabela"}
            className={`rounded-lg px-3 py-1.5 ${
              modo === "tabela"
                ? "bg-white text-navy shadow-sm"
                : "text-[#64748b]"
            }`}
            onClick={() => setModo("tabela")}
          >
            Tabela
          </button>
        </div>
      </div>
      <p className="mb-2 text-xs text-app-muted">
        Valor total dos contratos fechados por mês.
        {modo === "grafico"
          ? " Meses em cinza = histórico anterior ao sistema."
          : " Meses de histórico anterior ao sistema trazem o valor consolidado, sem quantidade de contratos."}
      </p>
      {modo === "grafico" ? (
        <>
          <div className="mb-4 flex flex-wrap gap-3 text-[10px] font-bold uppercase tracking-wide text-[#8b95a8]">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: NAVY }} />
              Dados reais
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: HIST }} />
              Histórico anterior ao sistema
            </span>
          </div>
          {chartData.length === 0 ? (
            <p className="py-10 text-center text-sm text-app-muted">Sem dados</p>
          ) : (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" />
                <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                <YAxis
                  tick={{ fontSize: 10 }}
                  tickFormatter={(v) =>
                    Number(v) >= 1000
                      ? `${(Number(v) / 1000).toFixed(0)}k`
                      : String(v)
                  }
                />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    const point = payload[0]?.payload as GestaoComercialSerieMes & {
                      valorPlot?: number;
                    };
                    if (point.valorFechado == null) {
                      return (
                        <div className="rounded-lg border border-[#e8edf5] bg-white px-3 py-2 text-xs shadow-md">
                          <p className="font-bold text-navy">{label}</p>
                          <p>Sem valor</p>
                        </div>
                      );
                    }
                    return (
                      <div className="rounded-lg border border-[#e8edf5] bg-white px-3 py-2 text-xs shadow-md">
                        <p className="font-bold text-navy">{label}</p>
                        <p>Valor: {formatCurrency(point.valorFechado)}</p>
                        <p>Origem: {labelOrigemGestaoComercial(point.origem)}</p>
                        {point.origem === "sistema" ? (
                          <>
                            <p>Contratos: {point.quantidade ?? 0}</p>
                            <p>
                              Ticket médio:{" "}
                              {formatCurrency(point.ticketMedio ?? 0)}
                            </p>
                          </>
                        ) : (
                          <p className="text-app-muted">
                            Detalhes indisponíveis no histórico consolidado.
                          </p>
                        )}
                      </div>
                    );
                  }}
                />
                <Bar dataKey="valorPlot" name="Valor fechado" radius={[4, 4, 0, 0]}>
                  {chartData.map((entry) => (
                    <Cell
                      key={entry.mes}
                      fill={
                        entry.origem === "historico_manual" ? HIST : NAVY
                      }
                      fillOpacity={entry.valorFechado == null ? 0 : 1}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </>
      ) : (
        <TabelaEvolucaoMensal
          tabela={tabela}
          totalExibido={totalExibido}
        />
      )}
    </div>
  );
}

function TabelaEvolucaoMensal({
  tabela,
  totalExibido,
}: {
  tabela: ReturnType<typeof montarTabelaEvolucaoMensal>;
  totalExibido: number;
}) {
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[17.5rem] table-fixed text-left text-[11px] leading-tight sm:text-xs">
          <thead className="border-b border-[#eef2f7] text-[10px] uppercase tracking-wide text-[#8b95a8]">
            <tr>
              <th scope="col" className="w-[42%] px-1.5 py-1.5 font-bold sm:px-2">
                Mês
              </th>
              <th
                scope="col"
                className="w-[26%] px-1.5 py-1.5 text-right font-bold sm:px-2"
              >
                Qtde. de contratos
              </th>
              <th
                scope="col"
                className="w-[32%] px-1.5 py-1.5 text-right font-bold sm:px-2"
              >
                Valor total
              </th>
            </tr>
          </thead>
          <tbody>
            {tabela.linhas.map((linha) => (
              <tr key={linha.mes} className="border-b border-[#f5f7fb]">
                <th
                  scope="row"
                  className="px-1.5 py-1.5 font-semibold text-navy sm:px-2"
                >
                  <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
                    <span>{linha.label}</span>
                    {linha.historicoAnterior ? (
                      <span
                        className="text-[9px] font-semibold uppercase tracking-wide text-[#94a3b8]"
                        title="Histórico anterior ao sistema"
                      >
                        histórico
                      </span>
                    ) : null}
                  </span>
                </th>
                <td className="px-1.5 py-1.5 text-right tabular-nums text-[#334155] sm:px-2">
                  {formatCelulaQuantidadeEvolucaoMensal(linha.quantidade)}
                </td>
                <td className="whitespace-nowrap px-1.5 py-1.5 text-right font-semibold tabular-nums text-navy sm:px-2">
                  {formatCelulaValorEvolucaoMensal(linha.valorFechado)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-[#e2e8f0] bg-[#f8fafc]">
              <th
                scope="row"
                className="px-1.5 py-2 text-left text-[11px] font-extrabold text-navy sm:px-2 sm:text-xs"
              >
                Total do ano
              </th>
              <td className="px-1.5 py-2 text-right text-[11px] font-extrabold tabular-nums text-navy sm:px-2 sm:text-xs">
                {formatCelulaQuantidadeEvolucaoMensal(tabela.totalQuantidade)}
              </td>
              <td className="whitespace-nowrap px-1.5 py-2 text-right text-[11px] font-extrabold tabular-nums text-navy sm:px-2 sm:text-xs">
                {formatCurrency(totalExibido)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      {tabela.quantidadeParcial ? (
        <p className="mt-2 text-[11px] leading-snug text-app-muted">
          A quantidade somada cobre apenas os meses com dados disponíveis.
        </p>
      ) : null}
    </div>
  );
}
