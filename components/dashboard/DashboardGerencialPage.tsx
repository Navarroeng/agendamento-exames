"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/AppShell";
import { GestaoComercialEvolucaoChart } from "@/components/gestao-comercial/GestaoComercialEvolucaoChart";
import { IconChart, IconHome } from "@/components/ui/icons/OutlineIcons";
import { useDashboardGerencial } from "@/hooks/useDashboardGerencial";
import { todayIsoSaoPaulo } from "@/lib/agendamento-datetime";
import { formatClienteNomeDisplay } from "@/lib/cliente-display";
import { formatDateBR } from "@/lib/format";
import {
  formatMensalidadesContratosFechados,
  MESES_PT,
} from "@/lib/gestao-comercial";
import { formatCurrency } from "@/lib/money";
import {
  JANELAS_VENCIMENTO_DIAS,
  type JanelaVencimentoDias,
  type ResumoFechadoMes,
} from "@/lib/dashboard-gerencial";

function mesAtual(): { ano: number; mes: number } {
  const hoje = todayIsoSaoPaulo();
  const [ano, mes] = hoje.split("-").map(Number);
  return { ano, mes };
}

export function DashboardGerencialPage() {
  const inicial = useMemo(() => mesAtual(), []);
  const [ano, setAno] = useState(inicial.ano);
  const [mes, setMes] = useState(inicial.mes);
  const [janela, setJanela] = useState<JanelaVencimentoDias>(30);
  const { loading, error, data } = useDashboardGerencial(ano, mes);
  const anos = useMemo(() => {
    const lista = new Set<number>([inicial.ano, ano]);
    for (let valor = inicial.ano - 5; valor <= inicial.ano; valor += 1) {
      lista.add(valor);
    }
    return Array.from(lista).sort((a, b) => b - a);
  }, [ano, inicial.ano]);

  return (
    <AppShell
      title="Dashboard"
      subtitle="Visão gerencial — contratos, orçamentos e saldos do mês."
      icon={<IconHome size={20} />}
    >
      <div className="min-w-0 max-w-full space-y-3">
        <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-[#e8edf5] bg-white px-3 py-2 shadow-[0_4px_18px_rgba(15,23,42,0.04)]">
          <label className="text-[10px] font-semibold uppercase tracking-wide text-[#94a3b8]">
            Mês
            <select
              className="field-input field-input-compact mt-0.5 block w-[9.5rem] text-sm"
              aria-label="Mês da visão gerencial"
              value={mes}
              onChange={(event) => setMes(Number(event.target.value))}
            >
              {MESES_PT.map((label, index) => (
                <option key={label} value={index + 1}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-[10px] font-semibold uppercase tracking-wide text-[#94a3b8]">
            Ano
            <select
              className="field-input field-input-compact mt-0.5 block w-[6.5rem] text-sm"
              aria-label="Ano da visão gerencial"
              value={ano}
              onChange={(event) => setAno(Number(event.target.value))}
            >
              {anos.map((valor) => (
                <option key={valor} value={valor}>
                  {valor}
                </option>
              ))}
            </select>
          </label>
        </div>

        {loading ? (
          <p className="py-10 text-center text-sm text-app-muted">
            Carregando visão gerencial...
          </p>
        ) : null}

        {!loading && error ? (
          <p className="py-10 text-center text-sm text-brand-red">{error}</p>
        ) : null}

        {!loading && !error && data ? (
          <>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-5">
              <CardLink href={data.hrefs.fechado} label="Fechado no mês">
                <FechadoCard fechado={data.fechado} />
              </CardLink>
              <CardLink href={data.hrefs.orcamentos} label="Orçamentos em aberto">
                <p className="mt-1 text-2xl font-extrabold leading-tight tracking-tight text-navy [overflow-wrap:anywhere]">
                  {formatCurrency(data.orcamentos.valor)}
                </p>
                <p className="mt-1 text-xs font-semibold text-[#5b6577]">
                  {data.orcamentos.quantidade === 1
                    ? "1 proposta"
                    : `${data.orcamentos.quantidade} propostas`}
                </p>
                <p className="mt-1 text-[11px] font-semibold text-app-muted">
                  {data.orcamentos.rotulo}
                </p>
                <LinhaMensalidades valor={data.orcamentos.mensalidades} />
              </CardLink>
              <CardLink href={data.hrefs.pagar} label="A pagar a clínicas">
                <PrevistoCard
                  valor={data.pagar.valor}
                  detalhe={data.pagar.detalhe}
                />
              </CardLink>
              <CardLink href={data.hrefs.receber} label="A receber de exames">
                <PrevistoCard
                  valor={data.receber.valor}
                  detalhe={data.receber.detalhe}
                />
              </CardLink>
              <CardLink
                href={data.hrefs.receberMensalidades}
                label="A receber de mensalidades"
              >
                <p className="mt-1 text-2xl font-extrabold leading-tight tracking-tight text-navy [overflow-wrap:anywhere]">
                  {formatCurrency(data.receberMensalidades.valor)}
                </p>
                <p className="mt-1 text-[11px] font-semibold leading-snug text-[#5b6577]">
                  Em aberto: {formatCurrency(data.receberMensalidades.emAberto)}
                </p>
              </CardLink>
            </div>

            <RenovadosBand
              href={data.hrefs.renovados}
              quantidade={data.renovados.quantidade}
              valor={data.renovados.valor}
              parteDoFechado={data.renovados.parteDoFechado}
              relacionados={data.renovados.relacionados}
              mensagem={data.fechado.mensagemIndisponivel}
            />

            <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-5">
              <section className="min-w-0 lg:col-span-3">
                <GestaoComercialEvolucaoChart
                  data={data.evolucao.serie}
                  ano={ano}
                  totalAnual={data.evolucao.totalAnual}
                />
              </section>
              <VencimentosPainel
                hoje={data.hoje}
                href={data.hrefs.vencimentos}
                janela={janela}
                onJanela={setJanela}
                janelas={data.vencimentos}
              />
            </div>
          </>
        ) : null}
      </div>
    </AppShell>
  );
}

function CardLink({
  href,
  label,
  children,
}: {
  href: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className="block min-w-0 rounded-2xl border border-[#e8edf5] bg-white px-3 py-2.5 shadow-[0_4px_18px_rgba(15,23,42,0.04)] transition hover:border-[#c5d4ea] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1d4e89]"
    >
      <p className="text-xs font-semibold leading-snug text-[#64748b]">{label}</p>
      {children}
    </Link>
  );
}

function FechadoCard({ fechado }: { fechado: ResumoFechadoMes }) {
  const quantidade =
    fechado.quantidade == null ? "Sem dados" : String(fechado.quantidade);
  const divisao =
    fechado.novos == null || fechado.renovacoes == null
      ? "Novos e renovações indisponíveis"
      : `${fechado.novos} novos · ${fechado.renovacoes} renovações`;
  return (
    <>
      <p className="mt-1 text-2xl font-extrabold leading-tight tracking-tight text-navy [overflow-wrap:anywhere]">
        {formatCurrency(fechado.valor)}
      </p>
      <p className="mt-1 text-xs font-semibold text-[#5b6577]">
        {quantidade === "Sem dados" ? quantidade : `${quantidade} contratos`}
        {" · "}
        {divisao}
      </p>
      {fechado.porOrigem.length > 0 ? (
        <p className="mt-1 text-[11px] font-medium leading-snug text-app-muted">
          {fechado.porOrigem
            .map((grupo) => `${grupo.label} ${grupo.quantidade}`)
            .join(" · ")}
        </p>
      ) : null}
      {fechado.mensagemIndisponivel ? (
        <p className="mt-1 text-[11px] font-semibold text-[#92400e]">
          {fechado.mensagemIndisponivel}
        </p>
      ) : null}
      <LinhaMensalidades valor={fechado.mensalidades} />
    </>
  );
}

function LinhaMensalidades({ valor }: { valor: number | null }) {
  return (
    <p className="mt-1 text-[11px] font-semibold leading-snug text-[#5b6577]">
      Mensalidades:{" "}
      {valor == null ? "Sem dados" : formatMensalidadesContratosFechados(valor)}
    </p>
  );
}

function PrevistoCard({
  valor,
  detalhe,
}: {
  valor: number;
  detalhe: string;
}) {
  return (
    <>
      <p className="mt-1 text-2xl font-extrabold leading-tight tracking-tight text-navy [overflow-wrap:anywhere]">
        {formatCurrency(valor)}
      </p>
      <p className="mt-1 text-[11px] font-semibold leading-snug text-[#5b6577]">
        {detalhe}
      </p>
    </>
  );
}

function RenovadosBand({
  href,
  quantidade,
  valor,
  parteDoFechado,
  relacionados,
  mensagem,
}: {
  href: string;
  quantidade: number | null;
  valor: number | null;
  parteDoFechado: boolean;
  relacionados: {
    orcamentoId: string;
    clienteNome: string;
    renovacaoRegistrada: boolean;
    hrefOrcamento: string;
    hrefCliente: string | null;
  }[];
  mensagem: string | null;
}) {
  const textoQuantidade =
    quantidade == null
      ? "Sem dados"
      : quantidade === 1
        ? "1 renovação"
        : `${quantidade} renovações`;
  return (
    <section className="rounded-2xl border border-[#e8edf5] bg-white px-3 py-2.5 shadow-[0_4px_18px_rgba(15,23,42,0.04)]">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xs font-semibold text-[#64748b]">
            Contratos renovados
          </h3>
          <p className="mt-1 text-xl font-extrabold leading-tight text-navy">
            {textoQuantidade}
          </p>
          <p className="mt-1 text-xs font-semibold text-[#5b6577]">
            {valor == null ? (
              mensagem ?? "Valor indisponível"
            ) : (
              <>
                {formatCurrency(valor)}
                {parteDoFechado ? " · parte do total fechado" : ""}
              </>
            )}
          </p>
        </div>
        <Link
          href={href}
          className="inline-flex items-center gap-1 text-xs font-bold text-brand-blue"
        >
          <IconChart size={14} />
          Ver na Gestão Comercial
        </Link>
      </div>
      {relacionados.length > 0 ? (
        <ul className="mt-2 flex flex-col gap-1">
          {relacionados.map((item) => (
            <li key={item.orcamentoId} className="min-w-0 text-[11px] text-[#5b6577]">
              <Link
                href={item.hrefCliente ?? item.hrefOrcamento}
                className="font-semibold text-navy hover:underline"
              >
                {formatClienteNomeDisplay(item.clienteNome)}
              </Link>
              {item.renovacaoRegistrada
                ? " · renovação registrada no cliente"
                : " · abrir proposta"}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function VencimentosPainel({
  hoje,
  href,
  janela,
  onJanela,
  janelas,
}: {
  hoje: string;
  href: string;
  janela: JanelaVencimentoDias;
  onJanela: (dias: JanelaVencimentoDias) => void;
  janelas: {
    dias: JanelaVencimentoDias;
    total: number;
    linhas: {
      contratoId: string;
      clienteNome: string;
      fimPrevisto: string;
      situacao: string;
      renovado: boolean;
    }[];
  }[];
}) {
  const atual = janelas.find((item) => item.dias === janela) ?? janelas[0];
  return (
    <section className="min-w-0 rounded-2xl border border-[#e8edf5] bg-white p-4 shadow-[0_4px_18px_rgba(15,23,42,0.04)] lg:col-span-2">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold text-navy">Contratos a vencer</h3>
          <p className="mt-1 text-xs text-app-muted">
            A janela começa hoje ({formatDateBR(hoje)}).
          </p>
        </div>
        <Link href={href} className="text-xs font-bold text-brand-blue">
          Lista completa
        </Link>
      </div>
      <div
        className="mb-3 inline-flex rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-1 text-xs font-bold"
        role="tablist"
        aria-label="Janela de vencimento"
      >
        {JANELAS_VENCIMENTO_DIAS.map((dias) => (
          <button
            key={dias}
            type="button"
            role="tab"
            aria-selected={janela === dias}
            className={`rounded-lg px-3 py-1.5 ${
              janela === dias ? "bg-white text-navy shadow-sm" : "text-[#64748b]"
            }`}
            onClick={() => onJanela(dias)}
          >
            {dias} dias
          </button>
        ))}
      </div>
      <p className="mb-2 text-sm font-extrabold text-navy">
        {atual && atual.total === 1
          ? "1 contrato"
          : `${atual?.total ?? 0} contratos`}
      </p>
      {atual && atual.total === 0 ? (
        <p className="py-6 text-center text-sm text-app-muted">
          Nenhum contrato com término previsto nesta janela.
        </p>
      ) : (
        <ul className="divide-y divide-[#f1f5f9]">
          {(atual?.linhas ?? []).map((linha) => (
            <li
              key={linha.contratoId}
              className="flex min-w-0 flex-col gap-0.5 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
            >
              <span className="min-w-0 font-semibold text-navy [overflow-wrap:anywhere]">
                {formatClienteNomeDisplay(linha.clienteNome)}
              </span>
              <span className="shrink-0 text-xs font-semibold text-[#5b6577]">
                {formatDateBR(linha.fimPrevisto)}
              </span>
              <span className="shrink-0 text-[11px] font-semibold text-[#64748b]">
                {linha.situacao}
                {linha.renovado ? " · Renovado" : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
