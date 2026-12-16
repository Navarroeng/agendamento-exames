"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type Ref } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { CabecalhoPortalAgrovias } from "@/components/portal-agrovias/CabecalhoPortalAgrovias";
import { FichaIdentificacaoCard, IconePessoaFicha } from "@/components/ficha-colaborador/FichaIdentificacao";
import {
  FichaListaPeriodosObras,
  FichaSecaoObrasVinculadas,
  type PeriodoFichaVisao,
} from "@/components/ficha-colaborador/FichaObrasPeriodos";
import { PortalAgendamentosFicha } from "@/components/portal-agrovias/PortalAgendamentosFicha";
import { PortalListaColaboradores } from "@/components/portal-agrovias/PortalListaColaboradores";
import { PortalListasAgrovias } from "@/components/portal-agrovias/PortalListasAgrovias";
import { confirmacaoDocumentoRhAberta, ListaDocumentosRh } from "@/components/documentos-rh/ListaDocumentosRh";
import { PainelAsosAssinados } from "@/components/documentos-rh/PainelAsosAssinados";
import { ouvirNascimentoAtualizado } from "@/lib/agendamento-nascimento";
import { formatDateIsoToBR } from "@/lib/agendamento-datetime";
import { opcoesVinculoAsoAssinado, type LinhaAsoAssinadoFicha } from "@/lib/aso-assinado-ficha";
import type { AtendimentoFichaPortal } from "@/lib/portal-agrovias-agendamentos";
import { resultadoUrlRh, type EnvioDocumentoRh, type ResultadoUrlRh } from "@/lib/documentos-rh";
import { previaDocumentoRhAberta } from "@/components/documentos-rh/PreviaDocumentoRh";
import dynamic from "next/dynamic";
import { PortalVisaoGeral } from "@/components/portal-agrovias/PortalVisaoGeral";
import type { VisaoPortalAgrovias } from "@/lib/portal-agrovias-visao";
import type { AgendamentoListaPortal } from "@/lib/portal-agrovias-agendamentos-lista";

const PortalAgendamentosLista = dynamic(
  () =>
    import("@/components/portal-agrovias/PortalAgendamentosLista").then((mod) => mod.PortalAgendamentosLista),
  {
    ssr: false,
    loading: () => <p className="text-sm text-slate-500">Carregando agendamentos…</p>,
  }
);
import {
  filtrarPeriodicosPortal,
  labelDataPortal,
  type PeriodicoPortal,
} from "@/lib/portal-agrovias-consulta";
import type { ColaboradorListaPortal, OpcoesFiltroColaboradorPortal } from "@/lib/portal-agrovias-colaboradores";
import type { ObraListaPortal, PlataformaListaPortal } from "@/lib/portal-agrovias-obras";
import { caixaFichaNoConteudo } from "@/lib/portal-agrovias-ficha";
import {
  chaveCachePortal,
  gravarSecaoCachePortal,
  invalidarFichaCachePortal,
  invalidarSecoesCachePortal,
  limparCachePortal,
  lerFichaCachePortal,
  lerSecaoCachePortal,
  mesclarFichaCachePortal,
  type SecaoPortalAgrovias,
} from "@/lib/portal-agrovias-cache-cliente";
import {
  extrairPedacoFicha,
  mesclarPedacoFicha,
} from "@/lib/portal-agrovias-ficha-merge";
import {
  abasParaAtualizarAposDocumentoRh,
  deveAplicarRespostaAbaFicha,
  deveUsarCacheAbaFicha,
} from "@/lib/portal-agrovias-docs-sync";

async function lerJson<T extends { error?: string }>(resposta: Response, fallback: string): Promise<T> {
  const tipo = (resposta.headers.get("content-type") ?? "").toLowerCase();
  if (!tipo.includes("json")) throw new Error(fallback);
  return (await resposta.json()) as T;
}

type Documento = {
  id: string;
  colaboradorId: string;
  identificacao: string;
  categoria: string | null;
  incluidoEm: string;
  arquivoNome: string;
  temArquivo: boolean;
  situacao: "aguardando_envio" | "recebido" | "conferido" | "reenvio_solicitado";
  observacao: string | null;
  enviadoEm: string | null;
  enviadoPor: string | null;
  origem: "navarro" | "agrovias" | null;
  vigente: boolean;
  agendamentoId: string | null;
  substituidoEm: string | null;
  removidoEm: string | null;
  removidoPor: string | null;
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
  colaborador: {
    id: string;
    nome: string;
    cargo: string;
    cpf?: string | null;
    cpfDigits?: string | null;
    cpfMascarado?: string | null;
    dataNascimento?: string | null;
  };
  obras?: {
    id: string;
    nome: string;
    plataforma: string;
    liberado: boolean | null;
    inicio: string | null;
    fim: string | null;
    situacao: string;
    atual: boolean;
  }[];
  proximos?: { id: string; dataLabel: string; horarioLabel: string; localLabel: string; tipoExame: string; situacao: string }[];
  realizados?: { id: string; dataLabel: string; horarioLabel: string; localLabel: string; tipoExame: string; situacao: string }[];
  atendimentos?: { proximos: AtendimentoFichaPortal[]; historico: AtendimentoFichaPortal[] };
  exames?: ExameFicha[];
  asos?: AsoFicha[];
  asosAssinados?: LinhaAsoAssinadoFicha[];
  agendamentosAso?: { id: string; tipoExame: string; dataIso: string | null; situacao: string }[];
  esocial?: EsocialFicha[];
  cursos?: {
    id: string;
    nome: string;
    realizadoEm: string;
    validade: string | null;
    emitidoEm?: string | null;
    proximoTreinamentoEm?: string | null;
    origem?: "legado" | "treinamento";
    situacaoLabel?: string;
    cargaHorariaLabel?: string;
    temArquivo?: boolean;
  }[];
  documentos?: Documento[];
  exigenciasRh?: { chave: string; nome: string }[] | null;
};

