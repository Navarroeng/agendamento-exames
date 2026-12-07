"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { CabecalhoPortalAgrovias } from "@/components/portal-agrovias/CabecalhoPortalAgrovias";
import { formatDateIsoToBR } from "@/lib/agendamento-datetime";
import { FILTRO_SEM_PLATAFORMA } from "@/lib/gestao-plataformas";
import {
  filtrarPeriodicosPortal,
  labelDataPortal,
  type PeriodicoPortal,
  type PlataformaPortalConsulta,
} from "@/lib/portal-agrovias-consulta";

async function lerJson<T extends { error?: string }>(resposta: Response, fallback: string): Promise<T> {
  const tipo = (resposta.headers.get("content-type") ?? "").toLowerCase();
  if (!tipo.includes("json")) throw new Error(fallback);
  return (await resposta.json()) as T;
}

type Colaborador = {
  id: string;
  nome: string;
  cargo: string;
  situacao: string;
  semObra: boolean;
};

type Documento = {
  id: string;
  identificacao: string;
  situacao: string;
  situacaoLabel: string;
  observacao: string | null;
  arquivoNome: string;
  podeEnviar: boolean;
  podeAbrir: boolean;
  historico: {
    id: string;
    situacao: string;
    observacao: string | null;
    responsavel: string | null;
    registradoEm: string;
  }[];
};

type DocumentoSst = {
  id: string;
  tipo: string;
  tipoLabel: string;
  publicadoEm: string;
};

type ExameFicha = {
  id: string;
  tipoExame: string;
  situacao: string;
  quando: string;
};

type AsoFicha = {
  id: string;
  tipoExame: string;
  data: string;
  arquivoNome: string;
};

type EsocialFicha = {
  id: string;
  tipoEvento: string;
  dataTransmissao: string;
  recibo: string;
};

type Ficha = {
  colaborador: { id: string; nome: string; cargo: string };
  obras: {
    id: string;
    nome: string;
    plataforma: string;
    liberado: boolean;
    inicio: string | null;
    fim: string | null;
    situacao: string;
    atual: boolean;
  }[];
  proximos: { id: string; dataLabel: string; horarioLabel: string; localLabel: string; tipoExame: string; situacao: string }[];
  realizados: { id: string; dataLabel: string; horarioLabel: string; localLabel: string; tipoExame: string; situacao: string }[];
  exames?: ExameFicha[];
  asos?: AsoFicha[];
  esocial?: EsocialFicha[];
  cursos: { id: string; nome: string; realizadoEm: string; validade: string | null }[];
  documentos: Documento[];
};

type Aba = "obras" | "agendamentos" | "cursos" | "rh" | "asos" | "esocial";
type Secao = "colaboradores" | "documentos" | "periodicos" | "plataformas";

const ABAS: { id: Aba; label: string }[] = [
  { id: "obras", label: "Obras e plataformas" },
  { id: "agendamentos", label: "Agendamentos" },
  { id: "asos", label: "ASOs" },
  { id: "esocial", label: "eSocial" },
  { id: "cursos", label: "Cursos e certificados" },
  { id: "rh", label: "Documentos de RH" },
];

function secaoDoCaminho(pathname: string): Secao {
  if (pathname.startsWith("/portal-agrovias/documentos")) return "documentos";
  if (pathname.startsWith("/portal-agrovias/periodicos")) return "periodicos";
  if (pathname.startsWith("/portal-agrovias/plataformas")) return "plataformas";
  return "colaboradores";
}

function RostoPadrao() {
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true" className="h-full w-full">
      <circle cx="60" cy="60" r="60" fill="#E7EEFF" />
      <circle cx="60" cy="46" r="16" fill="#F3D5BE" />
      <path d="M38 52c2-16 10-26 22-26s20 10 22 26c-6 4-14 6-22 6s-16-2-22-6z" fill="#6B3F2A" />
      <path d="M28 108c6-20 18-30 32-30s26 10 32 30" fill="#7FAF6A" />
      <circle cx="54" cy="48" r="1.8" fill="#101D4A" />
      <circle cx="66" cy="48" r="1.8" fill="#101D4A" />
      <path d="M55 56c1.8 2 3.4 2.8 5 2.8s3.2-.8 5-2.8" fill="none" stroke="#101D4A" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function IconePessoa() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
      <circle cx="12" cy="8" r="3" />
      <path d="M5.5 19c1.2-3 3.5-4.5 6.5-4.5s5.3 1.5 6.5 4.5" strokeLinecap="round" />
    </svg>
  );
}

