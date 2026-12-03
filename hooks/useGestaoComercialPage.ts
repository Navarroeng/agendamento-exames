"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { todayIsoSaoPaulo } from "@/lib/agendamento-datetime";
import {
  buildGestaoComercialDashboard,
  defaultGestaoComercialFilters,
  type GestaoComercialDashboard,
  type GestaoComercialFechamentoRow,
  type GestaoComercialFilters,
  type GestaoComercialHistoricoMensal,
} from "@/lib/gestao-comercial";
import {
  montarMensalidadesPrevistas,
  periodoVencimentoGestaoComercial,
  resumoMensalidadesIndisponivel,
  type FonteMensalidadePrevista,
  type ResumoMensalidadesPrevistas,
} from "@/lib/gestao-comercial-mensalidades";
import { ORCAMENTO_ORIGEM_OPTIONS } from "@/lib/orcamento-origem";
import {
  GestaoComercialForbiddenError,
  listarFechamentosGestaoComercial,
  listarFontesMensalidadesPrevistas,
  listarHistoricoMensalGestaoComercial,
} from "@/services/gestao-comercial.service";

function filtrosIniciaisDaRota(params: {
  get: (key: string) => string | null;
}): GestaoComercialFilters {
  const base = defaultGestaoComercialFilters();
  const ano = Number(params.get("ano"));
  const mes = Number(params.get("mes"));
  const tipo = params.get("tipo");
  if (Number.isInteger(ano) && ano >= 2000 && ano <= 2100) base.ano = ano;
  if (Number.isInteger(mes) && mes >= 1 && mes <= 12) base.mes = mes;
  if (tipo === "novo" || tipo === "renovacao") base.tipo = tipo;
  return base;
}

export function useGestaoComercialPage() {
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [allRows, setAllRows] = useState<GestaoComercialFechamentoRow[]>([]);
  const [historico, setHistorico] = useState<GestaoComercialHistoricoMensal[]>(
    []
  );
  const [fontesMensalidades, setFontesMensalidades] = useState<
    FonteMensalidadePrevista[]
  >([]);
  const [erroMensalidades, setErroMensalidades] = useState<string | null>(null);
  const [filters, setFilters] = useState<GestaoComercialFilters>(() =>
    filtrosIniciaisDaRota(searchParams)
  );

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    setForbidden(false);
    setErroMensalidades(null);
    try {
      const [rows, hist, cargaMensalidades] = await Promise.all([
        listarFechamentosGestaoComercial(),
        listarHistoricoMensalGestaoComercial(),
        listarFontesMensalidadesPrevistas().catch((err: unknown) => {
          if (err instanceof GestaoComercialForbiddenError) throw err;
          return {
            fontes: [] as FonteMensalidadePrevista[],
            mensagem:
              err instanceof Error
                ? err.message
                : "Falha ao carregar as mensalidades previstas.",
          };
        }),
      ]);
      setAllRows(rows);
      setHistorico(hist);
      if ("mensagem" in cargaMensalidades) {
        setFontesMensalidades([]);
        setErroMensalidades(cargaMensalidades.mensagem);
      } else {
        setFontesMensalidades(cargaMensalidades.fontes);
        setErroMensalidades(null);
      }
    } catch (err) {
      if (err instanceof GestaoComercialForbiddenError) {
        setForbidden(true);
        setAllRows([]);
        setHistorico([]);
        setFontesMensalidades([]);
        setErroMensalidades(null);
      } else {
        setError(
          err instanceof Error ? err.message : "Falha ao carregar Gestão Comercial."
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const dashboard: GestaoComercialDashboard = useMemo(
    () => buildGestaoComercialDashboard(allRows, filters, historico),
    [allRows, filters, historico]
  );

  const hojeIso = todayIsoSaoPaulo();
  const mensalidades: ResumoMensalidadesPrevistas = useMemo(() => {
    const periodo = periodoVencimentoGestaoComercial(filters);
    if (erroMensalidades) {
      return resumoMensalidadesIndisponivel(periodo, erroMensalidades);
    }
    return montarMensalidadesPrevistas(fontesMensalidades, periodo, hojeIso);
  }, [erroMensalidades, filters, fontesMensalidades, hojeIso]);

  const responsaveisOptions = useMemo(() => {
    const set = new Set<string>();
    for (const row of allRows) {
      if (row.responsavelNoFechamento) set.add(row.responsavelNoFechamento);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [allRows]);

  const anosOptions = useMemo(() => {
    const set = new Set<number>();
    const current = new Date().getFullYear();
    set.add(current);
    for (const row of allRows) {
      const y = Number(row.aprovadoEm.slice(0, 4));
      if (Number.isFinite(y)) set.add(y);
    }
    for (const h of historico) {
      if (Number.isFinite(h.ano)) set.add(h.ano);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [allRows, historico]);

  const handleFilterChange = useCallback(
    <K extends keyof GestaoComercialFilters>(
      key: K,
      value: GestaoComercialFilters[K]
    ) => {
      setFilters((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const handleClearFilters = useCallback(() => {
    setFilters(defaultGestaoComercialFilters());
  }, []);

  return {
    loading,
    error,
    forbidden,
    filters,
    dashboard,
    mensalidades,
    responsaveisOptions,
    anosOptions,
    origemOptions: ORCAMENTO_ORIGEM_OPTIONS,
    handleFilterChange,
    handleClearFilters,
    reload,
  };
}
