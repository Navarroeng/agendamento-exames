"use client";

import { useCallback, useEffect, useState } from "react";
import type { DashboardGerencialPayload } from "@/lib/dashboard-gerencial";

export function useDashboardGerencial(ano: number, mes: number) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<DashboardGerencialPayload | null>(null);

  const refresh = useCallback(async (silencioso = false) => {
    if (!silencioso) setLoading(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/dashboard/gerencial?ano=${ano}&mes=${mes}`,
        { cache: "no-store" }
      );
      const body = (await response.json()) as
        | DashboardGerencialPayload
        | { error?: string };
      if (response.status === 401 || response.status === 403) {
        setData(null);
        setError(
          "error" in body && body.error
            ? body.error
            : "Acesso restrito a administradores."
        );
        return;
      }
      if (!response.ok) {
        setData(null);
        setError("Erro ao carregar a visão gerencial.");
        return;
      }
      setData(body as DashboardGerencialPayload);
    } catch (err) {
      console.error(err);
      setData(null);
      setError("Erro ao carregar a visão gerencial.");
    } finally {
      if (!silencioso) setLoading(false);
    }
  }, [ano, mes]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { loading, error, data, refresh };
}
