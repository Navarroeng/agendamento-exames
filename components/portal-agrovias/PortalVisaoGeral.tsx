"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { NavIcon, type NavIconKey } from "@/components/ui/icons/OutlineIcons";
import type { AbaVisao, ExameVisao, VisaoPortalAgrovias } from "@/lib/portal-agrovias-visao";
import {
  buscarDetalheObraPortal,
  PainelObraPortal,
} from "@/components/portal-agrovias/PortalListasAgrovias";
import { ModalDocumentosPendentes } from "@/components/portal-agrovias/ModalDocumentosPendentes";
import type { ObraDetalhePortal } from "@/lib/portal-agrovias-obras";

const CARTAO = "min-w-0 rounded-2xl border border-[#E6EAF2] bg-white p-4 text-left shadow-[0_4px_16px_rgba(15,23,42,0.04)]";
const LIMITE = 5;

const MESES = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];

function CaixaData({ iso, hoje }: { iso: string; hoje: string }) {
  const [ano, mes, dia] = iso.split("-");
  const indice = Number(mes) - 1;
  const rotuloMes = MESES[indice] ?? "";
  const mesmoAno = ano === hoje.slice(0, 4);
  return (
    <span className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-[#F7F4EC] leading-none">
      <span className="text-lg font-bold text-[#101D4A]">{mesmoAno ? String(Number(dia)) : rotuloMes}</span>
      <span className="mt-0.5 text-[10px] font-bold tracking-wide text-[#C4A15A]">{mesmoAno ? rotuloMes : ano}</span>
    </span>
  );
}

function CartaoIndicador({
  icone,
  titulo,
  valor,
  href,
  onClick,
  onTentarNovamente,
}: {
  icone: NavIconKey;
  titulo: string;
  valor: number | null;
  href?: string;
  onClick?: () => void;
  onTentarNovamente?: () => void;
}) {
  const corpo = (
    <>
      <NavIcon iconKey={icone} size={22} className="text-[#C4A15A]" />
      <p className="mt-3 break-words text-sm font-semibold text-[#101D4A]">{titulo}</p>
      {valor === null ? (
        <div className="mt-2 space-y-2">
          <p className="text-sm text-rose-700">Não foi possível carregar.</p>
          {onTentarNovamente ? (
            <button
              type="button"
              className="text-sm font-semibold text-[#C4A15A] underline-offset-2 hover:underline"
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onTentarNovamente();
              }}
            >
              Tentar novamente
            </button>
          ) : null}
        </div>
      ) : (
        <p className="mt-2 text-3xl font-bold leading-none text-[#101D4A]">{valor}</p>
      )}
    </>
  );
  if (valor === null) return <div className={CARTAO}>{corpo}</div>;
  if (href) {
    return (
      <Link href={href} className={`${CARTAO} transition-colors hover:border-[#C4A15A]`}>
        {corpo}
      </Link>
    );
  }
  return (
    <button type="button" className={`${CARTAO} transition-colors hover:border-[#C4A15A]`} onClick={onClick}>
      {corpo}
    </button>
  );
}

function quantidade(total: number, um: string, varios: string): string {
  return `${total} ${total === 1 ? um : varios}`;
}

function quandoExame(exame: ExameVisao): string {
  if (exame.situacao === "Agendado" && exame.horario) {
    return `${exame.horario.replace(":", "h")} · Agendado`;
  }
  return exame.situacao;
}

