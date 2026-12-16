"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { usePathname, useRouter } from "next/navigation";
import { IconBuilding, IconSearch } from "@/components/ui/icons/OutlineIcons";
import { formatDateIsoToBR } from "@/lib/agendamento-datetime";
import {
  FILTRO_SEM_PLATAFORMA,
  filtrarObrasPortal,
  type ObraDetalhePortal,
  type ObraListaPortal,
  type PlataformaListaPortal,
  type SituacaoListaObraPortal,
} from "@/lib/portal-agrovias-obras";

const FUNDO_LINHA = "relative cursor-pointer hover:bg-[#f8f6f1]";
const ACESSO_LINHA =
  "absolute inset-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#c9972b]";
const CARTAO_PLATAFORMA =
  "flex h-full min-w-0 flex-col rounded-2xl border border-[#e8edf5] bg-white p-4 text-left shadow-[0_4px_16px_rgba(15,23,42,0.04)] transition-colors hover:border-[#c9972b]/70 hover:bg-[#f8f6f1]/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c9972b]";

function dataTexto(iso: string | null | undefined): string {
  return iso ? formatDateIsoToBR(iso) : "Não informado";
}

function rotuloQuantidade(total: number): string {
  return total === 1 ? "1 obra vinculada" : `${total} obras vinculadas`;
}

function obraIdDoCaminho(pathname: string): string | null {
  const trecho = pathname.match(/^\/portal-agrovias\/obras\/([^/]+)\/?$/);
  if (!trecho?.[1]) return null;
  try {
    return decodeURIComponent(trecho[1]);
  } catch {
    return trecho[1];
  }
}

function plataformaIdDoCaminho(pathname: string): string | null {
  const trecho = pathname.match(/^\/portal-agrovias\/plataformas\/([^/]+)\/?$/);
  if (!trecho?.[1]) return null;
  try {
    return decodeURIComponent(trecho[1]);
  } catch {
    return trecho[1];
  }
}

async function lerJson<T extends { error?: string }>(resposta: Response, fallback: string): Promise<T> {
  const tipo = (resposta.headers.get("content-type") ?? "").toLowerCase();
  if (!tipo.includes("json")) throw new Error(fallback);
  return (await resposta.json()) as T;
}

export async function buscarDetalheObraPortal(id: string): Promise<{
  obra: ObraDetalhePortal;
  documentosDisponiveis: boolean;
}> {
  const resposta = await fetch(`/api/portal-agrovias/obra?id=${encodeURIComponent(id)}`, { cache: "no-store" });
  const json = await lerJson<{
    obra?: ObraDetalhePortal;
    documentosDisponiveis?: boolean;
    error?: string;
  }>(resposta, "Não foi possível carregar a obra.");
  if (!resposta.ok || !json.obra) throw new Error(json.error || "Não foi possível carregar a obra.");
  return { obra: json.obra, documentosDisponiveis: json.documentosDisponiveis !== false };
}

