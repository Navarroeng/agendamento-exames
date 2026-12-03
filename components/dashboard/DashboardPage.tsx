"use client";

import { AppShell } from "@/components/layout/AppShell";
import { Panel } from "@/components/ui/Panel";
import { IconCalendar, IconHome } from "@/components/ui/icons/OutlineIcons";
import { useAuth } from "@/contexts/AuthContext";
import { useDashboardPage } from "@/hooks/useDashboardPage";
import { usuarioPodeVerDashboardGerencial } from "@/lib/dashboard-gerencial-acesso";
import { DashboardAgenda } from "./DashboardAgenda";
import { DashboardGerencialPage } from "./DashboardGerencialPage";
import { DashboardKpiDetailModal } from "./DashboardKpiDetailModal";
import { DashboardQuickActions } from "./DashboardQuickActions";
import {
  DASHBOARD_KPI_CARD_ICONS,
  DashboardSummaryCards,
} from "./DashboardSummaryCards";

export function DashboardPage() {
  const { profile, loading } = useAuth();
  if (loading || !profile) {
    return (
      <AppShell
        title="Dashboard"
        subtitle="Carregando o dashboard."
        icon={<IconHome size={20} />}
      >
        <p className="py-10 text-center text-sm text-app-muted">
          Carregando dashboard...
        </p>
      </AppShell>
    );
  }
  if (usuarioPodeVerDashboardGerencial(profile.perfil, profile.ativo)) {
    return <DashboardGerencialPage />;
  }
  return <DashboardOperacionalPage />;
}

function DashboardOperacionalPage() {
  const {
    loading,
    error,
    kpis,
    agenda,
    agendaFilter,
    setAgendaFilter,
    selectedKpi,
    selectedKpiRows,
    openKpiDetail,
    closeKpiDetail,
  } = useDashboardPage();

  return (
    <AppShell
      title="Dashboard"
      subtitle="Visão operacional — pendências anteriores e acompanhamento do mês."
      icon={<IconHome size={20} />}
    >
      <div className="space-y-5">
        <DashboardQuickActions />

        {loading && (
          <p className="py-10 text-center text-sm text-app-muted">
            Carregando dashboard...
          </p>
        )}

        {!loading && error && (
          <p className="py-10 text-center text-sm text-brand-red">{error}</p>
        )}

        {!loading && !error && (
          <>
            <DashboardSummaryCards kpis={kpis} onCardClick={openKpiDetail} />

            <Panel
              title="Atividades do Dia"
              icon={<IconCalendar size={16} />}
              iconTone="blue"
            >
              <DashboardAgenda
                rows={agenda}
                filter={agendaFilter}
                onFilterChange={setAgendaFilter}
              />
            </Panel>
          </>
        )}
      </div>

      <DashboardKpiDetailModal
        kpiKey={selectedKpi}
        rows={selectedKpiRows}
        icon={selectedKpi ? DASHBOARD_KPI_CARD_ICONS[selectedKpi] : null}
        onClose={closeKpiDetail}
      />
    </AppShell>
  );
}