export function PortalVisaoGeral({
  visao,
  carregando,
  fichaAberta,
  recargaPendencias = 0,
  onAbrirColaborador,
  onBaixar,
  onAtualizarVisao,
  onDocumentoRhAlterado,
}: {
  visao: VisaoPortalAgrovias | null;
  carregando: boolean;
  fichaAberta: boolean;
  recargaPendencias?: number;
  onAbrirColaborador: (id: string, aba: AbaVisao | "obras") => void;
  onBaixar: (caminho: string) => void;
  onAtualizarVisao?: () => void;
  onDocumentoRhAlterado?: (colaboradorId: string, categoria?: string | null) => void;
}) {
  const [lista, setLista] = useState<"pendencias" | null>(null);
  const [obraId, setObraId] = useState<string | null>(null);
  const [detalhe, setDetalhe] = useState<ObraDetalhePortal | null>(null);
  const [documentosDisponiveis, setDocumentosDisponiveis] = useState(true);
  const [obraEstado, setObraEstado] = useState<"idle" | "carregando" | "ok" | "falha">("idle");
  const [obraErro, setObraErro] = useState("");
  const pedidoObra = useRef(0);

  function abrirObra(id: string) {
    const pedido = ++pedidoObra.current;
    setLista(null);
    setObraId(id);
    setDetalhe(null);
    setObraEstado("carregando");
    setObraErro("");
    setDocumentosDisponiveis(true);
    void buscarDetalheObraPortal(id)
      .then((resultado) => {
        if (pedido !== pedidoObra.current) return;
        setDetalhe(resultado.obra);
        setDocumentosDisponiveis(resultado.documentosDisponiveis);
        setObraEstado("ok");
      })
      .catch((falha: unknown) => {
        if (pedido !== pedidoObra.current) return;
        setObraEstado("falha");
        setObraErro(falha instanceof Error ? falha.message : "Não foi possível carregar a obra.");
      });
  }

  function abrirPessoa(id: string, aba: AbaVisao) {
    setLista(null);
    onAbrirColaborador(id, aba);
  }

  useEffect(() => {
    if (!obraId || fichaAberta) return;
    function aoTeclar(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setObraId(null);
      setDetalhe(null);
      setObraEstado("idle");
    }
    window.addEventListener("keydown", aoTeclar, true);
    return () => window.removeEventListener("keydown", aoTeclar, true);
  }, [obraId, fichaAberta]);

  if (carregando && !visao) {
    return <p className="text-sm text-slate-500">Carregando…</p>;
  }
  if (!visao) {
    return <p className="text-sm text-rose-700">Não foi possível carregar a visão geral.</p>;
  }

  const exames = visao.exames;
  const obras = visao.obras;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-[#101D4A]">Visão geral</h1>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <CartaoIndicador
          icone="users"
          titulo="Colaboradores ativos"
          valor={visao.colaboradoresAtivos}
          href="/portal-agrovias/colaboradores?situacao=ativo"
        />
        <CartaoIndicador
          icone="briefcase"
          titulo="Obras cadastradas"
          valor={visao.obrasCadastradas ?? visao.obrasAndamento}
          href="/portal-agrovias/obras"
        />
        <CartaoIndicador
          icone="document"
          titulo="Documentos pendentes"
          valor={visao.documentosPendentes}
          onClick={() => setLista("pendencias")}
          onTentarNovamente={onAtualizarVisao}
        />
      </div>
      <div className="grid grid-cols-1 items-start gap-3 sidebar:grid-cols-2">
        <section className={CARTAO}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#101D4A]">Próximos exames</h2>
            {exames && exames.length > LIMITE ? (
              <Link href="/portal-agrovias/periodicos" className="text-sm font-semibold text-[#C4A15A]">
                Ver todos
              </Link>
            ) : null}
          </div>
          {exames === null ? (
            <p className="mt-3 text-sm text-rose-700">Não foi possível carregar os exames.</p>
          ) : exames.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">Nenhum exame previsto.</p>
          ) : (
            <ul className="mt-2 divide-y divide-[#E6EAF2]">
              {exames.slice(0, LIMITE).map((exame) => (
                <li key={exame.id} className="flex items-center gap-3 py-3">
                  <CaixaData iso={exame.data} hoje={visao.hoje} />
                  <div className="min-w-0">
                    {exame.colaboradorId ? (
                      <button
                        type="button"
                        className="break-words text-left font-semibold text-[#101D4A] hover:underline"
                        onClick={() => abrirPessoa(exame.colaboradorId ?? "", "agendamentos")}
                      >
                        {exame.colaborador}
                      </button>
                    ) : (
                      <span className="break-words font-semibold text-[#101D4A]">{exame.colaborador}</span>
                    )}
                    <p className="break-words text-sm text-slate-500">{exame.tipoExame}</p>
                    <p className="text-sm text-[#101D4A]">{quandoExame(exame)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className={CARTAO}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#101D4A]">Equipe por obra</h2>
            {obras && obras.length > LIMITE ? (
              <Link href="/portal-agrovias/obras" className="text-sm font-semibold text-[#C4A15A]">
                Ver todas as obras
              </Link>
            ) : null}
          </div>
          {obras === null ? (
            <p className="mt-3 text-sm text-rose-700">Não foi possível carregar as obras.</p>
          ) : obras.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">Nenhuma obra com equipe vinculada.</p>
          ) : (
            <ul className="mt-2 divide-y divide-[#E6EAF2]">
              {obras.slice(0, LIMITE).map((obra) => (
                <li key={obra.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-bold uppercase tracking-wide text-[#101D4A]">{obra.nome}</p>
                    <p className="break-words text-sm text-slate-500">{obra.plataforma}</p>
                    <p className="mt-1 break-words text-sm text-[#101D4A]">
                      {quantidade(obra.vinculados, "vinculado", "vinculados")}
                      {" · "}
                      {quantidade(obra.liberados, "liberado", "liberados")}
                      {" · "}
                      {quantidade(obra.aguardando, "aguardando liberação", "aguardando liberação")}
                    </p>
                  </div>
                  <button type="button" className="shrink-0 text-sm font-semibold text-[#C4A15A]" onClick={() => abrirObra(obra.id)}>
                    Ver obra →
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <ModalDocumentosPendentes
        aberto={lista === "pendencias"}
        fichaAberta={fichaAberta}
        recargaExterna={recargaPendencias}
        onFechar={() => setLista(null)}
        onAbrirFicha={(id) => onAbrirColaborador(id, "rh")}
        onAtualizarIndicador={() => onAtualizarVisao?.()}
        onDocumentoAlterado={(colaboradorId, categoria) => {
          onDocumentoRhAlterado?.(colaboradorId, categoria);
        }}
      />
      {obraId ? (
        <PainelObraPortal
          sobreModal={fichaAberta}
          estado={obraEstado}
          erro={obraErro}
          detalhe={detalhe}
          documentosDisponiveis={documentosDisponiveis}
          onFechar={() => {
            setObraId(null);
            setDetalhe(null);
            setObraEstado("idle");
          }}
          onColaborador={(id) => onAbrirColaborador(id, "obras")}
          onBaixar={onBaixar}
        />
      ) : null}
    </div>
  );
}
