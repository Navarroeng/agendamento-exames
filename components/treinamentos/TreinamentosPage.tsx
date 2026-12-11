"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { GestaoCursosAba } from "@/components/gestao-plataformas/GestaoCursosAba";
import { AppShell } from "@/components/layout/AppShell";
import type { AcaoGestaoPlataformas, CursoCatalogo } from "@/lib/gestao-plataformas";
import { formatDateIsoToBR } from "@/lib/agendamento-datetime";
import { formatCurrency } from "@/lib/money";
import {
  precoCatalogoDefinido,
  posicaoMenuAcoes,
  rotuloValorTreinamento,
  ROTULO_SITUACAO_FINANCEIRA,
  type SituacaoFinanceiraExibicao,
  type TreinamentoListaItem,
} from "@/lib/treinamento-financeiro";

type CursoOpcao = {
  id: string;
  nome: string;
  codigo: string | null;
  titulo: string | null;
  valorCentavos: number | null;
  inativadoEm: string | null;
};

type EmpresaOpcao = { id: string; nome: string };
type ColaboradorOpcao = { id: string; nome: string; cargo: string };

const SITUACOES: { id: "" | SituacaoFinanceiraExibicao; label: string }[] = [
  { id: "", label: "Todas" },
  { id: "pendente", label: ROTULO_SITUACAO_FINANCEIRA.pendente },
  { id: "faturado", label: ROTULO_SITUACAO_FINANCEIRA.faturado },
  { id: "pago", label: ROTULO_SITUACAO_FINANCEIRA.pago },
  { id: "sem_cobranca", label: ROTULO_SITUACAO_FINANCEIRA.sem_cobranca },
  { id: "cancelado", label: ROTULO_SITUACAO_FINANCEIRA.cancelado },
  { id: "a_revisar", label: ROTULO_SITUACAO_FINANCEIRA.a_revisar },
  { id: "ja_cobrado", label: ROTULO_SITUACAO_FINANCEIRA.ja_cobrado },
];

function rotuloCurso(curso: CursoOpcao): string {
  if (curso.codigo && (curso.titulo || curso.nome)) {
    return `${curso.codigo} — ${curso.titulo || curso.nome}`;
  }
  return curso.nome;
}

function centavosTexto(centavos: number | null): string {
  if (centavos == null) return "—";
  return formatCurrency(centavos / 100);
}

function reaisDoCatalogo(centavos: number): string {
  return (centavos / 100).toFixed(2).replace(".", ",");
}