export function PortalListasAgrovias({
  secao,
  carregando,
  plataformas,
  obras,
  fichaAberta: _fichaAberta,
  onAbrirColaborador,
  onBaixar,
  onTentarNovamente,
}: {
  secao: "plataformas" | "obras";
  carregando: boolean;
  plataformas: PlataformaListaPortal[] | null;
  obras: ObraListaPortal[] | null;
  fichaAberta: boolean;
  onAbrirColaborador: (id: string) => void;
  onBaixar: (caminho: string) => void;
  onTentarNovamente?: () => void;
}) {
  void _fichaAberta;
  const router = useRouter();
  const pathname = usePathname();
  const obraId = secao === "obras" ? obraIdDoCaminho(pathname) : null;
  const plataformaId = secao === "plataformas" ? plataformaIdDoCaminho(pathname) : null;
  const [detalhe, setDetalhe] = useState<ObraDetalhePortal | null>(null);
  const [documentosDisponiveis, setDocumentosDisponiveis] = useState(true);
  const [obraEstado, setObraEstado] = useState<"idle" | "carregando" | "ok" | "falha">("idle");
  const [obraErro, setObraErro] = useState("");
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [busca, setBusca] = useState("");
  const [plataformaFiltro, setPlataformaFiltro] = useState("");
  const [situacao, setSituacao] = useState<SituacaoListaObraPortal>("");
  const listaRef = useRef<HTMLDivElement>(null);
  const rolagemRef = useRef(0);
  const obraIdAnterior = useRef<string | null>(null);
  const pedidoObra = useRef(0);

  useEffect(() => {
    const valor = new URLSearchParams(window.location.search).get("situacao");
    if (valor === "em_andamento" || valor === "com_pendencia" || valor === "sem_pendencia") {
      setSituacao(valor);
      setFiltrosAbertos(true);
    }
  }, []);

  useEffect(() => {
    const anterior = obraIdAnterior.current;
    if (!anterior && obraId) {
      rolagemRef.current = listaRef.current?.scrollTop ?? window.scrollY;
    }
    if (anterior && !obraId) {
      requestAnimationFrame(() => {
        if (listaRef.current) listaRef.current.scrollTop = rolagemRef.current;
      });
    }
    obraIdAnterior.current = obraId;
  }, [obraId]);

  useEffect(() => {
    if (!obraId) {
      setDetalhe(null);
      setObraEstado("idle");
      setObraErro("");
      setDocumentosDisponiveis(true);
      return;
    }
    const pedido = ++pedidoObra.current;
    setDetalhe(null);
    setObraEstado("carregando");
    setObraErro("");
    setDocumentosDisponiveis(true);
    void buscarDetalheObraPortal(obraId)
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
  }, [obraId]);

  const filtrosAtivos = Number(Boolean(busca.trim())) + Number(Boolean(plataformaFiltro)) + Number(Boolean(situacao));
  const obrasVisiveis = filtrarObrasPortal({
    obras: obras ?? [],
    busca,
    plataformaId: plataformaFiltro,
    situacao,
  });

  function abrirObra(id: string) {
    router.push(`/portal-agrovias/obras/${encodeURIComponent(id)}`);
  }

  function abrirPlataforma(id: string) {
    router.push(`/portal-agrovias/plataformas/${encodeURIComponent(id)}`);
  }

  function voltarParaObras() {
    router.push("/portal-agrovias/obras");
  }

  function voltarParaPlataformas() {
    router.push("/portal-agrovias/plataformas");
  }

  if (secao === "obras" && obraId) {
    return (
      <PaginaDetalheObraPortal
        estado={obraEstado}
        erro={obraErro}
        detalhe={detalhe}
        documentosDisponiveis={documentosDisponiveis}
        onVoltar={voltarParaObras}
        onColaborador={onAbrirColaborador}
        onBaixar={onBaixar}
      />
    );
  }

  if (secao === "plataformas" && plataformaId) {
    return (
      <ObrasDaPlataforma
        plataformaId={plataformaId}
        carregando={carregando}
        plataformas={plataformas}
        obras={obras}
        onVoltar={voltarParaPlataformas}
        onAbrirObra={abrirObra}
        onTentarNovamente={onTentarNovamente}
      />
    );
  }

  if (secao === "plataformas") {
    return (
      <ListaPlataformas
        carregando={carregando}
        plataformas={plataformas}
        onAbrir={abrirPlataforma}
        onTentarNovamente={onTentarNovamente}
      />
    );
  }

  return (
    <div className="space-y-3">
      <FiltroObras
        aberto={filtrosAbertos}
        quantidade={filtrosAtivos}
        busca={busca}
        plataformaId={plataformaFiltro}
        situacao={situacao}
        plataformas={plataformas ?? []}
        onAbrir={setFiltrosAbertos}
        onBusca={setBusca}
        onPlataforma={setPlataformaFiltro}
        onSituacao={setSituacao}
        onLimpar={() => {
          setBusca("");
          setPlataformaFiltro("");
          setSituacao("");
        }}
      />
      <ListaObras
        listaRef={listaRef}
        carregando={carregando}
        obras={obras}
        visiveis={obras === null ? [] : obrasVisiveis}
        filtrado={filtrosAtivos > 0}
        onAbrir={abrirObra}
        onTentarNovamente={onTentarNovamente}
      />
    </div>
  );
}

