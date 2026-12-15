"use client";

import { useState } from "react";
import { IconCalendar, IconClock, IconMapPin } from "@/components/ui/icons/OutlineIcons";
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
      {itens.length === 0 ? <p className="text-[13px] text-slate-500">{vazio}</p> : null}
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
  const quantidadeExames = item.exames.length;
  const quantidadePreparos = item.preparos.length;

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
    <article className="rounded-2xl border border-[#E6EAF2] bg-white p-3 shadow-[0_4px_16px_rgba(15,23,42,0.04)]">
      <header className="flex flex-wrap items-start justify-between gap-2 border-b border-[#EEF2F8] pb-2">
        <p className="min-w-0 text-sm font-semibold leading-5 text-[#101D4A]">{item.tipoOcupacional}</p>
        <span className="inline-flex rounded-full bg-[#101D4A] px-2.5 py-0.5 text-xs font-semibold text-white">
          {item.situacao}
        </span>
      </header>

      <div className="mt-3 grid items-start gap-3 sidebar:grid-cols-[minmax(0,10.5rem)_minmax(0,1fr)]">
        <div className="space-y-1.5 rounded-xl bg-[#101D4A] px-3 py-2.5 text-white">
          <p className="flex items-start gap-2 text-sm font-semibold leading-5">
            <IconCalendar size={15} className="mt-0.5 shrink-0 text-[#C4A15A]" />
            <span className="min-w-0 break-words">{item.dataLabel || "Data não informada"}</span>
          </p>
          <p className="flex items-start gap-2 text-[13px] leading-4 text-white/90">
            <IconClock size={15} className="mt-0.5 shrink-0 text-[#C4A15A]" />
            <span className="min-w-0 break-words">
              {item.tipo === "programado"
                ? "Aguardando agendamento"
                : item.horarioLabel || "Horário não informado"}
            </span>
          </p>
          {item.ordemChegada ? (
            <p className="pl-[23px] text-[12px] leading-4 text-white/75">Ordem de chegada</p>
          ) : null}
        </div>

        <div className="min-w-0 space-y-3">
          <section className="rounded-xl bg-[#F4F7FB] px-3 py-2.5">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h4 className="text-[13px] font-semibold text-[#101D4A]">Exames a realizar</h4>
              <span className="text-[12px] text-slate-500">
                {quantidadeExames === 1 ? "1 exame" : `${quantidadeExames} exames`}
              </span>
            </div>
            {quantidadeExames > 0 ? (
              <ul className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1.5 md:grid-cols-2">
                {item.exames.map((exame) => (
                  <li key={exame.id} className="flex items-start gap-2 text-[13px] leading-4 text-[#101D4A]">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#C4A15A]" aria-hidden />
                    <span className="min-w-0 break-words">{exame.nome}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-[13px] text-slate-500">Exames ainda não informados</p>
            )}
          </section>

          <section>
            <div className="flex items-start gap-2">
              <IconMapPin size={15} className="mt-0.5 shrink-0 text-[#C4A15A]" />
              <div className="min-w-0 flex-1">
                <h4 className="text-[13px] font-semibold text-[#101D4A]">Local de atendimento</h4>
                {item.endereco ? (
                  <>
                    {item.enderecoLinhas.linha1 ? (
                      <p className="mt-1 break-words text-[13px] leading-5 text-[#101D4A]">{item.enderecoLinhas.linha1}</p>
                    ) : null}
                    {item.enderecoLinhas.linha2 ? (
                      <p className="break-words text-[13px] leading-5 text-slate-600">{item.enderecoLinhas.linha2}</p>
                    ) : null}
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
                  <p className="mt-1 text-[13px] text-slate-500">
                    {item.localErro
                      ? "Não foi possível carregar o local de atendimento"
                      : "Local de atendimento ainda não informado"}
                  </p>
                )}
              </div>
            </div>
          </section>

          {quantidadePreparos > 0 ? (
            <details className="rounded-xl border border-[#E6EAF2] bg-white px-3 py-2">
              <summary className="cursor-pointer list-none text-[13px] font-semibold text-[#101D4A] marker:content-none [&::-webkit-details-marker]:hidden">
                <span className="inline-flex flex-wrap items-baseline gap-x-2">
                  <span>Ver orientações de preparo</span>
                  <span className="font-medium text-slate-500">
                    {quantidadePreparos === 1 ? "1 exame" : `${quantidadePreparos} exames`}
                  </span>
                </span>
              </summary>
              <ul className="mt-2 space-y-2 border-t border-[#EEF2F8] pt-2">
                {item.preparos.map((itemPreparo) => (
                  <li key={`${itemPreparo.nome}:${itemPreparo.preparo}`} className="text-[13px] text-[#101D4A]">
                    <p className="font-semibold">{itemPreparo.nome}</p>
                    <p className="mt-0.5 whitespace-pre-line text-slate-600">{itemPreparo.preparo}</p>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      </div>
    </article>
  );
}