type PayloadSecao = {
  userId?: string;
  clienteId?: string;
  colaboradores?: ColaboradorListaPortal[] | null;
  opcoesColaboradores?: OpcoesFiltroColaboradorPortal | null;
  documentosSst?: DocumentoSst[];
  periodicos?: PeriodicoPortal[];
  agendamentosLista?: AgendamentoListaPortal[] | null;
  hoje?: string;
  plataformas?: PlataformaListaPortal[] | null;
  obras?: ObraListaPortal[] | null;
  visao?: VisaoPortalAgrovias | null;
  error?: string;
};

type Aba = "obras" | "agendamentos" | "cursos" | "rh" | "asos" | "esocial";
type Secao =
  | "visao"
  | "colaboradores"
  | "documentos"
  | "periodicos"
  | "agendamentos"
  | "plataformas"
  | "obras";

const TITULOS: Record<Secao, string> = {
  visao: "Visão geral",
  colaboradores: "Colaboradores",
  documentos: "Documentos SST",
  periodicos: "Periódicos futuros",
  agendamentos: "Agendamentos",
  plataformas: "Plataformas",
  obras: "Obras",
};

const ABAS: { id: Aba; label: string }[] = [
  { id: "obras", label: "Obras e plataformas" },
  { id: "agendamentos", label: "Agendamentos" },
  { id: "asos", label: "ASOs" },
  { id: "esocial", label: "eSocial" },
  { id: "cursos", label: "NR's - Certificados" },
  { id: "rh", label: "Documentos de RH" },
];

function secaoDoCaminho(pathname: string): Secao {
  if (pathname.startsWith("/portal-agrovias/colaboradores")) return "colaboradores";
  if (pathname.startsWith("/portal-agrovias/documentos")) return "documentos";
  if (pathname.startsWith("/portal-agrovias/periodicos")) return "periodicos";
  if (pathname.startsWith("/portal-agrovias/agendamentos")) return "agendamentos";
  if (pathname.startsWith("/portal-agrovias/plataformas")) return "plataformas";
  if (pathname.startsWith("/portal-agrovias/obras")) return "obras";
  return "visao";
}

