"use client";

import type { GestaoComercialFilters } from "@/lib/gestao-comercial";
import { MESES_PT } from "@/lib/gestao-comercial";
import type { OrcamentoOrigemCliente } from "@/lib/orcamento-origem";
import { formatResponsavelOrcamentoDisplay } from "@/lib/orcamento-responsavel";

interface GestaoComercialFiltersProps {
  filters: GestaoComercialFilters;
  anosOptions: number[];
  responsaveisOptions: string[];
  origemOptions: readonly { value: OrcamentoOrigemCliente; label: string }[];
  onChange: <K extends keyof GestaoComercialFilters>(
    key: K,
    value: GestaoComercialFilters[K]
  ) => void;
  onClear: () => void;
}

const controlClass =
  "field-input field-input-compact mt-0.5 w-full min-w-0 max-w-full max-sm:h-11 max-sm:rounded-[10px] max-sm:px-3 max-sm:text-sm";

function FilterField({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`field min-w-0 ${className ?? ""}`}>
      <label className="block">
        <span className="block leading-tight">{label}</span>
        {children}
      </label>
    </div>
  );
}

export function GestaoComercialFiltersBar({
  filters,
  anosOptions,
  responsaveisOptions,
  origemOptions,
  onChange,
  onClear,
}: GestaoComercialFiltersProps) {
  return (
    <div className="rounded-2xl border border-[#e8edf5] bg-white px-3 py-2 shadow-[0_4px_18px_rgba(15,23,42,0.04)]">
      <h3 className="sr-only">Filtros</h3>
      <div className="grid grid-cols-2 items-end gap-x-2 gap-y-2 sm:flex sm:flex-wrap">
        <FilterField
          label="Ano"
          className="sm:w-[5.25rem] sm:shrink-0 sm:grow-0"
        >
          <select
            className={controlClass}
            value={filters.ano}
            onChange={(e) => onChange("ano", Number(e.target.value))}
          >
            {anosOptions.map((ano) => (
              <option key={ano} value={ano}>
                {ano}
              </option>
            ))}
          </select>
        </FilterField>
        <FilterField
          label="Mês (cards)"
          className="sm:w-[7rem] sm:shrink-0 sm:grow-0"
        >
          <select
            className={controlClass}
            value={filters.mes ?? ""}
            onChange={(e) =>
              onChange("mes", e.target.value ? Number(e.target.value) : null)
            }
            disabled={filters.usarPeriodoPersonalizado}
          >
            {MESES_PT.map((label, idx) => (
              <option key={label} value={idx + 1}>
                {label}
              </option>
            ))}
          </select>
        </FilterField>
        <FilterField
          label="Responsável (fechamento)"
          className="col-span-2 sm:w-auto sm:min-w-[12rem] sm:max-w-[20rem] sm:shrink sm:basis-[12rem] sm:grow"
        >
          <select
            className={controlClass}
            value={filters.responsavel}
            onChange={(e) => onChange("responsavel", e.target.value)}
          >
            <option value="">Todos</option>
            {responsaveisOptions.map((nome) => (
              <option key={nome} value={nome}>
                {formatResponsavelOrcamentoDisplay(nome)}
              </option>
            ))}
          </select>
        </FilterField>
        <FilterField
          label="Origem"
          className="sm:w-[7.25rem] sm:shrink-0 sm:grow-0"
        >
          <select
            className={controlClass}
            value={filters.origem}
            onChange={(e) =>
              onChange("origem", e.target.value as GestaoComercialFilters["origem"])
            }
          >
            <option value="">Todas</option>
            {origemOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </FilterField>
        <FilterField
          label="Novo / Renovação"
          className="sm:w-[8.75rem] sm:shrink-0 sm:grow-0"
        >
          <select
            className={controlClass}
            value={filters.tipo}
            onChange={(e) =>
              onChange("tipo", e.target.value as GestaoComercialFilters["tipo"])
            }
          >
            <option value="">Todos</option>
            <option value="novo">Novos clientes</option>
            <option value="renovacao">Renovações</option>
          </select>
        </FilterField>
        <FilterField
          label="Status do contrato"
          className="col-span-2 sm:w-[9.25rem] sm:shrink-0 sm:grow-0"
        >
          <select
            className={controlClass}
            value={filters.statusContrato}
            onChange={(e) =>
              onChange(
                "statusContrato",
                e.target.value as GestaoComercialFilters["statusContrato"]
              )
            }
          >
            <option value="ativos">Ativos</option>
            <option value="encerrados">Encerrados/Cancelados</option>
            <option value="todos">Todos</option>
          </select>
        </FilterField>

        <div className="col-span-2 flex flex-wrap items-end gap-2 sm:contents">
          <div className="flex w-full items-center justify-between gap-2 sm:contents">
            <label className="flex h-11 items-center gap-2 text-xs font-semibold text-[#64748b] sm:h-9 sm:shrink-0">
              <input
                type="checkbox"
                className="h-4 w-4 shrink-0 accent-[#4f63ff]"
                checked={filters.usarPeriodoPersonalizado}
                onChange={(e) =>
                  onChange("usarPeriodoPersonalizado", e.target.checked)
                }
              />
              <span className="whitespace-nowrap">Período personalizado</span>
            </label>
            <button
              type="button"
              className="btn btn-muted btn-compact h-11 shrink-0 sm:h-9"
              onClick={onClear}
            >
              Limpar
            </button>
          </div>
          {filters.usarPeriodoPersonalizado ? (
            <>
              <FilterField
                label="De"
                className="basis-[calc(50%-0.25rem)] overflow-hidden sm:w-[9.25rem] sm:min-w-0 sm:flex-none sm:basis-auto sm:grow-0"
              >
                <input
                  type="date"
                  className={controlClass}
                  value={filters.periodoInicio}
                  onChange={(e) => onChange("periodoInicio", e.target.value)}
                />
              </FilterField>
              <FilterField
                label="Até"
                className="basis-[calc(50%-0.25rem)] overflow-hidden sm:w-[9.25rem] sm:min-w-0 sm:flex-none sm:basis-auto sm:grow-0"
              >
                <input
                  type="date"
                  className={controlClass}
                  value={filters.periodoFim}
                  onChange={(e) => onChange("periodoFim", e.target.value)}
                />
              </FilterField>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
