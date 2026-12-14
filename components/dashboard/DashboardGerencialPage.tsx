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
import { formatCurrency, maskMoneyInput, parseMoney } from "@/lib/money";
import {
  JANELAS_VENCIMENTO_DIAS,
  prazoVencimentoCurto,
  textoExibindoVencimentos,
  vencimentoEmDestaque,
  type JanelaVencimentoDias,
  type ResumoFechadoMes,
  type ResultadoPrevistoMes,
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
  const { loading, error, data, refresh } = useDashboardGerencial(ano, mes);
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

            <div className="grid min-w-0 grid-cols-1 items-start gap-3 lg:grid-cols-5">
              <div className="min-w-0 lg:col-span-3">
                <ResultadoPrevistoCard
                  resultado={data.resultado}
                  ano={ano}
                  mes={mes}
                  onSaved={() => refresh(true)}
                />
              </div>

              <RenovadosBand
                href={data.hrefs.renovados}
                quantidade={data.renovados.quantidade}
                valor={data.renovados.valor}
                parteDoFechado={data.renovados.parteDoFechado}
                relacionados={data.renovados.relacionados}
                mensagem={data.fechado.mensagemIndisponivel}
              />
            </div>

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

function ResultadoPrevistoCard({
  resultado,
  ano,
  mes,
  onSaved,
}: {
  resultado: ResultadoPrevistoMes;
  ano: number;
  mes: number;
  onSaved: () => Promise<void>;
}) {
  return (
    <section className="w-full min-w-0 overflow-hidden rounded-2xl border border-[#e8edf5] bg-white shadow-[0_4px_18px_rgba(15,23,42,0.04)]">
      <header className="flex items-center justify-between gap-3 bg-navy px-3 py-1.5 text-white">
        <h3 className="min-w-0 text-sm font-extrabold leading-snug">
          Resultado previsto do mês
        </h3>
        <p className="shrink-0 text-xs font-semibold">{resultado.periodo}</p>
      </header>
      <div className="grid grid-cols-1 gap-2 px-3 py-1.5 md:grid-cols-2 md:gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-extrabold uppercase tracking-wide text-[#047857]">
            Entradas
          </p>
          <div className="mt-1 space-y-1">
            <LinhaResultado label="Faturas de exames" valor={resultado.exames} />
            <LinhaResultado label="Treinamentos" valor={resultado.treinamentos} />
            <LinhaResultado label="Mensalidades" valor={resultado.mensalidades} />
            <LinhaResultado
              label="Contratos pagos à vista"
              valor={resultado.avista}
            />
            <ContratosAntigosLinha
              key={`${ano}-${mes}`}
              ano={ano}
              mes={mes}
              periodo={resultado.periodo}
              valor={resultado.contratosAntigos}
              onSaved={onSaved}
            />
          </div>
          <LinhaResultado
            label="Total de entradas"
            valor={resultado.entradas}
            parcial={resultado.entradasParcial}
            destaque
          />
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-extrabold uppercase tracking-wide text-[#c2410c]">
            Saídas
          </p>
          <div className="mt-1">
            <LinhaResultado
              label="Custos de clínicas"
              valor={resultado.custos}
            />
          </div>
          <div className="mt-1.5 rounded-lg bg-[#f5f3ff] px-2 py-1.5">
            <LinhaResultado
              label="Lucro de exames"
              valor={resultado.resultadoExames}
              lilas
            />
          </div>
        </div>
      </div>
      <footer className="flex flex-col gap-0.5 bg-navy-2 px-3 py-2 text-white sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm font-bold leading-snug">
          Resultado previsto do mês
          {resultado.resultadoParcial ? (
            <span className="ml-2 align-middle text-[10px] font-extrabold uppercase tracking-wide text-[#fde68a]">
              parcial
            </span>
          ) : null}
        </p>
        <p className="text-right text-xl font-extrabold leading-none tracking-tight [overflow-wrap:anywhere] sm:text-2xl">
          {formatCurrency(resultado.resultado)}
        </p>
      </footer>
    </section>
  );
}

function ContratosAntigosLinha({
  ano,
  mes,
  periodo,
  valor,
  onSaved,
}: {
  ano: number;
  mes: number;
  periodo: string;
  valor: number;
  onSaved: () => Promise<void>;
}) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  function abrir() {
    setTexto(valor > 0 ? formatCurrency(valor) : "");
    setErro(null);
    setEditando(true);
  }

  async function enviar(valorInformado: number | null) {
    setSalvando(true);
    setErro(null);
    try {
      const response = await fetch("/api/dashboard/gerencial/contratos-antigos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ano, mes, valor: valorInformado }),
      });
      const body = (await response.json().catch(() => null)) as
        | { error?: string }
        | null;
      if (!response.ok) {
        setErro(body?.error ?? "Erro ao salvar os contratos antigos.");
        return;
      }
      setEditando(false);
      await onSaved();
    } catch {
      setErro("Erro ao salvar os contratos antigos.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="min-w-0">
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <p className="min-w-0 text-[13px] leading-snug text-[#334155]">
          Contratos antigos a receber
        </p>
        <div className="ml-auto flex items-baseline gap-2">
          {editando ? null : (
            <button
              type="button"
              className="text-[11px] font-semibold text-[#64748b] underline-offset-2 hover:underline"
              onClick={abrir}
            >
              Editar
            </button>
          )}
          <p className="text-right text-[13px] font-bold leading-snug text-[#1e293b] [overflow-wrap:anywhere]">
            {formatCurrency(valor)}
          </p>
        </div>
      </div>
      {editando ? (
        <form
          className="mt-1 space-y-1"
          onSubmit={(event) => {
            event.preventDefault();
            const informado = texto.trim() ? parseMoney(texto) : null;
            void enviar(informado);
          }}
        >
          <p className="text-[11px] font-medium text-[#64748b]">{periodo}</p>
          <input
            className="field-input h-8 w-full text-right text-[13px]"
            inputMode="decimal"
            aria-label={`Valor de contratos antigos a receber em ${periodo}`}
            value={texto}
            disabled={salvando}
            onChange={(event) => setTexto(maskMoneyInput(event.target.value))}
          />
          <p className="text-[10px] leading-snug text-[#64748b]">
            Não lance de novo um valor que já entra em Cobranças, faturas ou à vista.
          </p>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            <button
              type="submit"
              className="text-[11px] font-bold text-brand-blue disabled:opacity-60"
              disabled={salvando}
            >
              Salvar
            </button>
            <button
              type="button"
              className="text-[11px] font-semibold text-[#64748b] disabled:opacity-60"
              disabled={salvando}
              onClick={() => void enviar(null)}
            >
              Limpar
            </button>
            <button
              type="button"
              className="text-[11px] font-semibold text-[#64748b]"
              disabled={salvando}
              onClick={() => {
                setEditando(false);
                setErro(null);
              }}
            >
              Cancelar
            </button>
          </div>
          {erro ? <p className="text-[11px] font-semibold text-brand-red">{erro}</p> : null}
        </form>
      ) : null}
    </div>
  );
}

function LinhaResultado({
  label,
  valor,
  parcial = false,
  destaque = false,
  lilas = false,
}: {
  label: string;
  valor: number | null;
  parcial?: boolean;
  destaque?: boolean;
  lilas?: boolean;
}) {
  const texto = valor == null ? "A apurar" : formatCurrency(valor);
  return (
    <div
      className={`flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 ${
        destaque ? "mt-1.5 border-t border-[#e8edf5] pt-1.5" : ""
      }`}
    >
      <p
        className={`min-w-0 text-[13px] leading-snug ${
          lilas
            ? "font-bold text-[#6d28d9]"
            : destaque
              ? "font-bold text-navy"
              : "text-[#334155]"
        }`}
      >
        {label}
        {parcial ? (
          <span className="ml-1.5 text-[10px] font-extrabold uppercase tracking-wide text-[#b45309]">
            parcial
          </span>
        ) : null}
      </p>
      <p
        className={`ml-auto max-w-full text-right text-[13px] font-bold leading-snug [overflow-wrap:anywhere] ${
          lilas
            ? "font-extrabold text-[#6d28d9]"
            : destaque
              ? "text-navy"
              : "text-[#1e293b]"
        }`}
      >
        {texto}
      </p>
    </div>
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
    <section className="min-w-0 rounded-2xl border border-[#e8edf5] bg-white px-3 py-2 shadow-[0_4px_18px_rgba(15,23,42,0.04)] lg:col-span-2">
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 text-xs font-semibold leading-snug text-[#64748b]">
          Contratos renovados
        </h3>
        <Link
          href={href}
          className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-brand-blue"
        >
          <IconChart size={14} />
          Ver na Gestão Comercial
        </Link>
      </div>
      <p className="mt-1 text-xl font-extrabold leading-tight text-navy [overflow-wrap:anywhere]">
        {textoQuantidade}
      </p>
      <p className="mt-0.5 text-xs font-semibold leading-snug text-[#5b6577] [overflow-wrap:anywhere]">
        {valor == null ? (
          mensagem ?? "Valor indisponível"
        ) : (
          <>
            {formatCurrency(valor)}
            {parteDoFechado ? " · parte do total fechado" : ""}
          </>
        )}
      </p>
      {relacionados.length > 0 ? (
        <ul className="mt-1.5 flex min-w-0 flex-col gap-1">
          {relacionados.map((item) => (
            <li
              key={item.orcamentoId}
              className="min-w-0 text-[11px] leading-snug text-[#5b6577] [overflow-wrap:anywhere]"
            >
              <Link
                href={item.hrefCliente ?? item.hrefOrcamento}
                className="font-semibold text-navy [overflow-wrap:anywhere] hover:underline"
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
  const total = atual?.total ?? 0;
  const linhas = atual?.linhas ?? [];
  const avisoParcial = textoExibindoVencimentos(linhas.length, total);
  const colunas = "sm:grid-cols-[minmax(0,1fr)_7.25rem_9.75rem]";
  return (
    <section className="min-w-0 rounded-2xl border border-[#e8edf5] bg-white p-4 shadow-[0_4px_18px_rgba(15,23,42,0.04)] lg:col-span-2">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-extrabold text-navy">Contratos a vencer</h3>
          <p className="mt-0.5 text-[11px] font-medium text-[#64748b]">
            A partir de {formatDateBR(hoje)}
          </p>
        </div>
        <Link
          href={href}
          className="shrink-0 pt-0.5 text-xs font-bold text-brand-blue"
        >
          Ver lista completa
        </Link>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div
          className="inline-flex rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-1 text-xs font-bold"
          role="tablist"
          aria-label="Janela de vencimento"
        >
          {JANELAS_VENCIMENTO_DIAS.map((dias) => (
            <button
              key={dias}
              type="button"
              role="tab"
              aria-selected={janela === dias}
              className={`min-h-11 rounded-lg px-3 py-2 ${
                janela === dias ? "bg-white text-navy shadow-sm" : "text-[#64748b]"
              }`}
              onClick={() => onJanela(dias)}
            >
              {dias} dias
            </button>
          ))}
        </div>
        <p className="text-sm font-extrabold text-navy">
          {total === 1 ? "1 contrato" : `${total} contratos`}
        </p>
      </div>
      {total === 0 ? (
        <p className="py-6 text-center text-sm text-app-muted">
          Nenhum contrato com término previsto nesta janela.
        </p>
      ) : (
        <>
          <div
            className={`mt-3 hidden border-b border-[#f1f5f9] pb-1 text-[10px] font-semibold uppercase tracking-wide text-[#94a3b8] sm:grid sm:gap-x-3 ${colunas}`}
          >
            <span>Cliente</span>
            <span>Vencimento</span>
            <span>Situação</span>
          </div>
          <ul>
            {linhas.map((linha) => {
              const nome = formatClienteNomeDisplay(linha.clienteNome);
              const prazo = prazoVencimentoCurto(hoje, linha.fimPrevisto);
              const destaque = vencimentoEmDestaque(hoje, linha.fimPrevisto);
              const tom = destaque ? "text-[#b45309]" : "text-[#5b6577]";
              const situacao = linha.renovado
                ? `${linha.situacao} · Renovação registrada`
                : linha.situacao;
              return (
                <li
                  key={linha.contratoId}
                  className={`min-w-0 border-b border-[#f1f5f9] py-3 last:border-b-0 sm:grid sm:items-start sm:gap-x-3 sm:py-2 ${colunas}`}
                >
                  <p
                    className="line-clamp-2 break-words text-sm font-semibold leading-snug text-navy"
                    title={nome}
                  >
                    {nome}
                  </p>
                  <div
                    className={`mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs leading-snug sm:mt-0 sm:block ${tom}`}
                  >
                    <p className="font-semibold">{formatDateBR(linha.fimPrevisto)}</p>
                    <p className="text-[11px] font-medium">{prazo}</p>
                    <p className="text-[11px] font-semibold text-[#64748b] sm:hidden">
                      {situacao}
                    </p>
                  </div>
                  <p className="hidden text-[11px] font-semibold leading-snug text-[#64748b] sm:block">
                    {situacao}
                  </p>
                </li>
              );
            })}
          </ul>
          {avisoParcial ? (
            <p className="mt-2 text-[11px] font-medium text-[#64748b]">{avisoParcial}</p>
          ) : null}
        </>
      )}
    </section>
  );
}
