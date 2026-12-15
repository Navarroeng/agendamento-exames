"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { NavIcon, type NavIconKey } from "@/components/ui/icons/OutlineIcons";
import {
  agruparExamesVisaoPorData,
  limitarGruposExamesVisao,
  partesDataCalendarioIso,
  rotuloCabecalhoGrupoExame,
  type AbaVisao,
  type ExameVisao,
  type VisaoPortalAgrovias,
} from "@/lib/portal-agrovias-visao";
import { ModalDocumentosPendentes } from "@/components/portal-agrovias/ModalDocumentosPendentes";
import { ModalAsosLiberados } from "@/components/portal-agrovias/ModalAsosLiberados";

const CARTAO =
  "min-w-0 rounded-2xl border border-[#E6EAF2] bg-white p-4 text-left shadow-[0_4px_16px_rgba(15,23,42,0.04)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4A15A]";
const LIMITE = 5;
const GRADE_EXAMES =
  "grid grid-cols-[minmax(0,1.55fr)_minmax(6rem,0.9fr)_4.5rem] items-center gap-x-3";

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

function horarioExame(exame: ExameVisao): string {
  if (exame.horario) return exame.horario.replace(":", "h");
  return "Não informado";
}

function CabecalhoDiaExames({ data, quantidadeAgendamentos }: { data: string; quantidadeAgendamentos: number }) {
  const rotulo = rotuloCabecalhoGrupoExame(data);
  const partes = partesDataCalendarioIso(data);
  if (!rotulo || !partes) return null;
  return (
    <div className="flex items-center gap-2 border-b border-[#E6EAF2] bg-[#F8F7F4] px-3 py-1.5">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#EDE8DC] bg-white">
        <span className="text-base font-bold leading-none tabular-nums text-[#101D4A]">
          {String(partes.dia).padStart(2, "0")}
        </span>
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold capitalize leading-tight text-[#101D4A]">{rotulo.mesAno}</p>
        <p className="mt-0.5 text-xs font-medium leading-tight text-[#8A6B2E]">
          {rotulo.diaSemana}
          {" · "}
          {quantidade(quantidadeAgendamentos, "agendamento", "agendamentos")}
        </p>
      </div>
    </div>
  );
}

function NomeColaboradorExame({
  exame,
  onAbrirPessoa,
}: {
  exame: ExameVisao;
  onAbrirPessoa: (id: string, aba: AbaVisao) => void;
}) {
  const classe =
    "min-w-0 break-words text-left text-sm font-semibold leading-snug text-[#101D4A] @[20rem]:line-clamp-2";
  if (exame.colaboradorId) {
    return (
      <button
        type="button"
        title={exame.colaborador}
        aria-label={exame.colaborador}
        className={`${classe} hover:underline`}
        onClick={() => onAbrirPessoa(exame.colaboradorId ?? "", "agendamentos")}
      >
        {exame.colaborador}
      </button>
    );
  }
  return (
    <span title={exame.colaborador} aria-label={exame.colaborador} className={classe}>
      {exame.colaborador}
    </span>
  );
}

function ListaProximosExames({
  exames,
  onAbrirPessoa,
}: {
  exames: ExameVisao[];
  onAbrirPessoa: (id: string, aba: AbaVisao) => void;
}) {
  const [expandido, setExpandido] = useState(false);
  const grupos = useMemo(() => agruparExamesVisaoPorData(exames), [exames]);
  const { visiveis, ocultos } = useMemo(
    () => (expandido ? { visiveis: grupos, ocultos: 0 } : limitarGruposExamesVisao(grupos, LIMITE)),
    [expandido, grupos]
  );

  return (
    <div className="@container mt-3 space-y-2.5">
      {visiveis.map((grupo) => (
        <section
          key={grupo.data}
          className="overflow-hidden rounded-xl border border-[#E6EAF2] shadow-[0_2px_8px_rgba(15,23,42,0.03)]"
        >
          <CabecalhoDiaExames data={grupo.data} quantidadeAgendamentos={grupo.exames.length} />
          <div
            className={`hidden ${GRADE_EXAMES} border-b border-[#EEF1F6] bg-[#FAFBFD] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400 @[20rem]:grid`}
            aria-hidden="true"
          >
            <span>Colaborador</span>
            <span>Exame</span>
            <span className="text-right">Horário</span>
          </div>
          <ul className="divide-y divide-[#EEF1F6]">
            {grupo.exames.map((exame) => (
              <li
                key={exame.id}
                className="flex min-h-[46px] flex-col justify-center gap-0.5 px-3 py-2 @[20rem]:grid @[20rem]:grid-cols-[minmax(0,1.55fr)_minmax(6rem,0.9fr)_4.5rem] @[20rem]:items-center @[20rem]:gap-x-3"
              >
                <NomeColaboradorExame exame={exame} onAbrirPessoa={onAbrirPessoa} />
                <div className="flex min-w-0 items-baseline justify-between gap-3 @[20rem]:contents">
                  <p className="min-w-0 break-words text-sm leading-snug text-slate-500">{exame.tipoExame}</p>
                  <p className="shrink-0 whitespace-nowrap text-sm font-bold tabular-nums text-[#101D4A] @[20rem]:text-right">
                    {horarioExame(exame)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {ocultos > 0 ? (
        <button
          type="button"
          className="text-sm font-semibold text-[#C4A15A] underline-offset-2 hover:underline"
          onClick={() => setExpandido(true)}
        >
          Ver mais ({quantidade(ocultos, "agendamento", "agendamentos")})
        </button>
      ) : null}
    </div>
  );
}

function BlocoMetricaObra({
  valor,
  rotuloUm,
  rotuloVarios,
  tom,
}: {
  valor: number;
  rotuloUm: string;
  rotuloVarios: string;
  tom: "azul" | "neutro" | "verde";
}) {
  const fundo =
    tom === "azul"
      ? "bg-[#EEF3FB] text-[#101D4A]"
      : tom === "verde"
        ? "bg-[#EAF6EF] text-[#14532D]"
        : "bg-[#F4F6F9] text-[#334155]";
  return (
    <div className={`min-w-0 flex-1 rounded-xl px-3 py-2 ${fundo}`}>
      <p className="text-lg font-bold leading-none tabular-nums">{valor}</p>
      <p className="mt-1 text-[11px] font-medium leading-tight opacity-80">
        {valor === 1 ? rotuloUm : rotuloVarios}
      </p>
    </div>
  );
}

export function PortalVisaoGeral({
  visao,
  carregando,
  fichaAberta,
  recargaPendencias = 0,
  onAbrirColaborador,
  onAtualizarVisao,
  onDocumentoRhAlterado,
}: {
  visao: VisaoPortalAgrovias | null;
  carregando: boolean;
  fichaAberta: boolean;
  recargaPendencias?: number;
  onAbrirColaborador: (id: string, aba: AbaVisao | "obras") => void;
  onAtualizarVisao?: () => void;
  onDocumentoRhAlterado?: (colaboradorId: string, categoria?: string | null) => void;
}) {
  const [lista, setLista] = useState<"pendencias" | "asos" | null>(null);

  function abrirPessoa(id: string, aba: AbaVisao) {
    setLista(null);
    onAbrirColaborador(id, aba);
  }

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
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <CartaoIndicador
          icone="users"
          titulo="Colaboradores ativos"
          valor={visao.colaboradoresAtivos}
          href="/portal-agrovias/colaboradores?situacao=ativo"
        />
        <CartaoIndicador
          icone="document"
          titulo="ASOs liberados"
          valor={visao.asosLiberados}
          onClick={() => setLista("asos")}
          onTentarNovamente={onAtualizarVisao}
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
      <div className="grid grid-cols-1 items-start gap-3 sidebar:grid-cols-[repeat(2,minmax(0,1fr))]">
        <section className={`min-w-0 ${CARTAO}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <NavIcon iconKey="calendar" size={18} className="shrink-0 text-[#C4A15A]" />
              <h2 className="text-base font-bold text-[#101D4A]">Próximos exames</h2>
            </div>
            <Link
              href="/portal-agrovias/agendamentos"
              className="inline-flex items-center gap-1 text-sm font-semibold text-[#B8893D] hover:text-[#9A722F] hover:underline"
            >
              Ver todos os agendamentos
              <span aria-hidden="true" className="text-xs font-bold">
                →
              </span>
            </Link>
          </div>
          {exames === null ? (
            <p className="mt-3 text-sm text-rose-700">Não foi possível carregar os exames.</p>
          ) : exames.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">Nenhum exame previsto.</p>
          ) : (
            <ListaProximosExames exames={exames} onAbrirPessoa={abrirPessoa} />
          )}
        </section>
        <section className={`min-w-0 ${CARTAO}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <NavIcon iconKey="building" size={18} className="shrink-0 text-[#C4A15A]" />
              <h2 className="text-base font-bold text-[#101D4A]">Equipe por obra</h2>
            </div>
            {obras && obras.length > LIMITE ? (
              <Link
                href="/portal-agrovias/obras"
                className="text-sm font-semibold text-[#B8893D] hover:text-[#9A722F] hover:underline"
              >
                Ver todas as obras
              </Link>
            ) : null}
          </div>
          {obras === null ? (
            <p className="mt-3 text-sm text-rose-700">Não foi possível carregar as obras.</p>
          ) : obras.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">Nenhuma obra com equipe vinculada.</p>
          ) : (
            <ul className="mt-3 divide-y divide-[#E6EAF2]">
              {obras.slice(0, LIMITE).map((obra) => (
                <li key={obra.id} className="space-y-2.5 py-3 first:pt-1 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-bold leading-snug text-[#101D4A]">{obra.nome}</p>
                      <p className="mt-0.5 break-words text-xs text-slate-500">{obra.plataforma}</p>
                    </div>
                    <Link
                      href={`/portal-agrovias/obras/${encodeURIComponent(obra.id)}`}
                      className="shrink-0 text-sm font-semibold text-[#B8893D] hover:text-[#9A722F] hover:underline"
                    >
                      Ver obra →
                    </Link>
                  </div>
                  <div className="flex gap-2">
                    <BlocoMetricaObra
                      valor={obra.vinculados}
                      rotuloUm="vinculado"
                      rotuloVarios="vinculados"
                      tom="azul"
                    />
                    <BlocoMetricaObra
                      valor={obra.liberados}
                      rotuloUm="liberado"
                      rotuloVarios="liberados"
                      tom={obra.liberados > 0 ? "verde" : "neutro"}
                    />
                  </div>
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
      <ModalAsosLiberados aberto={lista === "asos"} onFechar={() => setLista(null)} />
    </div>
  );
}