export function PortalAgroviasPage() {
  const [colaboradores, setColaboradores] = useState<Colaborador[]>([]);
  const [documentosSst, setDocumentosSst] = useState<DocumentoSst[]>([]);
  const [periodicos, setPeriodicos] = useState<PeriodicoPortal[]>([]);
  const [plataformas, setPlataformas] = useState<PlataformaPortalConsulta[] | null>(null);
  const pathname = usePathname();
  const secao = secaoDoCaminho(pathname);
  const [buscaPeriodico, setBuscaPeriodico] = useState("");
  const [mesPeriodico, setMesPeriodico] = useState("");
  const [situacaoPeriodico, setSituacaoPeriodico] = useState<"" | "Programado" | "Agendado">("");
  const [busca, setBusca] = useState("");
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [fichaId, setFichaId] = useState<string | null>(null);
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [aba, setAba] = useState<Aba>("obras");
  const [enviando, setEnviando] = useState(false);
  const listaRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef(0);
  const tituloId = useId();
  const fecharRef = useRef<HTMLButtonElement>(null);

  async function carregarLista() {
    const resposta = await fetch("/api/portal-agrovias", { cache: "no-store" });
    const json = await lerJson<{
      colaboradores?: Colaborador[];
      documentosSst?: DocumentoSst[];
      periodicos?: PeriodicoPortal[];
      plataformas?: PlataformaPortalConsulta[] | null;
      error?: string;
    }>(resposta, "Não foi possível abrir os colaboradores.");
    if (!resposta.ok) throw new Error(json.error || "Não foi possível abrir os colaboradores.");
    setColaboradores(json.colaboradores ?? []);
    setDocumentosSst(json.documentosSst ?? []);
    setPeriodicos(json.periodicos ?? []);
    setPlataformas(json.plataformas === undefined ? null : json.plataformas);
  }

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    void carregarLista()
      .catch((falha: unknown) => {
        if (ativo) setErro(falha instanceof Error ? falha.message : "Não foi possível abrir os colaboradores.");
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });
    return () => {
      ativo = false;
    };
  }, []);

  const fechar = useCallback(() => {
    const id = fichaId;
    setFichaId(null);
    setFicha(null);
    setAba("obras");
    requestAnimationFrame(() => {
      if (listaRef.current) listaRef.current.scrollTop = scrollRef.current;
      if (!id) return;
      document.querySelector<HTMLElement>(`[data-ficha-colaborador="${CSS.escape(id)}"]`)?.focus();
    });
  }, [fichaId]);

  useEffect(() => {
    if (!fichaId) return;
    const anterior = document.body.style.overflow;
    const estreito = window.matchMedia("(max-width: 849px)").matches;
    if (estreito) document.body.style.overflow = "hidden";
    fecharRef.current?.focus();
    return () => {
      document.body.style.overflow = anterior;
    };
  }, [fichaId]);

  useEffect(() => {
    if (!fichaId) return;
    function aoTeclar(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      fechar();
    }
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [fichaId, fechar]);

  async function abrir(id: string) {
    scrollRef.current = listaRef.current?.scrollTop ?? 0;
    setFichaId(id);
    setAba("obras");
    setErro("");
    setFicha(null);
    const resposta = await fetch(`/api/portal-agrovias/ficha?colaboradorId=${encodeURIComponent(id)}`, {
      cache: "no-store",
    });
    const json = await lerJson<{ ficha?: Ficha; error?: string }>(
      resposta,
      "Não foi possível abrir a ficha."
    );
    if (!resposta.ok || !json.ficha) {
      setErro(json.error || "Não foi possível abrir a ficha.");
      setFichaId(null);
      return;
    }
    setFicha(json.ficha);
  }

  async function enviar(documentoId: string, arquivo: File) {
    setEnviando(true);
    setErro("");
    const dados = new FormData();
    dados.set("documentoId", documentoId);
    dados.set("arquivo", arquivo);
    const resposta = await fetch("/api/portal-agrovias/documento", { method: "POST", body: dados });
    const json = await lerJson<{ error?: string }>(resposta, "Não foi possível enviar o documento.");
    setEnviando(false);
    if (!resposta.ok) {
      setErro(json.error || "Não foi possível enviar o documento.");
      return;
    }
    if (fichaId) await abrir(fichaId);
  }

  async function abrirArquivo(id: string) {
    const resposta = await fetch(`/api/portal-agrovias/arquivo?id=${encodeURIComponent(id)}`);
    const json = await lerJson<{ url?: string; error?: string }>(
      resposta,
      "Não foi possível abrir o arquivo."
    );
    if (!resposta.ok || !json.url) {
      setErro(json.error || "Não foi possível abrir o arquivo.");
      return;
    }
    window.open(json.url, "_blank", "noopener");
  }

  async function baixarPublicacao(caminho: string) {
    const resposta = await fetch(caminho);
    const json = await lerJson<{ url?: string; error?: string }>(
      resposta,
      "Não foi possível baixar o arquivo."
    );
    if (!resposta.ok || !json.url) {
      setErro(json.error || "Não foi possível baixar o arquivo.");
      return;
    }
    window.open(json.url, "_blank", "noopener");
  }

  const termo = busca.trim().toLowerCase();
  const periodicosVisiveis = filtrarPeriodicosPortal({
    linhas: periodicos,
    busca: buscaPeriodico,
    mes: mesPeriodico,
    situacao: situacaoPeriodico,
  });

  const visiveis = colaboradores.filter((linha) => {
    if (!termo) return true;
    return `${linha.nome} ${linha.cargo}`.toLowerCase().includes(termo);
  });

  const conteudo = (
    <>
      <CabecalhoPortalAgrovias />
      <div className="px-4 pb-8 pt-4 sidebar:px-6">
        {erro ? <p className="mb-3 text-sm text-rose-700">{erro}</p> : null}
        {secao === "documentos" ? (
          <PainelDocumentos documentos={documentosSst} onBaixar={(id) => void baixarPublicacao(`/api/portal-agrovias/sst?id=${encodeURIComponent(id)}`)} />
        ) : null}
        {secao === "periodicos" ? (
          <PainelPeriodicos
            linhas={periodicosVisiveis}
            busca={buscaPeriodico}
            mes={mesPeriodico}
            situacao={situacaoPeriodico}
            onBusca={setBuscaPeriodico}
            onMes={setMesPeriodico}
            onSituacao={setSituacaoPeriodico}
          />
        ) : null}
        {secao === "plataformas" ? (
          <PainelPlataformas carregando={carregando} plataformas={plataformas} falhou={Boolean(erro) || plataformas === null} />
        ) : null}
        {secao === "colaboradores" ? (
        <div className={fichaId ? "sidebar:grid sidebar:grid-cols-[320px_minmax(0,1fr)] sidebar:items-start sidebar:gap-4" : ""}>
          <section className="rounded-2xl border border-[#E6EAF2] bg-white shadow-sm">
            <div className="border-b border-[#E6EAF2] px-4 py-4">
              <h1 className="text-lg font-bold text-[#101D4A]">Colaboradores</h1>
              <label className="mt-3 flex h-10 items-center gap-2 rounded-xl border border-[#E6EAF2] px-3 text-sm text-slate-400">
                <span aria-hidden>⌕</span>
                <input
                  className="w-full bg-transparent text-[#101D4A] outline-none placeholder:text-slate-400"
                  placeholder="Buscar por nome ou cargo"
                  value={busca}
                  onChange={(event) => setBusca(event.target.value)}
                  aria-label="Buscar por nome ou cargo"
                />
              </label>
            </div>
            <div ref={listaRef} className="max-h-[calc(100vh-280px)] overflow-y-auto">
              {carregando ? <p className="px-4 py-6 text-sm text-slate-500">Carregando colaboradores…</p> : null}
              {visiveis.map((linha) => {
                const selecionado = linha.id === fichaId;
                return (
                  <button
                    key={linha.id}
                    type="button"
                    data-ficha-colaborador={linha.id}
                    className={
                      selecionado
                        ? "flex w-full items-center gap-3 border-l-4 border-[#C4A15A] bg-[#FBF6E8] px-3 py-3 text-left"
                        : "flex w-full items-center gap-3 border-l-4 border-transparent px-3 py-3 text-left hover:bg-[#F8FAFC]"
                    }
                    onClick={() => void abrir(linha.id)}
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F3F6FD] text-[#101D4A]">
                      <IconePessoa />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-[#101D4A]">{linha.nome}</span>
                      <span className="block truncate text-sm text-slate-500">{linha.cargo || "Cargo não informado"}</span>
                    </span>
                    <span className="shrink-0 text-slate-300" aria-hidden>›</span>
                  </button>
                );
              })}
              {!carregando && !erro && visiveis.length === 0 ? (
                <p className="px-4 py-6 text-sm text-slate-500">Nenhum colaborador encontrado.</p>
              ) : null}
            </div>
          </section>

          {fichaId ? (
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby={tituloId}
              className="fixed inset-0 z-40 flex flex-col overflow-y-auto bg-[#F4F7FB] sidebar:static sidebar:z-auto sidebar:max-h-[calc(100vh-230px)] sidebar:rounded-2xl sidebar:border sidebar:border-[#E6EAF2]"
            >
              <header className="px-4 py-4 sm:px-5">
                <div className="flex items-center justify-between gap-3">
                  <h2 id={tituloId} className="text-lg font-bold text-[#101D4A]">
                    Ficha do colaborador
                  </h2>
                  <button
                    ref={fecharRef}
                    type="button"
                    aria-label="Fechar ficha"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-2xl leading-none text-[#101D4A] hover:bg-white"
                    onClick={fechar}
                  >
                    ×
                  </button>
                </div>
                <div className="mt-3 flex items-center gap-3">
                  <span className="h-16 w-16 shrink-0 overflow-hidden rounded-full bg-white">
                    <RostoPadrao />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-lg font-bold text-[#101D4A]">{ficha?.colaborador.nome ?? "Carregando…"}</p>
                    <p className="truncate text-sm text-slate-500">{ficha?.colaborador.cargo || "Cargo não informado"}</p>
                  </div>
                </div>
              </header>
              <div className="flex-1 space-y-4 px-4 pb-6 sm:px-5">
                {!ficha ? <p className="text-sm text-slate-500">Carregando ficha…</p> : null}
                {ficha ? (
                  <>
                    <div role="tablist" aria-label="Seções da ficha" className="flex gap-2 overflow-x-auto pb-1">
                      {ABAS.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          role="tab"
                          aria-selected={aba === item.id}
                          className={
                            aba === item.id
                              ? "shrink-0 rounded-full bg-[#101D4A] px-4 py-2 text-sm font-bold text-white"
                              : "shrink-0 rounded-full border border-[#E6EAF2] bg-white px-4 py-2 text-sm font-medium text-[#101D4A]"
                          }
                          onClick={() => setAba(item.id)}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                    {aba === "obras" ? <PainelObras ficha={ficha} /> : null}
                    {aba === "agendamentos" ? <PainelExames ficha={ficha} /> : null}
                    {aba === "asos" ? (
                      <PainelAsos ficha={ficha} onBaixar={(id) => void baixarPublicacao(`/api/portal-agrovias/aso?id=${encodeURIComponent(id)}`)} />
                    ) : null}
                    {aba === "esocial" ? <PainelEsocial ficha={ficha} /> : null}
                    {aba === "cursos" ? <PainelCursos ficha={ficha} /> : null}
                    {aba === "rh" ? (
                      <PainelRh
                        ficha={ficha}
                        enviando={enviando}
                        onAbrir={(id) => void abrirArquivo(id)}
                        onEnviar={(id, arquivo) => void enviar(id, arquivo)}
                      />
                    ) : null}
                  </>
                ) : null}
              </div>
            </section>
          ) : null}
        </div>
        ) : null}
      </div>
    </>
  );

  return (
    <AppShell semTitulo title="Colaboradores" subtitle="Consulta e envio de documentos da AGROVIAS.">
      {conteudo}
    </AppShell>
  );
}

function PainelDocumentos({
  documentos,
  onBaixar,
}: {
  documentos: DocumentoSst[];
  onBaixar: (id: string) => void;
}) {
  return (
    <section className="rounded-2xl border border-[#E6EAF2] bg-white p-4">
      <h1 className="text-lg font-bold text-[#101D4A]">Documentos SST</h1>
      <ul className="mt-3 divide-y divide-[#E6EAF2]">
        {documentos.map((documento) => (
          <li key={documento.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <span>
              <span className="block font-semibold text-[#101D4A]">{documento.tipoLabel}</span>
              <span className="block text-sm text-slate-500">Versão de {labelDataPortal(documento.publicadoEm.slice(0, 10))}</span>
            </span>
            <button
              type="button"
              className="rounded-full bg-[#101D4A] px-4 py-2 text-sm font-semibold text-white"
              onClick={() => onBaixar(documento.id)}
            >
              Baixar PDF
            </button>
          </li>
        ))}
        {documentos.length === 0 ? (
          <li className="py-4 text-sm text-slate-500">Nenhum documento publicado.</li>
        ) : null}
      </ul>
    </section>
  );
}

function PainelPeriodicos({
  linhas,
  busca,
  mes,
  situacao,
  onBusca,
  onMes,
  onSituacao,
}: {
  linhas: PeriodicoPortal[];
  busca: string;
  mes: string;
  situacao: "" | "Programado" | "Agendado";
  onBusca: (valor: string) => void;
  onMes: (valor: string) => void;
  onSituacao: (valor: "" | "Programado" | "Agendado") => void;
}) {
  return (
    <section className="rounded-2xl border border-[#E6EAF2] bg-white p-4">
      <h1 className="text-lg font-bold text-[#101D4A]">Periódicos futuros</h1>
      <div className="mt-3 grid gap-2 sidebar:grid-cols-[minmax(0,1fr)_10rem_10rem]">
        <input
          value={busca}
          onChange={(event) => onBusca(event.target.value)}
          placeholder="Buscar por nome"
          aria-label="Buscar por nome"
          className="h-10 rounded-xl border border-[#E6EAF2] px-3 text-sm"
        />
        <input
          type="month"
          value={mes}
          onChange={(event) => onMes(event.target.value)}
          aria-label="Filtrar por mês"
          className="h-10 rounded-xl border border-[#E6EAF2] px-3 text-sm"
        />
        <select
          value={situacao}
          onChange={(event) => onSituacao(event.target.value as "" | "Programado" | "Agendado")}
          aria-label="Filtrar por situação"
          className="h-10 rounded-xl border border-[#E6EAF2] px-3 text-sm"
        >
          <option value="">Todas as situações</option>
          <option value="Programado">Programado</option>
          <option value="Agendado">Agendado</option>
        </select>
      </div>
      <ul className="mt-3 divide-y divide-[#E6EAF2]">
        {linhas.map((linha) => (
          <li key={linha.id} className="py-3 text-sm text-[#101D4A]">
            <span className="block font-semibold">{linha.colaborador}</span>
            <span className="block text-slate-500">{linha.cargo} · {linha.tipoExame}</span>
            <span className="mt-1 block">
              {linha.situacao}
              {linha.situacao === "Programado"
                ? ` · previsão ${labelDataPortal(linha.previsao)}`
                : ` · ${labelDataPortal(linha.data)}${linha.horario ? ` · ${linha.horario}` : ""}`}
            </span>
          </li>
        ))}
        {linhas.length === 0 ? <li className="py-4 text-sm text-slate-500">Nenhum periódico encontrado.</li> : null}
      </ul>
    </section>
  );
}

function PainelExames({ ficha }: { ficha: Ficha }) {
  const exames = ficha.exames ?? [];
  if (ficha.exames) {
    return (
      <section className="rounded-2xl border border-[#E6EAF2] bg-white p-4">
        <h3 className="font-semibold text-[#101D4A]">Exames programados e agendamentos</h3>
        <ul className="mt-2 space-y-2">
          {exames.map((linha) => (
            <li key={linha.id} className="text-sm text-[#101D4A]">
              <span className="font-medium">{linha.tipoExame}</span>
              <span className="text-slate-500"> · {linha.situacao} · {linha.quando}</span>
            </li>
          ))}
          {exames.length === 0 ? <li className="text-sm text-slate-500">Nenhum exame programado ou agendado.</li> : null}
        </ul>
      </section>
    );
  }
  return (
    <div className="space-y-3">
      <ListaExames titulo="Próximos agendamentos" linhas={ficha.proximos} vazio="Nenhum agendamento futuro." />
      <ListaExames titulo="Exames realizados" linhas={ficha.realizados} vazio="Nenhum exame realizado." />
    </div>
  );
}

function PainelAsos({ ficha, onBaixar }: { ficha: Ficha; onBaixar: (id: string) => void }) {
  const asos = ficha.asos ?? [];
  return (
    <section className="rounded-2xl border border-[#E6EAF2] bg-white p-4">
      <h3 className="font-semibold text-[#101D4A]">ASOs disponibilizados</h3>
      <ul className="mt-3 space-y-3">
        {asos.map((aso) => (
          <li key={aso.id} className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <span>
              <span className="block font-medium text-[#101D4A]">{aso.tipoExame}</span>
              <span className="block text-slate-500">{aso.data ? labelDataPortal(aso.data) : "Data não informada"}</span>
            </span>
            <button type="button" className="rounded-full bg-[#101D4A] px-4 py-2 text-sm font-semibold text-white" onClick={() => onBaixar(aso.id)}>
              Baixar PDF
            </button>
          </li>
        ))}
        {asos.length === 0 ? <li className="text-sm text-slate-500">Nenhum ASO disponibilizado.</li> : null}
      </ul>
    </section>
  );
}

function PainelEsocial({ ficha }: { ficha: Ficha }) {
  const eventos = ficha.esocial ?? [];
  return (
    <section className="rounded-2xl border border-[#E6EAF2] bg-white p-4">
      <h3 className="font-semibold text-[#101D4A]">Eventos de SST transmitidos</h3>
      <ul className="mt-3 space-y-3">
        {eventos.map((evento) => (
          <li key={evento.id} className="text-sm text-[#101D4A]">
            <span className="block font-medium">{evento.tipoEvento}</span>
            <span className="block text-slate-500">
              Transmissão em {labelDataPortal(evento.dataTransmissao)} · recibo {evento.recibo}
            </span>
            <span className="mt-1 block text-xs text-slate-500">
              O comprovante em arquivo não está gravado nesta transmissão. A consulta mostra a data efetiva e o número do recibo.
            </span>
          </li>
        ))}
        {eventos.length === 0 ? <li className="text-sm text-slate-500">Nenhum evento transmitido com sucesso.</li> : null}
      </ul>
    </section>
  );
}

function PainelPlataformas({
  carregando,
  plataformas,
  falhou,
}: {
  carregando: boolean;
  plataformas: PlataformaPortalConsulta[] | null;
  falhou: boolean;
}) {
  if (carregando && plataformas === null) {
    return <p className="text-sm text-slate-500">Carregando plataformas…</p>;
  }
  if (falhou || plataformas === null) {
    return <p className="text-sm text-rose-700">Não foi possível carregar as plataformas.</p>;
  }
  const reais = plataformas.filter((plataforma) => plataforma.id !== FILTRO_SEM_PLATAFORMA);
  const semPlataforma = plataformas.find((plataforma) => plataforma.id === FILTRO_SEM_PLATAFORMA);
  return (
    <div className="space-y-4">
      <h1 className="text-lg font-bold text-[#101D4A]">Plataformas</h1>
      {reais.length === 0 ? (
        <p className="text-sm text-slate-500">Nenhuma plataforma cadastrada</p>
      ) : null}
      {reais.map((plataforma) => (
        <section key={plataforma.id} className="rounded-2xl border border-[#E6EAF2] bg-white p-4">
          <h2 className="text-base font-bold text-[#101D4A]">{plataforma.nome}</h2>
          {plataforma.obras.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">Nenhuma obra vinculada.</p>
          ) : (
            <ul className="mt-3 space-y-4">
              {plataforma.obras.map((obra) => (
                <li key={obra.id} className="rounded-xl border border-[#E6EAF2] p-3">
                  <p className="font-semibold text-[#101D4A]">{obra.nome}</p>
                  <p className="mt-1 text-sm text-slate-600">
                    {obra.pendencias === 0 ? "Nenhuma pendência." : `${obra.pendencias} pendência${obra.pendencias === 1 ? "" : "s"}`}
                  </p>
                  {obra.itensPendentes.length > 0 ? (
                    <ul className="mt-1 list-disc pl-5 text-sm text-[#101D4A]">
                      {obra.itensPendentes.map((item) => (
                        <li key={item.id}>{item.titulo}</li>
                      ))}
                    </ul>
                  ) : null}
                  <h3 className="mt-3 text-sm font-semibold text-[#101D4A]">Situação dos documentos</h3>
                  {obra.documentos.length === 0 ? (
                    <p className="mt-1 text-sm text-slate-500">Nenhum documento registrado.</p>
                  ) : (
                    <ul className="mt-1 space-y-1 text-sm text-[#101D4A]">
                      {obra.documentos.map((documento) => (
                        <li key={documento.id}>
                          <span className="font-medium">{documento.titulo}</span>
                          <span className="text-slate-500">
                            {" "}· {documento.tipo} · {documento.situacao}
                            {documento.colaborador ? ` · ${documento.colaborador}` : ""}
                            {documento.validade ? ` · validade ${labelDataPortal(documento.validade)}` : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <h3 className="mt-3 text-sm font-semibold text-[#101D4A]">Vencimentos</h3>
                  {obra.vencimentos.length === 0 ? (
                    <p className="mt-1 text-sm text-slate-500">Nenhum vencimento registrado.</p>
                  ) : (
                    <ul className="mt-1 space-y-1 text-sm text-[#101D4A]">
                      {obra.vencimentos.map((vencimento) => (
                        <li key={vencimento.id}>
                          {vencimento.titulo} · {labelDataPortal(vencimento.validade)}
                          {vencimento.vencido ? " · Vencido" : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
      <section className="rounded-2xl border border-[#E6EAF2] bg-white p-4">
        <h2 className="text-base font-bold text-[#101D4A]">Sem plataforma</h2>
        {(semPlataforma?.obras.length ?? 0) === 0 ? (
          <p className="mt-2 text-sm text-slate-500">Nenhuma obra sem plataforma.</p>
        ) : (
          <ul className="mt-3 space-y-4">
            {semPlataforma?.obras.map((obra) => (
              <li key={obra.id} className="rounded-xl border border-[#E6EAF2] p-3">
                <p className="font-semibold text-[#101D4A]">{obra.nome}</p>
                <p className="mt-1 text-sm text-slate-600">
                  {obra.pendencias === 0 ? "Nenhuma pendência." : `${obra.pendencias} pendência${obra.pendencias === 1 ? "" : "s"}`}
                </p>
                {obra.itensPendentes.length > 0 ? (
                  <ul className="mt-1 list-disc pl-5 text-sm text-[#101D4A]">
                    {obra.itensPendentes.map((item) => (
                      <li key={item.id}>{item.titulo}</li>
                    ))}
                  </ul>
                ) : null}
                <h3 className="mt-3 text-sm font-semibold text-[#101D4A]">Situação dos documentos</h3>
                {obra.documentos.length === 0 ? (
                  <p className="mt-1 text-sm text-slate-500">Nenhum documento registrado.</p>
                ) : (
                  <ul className="mt-1 space-y-1 text-sm text-[#101D4A]">
                    {obra.documentos.map((documento) => (
                      <li key={documento.id}>
                        <span className="font-medium">{documento.titulo}</span>
                        <span className="text-slate-500">
                          {" "}· {documento.tipo} · {documento.situacao}
                          {documento.colaborador ? ` · ${documento.colaborador}` : ""}
                          {documento.validade ? ` · validade ${labelDataPortal(documento.validade)}` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <h3 className="mt-3 text-sm font-semibold text-[#101D4A]">Vencimentos</h3>
                {obra.vencimentos.length === 0 ? (
                  <p className="mt-1 text-sm text-slate-500">Nenhum vencimento registrado.</p>
                ) : (
                  <ul className="mt-1 space-y-1 text-sm text-[#101D4A]">
                    {obra.vencimentos.map((vencimento) => (
                      <li key={vencimento.id}>
                        {vencimento.titulo} · {labelDataPortal(vencimento.validade)}
                        {vencimento.vencido ? " · Vencido" : ""}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function textoDataPortal(iso: string | null): string {
  return iso ? formatDateIsoToBR(iso) : "Não informado";
}

function ListaPeriodosPortal({
  titulo,
  obras,
}: {
  titulo: string;
  obras: Ficha["obras"];
}) {
  return (
    <div>
      <h3 className="font-semibold text-[#101D4A]">{titulo}</h3>
      <ul className="mt-3 divide-y divide-[#E6EAF2]">
        {obras.map((obra) => (
          <li key={obra.id} className="flex items-start justify-between gap-3 py-3">
            <span className="min-w-0">
              <span className="block font-bold text-[#101D4A]">{obra.nome}</span>
              <span className="block text-sm text-slate-500">{obra.plataforma}</span>
              <span className="mt-1 block text-xs text-slate-600">
                Início das atividades: {textoDataPortal(obra.inicio)} · Fim das atividades:{" "}
                {textoDataPortal(obra.fim)} · {obra.situacao}
              </span>
            </span>
            {obra.atual ? (
              <span className={obra.liberado ? "shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700" : "shrink-0 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800"}>
                {obra.liberado ? "Liberado" : "Pendente"}
              </span>
            ) : null}
          </li>
        ))}
        {obras.length === 0 ? <li className="py-4 text-sm text-slate-500">Nenhum período nesta lista.</li> : null}
      </ul>
    </div>
  );
}

function PainelObras({ ficha }: { ficha: Ficha }) {
  const atuais = ficha.obras.filter((obra) => obra.atual);
  const historico = ficha.obras.filter((obra) => !obra.atual);
  return (
    <section className="space-y-5 rounded-2xl border border-[#E6EAF2] bg-white p-4">
      <ListaPeriodosPortal titulo="Obras atuais" obras={atuais} />
      <ListaPeriodosPortal titulo="Histórico de obras" obras={historico} />
    </section>
  );
}

function PainelCursos({ ficha }: { ficha: Ficha }) {
  return (
    <section className="rounded-2xl border border-[#E6EAF2] bg-white p-4">
      <ul className="space-y-2">
        {ficha.cursos.map((curso) => (
          <li key={curso.id} className="text-sm">
            <p className="font-semibold text-[#101D4A]">{curso.nome}</p>
            <p className="text-xs text-slate-500">
              {formatDateIsoToBR(curso.realizadoEm)}
              {curso.validade ? ` · validade ${formatDateIsoToBR(curso.validade)}` : " · validade não informada"}
            </p>
          </li>
        ))}
        {ficha.cursos.length === 0 ? <li className="text-sm text-slate-500">Nenhum curso registrado.</li> : null}
      </ul>
    </section>
  );
}

function PainelRh({
  ficha,
  enviando,
  onAbrir,
  onEnviar,
}: {
  ficha: Ficha;
  enviando: boolean;
  onAbrir: (id: string) => void;
  onEnviar: (id: string, arquivo: File) => void;
}) {
  return (
    <section className="rounded-2xl border border-[#E6EAF2] bg-white p-4">
      <h3 className="font-semibold text-[#101D4A]">Documentos solicitados</h3>
      <ul className="mt-3 space-y-2">
        {ficha.documentos.map((documento) => (
          <li key={documento.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-[#E6EAF2] px-3 py-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F3F6FD] text-[#101D4A]" aria-hidden>
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M7 3.5h7l5 5V20a1.5 1.5 0 0 1-1.5 1.5h-10.5A1.5 1.5 0 0 1 5.5 20V5A1.5 1.5 0 0 1 7 3.5z" />
                <path d="M14 3.5V9h5" />
              </svg>
            </span>
            <span className="min-w-0 flex-1 font-medium text-[#101D4A]">{documento.identificacao}</span>
            <StatusDocumento situacao={documento.situacao} label={documento.situacaoLabel} />
            {documento.podeAbrir ? (
              <button type="button" className="text-xs font-semibold text-[#4945FF]" onClick={() => onAbrir(documento.id)}>
                Abrir arquivo
              </button>
            ) : null}
            {documento.podeEnviar ? (
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E6EAF2] bg-white px-3 py-1.5 text-xs font-semibold text-[#101D4A] shadow-sm">
                <span aria-hidden>↑</span>
                {documento.situacao === "reenvio_solicitado" ? "Reenviar arquivo" : "Anexar arquivo"}
                <input
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  className="sr-only"
                  disabled={enviando}
                  aria-label={documento.situacao === "reenvio_solicitado" ? "Reenviar arquivo" : "Anexar arquivo"}
                  onChange={(event) => {
                    const arquivo = event.currentTarget.files?.[0];
                    if (arquivo) onEnviar(documento.id, arquivo);
                    event.currentTarget.value = "";
                  }}
                />
              </label>
            ) : null}
            {documento.observacao ? (
              <p className="w-full text-xs text-amber-800">{documento.observacao}</p>
            ) : null}
          </li>
        ))}
        {ficha.documentos.length === 0 ? <li className="text-sm text-slate-500">Nenhum documento solicitado.</li> : null}
      </ul>
    </section>
  );
}

function StatusDocumento({ situacao, label }: { situacao: string; label: string }) {
  const classe =
    situacao === "conferido"
      ? "bg-emerald-50 text-emerald-700"
      : situacao === "reenvio_solicitado"
        ? "bg-orange-50 text-orange-700"
        : situacao === "recebido"
          ? "bg-sky-50 text-sky-800"
          : "bg-amber-50 text-amber-800";
  return <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${classe}`}>{label}</span>;
}

function ListaExames({
  titulo,
  linhas,
  vazio,
}: {
  titulo: string;
  linhas: Ficha["proximos"];
  vazio: string;
}) {
  return (
    <section className="rounded-2xl border border-[#E6EAF2] bg-white p-4">
      <h3 className="font-semibold text-[#101D4A]">{titulo}</h3>
      <ul className="mt-2 space-y-2">
        {linhas.map((linha) => (
          <li key={linha.id} className="text-sm text-[#101D4A]">
            <span className="font-medium">{linha.dataLabel}</span>
            <span className="text-slate-500"> · {linha.horarioLabel} · {linha.localLabel} · {linha.tipoExame} · {linha.situacao}</span>
          </li>
        ))}
        {linhas.length === 0 ? <li className="text-sm text-slate-500">{vazio}</li> : null}
      </ul>
    </section>
  );
}