export function PortalAgroviasPage() {
  const [colaboradores, setColaboradores] = useState<ColaboradorListaPortal[] | null>(null);
  const [opcoesColaboradores, setOpcoesColaboradores] = useState<OpcoesFiltroColaboradorPortal | null>(null);
  const [documentosSst, setDocumentosSst] = useState<DocumentoSst[]>([]);
  const [periodicos, setPeriodicos] = useState<PeriodicoPortal[]>([]);
  const [agendamentosLista, setAgendamentosLista] = useState<AgendamentoListaPortal[] | null>(null);
  const [hojeAgendamentos, setHojeAgendamentos] = useState("");
  const [plataformas, setPlataformas] = useState<PlataformaListaPortal[] | null>(null);
  const [obras, setObras] = useState<ObraListaPortal[] | null>(null);
  const [visao, setVisao] = useState<VisaoPortalAgrovias | null>(null);
  const listaPronta = useRef(false);
  const pedidoLista = useRef(0);
  const pathname = usePathname();
  const secao = secaoDoCaminho(pathname);
  const [buscaPeriodico, setBuscaPeriodico] = useState("");
  const [mesPeriodico, setMesPeriodico] = useState("");
  const [situacaoPeriodico, setSituacaoPeriodico] = useState<"" | "Programado" | "Agendado">("");
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [carregandoAba, setCarregandoAba] = useState(false);
  const [fichaId, setFichaId] = useState<string | null>(null);
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [aba, setAba] = useState<Aba>("obras");
  const [abasCarregadas, setAbasCarregadas] = useState<Partial<Record<Aba, boolean>>>({});
  const [errosAba, setErrosAba] = useState<Partial<Record<Aba, string>>>({});
  const [chaveSessao, setChaveSessao] = useState("");
  const chaveSessaoRef = useRef("");
  const listaRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef(0);
  const pedidoFicha = useRef(0);
  const geracaoDocumentosRh = useRef(0);
  const [modalDocsRefresh, setModalDocsRefresh] = useState(0);
  const tituloId = useId();
  const fecharRef = useRef<HTMLButtonElement>(null);
  const secoesProntas = useRef<Partial<Record<SecaoPortalAgrovias, boolean>>>({});

  const clientePortalRef = useRef("");
  chaveSessaoRef.current = chaveSessao;

  const aplicarPayloadSecao = useCallback((secaoAtual: SecaoPortalAgrovias, json: PayloadSecao) => {
    if (json.clienteId) clientePortalRef.current = json.clienteId;
    if (json.userId && json.clienteId) {
      const chave = chaveCachePortal(json.userId, json.clienteId);
      setChaveSessao((atual) => {
        if (atual && atual !== chave) limparCachePortal();
        return chave;
      });
      gravarSecaoCachePortal(chave, secaoAtual, json);
    }
    setErro("");
    if (json.colaboradores !== undefined) setColaboradores(json.colaboradores ?? null);
    if (json.opcoesColaboradores !== undefined) setOpcoesColaboradores(json.opcoesColaboradores ?? null);
    if (json.documentosSst !== undefined) setDocumentosSst(json.documentosSst ?? []);
    if (json.periodicos !== undefined) setPeriodicos(json.periodicos ?? []);
    if (json.agendamentosLista !== undefined) setAgendamentosLista(json.agendamentosLista ?? null);
    if (json.hoje !== undefined) setHojeAgendamentos(json.hoje ?? "");
    if (json.plataformas !== undefined) setPlataformas(json.plataformas ?? null);
    if (json.obras !== undefined) setObras(json.obras ?? null);
    if (json.visao !== undefined) setVisao(json.visao ?? null);
  }, []);

  const carregarLista = useCallback(
    async (secaoAtual: SecaoPortalAgrovias, vigente: () => boolean, forcar = false) => {
      const chave = chaveSessaoRef.current;
      if (!forcar && chave) {
        const cache = lerSecaoCachePortal<PayloadSecao>(chave, secaoAtual);
        if (cache) {
          if (!vigente()) return;
          aplicarPayloadSecao(secaoAtual, cache);
          return;
        }
      }
      const resposta = await fetch(`/api/portal-agrovias?secao=${encodeURIComponent(secaoAtual)}`, {
        cache: "no-store",
      });
      const json = await lerJson<PayloadSecao>(resposta, "Não foi possível abrir o portal.");
      if (!resposta.ok) throw new Error(json.error || "Não foi possível abrir o portal.");
      if (!vigente()) return;
      aplicarPayloadSecao(secaoAtual, json);
    },
    [aplicarPayloadSecao]
  );

  useEffect(() => {
    const pedido = ++pedidoLista.current;
    const chave = chaveSessaoRef.current;
    const cacheHit = chave ? Boolean(lerSecaoCachePortal(chave, secao)) : false;
    const pronta = Boolean(secoesProntas.current[secao] || cacheHit);
    setCarregando(!pronta);
    void carregarLista(secao, () => pedido === pedidoLista.current)
      .then(() => {
        if (pedido === pedidoLista.current) {
          secoesProntas.current[secao] = true;
          listaPronta.current = true;
        }
      })
      .catch((falha: unknown) => {
        if (pedido === pedidoLista.current) {
          setErro(falha instanceof Error ? falha.message : "Não foi possível abrir o portal.");
        }
      })
      .finally(() => {
        if (pedido === pedidoLista.current) setCarregando(false);
      });
  }, [secao, carregarLista]);

  const fechar = useCallback(() => {
    const id = fichaId;
    setFichaId(null);
    setFicha(null);
    setAba("obras");
    setAbasCarregadas({});
    setCarregandoAba(false);
    requestAnimationFrame(() => {
      window.scrollTo({ top: scrollRef.current });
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
    return ouvirNascimentoAtualizado((detalhe) => {
      if (
        !clientePortalRef.current ||
        detalhe.clienteId !== clientePortalRef.current
      ) {
        return;
      }
      if (chaveSessao) invalidarFichaCachePortal(chaveSessao, detalhe.cpf);
      setFicha((atual) => {
        if (!atual || atual.colaborador.id !== detalhe.cpf) return atual;
        return {
          ...atual,
          colaborador: {
            ...atual.colaborador,
            dataNascimento: detalhe.dataNascimento,
          },
        };
      });
    });
  }, [chaveSessao]);

  useEffect(() => {
    if (!fichaId) return;
    function aoTeclar(event: KeyboardEvent) {
      if (event.key !== "Escape" || previaDocumentoRhAberta() || confirmacaoDocumentoRhAberta()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      fechar();
    }
    window.addEventListener("keydown", aoTeclar, true);
    return () => window.removeEventListener("keydown", aoTeclar, true);
  }, [fichaId, fechar]);

  function identidadeDaLista(id: string): Ficha["colaborador"] | null {
    const pessoa = colaboradores?.find((item) => item.id === id);
    if (pessoa) {
      return {
        id: pessoa.id,
        nome: pessoa.nome,
        cargo: pessoa.cargo,
        cpf: pessoa.cpf || null,
        cpfDigits: pessoa.cpf || null,
        dataNascimento: null,
      };
    }
    return null;
  }

  async function carregarAbaFicha(
    id: string,
    abaAlvo: Aba,
    pedido: number,
    geracao = geracaoDocumentosRh.current
  ): Promise<string | null> {
    if (chaveSessao) {
      const cache = lerFichaCachePortal(chaveSessao, id);
      if (deveUsarCacheAbaFicha({ cache, aba: abaAlvo })) {
        const pedaco = extrairPedacoFicha(cache!, abaAlvo);
        setFicha((atual) =>
          mesclarPedacoFicha(
            (atual ?? { colaborador: { id, nome: "", cargo: "" } }) as Record<string, unknown>,
            pedaco
          ) as Ficha
        );
        setAbasCarregadas((atual) => ({ ...atual, [abaAlvo]: true }));
        setErrosAba((atual) => {
          if (!atual[abaAlvo]) return atual;
          const proximo = { ...atual };
          delete proximo[abaAlvo];
          return proximo;
        });
        return null;
      }
    }
    setCarregandoAba(true);
    try {
      const resposta = await fetch(
        `/api/portal-agrovias/ficha?colaboradorId=${encodeURIComponent(id)}&aba=${encodeURIComponent(abaAlvo)}`,
        { cache: "no-store" }
      );
      const json = await lerJson<{ ficha?: Ficha; error?: string }>(resposta, "Não foi possível abrir a ficha.");
      if (
        !deveAplicarRespostaAbaFicha({
          pedidoAtual: pedidoFicha.current,
          pedidoResposta: pedido,
          geracaoAtual: geracaoDocumentosRh.current,
          geracaoResposta: geracao,
        })
      ) {
        return null;
      }
      if (!resposta.ok || !json.ficha || json.ficha.colaborador.id !== id) {
        const mensagem = json.error || "Não foi possível abrir a ficha.";
        setErrosAba((atual) => ({ ...atual, [abaAlvo]: mensagem }));
        return mensagem;
      }
      const pedaco = extrairPedacoFicha(json.ficha as unknown as Record<string, unknown>, abaAlvo);
      setFicha((atual) => {
        const mesclado = mesclarPedacoFicha(
          (atual ?? { colaborador: json.ficha!.colaborador }) as Record<string, unknown>,
          pedaco
        ) as Ficha;
        if (
          chaveSessao &&
          deveAplicarRespostaAbaFicha({
            pedidoAtual: pedidoFicha.current,
            pedidoResposta: pedido,
            geracaoAtual: geracaoDocumentosRh.current,
            geracaoResposta: geracao,
          })
        ) {
          mesclarFichaCachePortal(chaveSessao, id, { ...pedaco, [`_aba_${abaAlvo}`]: true });
        }
        return mesclado;
      });
      setAbasCarregadas((atual) => ({ ...atual, [abaAlvo]: true }));
      setErrosAba((atual) => {
        if (!atual[abaAlvo]) return atual;
        const proximo = { ...atual };
        delete proximo[abaAlvo];
        return proximo;
      });
      return null;
    } catch (falha: unknown) {
      if (
        !deveAplicarRespostaAbaFicha({
          pedidoAtual: pedidoFicha.current,
          pedidoResposta: pedido,
          geracaoAtual: geracaoDocumentosRh.current,
          geracaoResposta: geracao,
        })
      ) {
        return null;
      }
      const mensagem = falha instanceof Error ? falha.message : "Não foi possível abrir a ficha.";
      setErrosAba((atual) => ({ ...atual, [abaAlvo]: mensagem }));
      return mensagem;
    } finally {
      if (pedido === pedidoFicha.current) setCarregandoAba(false);
    }
  }

  async function abrir(id: string, opcoes?: { manterAba?: boolean; aba?: Aba }): Promise<string | null> {
    const pedido = ++pedidoFicha.current;
    scrollRef.current = window.scrollY;
    const abaAlvo = opcoes?.aba ?? (opcoes?.manterAba ? aba : "obras");
    if (!opcoes?.manterAba) {
      const semente = identidadeDaLista(id);
      setFichaId(id);
      setAba(abaAlvo);
      setAbasCarregadas({});
      setErrosAba({});
      setFicha(
        semente
          ? { colaborador: semente }
          : { colaborador: { id, nome: "Carregando…", cargo: "" } }
      );
    }
    setErro("");
    const mensagem = await carregarAbaFicha(id, abaAlvo, pedido);
    if (mensagem && !opcoes?.manterAba) {
      setErro(mensagem);
      setFichaId(null);
      setFicha(null);
    }
    return mensagem;
  }

  async function trocarAbaFicha(proxima: Aba) {
    setAba(proxima);
    if (!fichaId || (abasCarregadas[proxima] && !errosAba[proxima])) return;
    const pedido = ++pedidoFicha.current;
    await carregarAbaFicha(fichaId, proxima, pedido);
  }

  async function tentarNovamenteAba() {
    if (!fichaId) return;
    const pedido = ++pedidoFicha.current;
    setAbasCarregadas((atual) => {
      const proximo = { ...atual };
      delete proximo[aba];
      return proximo;
    });
    await carregarAbaFicha(fichaId, aba, pedido);
  }

  function invalidarCachesDocumentosRh(colaboradorId: string) {
    geracaoDocumentosRh.current += 1;
    if (chaveSessao) {
      invalidarFichaCachePortal(chaveSessao, colaboradorId);
      invalidarSecoesCachePortal(chaveSessao, ["visao"]);
    }
    secoesProntas.current.visao = false;
  }

  async function recarregarAbasDocumentosRh(
    colaboradorId: string,
    categoria?: string | null
  ): Promise<string | null> {
    const geracao = geracaoDocumentosRh.current;
    const pedido = ++pedidoFicha.current;
    setAbasCarregadas((atual) => {
      const proximo = { ...atual };
      delete proximo.rh;
      delete proximo.asos;
      return proximo;
    });
    setErrosAba((atual) => {
      const proximo = { ...atual };
      delete proximo.rh;
      delete proximo.asos;
      return proximo;
    });
    const abas = abasParaAtualizarAposDocumentoRh({
      categoria,
      abaAtual: aba,
      fichaAbertaParaColaborador: fichaId === colaboradorId,
    });
    let erro: string | null = null;
    for (const abaAlvo of abas) {
      const mensagem = await carregarAbaFicha(colaboradorId, abaAlvo, pedido, geracao);
      if (mensagem) erro = mensagem;
    }
    return erro;
  }

  async function sincronizarAposDocumentoRh(params: {
    colaboradorId: string;
    categoria?: string | null;
    origem: "ficha" | "modal";
  }): Promise<string | null> {
    invalidarCachesDocumentosRh(params.colaboradorId);
    void carregarLista("visao", () => true, true).catch(() => undefined);
    if (params.origem === "ficha") {
      setModalDocsRefresh((atual) => atual + 1);
    }
    if (fichaId === params.colaboradorId) {
      return recarregarAbasDocumentosRh(params.colaboradorId, params.categoria);
    }
    return null;
  }

  async function atualizarDocumentosRh(categoria?: string | null): Promise<string | null> {
    if (!fichaId) return "Abra a ficha novamente.";
    return sincronizarAposDocumentoRh({
      colaboradorId: fichaId,
      categoria,
      origem: "ficha",
    });
  }

  async function removerRh(id: string): Promise<string | null> {
    if (!fichaId) return "Abra a ficha novamente.";
    try {
      const resposta = await fetch(`/api/portal-agrovias/documento?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      const json = await lerJson<{ error?: string }>(resposta, "Não foi possível remover o arquivo.");
      if (!resposta.ok) return json.error || "Não foi possível remover o arquivo.";
      const atualizacao = await atualizarDocumentosRh();
      return atualizacao ? "O arquivo foi removido, mas a lista não atualizou." : null;
    } catch (falha: unknown) {
      return falha instanceof Error ? falha.message : "Não foi possível remover o arquivo.";
    }
  }

  async function enviarRh(envio: EnvioDocumentoRh): Promise<string | null> {
    if (!fichaId) return "Abra a ficha novamente.";
    const dados = new FormData();
    dados.set("colaboradorId", fichaId);
    dados.set("arquivo", envio.arquivo);
    if (envio.categoria) dados.set("categoria", envio.categoria);
    if (envio.identificacao) dados.set("identificacao", envio.identificacao);
    if (envio.substituirId) dados.set("substituirId", envio.substituirId);
    if (envio.documentoId) dados.set("documentoId", envio.documentoId);
    if (envio.semAgendamento) dados.set("semAgendamento", "1");
    else if (envio.agendamentoId) dados.set("agendamentoId", envio.agendamentoId);
    try {
      const resposta = await fetch("/api/portal-agrovias/documento", { method: "POST", body: dados });
      const json = await lerJson<{ error?: string }>(resposta, "Não foi possível enviar o documento.");
      if (!resposta.ok) return json.error || "Não foi possível enviar o documento.";
      const atualizacao = await atualizarDocumentosRh(envio.categoria);
      return atualizacao ? "O arquivo foi enviado, mas a lista não atualizou." : null;
    } catch (falha: unknown) {
      return falha instanceof Error ? falha.message : "Não foi possível enviar o documento.";
    }
  }

  async function abrirArquivo(id: string, baixar = false): Promise<ResultadoUrlRh> {
    try {
      const resposta = await fetch(
        `/api/portal-agrovias/arquivo?id=${encodeURIComponent(id)}&baixar=${baixar ? "1" : "0"}`
      );
      const json = await lerJson<{ url?: string; error?: string }>(
        resposta,
        "Não foi possível abrir o arquivo."
      );
      return resultadoUrlRh({ ok: resposta.ok, url: json.url, erro: json.error });
    } catch (falha: unknown) {
      return resultadoUrlRh({
        ok: false,
        erro: falha instanceof Error ? falha.message : "Não foi possível abrir o arquivo.",
      });
    }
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

  const fichaVisivel = ficha?.colaborador.id === fichaId ? ficha : null;

  const periodicosVisiveis = filtrarPeriodicosPortal({
    linhas: periodicos,
    busca: buscaPeriodico,
    mes: mesPeriodico,
    situacao: situacaoPeriodico,
  });

  const conteudo = (
    <>
      <CabecalhoPortalAgrovias />
      <div className="px-4 pb-8 pt-4 sidebar:px-6">
        {erro && secao !== "agendamentos" ? <p className="mb-3 text-sm text-rose-700">{erro}</p> : null}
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
        {secao === "agendamentos" ? (
          <>
            <PortalAgendamentosLista
              carregando={carregando}
              erro={erro}
              linhas={agendamentosLista}
              hoje={hojeAgendamentos || visao?.hoje || ""}
              onTentarNovamente={() => {
                if (chaveSessao) invalidarSecoesCachePortal(chaveSessao, ["agendamentos"]);
                secoesProntas.current.agendamentos = false;
                void carregarLista("agendamentos", () => true, true).catch(() => undefined);
              }}
              onAbrirColaborador={(id) => void abrir(id, { aba: "agendamentos" })}
            />
            <FichaPortalColaborador
              aberta={Boolean(fichaId)}
              modal
              ficha={fichaVisivel}
              tituloId={tituloId}
              fecharRef={fecharRef}
              fechar={fechar}
              aba={aba}
              setAba={(proxima) => void trocarAbaFicha(proxima)}
              carregandoAba={carregandoAba}
              abaPronta={Boolean(abasCarregadas[aba])}
              erroAba={errosAba[aba] ?? null}
              onTentarNovamente={() => void tentarNovamenteAba()}
              onAbrirArquivo={abrirArquivo}
              onEnviar={enviarRh}
              onRemover={removerRh}
              onBaixarAso={(id) => void baixarPublicacao(`/api/portal-agrovias/aso?id=${encodeURIComponent(id)}`)}
              className=""
            />
          </>
        ) : null}
        {secao === "plataformas" || secao === "obras" ? (
          <PortalListasAgrovias
            secao={secao}
            carregando={carregando}
            plataformas={plataformas}
            obras={obras}
            fichaAberta={Boolean(fichaId)}
            onAbrirColaborador={(id) => void abrir(id)}
            onBaixar={(caminho) => void baixarPublicacao(caminho)}
            onTentarNovamente={() => {
              setCarregando(true);
              void carregarLista(secao, () => true, true)
                .catch((falha: unknown) => {
                  setErro(
                    falha instanceof Error ? falha.message : "Não foi possível abrir o portal."
                  );
                })
                .finally(() => setCarregando(false));
            }}
          />
        ) : null}
        {secao === "plataformas" || secao === "obras" ? (
          <FichaPortalColaborador
            aberta={Boolean(fichaId)}
            modal
            ficha={fichaVisivel}
            tituloId={tituloId}
            fecharRef={fecharRef}
            fechar={fechar}
            aba={aba}
            setAba={(proxima) => void trocarAbaFicha(proxima)}
            carregandoAba={carregandoAba}
            abaPronta={Boolean(abasCarregadas[aba])}
            erroAba={errosAba[aba] ?? null}
            onTentarNovamente={() => void tentarNovamenteAba()}
            onAbrirArquivo={abrirArquivo}
            onEnviar={enviarRh}
            onRemover={removerRh}
            onBaixarAso={(id) => void baixarPublicacao(`/api/portal-agrovias/aso?id=${encodeURIComponent(id)}`)}
            className=""
          />
        ) : null}
        {secao === "visao" ? (
          <>
            <PortalVisaoGeral
              visao={visao}
              carregando={carregando}
              fichaAberta={Boolean(fichaId)}
              recargaPendencias={modalDocsRefresh}
              onAbrirColaborador={(id, abaDestino) => void abrir(id, { aba: abaDestino })}
              onAtualizarVisao={() => {
                if (chaveSessao) invalidarSecoesCachePortal(chaveSessao, ["visao"]);
                secoesProntas.current.visao = false;
                void carregarLista("visao", () => true, true).catch(() => undefined);
              }}
              onDocumentoRhAlterado={(colaboradorId, categoria) => {
                void sincronizarAposDocumentoRh({
                  colaboradorId,
                  categoria,
                  origem: "modal",
                });
              }}
            />
            <FichaPortalColaborador
              aberta={Boolean(fichaId)}
              modal
              ficha={fichaVisivel}
              tituloId={tituloId}
              fecharRef={fecharRef}
              fechar={fechar}
              aba={aba}
              setAba={(proxima) => void trocarAbaFicha(proxima)}
              carregandoAba={carregandoAba}
              abaPronta={Boolean(abasCarregadas[aba])}
              erroAba={errosAba[aba] ?? null}
              onTentarNovamente={() => void tentarNovamenteAba()}
              onAbrirArquivo={abrirArquivo}
              onEnviar={enviarRh}
              onRemover={removerRh}
              onBaixarAso={(id) => void baixarPublicacao(`/api/portal-agrovias/aso?id=${encodeURIComponent(id)}`)}
              className=""
            />
          </>
        ) : null}
        {secao === "colaboradores" ? (
          <>
            <PortalListaColaboradores
              carregando={carregando}
              colaboradores={colaboradores}
              opcoes={opcoesColaboradores}
              fichaId={fichaId}
              listaRef={listaRef}
              onAbrir={(id) => void abrir(id)}
            />
            <FichaPortalColaborador
              aberta={Boolean(fichaId)}
              modal
              ficha={fichaVisivel}
              tituloId={tituloId}
              fecharRef={fecharRef}
              fechar={fechar}
              aba={aba}
              setAba={(proxima) => void trocarAbaFicha(proxima)}
              carregandoAba={carregandoAba}
              abaPronta={Boolean(abasCarregadas[aba])}
              erroAba={errosAba[aba] ?? null}
              onTentarNovamente={() => void tentarNovamenteAba()}
              onAbrirArquivo={abrirArquivo}
              onEnviar={enviarRh}
              onRemover={removerRh}
              onBaixarAso={(id) => void baixarPublicacao(`/api/portal-agrovias/aso?id=${encodeURIComponent(id)}`)}
              className=""
            />
          </>
        ) : null}
      </div>
    </>
  );

  return (
    <AppShell semTitulo title={TITULOS[secao]} subtitle="Consulta e envio de documentos da AGROVIAS.">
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

function PainelExames({ ficha, pronta }: { ficha: Ficha; pronta: boolean }) {
  if (!pronta) return <SkeletonPainel />;
  if (ficha.atendimentos) {
    return <PortalAgendamentosFicha proximos={ficha.atendimentos.proximos} historico={ficha.atendimentos.historico} />;
  }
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
      <ListaExames titulo="Próximos agendamentos" linhas={ficha.proximos ?? []} vazio="Nenhum agendamento futuro." />
      <ListaExames titulo="Histórico" linhas={ficha.realizados ?? []} vazio="Nenhum atendimento no histórico." />
    </div>
  );
}

function PainelAsos({
  ficha,
  pronta,
  onBaixar,
  onAbrirArquivo,
}: {
  ficha: Ficha;
  pronta: boolean;
  onBaixar: (id: string) => void;
  onAbrirArquivo: (id: string, baixar: boolean) => Promise<ResultadoUrlRh>;
}) {
  if (!pronta) return <SkeletonPainel />;
  const publicados = (ficha.asos ?? []).map((aso) => ({
    ...aso,
    data: aso.data ? labelDataPortal(aso.data) : "Data não informada",
  }));
  return (
    <section className="rounded-2xl border border-[#E6EAF2] bg-white p-4">
      <PainelAsosAssinados
        modo="portal"
        linhas={ficha.asosAssinados ?? []}
        publicados={publicados}
        onAbrir={onAbrirArquivo}
        onBaixarPublicado={onBaixar}
      />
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

function SkeletonPainel() {
  return (
    <div className="space-y-3" aria-busy="true" aria-live="polite">
      <div className="h-4 w-40 animate-pulse rounded bg-[#E6EAF2]" />
      <div className="h-24 animate-pulse rounded-2xl bg-[#EEF2F8]" />
      <div className="h-24 animate-pulse rounded-2xl bg-[#EEF2F8]" />
    </div>
  );
}

function FichaPortalColaborador({
  aberta,
  modal = false,
  ficha,
  tituloId,
  fecharRef,
  fechar,
  aba,
  setAba,
  carregandoAba = false,
  abaPronta = false,
  erroAba = null,
  onTentarNovamente,
  onAbrirArquivo,
  onEnviar,
  onRemover,
  onBaixarAso,
  className,
}: {
  aberta: boolean;
  modal?: boolean;
  ficha: Ficha | null;
  tituloId: string;
  fecharRef: Ref<HTMLButtonElement>;
  fechar: () => void;
  aba: Aba;
  setAba: (aba: Aba) => void;
  carregandoAba?: boolean;
  abaPronta?: boolean;
  erroAba?: string | null;
  onTentarNovamente?: () => void;
  onAbrirArquivo: (id: string, baixar: boolean) => Promise<ResultadoUrlRh>;
  onEnviar: (envio: EnvioDocumentoRh) => Promise<string | null>;
  onRemover: (id: string) => Promise<string | null>;
  onBaixarAso: (id: string) => void;
  className: string;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  const [versaoMenu, setVersaoMenu] = useState(0);
  const caixa = useMemo(() => {
    if (!modal || !aberta || typeof window === "undefined") return null;
    return caixaFichaNoConteudo({
      larguraJanela: window.innerWidth,
      larguraMenu: larguraMenuLateral(),
    });
  }, [modal, aberta, versaoMenu]);

  useEffect(() => {
    if (!modal || !aberta) return;
    const atualizar = () => setVersaoMenu((valor) => valor + 1);
    const menu = document.querySelector<HTMLElement>("[data-menu-lateral]");
    const observer = new ResizeObserver(atualizar);
    if (menu) observer.observe(menu);
    window.addEventListener("resize", atualizar);
    const media = window.matchMedia("(min-width: 850px)");
    media.addEventListener("change", atualizar);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", atualizar);
      media.removeEventListener("change", atualizar);
    };
  }, [modal, aberta]);

  useEffect(() => {
    if (!modal || !aberta) return;
    const anterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const raiz = dialogRef.current;
    function conter(event: KeyboardEvent) {
      if (event.key !== "Tab" || !raiz) return;
      const itens = Array.from(raiz.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, [tabindex]:not([tabindex='-1'])")).filter(
        (item) => !item.hasAttribute("disabled")
      );
      if (itens.length === 0) return;
      const primeiro = itens[0];
      const ultimo = itens[itens.length - 1];
      if (event.shiftKey && document.activeElement === primeiro) {
        event.preventDefault();
        ultimo.focus();
      } else if (!event.shiftKey && document.activeElement === ultimo) {
        event.preventDefault();
        primeiro.focus();
      }
    }
    raiz?.addEventListener("keydown", conter);
    return () => {
      document.body.style.overflow = anterior;
      raiz?.removeEventListener("keydown", conter);
    };
  }, [modal, aberta, ficha, aba]);

  if (!aberta) return null;
  const painel = (
    <section
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={tituloId}
      className={
        modal
          ? "relative z-10 flex h-[90dvh] min-h-0 min-w-0 max-w-[1400px] flex-col overflow-hidden rounded-2xl bg-[#F4F7FB] shadow-xl"
          : className
      }
      style={modal && caixa ? { width: caixa.largura, height: "90dvh", marginLeft: caixa.esquerda } : undefined}
    >
      <header className="flex shrink-0 items-center gap-3 px-4 py-4 sm:px-5">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white text-[#101D4A] shadow-sm">
          <IconePessoaFicha className="h-6 w-6" />
        </span>
        <h2 id={tituloId} className="min-w-0 flex-1 text-lg font-semibold text-[#101D4A]">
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
      </header>
      {!ficha ? (
        <div className="min-h-0 flex-1 overflow-y-auto break-words px-4 pb-6 sm:px-5">
          <SkeletonPainel />
        </div>
      ) : (
        <>
          <div className="shrink-0 space-y-4 px-4 sm:px-5">
            <FichaIdentificacaoCard colaborador={ficha.colaborador} />
            <div role="tablist" aria-label="Seções da ficha" className="flex gap-2 overflow-x-auto pb-1">
              {ABAS.map((item) => {
                const ativa = aba === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    id={`portal-ficha-aba-${item.id}`}
                    aria-selected={ativa}
                    aria-controls={`portal-ficha-painel-${item.id}`}
                    className={`shrink-0 rounded-xl border px-3 py-2 text-left text-sm ${
                      ativa
                        ? "border-[#101D4A] bg-[#101D4A] font-bold text-white"
                        : "border-[#DCE5F4] bg-white font-medium text-[#101D4A]"
                    }`}
                    onClick={() => setAba(item.id)}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden break-words px-4 pb-6 pt-4 sm:px-5">
            {carregandoAba ? <SkeletonPainel /> : null}
            {!carregandoAba && erroAba ? (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
                <p>{erroAba}</p>
                {onTentarNovamente ? (
                  <button
                    type="button"
                    className="mt-2 text-sm font-semibold text-[#4945FF] underline"
                    onClick={onTentarNovamente}
                  >
                    Tentar novamente
                  </button>
                ) : null}
              </div>
            ) : null}
            {!carregandoAba && !erroAba && aba === "obras" ? (
              <div role="tabpanel" id="portal-ficha-painel-obras" aria-labelledby="portal-ficha-aba-obras">
                {abaPronta ? <PainelObras ficha={ficha} /> : <SkeletonPainel />}
              </div>
            ) : null}
            {!carregandoAba && !erroAba && aba === "agendamentos" ? (
              <div role="tabpanel" id="portal-ficha-painel-agendamentos" aria-labelledby="portal-ficha-aba-agendamentos">
                <PainelExames ficha={ficha} pronta={abaPronta} />
              </div>
            ) : null}
            {!carregandoAba && !erroAba && aba === "asos" ? (
              <div role="tabpanel" id="portal-ficha-painel-asos" aria-labelledby="portal-ficha-aba-asos">
                <PainelAsos
                  ficha={ficha}
                  pronta={abaPronta}
                  onBaixar={onBaixarAso}
                  onAbrirArquivo={onAbrirArquivo}
                />
              </div>
            ) : null}
            {!carregandoAba && !erroAba && aba === "esocial" ? (
              <div role="tabpanel" id="portal-ficha-painel-esocial" aria-labelledby="portal-ficha-aba-esocial">
                {abaPronta ? <PainelEsocial ficha={ficha} /> : <SkeletonPainel />}
              </div>
            ) : null}
            {!carregandoAba && !erroAba && aba === "cursos" ? (
              <div role="tabpanel" id="portal-ficha-painel-cursos" aria-labelledby="portal-ficha-aba-cursos">
                {abaPronta ? (
                  <PainelCursos ficha={ficha} onAbrirArquivo={onAbrirArquivo} />
                ) : (
                  <SkeletonPainel />
                )}
              </div>
            ) : null}
            {!carregandoAba && !erroAba && aba === "rh" ? (
              <section
                role="tabpanel"
                id="portal-ficha-painel-rh"
                aria-labelledby="portal-ficha-aba-rh"
                className="rounded-2xl border border-[#DCE5F4] border-t-[3px] border-t-[#C89219] bg-white p-4 shadow-sm"
              >
                <h3 className="font-semibold text-[#101D4A]">Documentos de RH</h3>
                <div className="mt-3">
                  {abaPronta ? (
                    <ListaDocumentosRh
                      modo="portal"
                      documentos={ficha.documentos ?? []}
                      exigencias={ficha.exigenciasRh}
                      opcoesAsoAssinado={opcoesVinculoAsoAssinado({
                        agendamentos: ficha.agendamentosAso ?? [],
                        documentos: (ficha.documentos ?? []).map((doc) => ({
                          id: doc.id,
                          agendamentoId: doc.agendamentoId ?? null,
                          arquivoNome: doc.arquivoNome,
                          vigente: doc.vigente,
                          temArquivo: doc.temArquivo,
                          removidoEm: doc.removidoEm,
                          substituidoEm: doc.substituidoEm ?? null,
                        })),
                      })}
                      onEnviar={onEnviar}
                      onRemover={onRemover}
                      onAbrir={onAbrirArquivo}
                    />
                  ) : (
                    <SkeletonPainel />
                  )}
                </div>
              </section>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
  if (!modal) return painel;
  if (!caixa) return null;
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center">
      <button type="button" className="absolute inset-0 bg-black/45" aria-label="Fechar ficha" onClick={fechar} />
      {painel}
    </div>,
    document.body
  );
}

function larguraMenuLateral(): number {
  const menu = document.querySelector<HTMLElement>("[data-menu-lateral]");
  if (!menu) return 0;
  const estilo = getComputedStyle(menu);
  if (estilo.display === "none" || estilo.visibility === "hidden") return 0;
  return menu.getBoundingClientRect().width;
}

function periodosPortalVisao(obras: NonNullable<Ficha["obras"]>): PeriodoFichaVisao[] {
  return obras.map((obra) => ({
    id: obra.id,
    obraNome: obra.nome,
    plataformaNome: obra.plataforma || "Sem plataforma",
    inicioAtividades: obra.inicio,
    fimAtividades: obra.fim,
    situacaoLabel: obra.situacao,
    liberado: obra.atual ? obra.liberado : null,
  }));
}

function PainelObras({ ficha }: { ficha: Ficha }) {
  const obras = ficha.obras ?? [];
  const atuais = periodosPortalVisao(obras.filter((obra) => obra.atual));
  const historico = periodosPortalVisao(obras.filter((obra) => !obra.atual));
  return (
    <FichaSecaoObrasVinculadas
      filhos={
        <>
          <FichaListaPeriodosObras titulo="Obras atuais" periodos={atuais} vazio="Sem obra atual" />
          <FichaListaPeriodosObras
            titulo="Histórico de obras"
            periodos={historico}
            vazio="Nenhuma obra anterior"
          />
        </>
      }
    />
  );
}

function PainelCursos({
  ficha,
  onAbrirArquivo,
}: {
  ficha: Ficha;
  onAbrirArquivo?: (id: string, baixar: boolean) => Promise<unknown>;
}) {
  const cursos = ficha.cursos ?? [];
  return (
    <section className="rounded-2xl border border-[#E6EAF2] bg-white p-4">
      <ul className="space-y-3">
        {cursos.map((curso) => (
          <li key={curso.id} className="text-sm">
            <p className="font-semibold text-[#101D4A]">{curso.nome}</p>
            <p className="text-xs text-slate-500">
              {formatDateIsoToBR(curso.realizadoEm)}
              {curso.emitidoEm ? ` · emitido ${formatDateIsoToBR(curso.emitidoEm)}` : ""}
              {curso.validade
                ? ` · ${curso.origem === "treinamento" ? "vence" : "válido até"} ${formatDateIsoToBR(curso.validade)}`
                : ""}
              {curso.proximoTreinamentoEm
                ? ` · próximo treinamento ${formatDateIsoToBR(curso.proximoTreinamentoEm)}`
                : ""}
              {curso.situacaoLabel ? ` · ${curso.situacaoLabel}` : ""}
              {curso.cargaHorariaLabel ? ` · ${curso.cargaHorariaLabel}` : ""}
            </p>
            {curso.origem === "treinamento" && curso.temArquivo && onAbrirArquivo ? (
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="rounded-xl border border-[#DCE5F4] bg-white px-3 py-1.5 text-xs font-medium text-[#101D4A]"
                  onClick={() => {
                    void onAbrirArquivo(`treinamento:${curso.id}`, false).then((resultado) => {
                      const url =
                        resultado && typeof resultado === "object" && "url" in resultado
                          ? String((resultado as { url?: string | null }).url ?? "")
                          : "";
                      if (url) window.open(url, "_blank", "noopener,noreferrer");
                    });
                  }}
                >
                  Visualizar
                </button>
                <button
                  type="button"
                  className="rounded-xl border border-[#DCE5F4] bg-white px-3 py-1.5 text-xs font-medium text-[#101D4A]"
                  onClick={() => {
                    void onAbrirArquivo(`treinamento:${curso.id}`, true).then((resultado) => {
                      const url =
                        resultado && typeof resultado === "object" && "url" in resultado
                          ? String((resultado as { url?: string | null }).url ?? "")
                          : "";
                      if (url) window.open(url, "_blank", "noopener,noreferrer");
                    });
                  }}
                >
                  Baixar
                </button>
              </div>
            ) : null}
          </li>
        ))}
        {cursos.length === 0 ? <li className="text-sm text-slate-500">Nenhuma NR registrada.</li> : null}
      </ul>
    </section>
  );
}

function ListaExames({
  titulo,
  linhas,
  vazio,
}: {
  titulo: string;
  linhas: NonNullable<Ficha["proximos"]> | undefined;
  vazio: string;
}) {
  const itens = linhas ?? [];
  return (
    <section className="rounded-2xl border border-[#E6EAF2] bg-white p-4">
      <h3 className="font-semibold text-[#101D4A]">{titulo}</h3>
      <ul className="mt-2 space-y-2">
        {itens.map((linha) => (
          <li key={linha.id} className="text-sm text-[#101D4A]">
            <span className="font-medium">{linha.dataLabel}</span>
            <span className="text-slate-500"> · {linha.horarioLabel} · {linha.localLabel} · {linha.tipoExame} · {linha.situacao}</span>
          </li>
        ))}
        {itens.length === 0 ? <li className="text-sm text-slate-500">{vazio}</li> : null}
      </ul>
    </section>
  );
}
