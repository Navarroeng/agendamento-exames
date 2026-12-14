"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { NavIcon, type NavIconKey } from "@/components/ui/icons/OutlineIcons";
import {
  agruparExamesVisaoPorData,
  limitarGruposExamesVisao,
  rotuloCabecalhoGrupoExame,
  type AbaVisao,
  type ExameVisao,
  type VisaoPortalAgrovias,
} from "@/lib/portal-agrovias-visao";
import { ModalDocumentosPendentes } from "@/components/portal-agrovias/ModalDocumentosPendentes";

const CARTAO = "min-w-0 rounded-2xl border border-[#E6EAF2] bg-white p-4 text-left shadow-[0_4px_16px_rgba(15,23,42,0.04)]";
const LIMITE = 5;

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
  if (exame.situacao === "Agendado" && exame.horario) {
    return exame.horario.replace(":", "h");
  }
  return "Horário a definir";
}

function CabecalhoDiaExames({ data, quantidadeAgendamentos }: { data: string; quantidadeAgendamentos: number }) {
  const rotulo = rotuloCabecalhoGrupoExame(data);
  if (!rotulo) return null;
  return (
    <div className="flex items-center gap-3 border-b border-[#E6EAF2] bg-[#F7F4EC] px-3 py-2.5">
      <span className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-white leading-none shadow-sm">
        <span className="text-xl font-bold text-[#101D4A]">{rotulo.dia}</span>
      </span>
      <div className="min-w-0">
        <p className="text-sm font-bold capitalize text-[#101D4A]">{rotulo.mesAno}</p>
        <p className="text-xs font-semibold text-[#C4A15A]">
          {rotulo.diaSemana}
          {" · "}
          {quantidade(quantidadeAgendamentos, "agendamento", "agendamentos")}
        </p>
      </div>
    </div>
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
    <div className="mt-3 space-y-3">
      {visiveis.map((grupo) => (
        <section key={grupo.data} className="overflow-hidden rounded-xl border border-[#E6EAF2]">
          <CabecalhoDiaExames data={grupo.data} quantidadeAgendamentos={grupo.exames.length} />
          <ul className="divide-y divide-[#E6EAF2]">
            {grupo.exames.map((exame) => (
              <li key={exame.id} className="px-3 py-2.5">
                {exame.colaboradorId ? (
                  <button
                    type="button"
                    className="break-words text-left text-sm font-semibold text-[#101D4A] hover:underline"
                    onClick={() => onAbrirPessoa(exame.colaboradorId ?? "", "agendamentos")}
                  >
                    {exame.colaborador}
                  </button>
                ) : (
                  <span className="break-words text-sm font-semibold text-[#101D4A]">{exame.colaborador}</span>
                )}
                <p className="break-words text-sm text-slate-500">{exame.tipoExame}</p>
                <p className="text-sm text-[#101D4A]">
                  {horarioExame(exame)}
                  {" · "}
                  {exame.situacao}
                </p>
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
  const [lista, setLista] = useState<"pendencias" | null>(null);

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
            <ListaProximosExames exames={exames} onAbrirPessoa={abrirPessoa} />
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
                    </p>
                  </div>
                  <Link
                    href={`/portal-agrovias/obras/${encodeURIComponent(obra.id)}`}
                    className="shrink-0 text-sm font-semibold text-[#C4A15A]"
                  >
                    Ver obra →
                  </Link>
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
    </div>
  );
}
