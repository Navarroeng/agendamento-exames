"use client";

import { useState, type ReactNode } from "react";
import { IconCalendar, IconClock } from "@/components/ui/icons/OutlineIcons";
import type { AtendimentoFichaPortal } from "@/lib/portal-agrovias-agendamentos";

export function PortalAgendamentosFicha({
  proximos,
  historico,
}: {
  proximos: AtendimentoFichaPortal[];
  historico: AtendimentoFichaPortal[];
}) {
  return (
    <div className="space-y-4">
      <Secao titulo="Próximos atendimentos" itens={proximos} vazio="Nenhum atendimento próximo." />
      <Secao titulo="Histórico" itens={historico} vazio="Nenhum atendimento no histórico." />
    </div>
  );
}

function Secao({
  titulo,
  itens,
  vazio,
}: {
  titulo: string;
  itens: AtendimentoFichaPortal[];
  vazio: string;
}) {
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold text-[#101D4A]">{titulo}</h3>
      {itens.length === 0 ? <p className="text-xs text-slate-500">{vazio}</p> : null}
      <ul className="space-y-3">
        {itens.map((item) => (
          <li key={item.id}>
            <CardAtendimento item={item} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function CardAtendimento({ item }: { item: AtendimentoFichaPortal }) {
  const [copia, setCopia] = useState<"ok" | "erro" | null>(null);

  async function copiarEndereco() {
    if (!item.endereco) return;
    try {
      await navigator.clipboard.writeText(item.endereco);
      setCopia("ok");
    } catch {
      setCopia("erro");
    }
    window.setTimeout(() => setCopia(null), 1800);
  }

  return (
    <article className="rounded-2xl border border-[#E6EAF2] bg-white p-3 shadow-[0_4px_16px_rgba(15,23,42,0.04)] ring-1 ring-[#C4A15A]/20">
      <header className="flex flex-wrap items-start justify-between gap-2 border-b border-[#EEF2F8] pb-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold leading-5 text-[#101D4A]">{item.tipoOcupacional}</p>
        </div>
        <span className="inline-flex rounded-full bg-[#F8F6F1] px-2.5 py-0.5 text-xs font-semibold text-[#7A5C1E] ring-1 ring-inset ring-[#E6D7B0]">
          {item.situacao}
        </span>
      </header>

      <div className="mt-3 grid gap-3 sidebar:grid-cols-[minmax(0,11rem)_minmax(0,1fr)]">
        <div className="space-y-1.5 rounded-xl bg-[#F4F7FB] px-3 py-2.5">
          <p className="flex items-start gap-2 text-sm font-medium text-[#101D4A]">
            <IconCalendar size={16} className="mt-0.5 shrink-0 text-[#C4A15A]" />
            <span className="min-w-0 break-words">{item.dataLabel || "Data não informada"}</span>
          </p>
          <p className="flex items-start gap-2 text-xs text-slate-600">
            <IconClock size={16} className="mt-0.5 shrink-0 text-[#C4A15A]" />
            <span className="min-w-0 break-words">
              {item.tipo === "programado"
                ? "Aguardando agendamento"
                : item.horarioLabel || "Horário não informado"}
            </span>
          </p>
        </div>

        <div className="min-w-0 space-y-3">
          <Bloco titulo="Exames a realizar">
            {item.exames.length > 0 ? (
              <ul className="flex flex-wrap gap-1.5">
                {item.exames.map((exame) => (
                  <li
                    key={exame.id}
                    className="max-w-full break-words rounded-full bg-[#F4F7FB] px-2.5 py-0.5 text-xs font-medium text-[#101D4A] ring-1 ring-inset ring-[#DCE5F4]"
                  >
                    {exame.nome}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500">
                {item.tipo === "programado" ? "Exames ainda não informados" : "Exames ainda não informados"}
              </p>
            )}
          </Bloco>

          <Bloco titulo="Local de atendimento">
            {item.endereco ? (
              <>
                <p className="break-words text-xs leading-5 text-[#101D4A]">{item.endereco}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="rounded-lg border border-[#DCE5F4] bg-white px-2.5 py-1 text-xs font-semibold text-[#101D4A] hover:bg-[#F8F6F1]"
                    onClick={() => void copiarEndereco()}
                  >
                    {copia === "ok" ? "Endereço copiado" : copia === "erro" ? "Não foi possível copiar" : "Copiar endereço"}
                  </button>
                  {item.mapaUrl ? (
                    <a
                      href={item.mapaUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg border border-[#DCE5F4] bg-white px-2.5 py-1 text-xs font-semibold text-[#101D4A] hover:bg-[#F8F6F1]"
                    >
                      Ver no mapa
                    </a>
                  ) : null}
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-500">Local de atendimento ainda não informado</p>
            )}
          </Bloco>

          {item.preparos.length > 0 ? (
            <Bloco titulo="Orientações de preparo">
              <ul className="space-y-2">
                {item.preparos.map((itemPreparo) => (
                  <li key={`${itemPreparo.nome}:${itemPreparo.preparo}`} className="text-xs text-[#101D4A]">
                    <p className="font-semibold">{itemPreparo.nome}</p>
                    <p className="mt-0.5 whitespace-pre-line text-slate-600">{itemPreparo.preparo}</p>
                  </li>
                ))}
              </ul>
            </Bloco>
          ) : null}
        </div>
      </div>
    </article>
  );
}

function Bloco({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div>
      <h4 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#7A5C1E]">{titulo}</h4>
      <div className="mt-1.5">{children}</div>
    </div>
  );
}