export function TreinamentosPage() {
  const [aba, setAba] = useState<"lista" | "catalogo">("lista");
  const [itens, setItens] = useState<TreinamentoListaItem[]>([]);
  const [total, setTotal] = useState(0);
  const [pagina, setPagina] = useState(1);
  const [paginas, setPaginas] = useState(1);
  const [valorCentavos, setValorCentavos] = useState(0);
  const [aRevisar, setARevisar] = useState(0);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [empresas, setEmpresas] = useState<EmpresaOpcao[]>([]);
  const [cursos, setCursos] = useState<CursoOpcao[]>([]);
  const [podeAjustar, setPodeAjustar] = useState(false);
  const [podeRevisar, setPodeRevisar] = useState(false);
  const [empresa, setEmpresa] = useState("");
  const [colaborador, setColaborador] = useState("");
  const [nr, setNr] = useState("");
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [situacao, setSituacao] = useState("");
  const [modal, setModal] = useState(false);
  const [revisao, setRevisao] = useState<TreinamentoListaItem | null>(null);
  const [catalogoCursos, setCatalogoCursos] = useState<CursoCatalogo[]>([]);
  const [catalogoPronto, setCatalogoPronto] = useState(false);

  const carregar = useCallback(async (paginaAlvo = 1) => {
    setCarregando(true);
    setErro("");
    const params = new URLSearchParams({
      pagina: String(paginaAlvo),
      empresa,
      colaborador,
      nr,
      inicio,
      fim,
      situacao,
    });
    try {
      const resposta = await fetch(`/api/treinamentos?${params.toString()}`, { cache: "no-store" });
      const json = (await resposta.json()) as {
        error?: string;
        itens?: TreinamentoListaItem[];
        total?: number;
        pagina?: number;
        paginas?: number;
        totais?: { valorCentavos: number; aRevisar?: number };
      };
      if (!resposta.ok) {
        setErro(json.error || "Não foi possível carregar os treinamentos.");
        setItens([]);
        return;
      }
      setItens(json.itens ?? []);
      setTotal(json.total ?? 0);
      setPagina(json.pagina ?? 1);
      setPaginas(json.paginas ?? 1);
      setValorCentavos(json.totais?.valorCentavos ?? 0);
      setARevisar(json.totais?.aRevisar ?? 0);
    } catch {
      setErro("Não foi possível carregar os treinamentos.");
    } finally {
      setCarregando(false);
    }
  }, [colaborador, empresa, fim, inicio, nr, situacao]);

  useEffect(() => {
    void fetch("/api/treinamentos?opcoes=1", { cache: "no-store" })
      .then((resposta) => resposta.json())
      .then((json: { empresas?: EmpresaOpcao[]; cursos?: CursoOpcao[]; podeAjustarValor?: boolean; podeRevisar?: boolean }) => {
        setEmpresas(json.empresas ?? []);
        setCursos(json.cursos ?? []);
        setPodeAjustar(json.podeAjustarValor === true);
        setPodeRevisar(json.podeRevisar === true);
      })
      .catch(() => setErro("Não foi possível carregar empresas e catálogo."));
  }, []);

  useEffect(() => {
    void carregar(1);
  }, [carregar]);

  async function abrirCatalogo() {
    setAba("catalogo");
    if (catalogoPronto) return;
    const resposta = await fetch("/api/gestao-plataformas", { cache: "no-store" });
    const json = (await resposta.json()) as { cursos?: CursoCatalogo[]; error?: string };
    if (!resposta.ok) {
      setErro(json.error || "Não foi possível abrir o catálogo.");
      return;
    }
    setCatalogoCursos(json.cursos ?? []);
    setCatalogoPronto(true);
  }

  async function enviarCatalogo(acao: AcaoGestaoPlataformas) {
    const resposta = await fetch("/api/gestao-plataformas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(acao),
    });
    const json = (await resposta.json()) as { cursos?: CursoCatalogo[]; error?: string };
    if (!resposta.ok) return { ok: false, error: json.error || "Não foi possível salvar a NR." };
    if (json.cursos) setCatalogoCursos(json.cursos);
    const opcoes = await fetch("/api/treinamentos?opcoes=1", { cache: "no-store" }).then((item) => item.json());
    setCursos(opcoes.cursos ?? []);
    return { ok: true };
  }

  return (
    <AppShell
      title="Treinamentos"
      subtitle="Registros e cobrança de todas as empresas, na mesma fatura dos exames."
      ocultarTitulo
    >
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-[#0b1f4d]">Treinamentos</h1>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn" onClick={() => void abrirCatalogo()}>
            Catálogo de NRs
          </button>
          <button type="button" className="btn btn-primary" onClick={() => { setAba("lista"); setModal(true); }}>
            Registrar treinamento
          </button>
        </div>
      </header>

      <div className="flex gap-2">
        <button type="button" className={aba === "lista" ? "btn btn-primary" : "btn"} onClick={() => setAba("lista")}>
          Registros
        </button>
        <button type="button" className={aba === "catalogo" ? "btn btn-primary" : "btn"} onClick={() => void abrirCatalogo()}>
          Catálogo
        </button>
      </div>

      {erro ? <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p> : null}

      {aba === "catalogo" ? (
        catalogoPronto ? (
          <GestaoCursosAba
            cursos={catalogoCursos}
            salvando={false}
            onEnviar={(acao) => void enviarCatalogo(acao)}
            onSalvarCurso={enviarCatalogo}
          />
        ) : (
          <p className="text-sm text-slate-500">Carregando o catálogo existente…</p>
        )
      ) : (
        <>
          <form
            className="grid gap-2 rounded-2xl border border-[#e8edf5] bg-white p-3 md:grid-cols-5"
            onSubmit={(event) => {
              event.preventDefault();
              void carregar(1);
            }}
          >
            <select className="field-input" value={empresa} onChange={(event) => setEmpresa(event.target.value)} aria-label="Empresa">
              <option value="">Todas as empresas</option>
              {empresas.map((item) => (
                <option key={item.id} value={item.id}>{item.nome}</option>
              ))}
            </select>
            <input className="field-input" placeholder="Colaborador" value={colaborador} onChange={(event) => setColaborador(event.target.value)} />
            <input className="field-input" placeholder="NR ou treinamento" value={nr} onChange={(event) => setNr(event.target.value)} />
            <input className="field-input" type="date" value={inicio} onChange={(event) => setInicio(event.target.value)} aria-label="De" />
            <input className="field-input" type="date" value={fim} onChange={(event) => setFim(event.target.value)} aria-label="Até" />
            <select className="field-input md:col-span-2" value={situacao} onChange={(event) => setSituacao(event.target.value)} aria-label="Situação financeira">
              {SITUACOES.map((item) => (
                <option key={item.label} value={item.id}>{item.label}</option>
              ))}
            </select>
            <button type="submit" className="btn btn-primary md:col-span-1">Filtrar</button>
          </form>

          <p className="text-sm text-[#0b1f4d]">
            {total} treinamento(s) · {centavosTexto(valorCentavos)} nos resultados filtrados
            {aRevisar > 0
              ? ` · ${aRevisar} a revisar, fora deste total`
              : ""}
          </p>

          <div className="overflow-x-auto rounded-2xl border border-[#e8edf5] bg-white">
            <table className="w-full min-w-[880px] text-left text-sm">
              <thead className="bg-[#0b1f4d] text-xs uppercase text-white">
                <tr>
                  <th className="px-3 py-2">Realização</th>
                  <th className="px-3 py-2">Empresa</th>
                  <th className="px-3 py-2">Colaborador</th>
                  <th className="px-3 py-2">NR / treinamento</th>
                  <th className="px-3 py-2">Valor</th>
                  <th className="px-3 py-2">Situação</th>
                  <th className="px-3 py-2">Fatura</th>
                  <th className="px-3 py-2">Ações</th>
                </tr>
              </thead>
              <tbody>
                {itens.map((item) => (
                  <tr key={item.id} className="border-t border-[#eef2f7]">
                    <td className="px-3 py-2">{item.dataRealizacao ? formatDateIsoToBR(item.dataRealizacao) : "—"}</td>
                    <td className="px-3 py-2">{item.empresaNome}</td>
                    <td className="px-3 py-2">{item.colaboradorNome}</td>
                    <td className="px-3 py-2">{item.codigoNr ? `${item.codigoNr} — ${item.nomeTreinamento}` : item.nomeTreinamento}</td>
                    <td className="px-3 py-2">{rotuloValorTreinamento(item).texto}</td>
                    <td className="px-3 py-2">{ROTULO_SITUACAO_FINANCEIRA[item.situacao]}</td>
                    <td className="px-3 py-2">
                      {item.faturaId && item.faturaNumero ? (
                        <Link className="font-semibold text-[#1d4ed8]" href={`/faturas-clientes?fatura=${item.faturaId}`}>
                          {item.faturaNumero}
                        </Link>
                      ) : "—"}
                    </td>
                    <td className="px-3 py-2">
                      <AcoesLinha
                        item={item}
                        podeRevisar={podeRevisar}
                        onRevisar={setRevisao}
                        onMudou={() => void carregar(pagina)}
                      />
                    </td>
                  </tr>
                ))}
                {!carregando && itens.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-6 text-center text-slate-500">Nenhum treinamento neste filtro.</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>

          <div className="flex items-center gap-2">
            <button type="button" className="btn" disabled={pagina <= 1} onClick={() => void carregar(pagina - 1)}>Anterior</button>
            <span className="text-sm text-slate-600">Página {pagina} de {paginas}</span>
            <button type="button" className="btn" disabled={pagina >= paginas} onClick={() => void carregar(pagina + 1)}>Próxima</button>
          </div>
        </>
      )}

      {modal ? (
        <ModalRegistro
          empresas={empresas}
          cursos={cursos.filter((curso) => !curso.inativadoEm)}
          podeAjustar={podeAjustar}
          onFechar={() => setModal(false)}
          onSalvo={() => {
            setModal(false);
            void carregar(1);
          }}
        />
      ) : null}
      {revisao ? (
        <ModalRevisao
          item={revisao}
          onFechar={() => setRevisao(null)}
          onSalvo={() => {
            setRevisao(null);
            void carregar(pagina);
          }}
        />
      ) : null}
    </div>
    </AppShell>
  );
}

function AcoesLinha({
  item,
  podeRevisar,
  onRevisar,
  onMudou,
}: {
  item: TreinamentoListaItem;
  podeRevisar: boolean;
  onRevisar: (item: TreinamentoListaItem) => void;
  onMudou: () => void;
}) {
  const [mensagem, setMensagem] = useState("");

  async function emitir(forcar = false) {
    const resposta = await fetch("/api/treinamentos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ acao: "emitir", id: item.id, forcarNovaVersao: forcar }),
    });
    const json = (await resposta.json()) as { error?: string; pdfBase64?: string; nomeArquivo?: string };
    if (!resposta.ok || !json.pdfBase64) {
      setMensagem(json.error || "Não foi possível emitir o certificado.");
      return;
    }
    const bytes = Uint8Array.from(atob(json.pdfBase64), (char) => char.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    window.open(url, "_blank", "noopener,noreferrer");
    onMudou();
  }

  async function remover() {
    const confirmou = window.confirm(
      "Remover treinamento?\n\nO treinamento será removido da ficha deste colaborador e os certificados vinculados deixarão de estar disponíveis no sistema. Deseja continuar?"
    );
    if (!confirmou) return;
    const resposta = await fetch("/api/treinamentos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ acao: "remover", id: item.id }),
    });
    const json = (await resposta.json()) as { error?: string };
    if (!resposta.ok) {
      setMensagem(json.error || "Não foi possível remover.");
      return;
    }
    onMudou();
  }

  const podeRemover = item.situacao !== "faturado" && item.situacao !== "pago";

  return (
    <div className="flex flex-col items-start gap-1">
      <div className="flex items-center gap-2">
        {item.situacao === "a_revisar" && podeRevisar ? (
          <button
            type="button"
            className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-semibold text-[#92400e]"
            onClick={() => onRevisar(item)}
          >
            Revisar
          </button>
        ) : null}
        <MenuAcoesTreinamento
          podeRemover={podeRemover}
          podeReemitir={Boolean(item.numeroCertificado)}
          downloadHref={`/api/treinamentos?download=${item.id}&kind=gerado`}
          onCertificado={() => void emitir(false)}
          onReemitir={() => void emitir(true)}
          onRemover={() => void remover()}
        />
      </div>
      {mensagem ? <p className="max-w-[16rem] text-xs text-red-700">{mensagem}</p> : null}
    </div>
  );
}

function MenuAcoesTreinamento({
  podeRemover,
  podeReemitir,
  downloadHref,
  onCertificado,
  onReemitir,
  onRemover,
}: {
  podeRemover: boolean;
  podeReemitir: boolean;
  downloadHref: string;
  onCertificado: () => void;
  onReemitir: () => void;
  onRemover: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [posicao, setPosicao] = useState({ top: 0, left: 0 });
  const botaoRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  function posicionar() {
    const rect = botaoRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPosicao(
      posicaoMenuAcoes({
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        larguraViewport: window.innerWidth,
        alturaViewport: window.innerHeight,
      })
    );
  }

  useEffect(() => {
    if (!aberto) return;
    function fora(event: MouseEvent) {
      const alvo = event.target as Node;
      if (menuRef.current?.contains(alvo) || botaoRef.current?.contains(alvo)) return;
      setAberto(false);
    }
    function fechar() {
      setAberto(false);
    }
    document.addEventListener("mousedown", fora);
    window.addEventListener("resize", fechar);
    window.addEventListener("scroll", fechar, true);
    return () => {
      document.removeEventListener("mousedown", fora);
      window.removeEventListener("resize", fechar);
      window.removeEventListener("scroll", fechar, true);
    };
  }, [aberto]);

  function abrir() {
    posicionar();
    setAberto((atual) => !atual);
  }

  const menu = aberto ? (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Ações do treinamento"
      className="fixed z-[90] min-w-[176px] overflow-hidden rounded-[10px] border border-[#e8edf5] bg-white py-1 shadow-[0_10px_30px_rgba(15,23,42,0.12)]"
      style={{ top: posicao.top, left: posicao.left }}
    >
      <button type="button" role="menuitem" className="block w-full px-3 py-1.5 text-left text-[11px] font-medium text-[#475569] hover:bg-[#f0f4ff] hover:text-brand-blue" onClick={() => { setAberto(false); onCertificado(); }}>
        Certificado
      </button>
      {podeReemitir ? (
        <button type="button" role="menuitem" className="block w-full px-3 py-1.5 text-left text-[11px] font-medium text-[#475569] hover:bg-[#f0f4ff] hover:text-brand-blue" onClick={() => { setAberto(false); onReemitir(); }}>
          Reemitir PDF
        </button>
      ) : null}
      <a role="menuitem" className="block w-full px-3 py-1.5 text-left text-[11px] font-medium text-[#475569] hover:bg-[#f0f4ff] hover:text-brand-blue" href={downloadHref} onClick={() => setAberto(false)}>
        PDF
      </a>
      {podeRemover ? (
        <>
          <div className="my-1 border-t border-[#eef2f7]" />
          <button type="button" role="menuitem" className="block w-full px-3 py-1.5 text-left text-[11px] font-medium text-brand-red hover:bg-brand-red-soft" onClick={() => { setAberto(false); onRemover(); }}>
            Remover
          </button>
        </>
      ) : null}
    </div>
  ) : null;

  return (
    <>
      <button
        ref={botaoRef}
        type="button"
        className={`grid h-7 w-7 place-items-center rounded-[8px] border text-base font-bold leading-none transition-all duration-150 ${
          aberto
            ? "border-brand-blue/30 bg-brand-blue-soft text-brand-blue"
            : "border-[#e2e8f0] bg-white text-[#64748b] hover:border-[#cbd5e1] hover:bg-[#f8fafc] hover:text-navy"
        }`}
        aria-label="Ações do treinamento"
        aria-expanded={aberto}
        aria-haspopup="menu"
        onClick={abrir}
      >
        ⋯
      </button>
      {menu && typeof document !== "undefined" ? createPortal(menu, document.body) : null}
    </>
  );
}

function ModalRegistro({
  empresas,
  cursos,
  podeAjustar,
  onFechar,
  onSalvo,
}: {
  empresas: EmpresaOpcao[];
  cursos: CursoOpcao[];
  podeAjustar: boolean;
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const [clienteId, setClienteId] = useState("");
  const [colaboradores, setColaboradores] = useState<ColaboradorOpcao[]>([]);
  const [colaboradorId, setColaboradorId] = useState("");
  const [cursoId, setCursoId] = useState("");
  const [dataRealizacao, setDataRealizacao] = useState("");
  const [valor, setValor] = useState("");
  const [semCobranca, setSemCobranca] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [observacao, setObservacao] = useState("");
  const [detalhes, setDetalhes] = useState(false);
  const [conteudo, setConteudo] = useState("");
  const [modalidade, setModalidade] = useState("Presencial");
  const [localRealizacao, setLocalRealizacao] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [requestId, setRequestId] = useState("");

  const curso = cursos.find((item) => item.id === cursoId) ?? null;
  const preco = curso && precoCatalogoDefinido(curso.valorCentavos) ? curso.valorCentavos : null;

  useEffect(() => {
    if (!clienteId) {
      setColaboradores([]);
      setColaboradorId("");
      return;
    }
    void fetch(`/api/treinamentos?colaboradores=${encodeURIComponent(clienteId)}`, { cache: "no-store" })
      .then((resposta) => resposta.json())
      .then((json: { colaboradores?: ColaboradorOpcao[] }) => {
        setColaboradores(json.colaboradores ?? []);
        setColaboradorId("");
      });
  }, [clienteId]);

  useEffect(() => {
    if (preco == null) {
      setValor("");
      return;
    }
    setValor((preco / 100).toFixed(2).replace(".", ","));
  }, [preco]);

  async function salvar() {
    const colaborador = colaboradores.find((item) => item.id === colaboradorId);
    if (!clienteId || !colaborador || !cursoId || !dataRealizacao) {
      setErro("Informe empresa, colaborador, NR e data de realização.");
      return;
    }
    if (!requestId) {
      const id = crypto.randomUUID();
      setRequestId(id);
    }
    setEnviando(true);
    setErro("");
    try {
      const resposta = await fetch("/api/treinamentos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: requestId || crypto.randomUUID(),
          clienteId,
          colaboradorId,
          colaboradorNome: colaborador.nome,
          cursoId,
          dataRealizacao,
          semCobranca,
          motivoSemCobranca: motivo,
          valorCobradoCentavos: semCobranca ? null : valor,
          observacao,
          conteudoProgramatico: conteudo || null,
          modalidade,
          localRealizacao: localRealizacao || null,
        }),
      });
      const json = (await resposta.json()) as { error?: string };
      if (!resposta.ok) {
        setErro(json.error || "Não foi possível registrar.");
        return;
      }
      onSalvo();
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl" role="dialog" aria-modal="true" aria-labelledby="registrar-treinamento">
        <h2 id="registrar-treinamento" className="text-lg font-bold text-[#0b1f4d]">Registrar treinamento</h2>
        <p className="mt-1 text-xs text-slate-500">O registro fica pendente para a próxima fatura da empresa. Não emite boleto nem envia cobrança.</p>
        <div className="mt-4 grid gap-3">
          <label className="text-xs font-medium text-slate-600">Empresa
            <select className="field-input mt-1 w-full" value={clienteId} onChange={(event) => setClienteId(event.target.value)}>
              <option value="">Selecione</option>
              {empresas.map((item) => <option key={item.id} value={item.id}>{item.nome}</option>)}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600">Colaborador
            <select className="field-input mt-1 w-full" value={colaboradorId} onChange={(event) => setColaboradorId(event.target.value)}>
              <option value="">Selecione</option>
              {colaboradores.map((item) => <option key={item.id} value={item.id}>{item.nome}</option>)}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600">NR / treinamento
            <select className="field-input mt-1 w-full" value={cursoId} onChange={(event) => setCursoId(event.target.value)}>
              <option value="">Selecione no catálogo</option>
              {cursos.map((item) => <option key={item.id} value={item.id}>{rotuloCurso(item)}</option>)}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600">Data de realização
            <input className="field-input mt-1 w-full" type="date" value={dataRealizacao} onChange={(event) => setDataRealizacao(event.target.value)} />
          </label>
          <label className="text-xs font-medium text-slate-600">Valor a cobrar
            <input className="field-input mt-1 w-full" value={valor} disabled={semCobranca || (!podeAjustar && preco != null)} onChange={(event) => setValor(event.target.value)} placeholder={preco == null ? "Catálogo sem preço" : ""} />
          </label>
          <label className="flex items-center gap-2 text-sm text-[#0b1f4d]">
            <input type="checkbox" checked={semCobranca} onChange={(event) => setSemCobranca(event.target.checked)} />
            Sem cobrança
          </label>
          {semCobranca ? (
            <label className="text-xs font-medium text-slate-600">Justificativa
              <input className="field-input mt-1 w-full" value={motivo} onChange={(event) => setMotivo(event.target.value)} placeholder="Cortesia ou incluído em contrato" />
            </label>
          ) : null}
          <button type="button" className="text-left text-xs font-semibold text-[#1d4ed8]" onClick={() => setDetalhes((atual) => !atual)}>
            {detalhes ? "Ocultar detalhes" : "Detalhes do treinamento"}
          </button>
          {detalhes ? (
            <>
              <textarea className="field-input min-h-20 w-full" placeholder="Conteúdo programático" value={conteudo} onChange={(event) => setConteudo(event.target.value)} />
              <input className="field-input w-full" placeholder="Modalidade" value={modalidade} onChange={(event) => setModalidade(event.target.value)} />
              <input className="field-input w-full" placeholder="Local de realização" value={localRealizacao} onChange={(event) => setLocalRealizacao(event.target.value)} />
            </>
          ) : null}
          <label className="text-xs font-medium text-slate-600">Observações
            <input className="field-input mt-1 w-full" value={observacao} onChange={(event) => setObservacao(event.target.value)} />
          </label>
          {erro ? <p className="text-sm text-red-700">{erro}</p> : null}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn" onClick={onFechar} disabled={enviando}>Cancelar</button>
            <button type="button" className="btn btn-primary" onClick={() => void salvar()} disabled={enviando}>{enviando ? "Salvando…" : "Salvar"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ModalRevisao({
  item,
  onFechar,
  onSalvo,
}: {
  item: TreinamentoListaItem;
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const [decisao, setDecisao] = useState<"liberar" | "sem_cobranca" | "ja_cobrado">("liberar");
  const [valor, setValor] = useState(
    item.sugestaoCentavos != null ? reaisDoCatalogo(item.sugestaoCentavos) : ""
  );
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function salvar() {
    setEnviando(true);
    setErro("");
    const resposta = await fetch("/api/treinamentos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ acao: "revisar", id: item.id, decisao, valor, motivo }),
    });
    const json = (await resposta.json()) as { error?: string };
    setEnviando(false);
    if (!resposta.ok) {
      setErro(json.error || "Não foi possível revisar.");
      return;
    }
    onSalvo();
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl" role="dialog" aria-modal="true">
        <h2 className="text-lg font-bold text-[#0b1f4d]">Revisar cobrança</h2>
        <p className="mt-1 text-sm text-slate-600">{item.colaboradorNome} · {item.nomeTreinamento}</p>
        <p className="mt-2 text-xs text-slate-500">
          {item.sugestaoCentavos != null
            ? `Sugestão do catálogo: ${formatCurrency(item.sugestaoCentavos / 100)}. Ela só vira cobrança quando você salvar a revisão.`
            : "O catálogo não tem preço para este treinamento. Defina o valor da época, marque sem cobrança ou registre que já foi cobrado."}
        </p>
        <div className="mt-4 grid gap-3">
          <select className="field-input" value={decisao} onChange={(event) => setDecisao(event.target.value as typeof decisao)}>
            <option value="liberar">Definir valor e liberar para faturamento</option>
            <option value="sem_cobranca">Sem cobrança</option>
            <option value="ja_cobrado">Já cobrado anteriormente</option>
          </select>
          {decisao === "liberar" ? (
            <input className="field-input" placeholder="Valor em reais" value={valor} onChange={(event) => setValor(event.target.value)} />
          ) : (
            <input className="field-input" placeholder={decisao === "sem_cobranca" ? "Justificativa" : "Observação da cobrança anterior"} value={motivo} onChange={(event) => setMotivo(event.target.value)} />
          )}
          {erro ? <p className="text-sm text-red-700">{erro}</p> : null}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn" onClick={onFechar}>Cancelar</button>
            <button type="button" className="btn btn-primary" disabled={enviando} onClick={() => void salvar()}>Salvar</button>
          </div>
        </div>
      </div>
    </div>
  );
}