function BadgeSituacaoPlataforma({ situacao }: { situacao: PlataformaListaPortal["situacao"] }) {
  const ativa = situacao === "Ativa";
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
        ativa ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"
      }`}
    >
      {situacao}
    </span>
  );
}

function ListaPlataformas({
  carregando,
  plataformas,
  onAbrir,
  onTentarNovamente,
}: {
  carregando: boolean;
  plataformas: PlataformaListaPortal[] | null;
  onAbrir: (id: string) => void;
  onTentarNovamente?: () => void;
}) {
  if (carregando && plataformas === null) {
    return <p className="text-sm text-slate-500">Carregando plataformas…</p>;
  }
  if (plataformas === null) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-rose-700">Não foi possível carregar as plataformas.</p>
        {onTentarNovamente ? (
          <button
            type="button"
            className="text-sm font-semibold text-[#c9972b] underline-offset-2 hover:underline"
            onClick={onTentarNovamente}
          >
            Tentar novamente
          </button>
        ) : null}
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <header className="min-w-0">
        <h1 className="text-xl font-bold text-[#0b1f4d]">Plataformas</h1>
        <p className="mt-1 text-sm text-slate-500">
          Consulte as plataformas e suas obras vinculadas.
        </p>
      </header>
      {plataformas.length === 0 ? (
        <p className="rounded-2xl border border-[#e8edf5] bg-white px-4 py-6 text-sm text-slate-500 shadow-[0_4px_16px_rgba(15,23,42,0.04)]">
          Nenhuma plataforma cadastrada
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {plataformas.map((plataforma) => (
            <button
              key={plataforma.id}
              type="button"
              className={CARTAO_PLATAFORMA}
              aria-label={`Ver obras de ${plataforma.nome}`}
              onClick={() => onAbrir(plataforma.id)}
            >
              <div className="flex items-start justify-between gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#f7f9fc] text-[#c9972b]">
                  <IconBuilding size={18} />
                </span>
                <BadgeSituacaoPlataforma situacao={plataforma.situacao} />
              </div>
              <p className="mt-3 break-words text-base font-bold leading-snug text-[#0b1f4d]">
                {plataforma.nome}
              </p>
              <p className="mt-1 text-sm text-slate-500">
                {rotuloQuantidade(plataforma.quantidadeObras)}
              </p>
              <span className="mt-auto pt-4 text-sm font-semibold text-[#c9972b]">
                Ver obras →
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ObrasDaPlataforma({
  plataformaId,
  carregando,
  plataformas,
  obras,
  onVoltar,
  onAbrirObra,
  onTentarNovamente,
}: {
  plataformaId: string;
  carregando: boolean;
  plataformas: PlataformaListaPortal[] | null;
  obras: ObraListaPortal[] | null;
  onVoltar: () => void;
  onAbrirObra: (id: string) => void;
  onTentarNovamente?: () => void;
}) {
  const plataforma = useMemo(
    () => plataformas?.find((item) => item.id === plataformaId) ?? null,
    [plataformas, plataformaId]
  );
  const obrasVinculadas = useMemo(() => {
    if (obras == null) return null;
    return obras.filter((obra) => obra.plataformaId === plataformaId);
  }, [obras, plataformaId]);

  if (carregando && (plataformas === null || obras === null)) {
    return <p className="text-sm text-slate-500">Carregando obras da plataforma…</p>;
  }
  if (plataformas === null || obras === null) {
    return (
      <div className="space-y-2">
        <button
          type="button"
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#384393] hover:underline"
          onClick={onVoltar}
        >
          <svg viewBox="0 0 20 20" aria-hidden className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12.5 4.5 7 10l5.5 5.5" />
            <path d="M7.5 10h9" />
          </svg>
          Voltar para plataformas
        </button>
        <p className="text-sm text-rose-700">Não foi possível carregar as obras da plataforma.</p>
        {onTentarNovamente ? (
          <button
            type="button"
            className="text-sm font-semibold text-[#c9972b] underline-offset-2 hover:underline"
            onClick={onTentarNovamente}
          >
            Tentar novamente
          </button>
        ) : null}
      </div>
    );
  }

  const nome = plataforma?.nome ?? "Plataforma";
  const quantidade = obrasVinculadas?.length ?? 0;
  const vazio = (
    <p className="px-4 py-6 text-sm text-slate-500">
      Nenhuma obra vinculada a esta plataforma.
    </p>
  );

  return (
    <div className="space-y-4">
      <button
        type="button"
        className="inline-flex items-center gap-2 text-sm font-semibold text-[#384393] hover:underline"
        onClick={onVoltar}
      >
        <svg viewBox="0 0 20 20" aria-hidden className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12.5 4.5 7 10l5.5 5.5" />
          <path d="M7.5 10h9" />
        </svg>
        Voltar para plataformas
      </button>

      <header className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="break-words text-xl font-bold text-[#0b1f4d]">{nome}</h1>
          {plataforma ? <BadgeSituacaoPlataforma situacao={plataforma.situacao} /> : null}
        </div>
        <p className="mt-1 text-sm text-slate-500">{rotuloQuantidade(quantidade)}</p>
      </header>

      {!plataforma ? (
        <p className="text-sm text-rose-700">Plataforma não encontrada neste portal.</p>
      ) : (
        <section className="overflow-hidden rounded-2xl border border-[#e8edf5] bg-white shadow-[0_4px_16px_rgba(15,23,42,0.04)]">
          <div className="hidden md:block">
            {quantidade === 0 ? (
              vazio
            ) : (
              <table className="w-full table-fixed border-collapse text-left">
                <colgroup>
                  <col className="w-[52%]" />
                  <col className="w-[16%]" />
                  <col className="w-[16%]" />
                  <col className="w-[16%]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-[#e8edf5] bg-[#f7f9fc]">
                    <th className="px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-[#0b1f4d]">
                      Obra
                    </th>
                    <th className="px-3 py-2.5 text-center text-xs font-bold uppercase tracking-wide text-[#0b1f4d]">
                      Vinculados
                    </th>
                    <th className="px-3 py-2.5 text-center text-xs font-bold uppercase tracking-wide text-[#0b1f4d]">
                      Liberados
                    </th>
                    <th className="px-4 py-2.5 text-right text-xs font-bold uppercase tracking-wide text-[#0b1f4d]">
                      Ação
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {(obrasVinculadas ?? []).map((obra) => (
                    <LinhaObraPlataformaDesktop
                      key={obra.id}
                      obra={obra}
                      onAbrir={onAbrirObra}
                    />
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <ul className="divide-y divide-[#e8edf5] md:hidden">
            {quantidade === 0 ? (
              <li>{vazio}</li>
            ) : (
              (obrasVinculadas ?? []).map((obra) => (
                <CardObraPlataformaMobile key={obra.id} obra={obra} onAbrir={onAbrirObra} />
              ))
            )}
          </ul>
        </section>
      )}
    </div>
  );
}

function LinhaObraPlataformaDesktop({
  obra,
  onAbrir,
}: {
  obra: ObraListaPortal;
  onAbrir: (id: string) => void;
}) {
  return (
    <tr
      className="cursor-pointer border-b border-[#e8edf5] last:border-b-0 hover:bg-[#f8f6f1] focus-within:bg-[#f8f6f1]"
      onClick={() => onAbrir(obra.id)}
    >
      <td className="min-w-0 px-4 py-2.5 align-middle">
        <p className="break-words text-sm font-semibold leading-snug text-[#0b1f4d]">
          {obra.nome}
        </p>
      </td>
      <td className="px-3 py-2.5 text-center align-middle">
        <span className="text-sm font-semibold text-[#0b1f4d]">{obra.vinculados}</span>
      </td>
      <td className="px-3 py-2.5 text-center align-middle">
        <span
          className={`inline-flex min-w-[1.75rem] justify-center text-sm ${quantidadeLiberadosClass(obra.liberados)}`}
        >
          {obra.liberados}
        </span>
      </td>
      <td className="whitespace-nowrap px-4 py-2.5 text-right align-middle">
        <button
          type="button"
          className="text-sm font-semibold text-[#c9972b] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c9972b] focus-visible:ring-offset-2"
          aria-label={`Ver obra ${obra.nome}`}
          onClick={(event) => {
            event.stopPropagation();
            onAbrir(obra.id);
          }}
        >
          Ver obra →
        </button>
      </td>
    </tr>
  );
}

function CardObraPlataformaMobile({
  obra,
  onAbrir,
}: {
  obra: ObraListaPortal;
  onAbrir: (id: string) => void;
}) {
  return (
    <li className={`${FUNDO_LINHA} px-4 py-3`}>
      <button
        type="button"
        className={ACESSO_LINHA}
        aria-label={`Ver detalhes de ${obra.nome}`}
        onClick={() => onAbrir(obra.id)}
      />
      <div className="pointer-events-none relative min-w-0 space-y-2">
        <p className="break-words text-sm font-semibold leading-snug text-[#0b1f4d]">
          {obra.nome}
        </p>
        <div className="flex items-center gap-3 text-xs">
          <span className="font-semibold text-[#0b1f4d]">
            {obra.vinculados}{" "}
            <span className="font-medium text-slate-500">
              {obra.vinculados === 1 ? "vinculado" : "vinculados"}
            </span>
          </span>
          <span
            className={`inline-flex items-center gap-1 ${quantidadeLiberadosClass(obra.liberados)}`}
          >
            {obra.liberados}{" "}
            <span className="font-medium">
              {obra.liberados === 1 ? "liberado" : "liberados"}
            </span>
          </span>
        </div>
      </div>
      <div className="relative z-10 mt-2 flex justify-end">
        <button
          type="button"
          className="pointer-events-auto text-sm font-semibold text-[#c9972b] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c9972b] focus-visible:ring-offset-2"
          onClick={(event) => {
            event.stopPropagation();
            onAbrir(obra.id);
          }}
        >
          Ver obra →
        </button>
      </div>
    </li>
  );
}

function quantidadeLiberadosClass(liberados: number): string {
  return liberados > 0
    ? "rounded-md bg-[#ecfdf5] px-2 py-0.5 font-semibold text-[#047857]"
    : "font-semibold text-slate-600";
}

function LinhaObraDesktop({
  obra,
  onAbrir,
}: {
  obra: ObraListaPortal;
  onAbrir: (id: string) => void;
}) {
  return (
    <tr
      className="cursor-pointer border-b border-[#e8edf5] last:border-b-0 hover:bg-[#f8f6f1] focus-within:bg-[#f8f6f1]"
      onClick={() => onAbrir(obra.id)}
    >
      <td className="min-w-0 px-4 py-2.5 align-middle">
        <p className="break-words text-sm font-semibold leading-snug text-[#0b1f4d]">
          {obra.nome}
        </p>
      </td>
      <td className="px-3 py-2.5 align-middle">
        <p className="break-words text-sm text-[#c9972b]">{obra.plataforma}</p>
      </td>
      <td className="whitespace-nowrap px-3 py-2.5 align-middle">
        <p className="text-sm text-slate-600">{dataTexto(obra.inicioPrevisto)}</p>
      </td>
      <td className="px-3 py-2.5 text-center align-middle">
        <span className="text-sm font-semibold text-[#0b1f4d]">{obra.vinculados}</span>
      </td>
      <td className="px-3 py-2.5 text-center align-middle">
        <span
          className={`inline-flex min-w-[1.75rem] justify-center text-sm ${quantidadeLiberadosClass(obra.liberados)}`}
        >
          {obra.liberados}
        </span>
      </td>
      <td className="whitespace-nowrap px-4 py-2.5 text-right align-middle">
        <button
          type="button"
          className="text-sm font-semibold text-[#c9972b] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c9972b] focus-visible:ring-offset-2"
          aria-label={`Ver obra ${obra.nome}`}
          onClick={(event) => {
            event.stopPropagation();
            onAbrir(obra.id);
          }}
        >
          Ver obra →
        </button>
      </td>
    </tr>
  );
}

function CardObraMobile({
  obra,
  onAbrir,
}: {
  obra: ObraListaPortal;
  onAbrir: (id: string) => void;
}) {
  return (
    <li className={`${FUNDO_LINHA} px-4 py-3`}>
      <button
        type="button"
        className={ACESSO_LINHA}
        aria-label={`Ver detalhes de ${obra.nome}`}
        onClick={() => onAbrir(obra.id)}
      />
      <div className="pointer-events-none relative min-w-0 space-y-2">
        <p className="break-words text-sm font-semibold leading-snug text-[#0b1f4d]">
          {obra.nome}
        </p>
        <p className="break-words text-xs text-[#c9972b]">
          {obra.plataforma}
          <span className="text-slate-400"> · </span>
          <span className="text-slate-600">início {dataTexto(obra.inicioPrevisto)}</span>
        </p>
        <div className="flex items-center gap-3 text-xs">
          <span className="font-semibold text-[#0b1f4d]">
            {obra.vinculados}{" "}
            <span className="font-medium text-slate-500">
              {obra.vinculados === 1 ? "vinculado" : "vinculados"}
            </span>
          </span>
          <span
            className={`inline-flex items-center gap-1 ${quantidadeLiberadosClass(obra.liberados)}`}
          >
            {obra.liberados}{" "}
            <span className="font-medium">
              {obra.liberados === 1 ? "liberado" : "liberados"}
            </span>
          </span>
        </div>
      </div>
      <div className="relative z-10 mt-2 flex justify-end">
        <button
          type="button"
          className="pointer-events-auto text-sm font-semibold text-[#c9972b] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c9972b] focus-visible:ring-offset-2"
          onClick={(event) => {
            event.stopPropagation();
            onAbrir(obra.id);
          }}
        >
          Ver obra →
        </button>
      </div>
    </li>
  );
}

function ListaObras({
  listaRef,
  carregando,
  obras,
  visiveis,
  filtrado,
  onAbrir,
  onTentarNovamente,
}: {
  listaRef: RefObject<HTMLDivElement>;
  carregando: boolean;
  obras: ObraListaPortal[] | null;
  visiveis: ObraListaPortal[];
  filtrado: boolean;
  onAbrir: (id: string) => void;
  onTentarNovamente?: () => void;
}) {
  if (carregando && obras === null) {
    return <p className="text-sm text-slate-500">Carregando obras…</p>;
  }
  if (obras === null) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-rose-700">Não foi possível carregar as obras.</p>
        {onTentarNovamente ? (
          <button
            type="button"
            className="text-sm font-semibold text-[#c9972b] underline-offset-2 hover:underline"
            onClick={onTentarNovamente}
          >
            Tentar novamente
          </button>
        ) : null}
      </div>
    );
  }
  const vazio = (
    <p className="px-4 py-6 text-sm text-slate-500">
      {filtrado ? "Nenhuma obra neste filtro." : "Nenhuma obra cadastrada."}
    </p>
  );
  return (
    <section className="overflow-hidden rounded-2xl border border-[#e8edf5] bg-white">
      <h1 className="border-b border-[#e8edf5] px-4 py-3 text-lg font-bold text-[#0b1f4d]">
        Obras
      </h1>
      <div ref={listaRef} className="max-h-[calc(100vh-280px)] overflow-y-auto">
        {/* Desktop: tabela em colunas */}
        <div className="hidden md:block">
          {visiveis.length === 0 ? (
            vazio
          ) : (
            <table className="w-full table-fixed border-collapse text-left">
              <colgroup>
                <col className="w-[34%]" />
                <col className="w-[18%]" />
                <col className="w-[12%]" />
                <col className="w-[12%]" />
                <col className="w-[12%]" />
                <col className="w-[12%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-[#e8edf5] bg-[#f7f9fc]">
                  <th className="px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-[#0b1f4d]">
                    Obra
                  </th>
                  <th className="px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-[#0b1f4d]">
                    Plataforma
                  </th>
                  <th className="px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-[#0b1f4d]">
                    Início
                  </th>
                  <th className="px-3 py-2.5 text-center text-xs font-bold uppercase tracking-wide text-[#0b1f4d]">
                    Vinculados
                  </th>
                  <th className="px-3 py-2.5 text-center text-xs font-bold uppercase tracking-wide text-[#0b1f4d]">
                    Liberados
                  </th>
                  <th className="px-4 py-2.5 text-right text-xs font-bold uppercase tracking-wide text-[#0b1f4d]">
                    Ação
                  </th>
                </tr>
              </thead>
              <tbody>
                {visiveis.map((obra) => (
                  <LinhaObraDesktop key={obra.id} obra={obra} onAbrir={onAbrir} />
                ))}
              </tbody>
            </table>
          )}
        </div>
        {/* Celular: cards compactos, sem rolagem horizontal */}
        <ul className="divide-y divide-[#e8edf5] md:hidden">
          {visiveis.length === 0 ? (
            <li>{vazio}</li>
          ) : (
            visiveis.map((obra) => (
              <CardObraMobile key={obra.id} obra={obra} onAbrir={onAbrir} />
            ))
          )}
        </ul>
      </div>
    </section>
  );
}

function FiltroObras({
  aberto,
  quantidade,
  busca,
  plataformaId,
  situacao,
  plataformas,
  onAbrir,
  onBusca,
  onPlataforma,
  onSituacao,
  onLimpar,
}: {
  aberto: boolean;
  quantidade: number;
  busca: string;
  plataformaId: string;
  situacao: SituacaoListaObraPortal;
  plataformas: PlataformaListaPortal[];
  onAbrir: (aberto: boolean) => void;
  onBusca: (valor: string) => void;
  onPlataforma: (valor: string) => void;
  onSituacao: (valor: SituacaoListaObraPortal) => void;
  onLimpar: () => void;
}) {
  return (
    <section className="rounded-2xl border border-[#e6eaf2] bg-white shadow-[0_4px_16px_rgba(15,23,42,0.04)]">
      <div className="flex h-10 items-center gap-2 px-4">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left text-sm font-semibold text-[#0b1f4d]"
          aria-expanded={aberto}
          onClick={() => onAbrir(!aberto)}
        >
          <IconSearch size={18} />
          <span>Buscar e filtrar</span>
          {quantidade > 0 ? (
            <span className="truncate text-xs font-medium text-slate-500">
              {quantidade === 1 ? "1 filtro ativo" : `${quantidade} filtros ativos`}
            </span>
          ) : null}
          <svg viewBox="0 0 20 20" aria-hidden className={`ml-auto h-4 w-4 shrink-0 text-slate-500 transition-transform ${aberto ? "rotate-180" : ""}`}>
            <path d="M5 7.5 10 12.5 15 7.5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        {quantidade > 0 ? (
          <button type="button" className="shrink-0 text-xs font-semibold text-[#384393] underline" onClick={onLimpar}>
            Limpar filtros
          </button>
        ) : null}
      </div>
      {aberto ? (
        <div className="grid gap-2 border-t border-[#e8edf5] px-3 py-3 sm:grid-cols-3">
          <input
            className="h-10 rounded-xl border border-[#e8edf5] px-3 text-sm text-[#0b1f4d] outline-none focus:border-[#c9972b]"
            placeholder="Buscar pelo nome da obra"
            aria-label="Buscar pelo nome da obra"
            value={busca}
            onChange={(event) => onBusca(event.target.value)}
          />
          <select
            className="h-10 rounded-xl border border-[#e8edf5] px-3 text-sm text-[#0b1f4d] outline-none focus:border-[#c9972b]"
            aria-label="Plataforma"
            value={plataformaId}
            onChange={(event) => onPlataforma(event.target.value)}
          >
            <option value="">Todas</option>
            <option value={FILTRO_SEM_PLATAFORMA}>Sem plataforma</option>
            {plataformas.map((plataforma) => (
              <option key={plataforma.id} value={plataforma.id}>
                {plataforma.nome}
              </option>
            ))}
          </select>
          <select
            className="h-10 rounded-xl border border-[#e8edf5] px-3 text-sm text-[#0b1f4d] outline-none focus:border-[#c9972b]"
            aria-label="Situação"
            value={situacao}
            onChange={(event) => onSituacao(event.target.value as SituacaoListaObraPortal)}
          >
            <option value="">Todas</option>
            <option value="em_andamento">Em andamento</option>
            <option value="com_pendencia">Com pendências</option>
            <option value="sem_pendencia">Sem pendências</option>
          </select>
        </div>
      ) : null}
    </section>
  );
}

export function PaginaDetalheObraPortal({
  estado,
  erro,
  detalhe,
  documentosDisponiveis,
  onVoltar,
  onColaborador,
  onBaixar,
}: {
  estado: "idle" | "carregando" | "ok" | "falha";
  erro: string;
  detalhe: ObraDetalhePortal | null;
  documentosDisponiveis: boolean;
  onVoltar: () => void;
  onColaborador: (id: string) => void;
  onBaixar: (caminho: string) => void;
}) {
  return (
    <div className="w-full min-w-0 space-y-4">
      <button
        type="button"
        className="inline-flex items-center gap-2 text-sm font-semibold text-[#384393] hover:underline"
        onClick={onVoltar}
      >
        <svg viewBox="0 0 20 20" aria-hidden className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12.5 4.5 7 10l5.5 5.5" />
          <path d="M7.5 10h9" />
        </svg>
        Voltar para obras
      </button>

      <header className="min-w-0 rounded-2xl border border-[#e8edf5] bg-white px-4 py-4 shadow-[0_4px_16px_rgba(15,23,42,0.04)] sm:px-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Obra</p>
        <h1 className="mt-1 break-words text-xl font-bold text-[#0b1f4d] sm:text-2xl">
          {detalhe?.nome ?? (estado === "carregando" ? "Carregando obra…" : "Detalhes da obra")}
        </h1>
        {estado === "ok" && detalhe ? (
          <div className="mt-3 grid gap-3 text-sm text-[#0b1f4d] sm:grid-cols-2 lg:grid-cols-4">
            <p className="min-w-0 break-words">
              <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Plataforma</span>
              {detalhe.plataforma ?? "Sem plataforma"}
            </p>
            <p className="min-w-0">
              <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Início previsto</span>
              {dataTexto(detalhe.inicioPrevisto)}
            </p>
            <p className="min-w-0">
              <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Vinculados</span>
              {detalhe.vinculados}
            </p>
            <p className="min-w-0">
              <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Liberados</span>
              {detalhe.liberados}
            </p>
          </div>
        ) : null}
      </header>

      {estado === "carregando" ? <p className="text-sm text-slate-500">Carregando obra…</p> : null}
      {estado === "falha" ? <p className="text-sm text-rose-700">{erro}</p> : null}

      {estado === "ok" && detalhe ? (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <ListaPessoas
              titulo="Equipe atual"
              periodos={detalhe.equipe}
              vazio="Nenhum colaborador vinculado."
              onColaborador={onColaborador}
            />
            <ListaPessoas
              titulo="Histórico de alocações"
              periodos={detalhe.historico}
              vazio="Nenhuma alocação encerrada."
              onColaborador={onColaborador}
            />
          </div>

          {detalhe.requisitos.length > 0 ? (
            <section className="rounded-2xl border border-[#e8edf5] bg-white p-4 shadow-[0_4px_16px_rgba(15,23,42,0.04)] sm:p-5">
              <h2 className="text-base font-bold text-[#0b1f4d]">Requisitos da obra</h2>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                {detalhe.requisitos.map((requisito) => (
                  <li key={requisito.id} className="min-w-0 rounded-xl border border-[#e8edf5] px-3 py-3 text-sm">
                    <p className="break-words font-medium text-[#0b1f4d]">{requisito.titulo}</p>
                    <p className="text-xs text-slate-600">
                      {requisito.aplicacao} · {requisito.situacao}
                    </p>
                    <p className="text-xs text-slate-500">
                      Prazo: {dataTexto(requisito.prazo)} · Validade: {dataTexto(requisito.validade)} · Postagem:{" "}
                      {dataTexto(requisito.postadoEm)}
                    </p>
                    {requisito.motivoRecusa ? (
                      <p className="text-xs text-rose-700">Motivo da recusa: {requisito.motivoRecusa}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {documentosDisponiveis ? (
            detalhe.documentos.length > 0 ? (
              <section className="rounded-2xl border border-[#e8edf5] bg-white p-4 shadow-[0_4px_16px_rgba(15,23,42,0.04)] sm:p-5">
                <h2 className="text-base font-bold text-[#0b1f4d]">Documentos publicados</h2>
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {detalhe.documentos.map((documento) => (
                    <li key={documento.caminho} className="min-w-0">
                      <button
                        type="button"
                        className="break-words text-left text-sm text-[#384393] underline"
                        onClick={() => onBaixar(documento.caminho)}
                      >
                        {documento.nome}
                      </button>
                      <p className="text-xs text-slate-500">Publicado em {dataTexto(documento.publicadoEm)}</p>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null
          ) : (
            <p className="text-sm text-rose-700">Não foi possível carregar os documentos publicados.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}

function ListaPessoas({
  titulo,
  periodos,
  vazio,
  onColaborador,
}: {
  titulo: string;
  periodos: ObraDetalhePortal["equipe"];
  vazio: string;
  onColaborador: (id: string) => void;
}) {
  return (
    <section className="min-w-0 rounded-2xl border border-[#e8edf5] bg-white p-4 shadow-[0_4px_16px_rgba(15,23,42,0.04)] sm:p-5">
      <h2 className="text-base font-bold text-[#0b1f4d]">{titulo}</h2>
      {periodos.length === 0 ? <p className="mt-2 text-sm text-slate-500">{vazio}</p> : null}
      <ul className="mt-3 grid gap-2">
        {periodos.map((periodo) => {
          const pessoa = periodo as ObraDetalhePortal["equipe"][number] & { podeAbrir?: boolean };
          return (
            <li key={periodo.id} className="min-w-0">
              <button
                type="button"
                data-ficha-colaborador={periodo.colaboradorId}
                className="w-full cursor-pointer rounded-xl border border-[#e8edf5] px-3 py-2 text-left transition-colors hover:bg-[#f8f6f1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c9972b] disabled:cursor-default"
                disabled={pessoa.podeAbrir === false}
                onClick={() => onColaborador(periodo.colaboradorId)}
              >
                <span className="block break-words font-medium text-[#0b1f4d]">{periodo.nome}</span>
                <span className="block break-words text-xs text-slate-500">
                  {periodo.cargo || "Cargo não informado"} · {periodo.situacao}
                </span>
                <span className="block text-xs text-slate-600">
                  Início das atividades: {dataTexto(periodo.inicio)} · Fim das atividades: {dataTexto(periodo.fim)}
                </span>
                {periodo.situacao === "Encerrada" ? null : periodo.liberado ? (
                  <span className="block text-xs text-emerald-700">
                    {periodo.liberadoEm ? `Liberado em ${dataTexto(periodo.liberadoEm)}` : "Liberado"}
                  </span>
                ) : periodo.liberadoEm ? (
                  <span className="block text-xs text-emerald-700">
                    Liberação registrada em {dataTexto(periodo.liberadoEm)}
                  </span>
                ) : (
                  <span className="block text-xs text-amber-800">Pendente</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
