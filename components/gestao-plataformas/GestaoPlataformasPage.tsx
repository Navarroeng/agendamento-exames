"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AdicionarColaboradorDialog,
  EditarColaboradorDialog,
} from "@/components/clientes/ClienteColaboradoresSection";
import { GestaoCursosAba } from "@/components/gestao-plataformas/GestaoCursosAba";
import { GestaoFichaPainel } from "@/components/gestao-plataformas/GestaoFichaPainel";
import { ModalDocsClienteRecebidos } from "@/components/gestao-plataformas/ModalDocsClienteRecebidos";
import { AppShell } from "@/components/layout/AppShell";
import { CabecalhoPortalAgrovias } from "@/components/portal-agrovias/CabecalhoPortalAgrovias";
import { GestaoEntregaControles } from "@/components/gestao-plataformas/GestaoEntregaControles";
import { Modal } from "@/components/ui/Modal";
import {
  IconBriefcase,
  IconBuilding,
  IconChecklist,
  IconDownload,
  IconEye,
  IconFileText,
  IconSearch,
  IconUsers,
} from "@/components/ui/icons/OutlineIcons";
import { montarResumoVisaoGestao } from "@/lib/gestao-plataformas-visao";

import {
  aplicarNascimentoNasLinhas,
  ouvirNascimentoAtualizado,
} from "@/lib/agendamento-nascimento";
import { formatDateIsoToBR } from "@/lib/agendamento-datetime";
import {
  ABRANGENCIA_REQUISITO_LABEL,
  FILTRO_GESTAO_VAZIO,
  LIMITE_PLATAFORMAS_ATIVAS,
  SITUACAO_REQUISITO_LABEL,
  SITUACOES_REQUISITO,
  TIPO_REQUISITO_LABEL,
  TIPOS_REQUISITO,
  alocacaoAberta,
  colaboradoresSemObra,
  obrasAnterioresDoColaborador,
  obrasDisponiveisParaColaborador,
  contagemEquipeObra,
  contarFiltrosAtivosGestao,
  estadoListaColaboradores,
  FILTRO_SEM_PLATAFORMA,
  filtrarObras,
  filtrarRequisitos,
  obraCabeNoFiltroPlataforma,
  obrasDaPlataforma,
  liberacoesVigentes,
  obrasMobilizacaoProxima,
  pendenciasAbertasDaObra,
  plataformaDaObra,
  requisitosRecusados,
  requisitosVencendo,
  requisitoVencido,
  type AcaoGestaoPlataformas,
  type AbrangenciaRequisito,
  type AlocacaoRegistro,
  type CertificadoRegistro,
  type ColaboradorGestao,
  type CursoCatalogo,
  type AcessoExternoRegistro,
  type DocumentoRhEvento,
  type DocumentoRhRegistro,
  type FiltroGestaoPlataformas,
  type LiberacaoRegistro,
  type ObraRegistro,
  type PlataformaRegistro,
  type RequisitoRegistro,
  type SituacaoRequisito,
  type TipoRequisito,
} from "@/lib/gestao-plataformas";
import type { ExigenciaRhRegistro } from "@/lib/colaborador-exigencias-rh";
import type { ClienteColaboradorLinha } from "@/lib/portal-colaboradores";

type Aba = "visao" | "plataformas" | "colaboradores" | "cursos" | "documentos";
type CardAtivo = "mobilizacao" | "recusados" | "vencimentos" | "liberados" | null;
type VistaPlataformas = "entrada" | "plataformas" | "obras";

type EventoRequisito = {
  id: string;
  requisitoId: string;
  situacao: SituacaoRequisito;
  motivoRecusa: string | null;
  postadoEm: string | null;
  responsavel: string | null;
  observacao: string | null;
  registradoEm: string;
};

type AgendamentoVinculavel = {
  id: string;
  colaborador: string;
  data: string;
  aso: string;
};

type Painel = {
  escopo: {
    clienteId: string;
    clienteNome: string;
    orcamentoNumero: string;
  };
  hoje: string;
  responsavelSessao: string;
  plataformas: PlataformaRegistro[];
  obras: ObraRegistro[];
  alocacoes: AlocacaoRegistro[];
  requisitos: RequisitoRegistro[];
  eventos: EventoRequisito[];
  liberacoes: LiberacaoRegistro[];
  colaboradores: ClienteColaboradorLinha[];
  cursos: CursoCatalogo[];
  certificados: CertificadoRegistro[];
  treinamentos?: import("@/lib/gestao-plataforma-treinamentos").TreinamentoNrRegistro[];
  documentosRh: DocumentoRhRegistro[];
  documentosRhEventos: DocumentoRhEvento[];
  exigenciasRh?: ExigenciaRhRegistro[] | null;
  acessosExternos: AcessoExternoRegistro[];
  podeConcederAcesso: boolean;
  agendamentos: AgendamentoVinculavel[];
  limitePlataformas?: number | null;
  publicacoesCarregadas?: boolean;
  documentosSst?: {
    id: string;
    tipo: string;
    tipoLabel: string;
    arquivoNome: string;
    publicadoEm: string;
    vigente: boolean;
    publicadoPorNome?: string | null;
  }[];
  asosPublicados?: {
    id: string;
    agendamentoId: string;
    arquivoNome: string;
    publicadoEm: string;
    publicadoPorNome?: string | null;
  }[];
};

type Selecao = { tipo: "obra" | "colaborador"; id: string } | null;

type Formulario =
  | {
      tipo: "plataforma";
      id?: string;
      nome: string;
      linkAcesso: string;
    }
  | {
      tipo: "obra";
      id?: string;
      plataformaId: string;
      nome: string;
      inicioPrevisto: string;
    }
  | {
      tipo: "vincular";
      colaboradorId: string;
      obraIds: string[];
      inicioAtividades: string;
      fimAtividades: string;
    }
  | {
      tipo: "encerrar";
      id: string;
      inicioAtividades: string | null;
      fimAtividades: string;
    }
  | {
      tipo: "datas";
      id: string;
      inicioAtividades: string;
      fimAtividades: string;
    }
  | {
      tipo: "requisito";
      id?: string;
      obraId: string;
      abrangencia: AbrangenciaRequisito;
      cargo: string;
      colaboradorId: string;
      tipoItem: TipoRequisito;
      titulo: string;
      recorrente: boolean;
      competencia: string;
      responsavel: string;
      prazo: string;
      validade: string;
      postadoEm: string;
      situacao: SituacaoRequisito;
      motivoRecusa: string;
      agendamentoId: string;
      certificadoId: string;
    }
  | {
      tipo: "liberar";
      obraId: string;
      colaboradorId: string;
      liberadoEm: string;
      responsavel: string;
    };

const SEM_PLATAFORMAS: PlataformaRegistro[] = [];
const SEM_OBRAS: ObraRegistro[] = [];
const SEM_ALOCACOES: AlocacaoRegistro[] = [];
const SEM_REQUISITOS: RequisitoRegistro[] = [];
const SEM_LIBERACOES: LiberacaoRegistro[] = [];
const SEM_COLABORADORES: ClienteColaboradorLinha[] = [];
const SEM_EVENTOS: EventoRequisito[] = [];

const INPUT =
  "h-10 w-full rounded-xl border border-[#e8edf5] bg-white px-3 text-sm text-[#0b1f4d] outline-none focus:border-[#c9972b]";

const FUNDO_LINHA = "relative cursor-pointer hover:bg-[#f8f6f1]";

const ACESSO_LINHA =
  "absolute inset-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#c9972b]";

function rotuloQuantidade(total: number, singular: string, plural: string): string {
  return `${total === 1 ? singular : plural} cadastrada${total === 1 ? "" : "s"}`;
}

const ABAS: { id: Aba; label: string }[] = [
  { id: "visao", label: "Visão geral" },
  { id: "plataformas", label: "Plataformas e obras" },
  { id: "colaboradores", label: "Colaboradores" },
  { id: "cursos", label: "NR's - Certificados" },
  { id: "documentos", label: "Documentos e Publicações" },
];

function classeSituacao(situacao: SituacaoRequisito, vencido: boolean): string {
  if (vencido) return "bg-orange-50 text-orange-800 ring-orange-200";
  if (situacao === "aprovado") return "bg-emerald-50 text-emerald-800 ring-emerald-200";
  if (situacao === "recusado") return "bg-rose-50 text-rose-800 ring-rose-200";
  if (situacao === "enviado") return "bg-indigo-50 text-indigo-800 ring-indigo-200";
  if (situacao === "pronto_para_postar") return "bg-sky-50 text-sky-800 ring-sky-200";
  return "bg-amber-50 text-amber-800 ring-amber-200";
}

function Selo({
  children,
  className,
}: {
  children: string;
  className: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${className}`}
    >
      {children}
    </span>
  );
}

function nomePlataforma(
  plataformas: readonly PlataformaRegistro[],
  id: string | null
): string {
  if (!id) return "Sem plataforma";
  return plataformas.find((item) => item.id === id)?.nome ?? "Plataforma";
}

function nomeObra(obras: readonly ObraRegistro[], id: string): string {
  return obras.find((item) => item.id === id)?.nome ?? "Obra";
}

function nomeColaborador(
  colaboradores: readonly ColaboradorGestao[],
  id: string
): string {
  return colaboradores.find((item) => item.id === id)?.nome ?? "Colaborador";
}

export function GestaoPlataformasPage() {
  const [painel, setPainel] = useState<Painel | null>(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [aba, setAba] = useState<Aba>("visao");
  const [vista, setVista] = useState<VistaPlataformas>("entrada");
  const [filtro, setFiltro] = useState<FiltroGestaoPlataformas>(FILTRO_GESTAO_VAZIO);
  const [card, setCard] = useState<CardAtivo>(null);
  const [selecionado, setSelecionado] = useState<Selecao>(null);
  const [fichaSobrepostaId, setFichaSobrepostaId] = useState<string | null>(null);
  const [plataformaAbertaId, setPlataformaAbertaId] = useState<string | null>(null);
  const [formulario, setFormulario] = useState<Formulario | null>(null);
  const [formularioBase, setFormularioBase] = useState("");
  const rolagemVista = useRef<Record<VistaPlataformas, number>>({
    entrada: 0,
    plataformas: 0,
    obras: 0,
  });
  const rolagemCongelada = useRef<number | null>(null);
  const focoFormulario = useRef<HTMLElement | null>(null);
  const [incluirColaborador, setIncluirColaborador] = useState(false);
  const [editarColaborador, setEditarColaborador] = useState(false);
  const [acessoAberto, setAcessoAberto] = useState(false);
  const [erroAcesso, setErroAcesso] = useState("");
  const [carregandoPublicacoes, setCarregandoPublicacoes] = useState(false);
  const [erroPublicacoes, setErroPublicacoes] = useState("");

  function aplicarPainel(json: Painel) {
    setPainel((prev) => {
      if (json.publicacoesCarregadas) return json;
      return {
        ...json,
        documentosSst: prev?.documentosSst ?? json.documentosSst ?? [],
        asosPublicados: prev?.asosPublicados ?? json.asosPublicados ?? [],
        publicacoesCarregadas: prev?.publicacoesCarregadas ?? false,
      };
    });
  }

  const carregar = useCallback(async () => {
    const posicao = window.scrollY;
    setCarregando(true);
    setErro("");
    try {
      const resposta = await fetch("/api/gestao-plataformas", {
        cache: "no-store",
      });
      const json = (await resposta.json()) as Painel & { error?: string };
      if (!resposta.ok) {
        setErro(json.error || "Não foi possível carregar a página.");
        setPainel(null);
        return;
      }
      aplicarPainel(json);
    } catch {
      setErro("Não foi possível carregar a página.");
    } finally {
      setCarregando(false);
      requestAnimationFrame(() => window.scrollTo(0, posicao));
    }
  }, []);

  const painelRef = useRef(painel);
  painelRef.current = painel;

  useEffect(() => {
    void carregar();
  }, [carregar]);

  useEffect(() => {
    if (aba !== "documentos") return;
    if (painelRef.current?.publicacoesCarregadas) return;
    let cancelado = false;
    setCarregandoPublicacoes(true);
    setErroPublicacoes("");
    void (async () => {
      try {
        const resposta = await fetch("/api/gestao-plataformas/publicacoes", {
          cache: "no-store",
        });
        const json = (await resposta.json()) as {
          error?: string;
          documentosSst?: Painel["documentosSst"];
          asosPublicados?: Painel["asosPublicados"];
          publicacoesCarregadas?: boolean;
        };
        if (cancelado) return;
        if (!resposta.ok) {
          setErroPublicacoes(json.error || "Não foi possível carregar as publicações.");
          return;
        }
        setPainel((prev) =>
          prev
            ? {
                ...prev,
                documentosSst: json.documentosSst ?? [],
                asosPublicados: json.asosPublicados ?? [],
                publicacoesCarregadas: true,
              }
            : prev
        );
      } catch {
        if (!cancelado) {
          setErroPublicacoes("Não foi possível carregar as publicações.");
        }
      } finally {
        if (!cancelado) setCarregandoPublicacoes(false);
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [aba]);

  useEffect(() => {
    return ouvirNascimentoAtualizado((detalhe) => {
      const atual = painelRef.current;
      if (!atual || atual.escopo.clienteId !== detalhe.clienteId) return;
      const aplicado = aplicarNascimentoNasLinhas(atual.colaboradores, detalhe);
      if (!aplicado.atualizou) {
        void carregar();
        return;
      }
      setPainel({ ...atual, colaboradores: aplicado.linhas });
    });
  }, [carregar]);

  async function enviarComResultado(
    acao: AcaoGestaoPlataformas,
    destinoErro: "pagina" | "acesso" | "chamador" = "pagina"
  ): Promise<{ ok: boolean; error?: string }> {
    setSalvando(true);
    if (destinoErro === "acesso") setErroAcesso("");
    else if (destinoErro === "pagina") setErro("");
    try {
      const resposta = await fetch("/api/gestao-plataformas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(acao),
      });
      const json = (await resposta.json()) as Painel & { error?: string };
      if (!resposta.ok) {
        const mensagem = json.error || "Não foi possível concluir a operação.";
        if (destinoErro === "acesso") setErroAcesso(mensagem);
        else if (destinoErro === "pagina") setErro(mensagem);
        return { ok: false, error: mensagem };
      }
      if (json.escopo) aplicarPainel(json);
      if (formulario) concluirFormulario();
      else setFormulario(null);
      return { ok: true };
    } catch {
      const mensagem = "Não foi possível concluir a operação.";
      if (destinoErro === "acesso") setErroAcesso(mensagem);
      else if (destinoErro === "pagina") setErro(mensagem);
      return { ok: false, error: mensagem };
    } finally {
      setSalvando(false);
    }
  }

  async function enviar(
    acao: AcaoGestaoPlataformas,
    destinoErro: "pagina" | "acesso" = "pagina"
  ): Promise<boolean> {
    const resultado = await enviarComResultado(acao, destinoErro);
    return resultado.ok;
  }

  const hoje = painel?.hoje ?? "";
  const plataformas = painel?.plataformas ?? SEM_PLATAFORMAS;
  const obras = painel?.obras ?? SEM_OBRAS;
  const alocacoes = painel?.alocacoes ?? SEM_ALOCACOES;
  const requisitos = painel?.requisitos ?? SEM_REQUISITOS;
  const liberacoes = painel?.liberacoes ?? SEM_LIBERACOES;
  const colaboradores = painel?.colaboradores ?? SEM_COLABORADORES;
  const eventos = painel?.eventos ?? SEM_EVENTOS;

  const mobilizacoes = useMemo(
    () => (hoje ? obrasMobilizacaoProxima(obras, hoje) : []),
    [obras, hoje]
  );
  const recusados = useMemo(() => requisitosRecusados(requisitos), [requisitos]);
  const vencimentos = useMemo(
    () => (hoje ? requisitosVencendo(requisitos, hoje) : []),
    [requisitos, hoje]
  );
  const liberados = useMemo(
    () => liberacoesVigentes({ liberacoes, alocacoes }),
    [liberacoes, alocacoes]
  );
  const semObra = useMemo(
    () => colaboradoresSemObra({ colaboradores, alocacoes, hoje }),
    [colaboradores, alocacoes, hoje]
  );

  const plataformasLista = useMemo(() => {
    const busca = filtro.busca.trim().toLocaleLowerCase();
    return plataformas.filter((plataforma) => {
      if (
        filtro.plataformaId &&
        filtro.plataformaId !== FILTRO_SEM_PLATAFORMA &&
        plataforma.id !== filtro.plataformaId
      ) {
        return false;
      }
      if (!busca) return true;
      return `${plataforma.nome} ${plataforma.linkAcesso}`
        .toLocaleLowerCase()
        .includes(busca);
    });
  }, [plataformas, filtro.busca, filtro.plataformaId]);

  const obrasLista = useMemo(() => {
    if (!hoje) return [];
    return filtrarObras({
      obras,
      plataformas,
      filtro,
      hoje,
      somenteMobilizacao: card === "mobilizacao",
    });
  }, [obras, plataformas, filtro, hoje, card]);

  const requisitosLista = useMemo(() => {
    if (!hoje) return [];
    return filtrarRequisitos({
      requisitos,
      obras,
      filtro,
      hoje,
      somenteRecusados: card === "recusados",
      somenteVencendo: card === "vencimentos",
    });
  }, [requisitos, obras, filtro, hoje, card]);

  const colaboradoresLista = useMemo(() => {
    const busca = filtro.busca.trim().toLocaleLowerCase();
    return colaboradores.filter((colaborador) => {
      const abertas = alocacoes.filter(
        (alocacao) =>
          alocacao.colaboradorId === colaborador.id &&
          alocacaoAberta(alocacao, hoje || undefined)
      );
      if (filtro.situacao === "sem_obra" && abertas.length > 0) return false;
      if (filtro.situacao === "liberado") {
        const liberado = liberados.some(
          (item) => item.colaboradorId === colaborador.id
        );
        if (!liberado) return false;
      }
      if (filtro.plataformaId) {
        const obrasDaPlataforma = new Set(
          obras
            .filter((obra) =>
              obraCabeNoFiltroPlataforma(obra.plataformaId, filtro.plataformaId)
            )
            .map((obra) => obra.id)
        );
        if (!abertas.some((alocacao) => obrasDaPlataforma.has(alocacao.obraId))) {
          return false;
        }
      }
      if (
        filtro.obraId &&
        !abertas.some((alocacao) => alocacao.obraId === filtro.obraId)
      ) {
        return false;
      }
      if (filtro.colaboradorId && colaborador.id !== filtro.colaboradorId) {
        return false;
      }
      if (!busca) return true;
      return `${colaborador.nome} ${colaborador.cargo}`
        .toLocaleLowerCase()
        .includes(busca);
    });
  }, [colaboradores, alocacoes, filtro, obras, liberados, hoje]);

  const liberadosLista = useMemo(() => {
    return liberados.filter((liberacao) => {
      const obra = obras.find((item) => item.id === liberacao.obraId);
      if (
        !obraCabeNoFiltroPlataforma(obra?.plataformaId, filtro.plataformaId)
      ) {
        return false;
      }
      if (filtro.obraId && liberacao.obraId !== filtro.obraId) return false;
      if (
        filtro.colaboradorId &&
        liberacao.colaboradorId !== filtro.colaboradorId
      ) {
        return false;
      }
      const nome = nomeColaborador(colaboradores, liberacao.colaboradorId);
      const busca = filtro.busca.trim().toLocaleLowerCase();
      if (!busca) return true;
      return `${nome} ${obra?.nome ?? ""}`.toLocaleLowerCase().includes(busca);
    });
  }, [liberados, obras, filtro, colaboradores]);

  function abrirCard(proximo: Exclude<CardAtivo, null>) {
    setCard(proximo);
    setSelecionado(null);
    setFormulario(null);
    if (proximo === "mobilizacao") {
      setAba("plataformas");
      setVista("obras");
      setFiltro(FILTRO_GESTAO_VAZIO);
      return;
    }
    if (proximo === "recusados") {
      setAba("plataformas");
      setVista("entrada");
      setFiltro({ ...FILTRO_GESTAO_VAZIO, situacao: "recusado" });
      return;
    }
    if (proximo === "vencimentos") {
      setAba("plataformas");
      setVista("entrada");
      setFiltro({ ...FILTRO_GESTAO_VAZIO, vencimento: "30" });
      return;
    }
    setAba("colaboradores");
    setFiltro({ ...FILTRO_GESTAO_VAZIO, situacao: "liberado" });
  }

  function mudarVista(proxima: VistaPlataformas) {
    rolagemVista.current[vista] = window.scrollY;
    setVista(proxima);
    const y = rolagemVista.current[proxima] ?? 0;
    requestAnimationFrame(() => window.scrollTo(0, y));
  }

  function congelarRolagem() {
    if (rolagemCongelada.current === null) {
      rolagemCongelada.current = window.scrollY;
    }
  }

  function liberarRolagem() {
    const y = rolagemCongelada.current;
    rolagemCongelada.current = null;
    if (y === null) return;
    requestAnimationFrame(() => window.scrollTo(0, y));
  }

  function abrirFormulario(proximo: Formulario) {
    congelarRolagem();
    if (!formulario) {
      focoFormulario.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    setFormulario(proximo);
    setFormularioBase(JSON.stringify(proximo));
  }

  function formularioSujo(): boolean {
    return Boolean(formulario) && JSON.stringify(formulario) !== formularioBase;
  }

  function concluirFormulario() {
    const haviaContexto = Boolean(plataformaAbertaId || selecionado);
    setFormulario(null);
    const alvo = focoFormulario.current;
    focoFormulario.current = null;
    if (!haviaContexto) liberarRolagem();
    requestAnimationFrame(() => alvo?.focus());
  }

  function fecharFormulario() {
    if (salvando) return;
    if (formularioSujo() && !window.confirm("Há alterações não salvas. Descartar o formulário?")) {
      return;
    }
    concluirFormulario();
  }

  function abrirObra(id: string) {
    congelarRolagem();
    setFichaSobrepostaId(null);
    setSelecionado({ tipo: "obra", id });
  }

  function abrirFichaColaborador(id: string) {
    congelarRolagem();
    setFichaSobrepostaId(null);
    setSelecionado({ tipo: "colaborador", id });
  }

  function abrirFichaSobreObra(id: string) {
    setFichaSobrepostaId(id);
  }

  function fecharFichaSobreposta() {
    const id = fichaSobrepostaId;
    setFichaSobrepostaId(null);
    if (!id) return;
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>(`[data-ficha-colaborador="${CSS.escape(id)}"]`)
        ?.focus();
    });
  }

  function fecharSelecao() {
    const idFoco =
      fichaSobrepostaId ??
      (selecionado?.tipo === "colaborador" ? selecionado.id : null);
    const haviaModal = Boolean(plataformaAbertaId || formulario);
    setSelecionado(null);
    setFichaSobrepostaId(null);
    if (!haviaModal) liberarRolagem();
    if (!idFoco) return;
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>(`[data-ficha-colaborador="${CSS.escape(idFoco)}"]`)
        ?.focus();
    });
  }

  function mudarFiltro(parcial: Partial<FiltroGestaoPlataformas>) {
    if (Object.keys(parcial).some((chave) => chave !== "busca")) {
      setCard(null);
    }
    setFiltro((atual) => ({ ...atual, ...parcial }));
  }

  function editarPlataforma(plataforma: PlataformaRegistro) {
    abrirFormulario({
      tipo: "plataforma",
      id: plataforma.id,
      nome: plataforma.nome,
      linkAcesso: plataforma.linkAcesso,
    });
  }

  function arquivarPlataforma(plataforma: PlataformaRegistro) {
    if (
      !plataforma.arquivadaEm &&
      !window.confirm(`Arquivar ${plataforma.nome}? O histórico permanece.`)
    ) {
      return;
    }
    void enviar(
      plataforma.arquivadaEm
        ? { acao: "reativar_plataforma", id: plataforma.id }
        : { acao: "arquivar_plataforma", id: plataforma.id }
    );
  }

  const obraSelecionada =
    selecionado?.tipo === "obra"
      ? obras.find((obra) => obra.id === selecionado.id) ?? null
      : null;
  const colaboradorSelecionado =
    selecionado?.tipo === "colaborador"
      ? colaboradores.find((item) => item.id === selecionado.id) ?? null
      : null;
  const fichaSobreposta =
    fichaSobrepostaId
      ? colaboradores.find((item) => item.id === fichaSobrepostaId) ?? null
      : null;
  const fichaAtual = fichaSobreposta ?? colaboradorSelecionado;
  const plataformaAberta =
    plataformas.find((item) => item.id === plataformaAbertaId) ?? null;
  const obrasDaAberta = plataformaAberta
    ? obrasDaPlataforma(obras, plataformaAberta.id)
    : [];

  const resumoVisao = useMemo(() => {
    if (!painel) return null;
    return montarResumoVisaoGestao({
      hoje,
      plataformas,
      obras,
      alocacoes,
      colaboradores: colaboradores.map((pessoa) => ({
        id: pessoa.id,
        nome: pessoa.nome,
        situacao: pessoa.situacao,
        cpf: pessoa.cpfDigits,
        cargo: pessoa.cargo,
      })),
      documentosRh: painel.documentosRh ?? null,
      exigenciasRh: painel.exigenciasRh ?? null,
      limitePlataformas: painel.limitePlataformas ?? null,
    });
  }, [painel, hoje, plataformas, obras, alocacoes, colaboradores]);

  return (
    <AppShell
      title="Gestão de Plataformas"
      subtitle={
        painel
          ? `${painel.escopo.clienteNome} · ${painel.escopo.orcamentoNumero}`
          : "Mobilização, documentos de SST e liberações por obra."
      }
      faixa={<CabecalhoPortalAgrovias />}
      ocultarTitulo
    >
      <div className="space-y-3">
        {erro ? (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {erro}
          </p>
        ) : null}

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-[-0.4px] text-[#0b1f4d]">
              Gestão de Plataformas
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {painel
                ? `${painel.escopo.clienteNome} · ${painel.escopo.orcamentoNumero}`
                : "Carregando empresa e contrato…"}
            </p>
          </div>
          {painel?.podeConcederAcesso ? (
            <button
              type="button"
              className="shrink-0 rounded-full border border-[#c5cedd] bg-white px-4 py-2 text-sm font-semibold text-[#0b1f4d] hover:bg-[#f8fafc]"
              onClick={() => {
                setErroAcesso("");
                setAcessoAberto(true);
              }}
            >
              Gerenciar acesso externo
            </button>
          ) : null}
        </div>

        <div className="flex min-w-0 max-w-full gap-2 overflow-x-auto pb-1">
          {ABAS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-medium ${
                aba === item.id
                  ? "bg-[#0b1f4d] text-white"
                  : "bg-white text-[#0b1f4d] ring-1 ring-[#e8edf5]"
              }`}
              onClick={() => {
                if (item.id === "plataformas" && aba !== "plataformas") {
                  setVista("entrada");
                }
                setAba(item.id);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>

        {carregando && !painel ? (
          <p className="text-sm text-slate-500">Carregando a Gestão de Plataformas…</p>
        ) : null}

        {painel && aba === "visao" && resumoVisao ? (
          <Visao
            resumo={resumoVisao}
            onObra={(id) => setSelecionado({ tipo: "obra", id })}
          />
        ) : null}

        {painel && aba === "documentos" ? (
          <GestaoEntregaControles
            podePublicar={painel.podeConcederAcesso}
            hoje={hoje}
            plataformas={plataformas}
            obras={obras}
            requisitos={requisitos}
            colaboradores={colaboradores}
            agendamentos={painel.agendamentos}
            documentosSst={painel.documentosSst ?? []}
            asosPublicados={painel.asosPublicados ?? []}
            carregando={carregandoPublicacoes && !painel.publicacoesCarregadas}
            erroCarregamento={erroPublicacoes}
            onPainel={(json) => aplicarPainel(json as Painel)}
            onErro={setErro}
          />
        ) : null}

        {painel && aba !== "visao" && aba !== "cursos" && aba !== "documentos" ? (
          <Filtros
            filtro={filtro}
            card={card}
            plataformas={plataformas}
            obras={obras}
            colaboradores={colaboradores}
            aba={aba}
            onChange={mudarFiltro}
            onLimpar={() => {
              setCard(null);
              setFiltro(FILTRO_GESTAO_VAZIO);
            }}
          />
        ) : null}

        {painel && aba === "plataformas" && vista === "entrada" ? (
          <EntradaPlataformas
            plataformas={plataformas.length}
            obras={obras.length}
            mobilizacoes={mobilizacoes.length}
            recusados={recusados.length}
            vencimentos={vencimentos.length}
            liberados={liberados.length}
            onPlataformas={() => mudarVista("plataformas")}
            onObras={() => mudarVista("obras")}
            onCard={abrirCard}
          />
        ) : null}

        {painel && aba === "plataformas" && vista === "plataformas" ? (
          <ListaPlataformas
            plataformas={plataformasLista}
            obras={obras}
            limitePlataformas={
              painel.limitePlataformas ?? LIMITE_PLATAFORMAS_ATIVAS
            }
            onAbrir={(id) => {
              congelarRolagem();
              setPlataformaAbertaId(id);
            }}
            onVoltar={() => mudarVista("entrada")}
            onNova={() => abrirFormulario({ tipo: "plataforma", nome: "", linkAcesso: "" })}
          />
        ) : null}

        {painel && aba === "plataformas" && vista === "obras" ? (
          <ListaObras
            obras={obrasLista}
            plataformas={plataformas}
            alocacoes={alocacoes}
            liberacoes={liberacoes}
            requisitos={requisitos}
            hoje={hoje}
            onVoltar={() => mudarVista("entrada")}
            onNova={() =>
              abrirFormulario({
                tipo: "obra",
                plataformaId: "",
                nome: "",
                inicioPrevisto: hoje,
              })
            }
            onObra={abrirObra}
            onEditar={(obra) =>
              abrirFormulario({
                tipo: "obra",
                id: obra.id,
                plataformaId: obra.plataformaId ?? "",
                nome: obra.nome,
                inicioPrevisto: obra.inicioPrevisto ?? hoje,
              })
            }
          />
        ) : null}

        {painel && aba === "colaboradores" ? (
          <ListaColaboradores
            pessoas={
              filtro.situacao === "liberado" ? [] : colaboradoresLista
            }
            liberacoes={filtro.situacao === "liberado" ? liberadosLista : []}
            modoLiberados={filtro.situacao === "liberado"}
            colaboradores={colaboradores}
            obras={obras}
            plataformas={plataformas}
            alocacoes={alocacoes}
            semObra={semObra}
            hoje={hoje}
            onPessoa={(id) => abrirFichaColaborador(id)}
            onNovo={() => setIncluirColaborador(true)}
            estadoLista={estadoListaColaboradores({
              carregando: carregando && !painel,
              falha: Boolean(erro) && !painel,
              totalCadastro: colaboradores.length,
              totalFiltrado:
                filtro.situacao === "liberado"
                  ? liberadosLista.length
                  : colaboradoresLista.length,
            })}
            onVincular={() =>
              abrirFormulario({
                tipo: "vincular",
                colaboradorId: "",
                obraIds: [],
                inicioAtividades: hoje,
                fimAtividades: "",
              })
            }
          />
        ) : null}

        {painel && aba === "plataformas" && (card === "recusados" || card === "vencimentos") ? (
          <ListaDocumentos
            requisitos={requisitosLista}
            obras={obras}
            colaboradores={colaboradores}
            hoje={hoje}
            onAbrirObra={(id) => setSelecionado({ tipo: "obra", id })}
            onNovo={() =>
              abrirFormulario(
                formularioRequisito(
                  filtro.obraId || obras[0]?.id || "",
                  painel.responsavelSessao,
                  hoje
                )
              )
            }
          />
        ) : null}

        {painel && aba === "cursos" ? (
          <GestaoCursosAba
            cursos={painel.cursos}
            salvando={salvando}
            onEnviar={(acao) => {
              void enviar(acao);
            }}
            onSalvarCurso={(acao) => enviarComResultado(acao, "chamador")}
          />
        ) : null}
      </div>

      {plataformaAberta ? (
        <Modal
          open
          onClose={() => {
            setPlataformaAbertaId(null);
            if (!formulario && !selecionado) liberarRolagem();
          }}
          title={plataformaAberta.nome}
          subtitle={plataformaAberta.arquivadaEm ? "Arquivada" : "Ativa"}
          closeOnEscape={!formulario && !obraSelecionada}
          closeOnOverlayClick={!formulario && !obraSelecionada}
        >
          <div className="space-y-4">
            <a
              href={plataformaAberta.linkAcesso}
              target="_blank"
              rel="noreferrer"
              className="break-all text-sm text-[#384393] underline"
            >
              {plataformaAberta.linkAcesso}
            </a>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn"
                onClick={() => editarPlataforma(plataformaAberta)}
              >
                Editar
              </button>
              <button
                type="button"
                className="btn"
                disabled={salvando}
                onClick={() => arquivarPlataforma(plataformaAberta)}
              >
                {plataformaAberta.arquivadaEm ? "Reativar" : "Arquivar"}
              </button>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#0b1f4d]">
                Obras vinculadas
              </h3>
              <ul className="mt-2 divide-y divide-[#e8edf5] rounded-xl border border-[#e8edf5]">
                {obrasDaAberta.length === 0 ? (
                  <li className="px-3 py-4 text-sm text-slate-500">
                    Nenhuma obra vinculada.
                  </li>
                ) : (
                  obrasDaAberta.map((obra) => (
                    <li
                      key={obra.id}
                      className={`${FUNDO_LINHA} flex items-center justify-between gap-3 px-3 py-3`}
                    >
                      <button
                        type="button"
                        className={ACESSO_LINHA}
                        aria-label={`Ver detalhes de ${obra.nome}`}
                        onClick={() => abrirObra(obra.id)}
                      />
                      <span className="pointer-events-none relative min-w-0 text-sm font-medium text-[#0b1f4d]">
                        {obra.nome}
                      </span>
                      <button
                        type="button"
                        className="pointer-events-auto relative z-10 grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[#e8edf5] bg-white text-[#0b1f4d] hover:bg-[#f8f6f1]"
                        aria-label={`Ver detalhes de ${obra.nome}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          abrirObra(obra.id);
                        }}
                      >
                        <IconEye size={18} />
                      </button>
                    </li>
                  ))
                )}
              </ul>
            </div>
          </div>
        </Modal>
      ) : null}

      {painel && formulario ? (
        <Modal
          open
          layer="front"
          onClose={fecharFormulario}
          title={rotuloFormulario(formulario)}
          closeOnOverlayClick={!salvando}
          closeOnEscape={!salvando}
        >
          <FormularioPainel
            formulario={formulario}
            painel={painel}
            salvando={salvando}
            onChange={setFormulario}
            onCancelar={fecharFormulario}
            onEnviar={(acao) => enviar(acao)}
          />
        </Modal>
      ) : null}

      {painel && (obraSelecionada || colaboradorSelecionado || fichaSobreposta) ? (
        <GestaoFichaPainel
          hoje={hoje}
          responsavelSessao={painel.responsavelSessao}
          obra={obraSelecionada}
          colaborador={colaboradorSelecionado}
          fichaColaborador={fichaAtual}
          plataformas={plataformas}
          obras={obras}
          alocacoes={alocacoes}
          requisitos={requisitos}
          liberacoesAbertas={liberados.map((item) => ({
            obraId: item.obraId,
            colaboradorId: item.colaboradorId,
          }))}
          cursos={painel.cursos}
          certificados={painel.certificados}
          treinamentos={painel.treinamentos ?? []}
          documentosRh={painel.documentosRh}
          documentosRhEventos={painel.documentosRhEventos}
          exigenciasRh={painel.exigenciasRh ?? null}
          eventos={eventos}
          colaboradores={colaboradores}
          salvando={salvando}
          sobreModal={Boolean(plataformaAberta)}
          escBloqueado={
            incluirColaborador ||
            editarColaborador ||
            Boolean(formulario)
          }
          onFechar={fecharSelecao}
          onFecharFicha={fichaSobreposta ? fecharFichaSobreposta : fecharSelecao}
          onAbrirColaborador={abrirFichaSobreObra}
          onEnviar={(acao) => enviar(acao)}
          onEncerrarAlocacao={(alocacao) =>
            abrirFormulario({
              tipo: "encerrar",
              id: alocacao.id,
              inicioAtividades: alocacao.inicioAtividades,
              fimAtividades: hoje,
            })
          }
          onCorrigirDatas={(alocacao) =>
            abrirFormulario({
              tipo: "datas",
              id: alocacao.id,
              inicioAtividades: alocacao.inicioAtividades ?? "",
              fimAtividades: alocacao.fimAtividades ?? "",
            })
          }
          onRecarregar={(json) => {
            if (json.escopo) setPainel(json as Painel);
          }}
          onEditarCadastro={() => setEditarColaborador(true)}
          onNovoRequisito={(obraId) =>
            abrirFormulario(
              formularioRequisito(obraId, painel.responsavelSessao, hoje)
            )
          }
          onEditarRequisito={(requisito) =>
            abrirFormulario(
              formularioRequisito(
                requisito.obraId,
                painel.responsavelSessao,
                hoje,
                requisito
              )
            )
          }
        />
      ) : null}
      {painel && incluirColaborador ? (
        <AdicionarColaboradorDialog
          clienteId={painel.escopo.clienteId}
          empresaNome={painel.escopo.clienteNome}
          onClose={() => setIncluirColaborador(false)}
          onDone={() => {
            setIncluirColaborador(false);
            void carregar();
          }}
        />
      ) : null}
      {painel && editarColaborador && fichaAtual ? (
        <EditarColaboradorDialog
          clienteId={painel.escopo.clienteId}
          empresaNome={painel.escopo.clienteNome}
          row={fichaAtual}
          onClose={() => setEditarColaborador(false)}
          onDone={() => {
            setEditarColaborador(false);
            void carregar();
          }}
        />
      ) : null}
      {painel?.podeConcederAcesso ? (
        <AcessoExternoModal
          aberto={acessoAberto}
          acessos={painel.acessosExternos}
          salvando={salvando}
          erro={erroAcesso}
          onFechar={() => {
            setAcessoAberto(false);
            setErroAcesso("");
          }}
          onEnviar={(acao) => enviar(acao, "acesso")}
        />
      ) : null}
    </AppShell>
  );
}

function textoIndicador(valor: number | null): string {
  return valor == null ? "—" : String(valor);
}

function Visao({
  resumo,
  onObra,
}: {
  resumo: ReturnType<typeof montarResumoVisaoGestao>;
  onObra: (id: string) => void;
}) {
  const [docsRecebidosAberto, setDocsRecebidosAberto] = useState(false);
  const [docsRecebidosTotal, setDocsRecebidosTotal] = useState<number | null>(null);
  const [docsRecebidosErro, setDocsRecebidosErro] = useState(false);
  const pedidoContagem = useRef(0);

  const carregarContagemDocs = useCallback(async () => {
    const id = ++pedidoContagem.current;
    try {
      const resposta = await fetch("/api/gestao-plataformas/docs-cliente-recebidos/contagem", {
        cache: "no-store",
      });
      const json = (await resposta.json()) as { total?: number | null; error?: string };
      if (id !== pedidoContagem.current) return;
      if (!resposta.ok || json.total == null) {
        setDocsRecebidosErro(true);
        setDocsRecebidosTotal(null);
        return;
      }
      setDocsRecebidosErro(false);
      setDocsRecebidosTotal(json.total);
    } catch {
      if (id !== pedidoContagem.current) return;
      setDocsRecebidosErro(true);
      setDocsRecebidosTotal(null);
    }
  }, []);

  useEffect(() => {
    void carregarContagemDocs();
    function aoVisibilidade() {
      if (document.visibilityState === "visible") void carregarContagemDocs();
    }
    const intervalo = window.setInterval(() => {
      if (document.visibilityState === "visible") void carregarContagemDocs();
    }, 30_000);
    document.addEventListener("visibilitychange", aoVisibilidade);
    return () => {
      window.clearInterval(intervalo);
      document.removeEventListener("visibilitychange", aoVisibilidade);
    };
  }, [carregarContagemDocs]);

  const limite = resumo.limitePlataformas;
  const uso =
    limite != null && limite > 0
      ? Math.min(100, Math.round((resumo.plataformasAtivas / limite) * 100))
      : null;
  const cards: {
    id: string;
    titulo: string;
    valor: string;
    detalhe?: string;
    destaque?: "pendencia" | "recebido" | "normal";
    icone: ReactNode;
    barra?: number | null;
    onClick?: () => void;
    erro?: boolean;
    onTentarNovamente?: () => void;
  }[] = [
    {
      id: "plataformas",
      titulo: "Plataformas ativas",
      valor:
        limite != null
          ? `${resumo.plataformasAtivas} / ${limite}`
          : String(resumo.plataformasAtivas),
      detalhe: limite == null ? "Limite do contrato indisponível" : undefined,
      icone: <IconBuilding size={16} />,
      barra: uso,
    },
    {
      id: "colaboradores",
      titulo: "Colaboradores ativos",
      valor: textoIndicador(resumo.colaboradoresAtivos),
      icone: <IconUsers size={16} />,
    },
    {
      id: "obras",
      titulo: "Obras cadastradas",
      valor: textoIndicador(resumo.obrasCadastradas),
      icone: <IconBriefcase size={16} />,
    },
    {
      id: "pendentes",
      titulo: "Documentos pendentes",
      valor: textoIndicador(resumo.documentosPendentes),
      destaque: "pendencia",
      icone: <IconFileText size={16} />,
    },
    {
      id: "liberados",
      titulo: "Colaboradores liberados",
      valor: textoIndicador(resumo.colaboradoresLiberados),
      icone: <IconChecklist size={16} />,
    },
    {
      id: "docs-recebidos",
      titulo: "Novos documentos recebidos",
      valor: textoIndicador(docsRecebidosTotal),
      detalhe: docsRecebidosErro ? undefined : "Aguardando conferência",
      destaque: "recebido",
      icone: <IconDownload size={16} />,
      onClick: docsRecebidosErro ? undefined : () => setDocsRecebidosAberto(true),
      erro: docsRecebidosErro,
      onTentarNovamente: carregarContagemDocs,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {cards.map((item) => {
          const clicavel = Boolean(item.onClick);
          const classeBase =
            "rounded-2xl border bg-white p-3.5 text-left shadow-sm transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600";
          const classeDestaque =
            item.destaque === "recebido"
              ? "border-amber-200/80 hover:border-amber-300 hover:bg-amber-50/40"
              : "border-[#e8edf5]";
          const corpo = (
            <>
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-medium text-slate-500">{item.titulo}</p>
                <span
                  className={`mt-0.5 text-[#0b1f4d]/60 ${
                    item.destaque === "pendencia" || item.destaque === "recebido"
                      ? "text-amber-700/80"
                      : ""
                  }`}
                >
                  {item.icone}
                </span>
              </div>
              {item.erro ? (
                <div className="mt-2 space-y-1">
                  <p className="text-sm text-rose-700">Não foi possível carregar.</p>
                  {item.onTentarNovamente ? (
                    <span className="text-xs font-semibold text-amber-800 underline-offset-2 hover:underline">
                      Tentar novamente
                    </span>
                  ) : null}
                </div>
              ) : (
                <p
                  className={`mt-2 text-2xl font-semibold tracking-tight ${
                    item.destaque === "pendencia" && resumo.documentosPendentes
                      ? "text-amber-800"
                      : item.destaque === "recebido" && docsRecebidosTotal
                        ? "text-amber-900"
                        : "text-[#0b1f4d]"
                  }`}
                >
                  {item.valor}
                </p>
              )}
              {item.detalhe ? (
                <p className="mt-1 text-[11px] text-slate-400">{item.detalhe}</p>
              ) : null}
              {item.barra != null ? (
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#eef2f7]">
                  <div
                    className="h-full rounded-full bg-[#c9972b]"
                    style={{ width: `${item.barra}%` }}
                  />
                </div>
              ) : null}
            </>
          );
          if (item.erro && item.onTentarNovamente) {
            return (
              <button
                key={item.id}
                type="button"
                className={`${classeBase} ${classeDestaque}`}
                onClick={() => item.onTentarNovamente?.()}
              >
                {corpo}
              </button>
            );
          }
          if (clicavel) {
            return (
              <button
                key={item.id}
                type="button"
                className={`${classeBase} ${classeDestaque}`}
                onClick={item.onClick}
              >
                {corpo}
              </button>
            );
          }
          return (
            <article key={item.id} className={`${classeBase} ${classeDestaque}`}>
              {corpo}
            </article>
          );
        })}
      </div>

      <section className="overflow-hidden rounded-2xl border border-[#e8edf5] bg-white">
        <header className="border-b border-[#e8edf5] px-4 py-3">
          <h2 className="text-sm font-semibold text-[#0b1f4d]">
            Obras que precisam de atenção
          </h2>
        </header>
        {resumo.obrasAtencao.length === 0 ? (
          <p className="px-4 py-3 text-sm text-slate-500">
            Nenhuma obra precisa de atenção no momento.
          </p>
        ) : (
          <ul className="divide-y divide-[#e8edf5]">
            {resumo.obrasAtencao.map((obra) => (
              <li
                key={obra.id}
                className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <span className="min-w-0">
                  <span className="block font-medium text-[#0b1f4d]">{obra.nome}</span>
                  <span className="text-xs text-slate-500">
                    {obra.plataformaNome} · {obra.motivo}
                  </span>
                </span>
                <button
                  type="button"
                  className="shrink-0 self-start rounded-full border border-[#c5cedd] px-3 py-1.5 text-xs font-semibold text-[#0b1f4d] hover:bg-[#f8fafc] sm:self-auto"
                  onClick={() => onObra(obra.id)}
                >
                  Ver obra
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ModalDocsClienteRecebidos
        aberto={docsRecebidosAberto}
        onFechar={() => setDocsRecebidosAberto(false)}
        onContagem={(total) => {
          setDocsRecebidosErro(false);
          setDocsRecebidosTotal(total);
        }}
      />
    </div>
  );
}

function Filtros({
  filtro,
  card,
  plataformas,
  obras,
  colaboradores,
  aba,
  onChange,
  onLimpar,
}: {
  filtro: FiltroGestaoPlataformas;
  card: CardAtivo;
  plataformas: PlataformaRegistro[];
  obras: ObraRegistro[];
  colaboradores: ColaboradorGestao[];
  aba: Aba;
  onChange: (parcial: Partial<FiltroGestaoPlataformas>) => void;
  onLimpar: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  const quantidade = contarFiltrosAtivosGestao(filtro, {
    card: Boolean(card),
    incluirColaborador: aba !== "plataformas",
  });
  const campos = (
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <input
          className={INPUT}
          placeholder="Buscar"
          value={filtro.busca}
          onChange={(event) => onChange({ busca: event.target.value })}
        />
        <select
          className={INPUT}
          value={filtro.plataformaId}
          onChange={(event) => onChange({ plataformaId: event.target.value })}
        >
          <option value="">Todas as plataformas</option>
          <option value={FILTRO_SEM_PLATAFORMA}>Sem plataforma</option>
          {plataformas.map((plataforma) => (
            <option key={plataforma.id} value={plataforma.id}>
              {plataforma.nome}
            </option>
          ))}
        </select>
        <select
          className={INPUT}
          value={filtro.obraId}
          onChange={(event) => onChange({ obraId: event.target.value })}
        >
          <option value="">Todas as obras</option>
          {obras.map((obra) => (
            <option key={obra.id} value={obra.id}>
              {obra.nome}
            </option>
          ))}
        </select>
        {aba !== "plataformas" ? (
          <select
            className={INPUT}
            value={filtro.colaboradorId}
            onChange={(event) => onChange({ colaboradorId: event.target.value })}
          >
            <option value="">Todos os colaboradores</option>
            {colaboradores.map((colaborador) => (
              <option key={colaborador.id} value={colaborador.id}>
                {colaborador.nome}
              </option>
            ))}
          </select>
        ) : null}
        {aba === "colaboradores" ? (
          <select
            className={INPUT}
            value={filtro.situacao}
            onChange={(event) =>
              onChange({
                situacao: event.target.value as FiltroGestaoPlataformas["situacao"],
              })
            }
          >
            <option value="">Situação da alocação</option>
            <option value="sem_obra">Sem obra vinculada</option>
            <option value="liberado">Liberados</option>
          </select>
        ) : null}
        {aba === "plataformas" ? (
          <>
            <select
              className={INPUT}
              value={
                filtro.situacao === "sem_obra" || filtro.situacao === "liberado"
                  ? ""
                  : filtro.situacao
              }
              onChange={(event) =>
                onChange({
                  situacao: event.target.value as FiltroGestaoPlataformas["situacao"],
                })
              }
            >
              <option value="">Situação</option>
              {SITUACOES_REQUISITO.map((situacao) => (
                <option key={situacao} value={situacao}>
                  {SITUACAO_REQUISITO_LABEL[situacao]}
                </option>
              ))}
              <option value="vencido">Vencido</option>
            </select>
            <select
              className={INPUT}
              value={filtro.vencimento}
              onChange={(event) =>
                onChange({
                  vencimento: event.target.value as FiltroGestaoPlataformas["vencimento"],
                })
              }
            >
              <option value="">Vencimento</option>
              <option value="30">Próximos 30 dias</option>
              <option value="vencido">Vencidos</option>
            </select>
          </>
        ) : null}
      </div>
  );
  if (aba === "plataformas") {
    return (
      <section className="rounded-2xl border border-[#e6eaf2] bg-white shadow-[0_4px_16px_rgba(15,23,42,0.04)]">
        <div className="flex h-10 items-center gap-2 px-4">
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left text-sm font-semibold text-[#0b1f4d]"
            aria-expanded={aberto}
            onClick={() => setAberto((atual) => !atual)}
          >
            <IconSearch size={18} />
            <span>Buscar e filtrar</span>
            {quantidade > 0 ? (
              <span className="truncate text-xs font-medium text-slate-500">
                {quantidade === 1 ? "1 filtro ativo" : `${quantidade} filtros ativos`}
              </span>
            ) : null}
            <svg
              viewBox="0 0 20 20"
              aria-hidden
              className={`ml-auto h-4 w-4 shrink-0 text-slate-500 transition-transform ${aberto ? "rotate-180" : ""}`}
            >
              <path
                d="M5 7.5 10 12.5 15 7.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          {quantidade > 0 ? (
            <button
              type="button"
              className="shrink-0 text-xs font-semibold text-[#384393] underline"
              onClick={onLimpar}
            >
              Limpar filtros
            </button>
          ) : null}
        </div>
        {aberto ? <div className="border-t border-[#e8edf5] px-3 py-3">{campos}</div> : null}
      </section>
    );
  }
  return (
    <details className="rounded-2xl border border-[#e8edf5] bg-white">
      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-[#0b1f4d]">
        Filtros{quantidade > 0 ? " · em uso" : ""}
      </summary>
      <div className="space-y-2 border-t border-[#e8edf5] px-3 py-3">
        {card ? (
          <button
            type="button"
            className="rounded-full bg-[#0b1f4d] px-3 py-1 text-xs text-white"
            onClick={onLimpar}
          >
            Filtro do card ativo · limpar
          </button>
        ) : null}
        {campos}
      </div>
    </details>
  );
}

function SetaAcesso() {
  return (
    <svg
      viewBox="0 0 20 20"
      aria-hidden
      className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:translate-x-1"
    >
      <path
        d="M4 10h12M12 6l4 4-4 4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function EntradaPlataformas({
  plataformas,
  obras,
  mobilizacoes,
  recusados,
  vencimentos,
  liberados,
  onPlataformas,
  onObras,
  onCard,
}: {
  plataformas: number;
  obras: number;
  mobilizacoes: number;
  recusados: number;
  vencimentos: number;
  liberados: number;
  onPlataformas: () => void;
  onObras: () => void;
  onCard: (card: Exclude<CardAtivo, null>) => void;
}) {
  return (
    <div className="space-y-3">
    <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-6">
      <button
        type="button"
        onClick={onPlataformas}
        className="group relative flex h-[188px] w-full flex-col items-start overflow-hidden rounded-2xl border border-[#16315f] bg-[#0b1f4d] p-4 text-left text-white shadow-[0_10px_28px_rgba(11,31,77,0.16)] transition duration-200 hover:-translate-y-0.5 hover:border-[#c9972b] hover:shadow-[0_16px_36px_rgba(11,31,77,0.22)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c9972b] sm:h-[236px] sm:p-7"
      >
        <span aria-hidden className="absolute inset-x-4 top-0 h-px bg-[#c9972b] sm:inset-x-7" />
        <span className="grid h-10 w-10 place-items-center rounded-xl border border-[#c9972b]/45 bg-white/5 text-[#f3e2b8]">
          <IconBuilding size={22} />
        </span>
        <span className="mt-2 text-base font-semibold tracking-[-0.2px] sm:mt-4 sm:text-lg">
          Plataformas
        </span>
        <span className="mt-1 text-3xl font-semibold leading-none tracking-[-0.04em] sm:text-4xl">
          {plataformas}
        </span>
        <span className="mt-1 text-xs text-white/75 sm:text-sm">
          {rotuloQuantidade(plataformas, "plataforma", "plataformas")}
        </span>
        <span className="mt-auto flex w-full items-center justify-between pt-2 text-sm font-semibold text-[#f3e2b8] sm:pt-3">
          Acessar plataformas
          <SetaAcesso />
        </span>
      </button>
      <button
        type="button"
        onClick={onObras}
        className="group flex h-[188px] w-full flex-col items-start rounded-2xl border border-[#e6eaf2] bg-white p-4 text-left text-[#0b1f4d] shadow-[0_8px_24px_rgba(15,23,42,0.05)] transition duration-200 hover:-translate-y-0.5 hover:border-[#c9972b] hover:shadow-[0_14px_32px_rgba(15,23,42,0.08)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c9972b] sm:h-[236px] sm:p-7"
      >
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#f6edd9] text-[#0b1f4d]">
          <IconBriefcase size={22} />
        </span>
        <span className="mt-2 text-base font-semibold tracking-[-0.2px] sm:mt-4 sm:text-lg">
          Obras
        </span>
        <span className="mt-1 text-3xl font-semibold leading-none tracking-[-0.04em] text-[#0b1f4d] sm:text-4xl">
          {obras}
        </span>
        <span className="mt-1 text-xs text-slate-500 sm:text-sm">
          {rotuloQuantidade(obras, "obra", "obras")}
        </span>
        <span className="mt-auto flex w-full items-center justify-between pt-2 text-sm font-semibold text-[#0b1f4d] sm:pt-3">
          Acessar obras
          <span className="text-[#c9972b]">
            <SetaAcesso />
          </span>
        </span>
      </button>
    </div>
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      {(
        [
          { id: "mobilizacao" as const, titulo: "Mobilizações próximas", valor: mobilizacoes },
          { id: "recusados" as const, titulo: "Documentos recusados", valor: recusados },
          {
            id: "vencimentos" as const,
            titulo: "Vencimentos nos próximos 30 dias",
            valor: vencimentos,
          },
          {
            id: "liberados" as const,
            titulo: "Liberações manuais por obra",
            valor: liberados,
          },
        ] as const
      ).map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onCard(item.id)}
          className="rounded-xl border border-[#e8edf5] bg-white px-3 py-2.5 text-left hover:border-[#c9972b]"
        >
          <p className="text-xs text-slate-500">{item.titulo}</p>
          <p className="mt-0.5 text-lg font-semibold text-[#0b1f4d]">{item.valor}</p>
        </button>
      ))}
    </div>
    </div>
  );
}

function CabecalhoLista({
  titulo,
  rotuloAcao,
  onVoltar,
  onAcao,
}: {
  titulo: string;
  rotuloAcao: string;
  onVoltar: () => void;
  onAcao: () => void;
}) {
  return (
    <header className="flex flex-wrap items-center gap-2 border-b border-[#e8edf5] px-4 py-3">
      <button type="button" className="btn" aria-label="Voltar aos cards" onClick={onVoltar}>
        Voltar
      </button>
      <h2 className="text-sm font-semibold text-[#0b1f4d]">{titulo}</h2>
      <button type="button" className="btn btn-primary sm:ml-auto" onClick={onAcao}>
        {rotuloAcao}
      </button>
    </header>
  );
}

function ListaPlataformas({
  plataformas,
  obras,
  limitePlataformas,
  onAbrir,
  onVoltar,
  onNova,
}: {
  plataformas: PlataformaRegistro[];
  obras: ObraRegistro[];
  limitePlataformas: number;
  onAbrir: (id: string) => void;
  onVoltar: () => void;
  onNova: () => void;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-[#e8edf5] bg-white">
      <CabecalhoLista
        titulo="Plataformas"
        rotuloAcao="Nova plataforma"
        onVoltar={onVoltar}
        onAcao={onNova}
      />
      <ul className="divide-y divide-[#e8edf5]">
        {plataformas.map((plataforma) => {
          const vinculadas = obrasDaPlataforma(obras, plataforma.id);
          return (
            <li key={plataforma.id} className={`${FUNDO_LINHA} px-4 py-3`}>
              <button
                type="button"
                className={ACESSO_LINHA}
                aria-label={`Abrir ${plataforma.nome}`}
                onClick={() => onAbrir(plataforma.id)}
              />
              <p className="pointer-events-none relative font-medium text-[#0b1f4d]">{plataforma.nome}</p>
              {plataforma.linkAcesso ? (
                <a
                  href={plataforma.linkAcesso}
                  target="_blank"
                  rel="noreferrer"
                  className="relative z-10 mt-1 block break-all text-xs text-[#384393] underline"
                  onClick={(event) => event.stopPropagation()}
                >
                  {plataforma.linkAcesso}
                </a>
              ) : (
                <p className="pointer-events-none mt-1 text-xs text-slate-500">Sem endereço</p>
              )}
              <p className="pointer-events-none mt-1 text-xs text-slate-500">
                {plataforma.arquivadaEm ? "Arquivada" : "Ativa"} · {vinculadas.length}{" "}
                {vinculadas.length === 1 ? "obra vinculada" : "obras vinculadas"}
              </p>
            </li>
          );
        })}
        {plataformas.length === 0 ? (
          <li className="px-4 py-6 text-sm text-slate-500">
            Nenhuma plataforma cadastrada. O limite é de {limitePlataformas} ativas.
          </li>
        ) : null}
      </ul>
    </section>
  );
}

function ListaObras({
  obras,
  plataformas,
  alocacoes,
  liberacoes,
  requisitos,
  hoje,
  onVoltar,
  onNova,
  onObra,
  onEditar,
}: {
  obras: ObraRegistro[];
  plataformas: PlataformaRegistro[];
  alocacoes: AlocacaoRegistro[];
  liberacoes: LiberacaoRegistro[];
  requisitos: RequisitoRegistro[];
  hoje: string;
  onVoltar: () => void;
  onNova: () => void;
  onObra: (id: string) => void;
  onEditar: (obra: ObraRegistro) => void;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-[#e8edf5] bg-white">
      <CabecalhoLista titulo="Obras" rotuloAcao="Nova obra" onVoltar={onVoltar} onAcao={onNova} />
      <ul className="divide-y divide-[#e8edf5]">
        {obras.map((obra) => {
          const equipe = contagemEquipeObra(alocacoes, liberacoes, obra.id);
          const pendencias = pendenciasAbertasDaObra(requisitos, obra.id, hoje);
          return (
            <li
              key={obra.id}
              className={`${FUNDO_LINHA} flex items-start gap-3 px-4 py-3`}
            >
              <button
                type="button"
                className={ACESSO_LINHA}
                aria-label={`Ver detalhes de ${obra.nome}`}
                onClick={() => onObra(obra.id)}
              />
              <div className="pointer-events-none relative min-w-0 flex-1">
                <p className="font-medium text-[#0b1f4d]">{obra.nome}</p>
                <p className="text-xs text-slate-500">
                  {nomePlataforma(plataformas, obra.plataformaId)} · início{" "}
                  {formatDateIsoToBR(obra.inicioPrevisto)}
                </p>
                <p className="text-xs text-slate-600">
                  {equipe.vinculados} vinculados · {equipe.liberados} liberados · {pendencias}{" "}
                  pendências
                </p>
              </div>
              <div className="pointer-events-auto relative z-10 flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  className="grid h-10 w-10 place-items-center rounded-xl border border-[#e8edf5] bg-white text-[#0b1f4d] hover:bg-[#f8f6f1]"
                  aria-label={`Ver detalhes de ${obra.nome}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    onObra(obra.id);
                  }}
                >
                  <IconEye size={18} />
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={(event) => {
                    event.stopPropagation();
                    onEditar(obra);
                  }}
                >
                  Editar obra
                </button>
              </div>
            </li>
          );
        })}
        {obras.length === 0 ? (
          <li className="px-4 py-6 text-sm text-slate-500">Nenhuma obra neste filtro.</li>
        ) : null}
      </ul>
    </section>
  );
}

function ListaColaboradores({
  pessoas,
  liberacoes,
  modoLiberados,
  colaboradores,
  obras,
  plataformas,
  alocacoes,
  semObra,
  hoje,
  onPessoa,
  onNovo,
  estadoLista,
  onVincular,
}: {
  pessoas: ColaboradorGestao[];
  liberacoes: LiberacaoRegistro[];
  modoLiberados: boolean;
  colaboradores: ColaboradorGestao[];
  obras: ObraRegistro[];
  plataformas: PlataformaRegistro[];
  alocacoes: AlocacaoRegistro[];
  semObra: ColaboradorGestao[];
  hoje: string;
  onPessoa: (id: string) => void;
  onNovo: () => void;
  estadoLista: ReturnType<typeof estadoListaColaboradores>;
  onVincular: () => void;
}) {
  const semObraIds = new Set(semObra.map((item) => item.id));
  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-600">
          A lista usa o mesmo cadastro de Clientes → Colaboradores.
        </p>
        <div className="flex shrink-0 gap-2">
          <button type="button" className="btn btn-primary" onClick={onNovo}>
            Novo colaborador
          </button>
          <button type="button" className="btn" onClick={onVincular}>
            Vincular a obras
          </button>
        </div>
      </div>
      <section className="overflow-hidden rounded-2xl border border-[#e8edf5] bg-white">
        <ul className="divide-y divide-[#e8edf5]">
          {modoLiberados
            ? liberacoes.map((liberacao) => {
                const obra = obras.find((item) => item.id === liberacao.obraId);
                return (
                  <li key={liberacao.id}>
                    <button
                      type="button"
                      data-ficha-colaborador={liberacao.colaboradorId}
                      className="w-full px-4 py-3 text-left hover:bg-[#f8f6f1]"
                      onClick={() => onPessoa(liberacao.colaboradorId)}
                    >
                      <p className="font-medium text-[#0b1f4d]">
                        {nomeColaborador(colaboradores, liberacao.colaboradorId)}
                      </p>
                      <p className="text-xs text-slate-500">
                        {obra?.nome ?? "Obra"} ·{" "}
                        {obra
                          ? nomePlataforma(plataformas, obra.plataformaId)
                          : ""}{" "}
                        · liberado em {formatDateIsoToBR(liberacao.liberadoEm)} por{" "}
                        {liberacao.responsavel}
                      </p>
                    </button>
                  </li>
                );
              })
            : pessoas.map((pessoa) => {
                const abertas = alocacoes.filter(
                  (alocacao) =>
                    alocacao.colaboradorId === pessoa.id &&
                    alocacaoAberta(alocacao, hoje)
                );
                const anteriores = obrasAnterioresDoColaborador({
                  colaboradorId: pessoa.id,
                  alocacoes,
                  hoje,
                });
                return (
                  <li key={pessoa.id}>
                    <button
                      type="button"
                      data-ficha-colaborador={pessoa.id}
                      className="w-full px-4 py-3 text-left hover:bg-[#f8f6f1]"
                      onClick={() => onPessoa(pessoa.id)}
                    >
                      <p className="font-medium text-[#0b1f4d]">{pessoa.nome}</p>
                      <p className="text-xs text-slate-500">
                        {pessoa.cargo || "Sem função"} · {pessoa.situacaoLabel}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {semObraIds.has(pessoa.id) ? (
                          <Selo className="bg-amber-50 text-amber-800 ring-amber-200">
                            {anteriores > 0
                              ? `Sem obra atual · ${anteriores} ${anteriores === 1 ? "obra anterior" : "obras anteriores"}`
                              : "Sem obra vinculada"}
                          </Selo>
                        ) : (
                          abertas.map((alocacao) => {
                            const obra = obras.find((item) => item.id === alocacao.obraId);
                            return (
                              <Selo
                                key={alocacao.id}
                                className="bg-[#f8f6f1] text-[#0b1f4d] ring-[#e6d7b0]"
                              >
                                {obra
                                  ? `${obra.nome} · ${nomePlataforma(plataformas, obra.plataformaId)}`
                                  : "Obra"}
                              </Selo>
                            );
                          })
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
          {estadoLista === "vazio" ? (
            <li className="px-4 py-6 text-sm text-slate-500">
              Nenhum colaborador cadastrado para a AGROVIAS.
            </li>
          ) : null}
          {estadoLista === "sem_resultado" ? (
            <li className="px-4 py-6 text-sm text-slate-500">
              Nenhum colaborador neste filtro.
            </li>
          ) : null}
          {estadoLista === "falha" ? (
            <li className="px-4 py-6 text-sm text-rose-700">
              Não foi possível carregar os colaboradores.
            </li>
          ) : null}
        </ul>
      </section>
    </div>
  );
}

function ListaDocumentos({
  requisitos,
  obras,
  colaboradores,
  hoje,
  onAbrirObra,
  onNovo,
}: {
  requisitos: RequisitoRegistro[];
  obras: ObraRegistro[];
  colaboradores: ColaboradorGestao[];
  hoje: string;
  onAbrirObra: (id: string) => void;
  onNovo: () => void;
}) {
  return (
    <div className="space-y-3">
      <button type="button" className="btn btn-primary" onClick={onNovo}>
        Novo requisito
      </button>
      <section className="overflow-hidden rounded-2xl border border-[#e8edf5] bg-white">
        <ul className="divide-y divide-[#e8edf5]">
          {requisitos.map((requisito) => {
            const vencido = requisitoVencido(requisito, hoje);
            return (
              <li key={requisito.id}>
                <button
                  type="button"
                  className="w-full px-4 py-3 text-left hover:bg-[#f8f6f1]"
                  onClick={() => onAbrirObra(requisito.obraId)}
                >
                  <p className="font-medium text-[#0b1f4d]">{requisito.titulo}</p>
                  <p className="text-xs text-slate-500">
                    {TIPO_REQUISITO_LABEL[requisito.tipo]} ·{" "}
                    {ABRANGENCIA_REQUISITO_LABEL[requisito.abrangencia]} ·{" "}
                    {nomeObra(obras, requisito.obraId)}
                    {requisito.colaboradorId
                      ? ` · ${nomeColaborador(colaboradores, requisito.colaboradorId)}`
                      : ""}
                    {requisito.competencia ? ` · ${requisito.competencia}` : ""}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <Selo className={classeSituacao(requisito.situacao, false)}>
                      {SITUACAO_REQUISITO_LABEL[requisito.situacao]}
                    </Selo>
                    {vencido ? (
                      <Selo className={classeSituacao(requisito.situacao, true)}>
                        Vencido
                      </Selo>
                    ) : null}
                  </div>
                </button>
              </li>
            );
          })}
          {requisitos.length === 0 ? (
            <li className="px-4 py-6 text-sm text-slate-500">
              Nenhum curso, exame ou documento de SST neste filtro.
            </li>
          ) : null}
        </ul>
      </section>
    </div>
  );
}

function formularioRequisito(
  obraId: string,
  responsavel: string,
  hoje: string,
  requisito?: RequisitoRegistro
): Formulario {
  if (!requisito) {
    return {
      tipo: "requisito",
      obraId,
      abrangencia: "equipe",
      cargo: "",
      colaboradorId: "",
      tipoItem: "documento_sst",
      titulo: "",
      recorrente: false,
      competencia: hoje.slice(0, 7),
      responsavel,
      prazo: "",
      validade: "",
      postadoEm: "",
      situacao: "pendente",
      motivoRecusa: "",
      agendamentoId: "",
      certificadoId: "",
    };
  }
  return {
    tipo: "requisito",
    id: requisito.id,
    obraId: requisito.obraId,
    abrangencia: requisito.abrangencia,
    cargo: requisito.cargo ?? "",
    colaboradorId: requisito.colaboradorId ?? "",
    tipoItem: requisito.tipo,
    titulo: requisito.titulo,
    recorrente: requisito.recorrente,
    competencia: requisito.competencia ?? hoje.slice(0, 7),
    responsavel: requisito.responsavel ?? responsavel,
    prazo: requisito.prazo ?? "",
    validade: requisito.validade ?? "",
    postadoEm: requisito.postadoEm ?? "",
    situacao: requisito.situacao,
    motivoRecusa: requisito.motivoRecusa ?? "",
    agendamentoId: requisito.agendamentoId ?? "",
    certificadoId: requisito.certificadoId ?? "",
  };
}

function rotuloFormulario(formulario: Formulario): string {
  if (formulario.tipo === "plataforma") {
    return formulario.id ? "Editar plataforma" : "Nova plataforma";
  }
  if (formulario.tipo === "obra") {
    return formulario.id ? "Editar obra" : "Nova obra";
  }
  if (formulario.tipo === "vincular") return "Vincular colaborador às obras";
  if (formulario.tipo === "encerrar") return "Encerrar alocação";
  if (formulario.tipo === "datas") return "Datas das atividades";
  if (formulario.tipo === "liberar") return "Registrar liberação";
  return formulario.id ? "Editar requisito" : "Novo requisito";
}

function FormularioPainel({
  formulario,
  painel,
  salvando,
  onChange,
  onCancelar,
  onEnviar,
}: {
  formulario: Formulario;
  painel: Painel;
  salvando: boolean;
  onChange: (formulario: Formulario) => void;
  onCancelar: () => void;
  onEnviar: (acao: AcaoGestaoPlataformas) => void;
}) {
  const obrasDoVinculo =
    formulario.tipo === "vincular"
      ? formulario.colaboradorId
        ? obrasDisponiveisParaColaborador({
            colaboradorId: formulario.colaboradorId,
            obras: painel.obras,
            alocacoes: painel.alocacoes,
            hoje: painel.hoje,
          })
        : painel.obras
      : [];
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (formulario.tipo === "plataforma") {
          onEnviar({
            acao: "salvar_plataforma",
            id: formulario.id,
            nome: formulario.nome,
            linkAcesso: formulario.linkAcesso,
          });
        } else if (formulario.tipo === "obra") {
          onEnviar({
            acao: "salvar_obra",
            id: formulario.id,
            plataformaId: formulario.plataformaId,
            nome: formulario.nome,
            inicioPrevisto: formulario.inicioPrevisto,
          });
        } else if (formulario.tipo === "vincular") {
          onEnviar({
            acao: "vincular",
            colaboradorId: formulario.colaboradorId,
            obraIds: formulario.obraIds,
            inicioAtividades: formulario.inicioAtividades,
            fimAtividades: formulario.fimAtividades || null,
          });
        } else if (formulario.tipo === "encerrar") {
          onEnviar({
            acao: "encerrar_alocacao",
            id: formulario.id,
            fimAtividades: formulario.fimAtividades,
          });
        } else if (formulario.tipo === "datas") {
          onEnviar({
            acao: "corrigir_alocacao",
            id: formulario.id,
            inicioAtividades: formulario.inicioAtividades || null,
            fimAtividades: formulario.fimAtividades || null,
          });
        } else if (formulario.tipo === "requisito") {
          onEnviar({
            acao: "salvar_requisito",
            id: formulario.id,
            obraId: formulario.obraId,
            abrangencia: formulario.abrangencia,
            cargo: formulario.cargo || null,
            colaboradorId: formulario.colaboradorId || null,
            tipo: formulario.tipoItem,
            titulo: formulario.titulo,
            recorrente: formulario.recorrente,
            competencia: formulario.recorrente ? formulario.competencia : null,
            responsavel: formulario.responsavel || null,
            prazo: formulario.prazo || null,
            validade: formulario.validade || null,
            postadoEm: formulario.postadoEm || null,
            situacao: formulario.situacao,
            motivoRecusa: formulario.motivoRecusa || null,
            agendamentoId: formulario.agendamentoId || null,
            certificadoId: formulario.certificadoId || null,
          });
        } else {
          onEnviar({
            acao: "liberar",
            obraId: formulario.obraId,
            colaboradorId: formulario.colaboradorId,
            liberadoEm: formulario.liberadoEm,
            responsavel: formulario.responsavel,
          });
        }
      }}
    >
      {formulario.tipo === "plataforma" ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <input
            className={INPUT}
            placeholder="Nome"
            autoFocus
            value={formulario.nome}
            onChange={(event) =>
              onChange({ ...formulario, nome: event.target.value })
            }
          />
          <input
            className={INPUT}
            placeholder="https://plataforma.exemplo"
            value={formulario.linkAcesso}
            onChange={(event) =>
              onChange({ ...formulario, linkAcesso: event.target.value })
            }
          />
        </div>
      ) : null}
      {formulario.tipo === "obra" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-medium text-slate-600">
            Plataforma
            <select
              className={`${INPUT} mt-1`}
              autoFocus
              value={formulario.plataformaId}
              onChange={(event) =>
                onChange({ ...formulario, plataformaId: event.target.value })
              }
            >
              <option value="">Sem plataforma</option>
              {painel.plataformas.map((plataforma) => (
                <option key={plataforma.id} value={plataforma.id}>
                  {plataforma.nome}
                  {plataforma.arquivadaEm ? " (arquivada)" : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-slate-600">
            Nome da obra
            <input
              className={`${INPUT} mt-1`}
              value={formulario.nome}
              onChange={(event) =>
                onChange({ ...formulario, nome: event.target.value })
              }
            />
          </label>
          <label className="block text-xs font-medium text-slate-600 sm:max-w-[220px]">
            Início previsto
            <input
              className={`${INPUT} mt-1`}
              type="date"
              value={formulario.inicioPrevisto}
              onChange={(event) =>
                onChange({ ...formulario, inicioPrevisto: event.target.value })
              }
            />
          </label>
        </div>
      ) : null}
      {formulario.tipo === "vincular" ? (
        <div className="space-y-2">
          <select
            className={INPUT}
            autoFocus
            value={formulario.colaboradorId}
            onChange={(event) => {
              const colaboradorId = event.target.value;
              const permitidas = new Set(
                obrasDisponiveisParaColaborador({
                  colaboradorId,
                  obras: painel.obras,
                  alocacoes: painel.alocacoes,
                  hoje: painel.hoje,
                }).map((obra) => obra.id)
              );
              onChange({
                ...formulario,
                colaboradorId,
                obraIds: formulario.obraIds.filter((id) => permitidas.has(id)),
              });
            }}
          >
            <option value="">Colaborador da AGROVIAS</option>
            {painel.colaboradores.map((colaborador) => (
              <option key={colaborador.id} value={colaborador.id}>
                {colaborador.nome} · {colaborador.situacaoLabel}
              </option>
            ))}
          </select>
          {formulario.colaboradorId && obrasDoVinculo.length === 0 ? (
            <p className="text-sm text-slate-500">Não há outras obras para vincular.</p>
          ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {obrasDoVinculo.map((obra) => {
              const marcada = formulario.obraIds.includes(obra.id);
              return (
                <label
                  key={obra.id}
                  className="flex items-start gap-2 rounded-xl border border-[#e8edf5] px-3 py-2 text-sm text-[#0b1f4d]"
                >
                  <input
                    type="checkbox"
                    checked={marcada}
                    onChange={() =>
                      onChange({
                        ...formulario,
                        obraIds: marcada
                          ? formulario.obraIds.filter((id) => id !== obra.id)
                          : [...formulario.obraIds, obra.id],
                      })
                    }
                  />
                  <span>
                    {obra.nome}
                    <span className="block text-xs text-slate-500">
                      {nomePlataforma(painel.plataformas, obra.plataformaId)}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-xs font-medium text-slate-600">
              Início das atividades
              <input
                className={`${INPUT} mt-1`}
                type="date"
                required
                value={formulario.inicioAtividades}
                onChange={(event) =>
                  onChange({ ...formulario, inicioAtividades: event.target.value })
                }
              />
            </label>
            <label className="block text-xs font-medium text-slate-600">
              Fim das atividades
              <input
                className={`${INPUT} mt-1`}
                type="date"
                value={formulario.fimAtividades}
                onChange={(event) =>
                  onChange({ ...formulario, fimAtividades: event.target.value })
                }
              />
            </label>
          </div>
        </div>
      ) : null}
      {formulario.tipo === "encerrar" ? (
        <div className="space-y-2">
          <p className="text-sm text-slate-600">
            Início das atividades:{" "}
            {formulario.inicioAtividades
              ? formatDateIsoToBR(formulario.inicioAtividades)
              : "Não informado"}
          </p>
          <label className="block text-xs font-medium text-slate-600">
            Fim das atividades
            <input
              className={`${INPUT} mt-1`}
              type="date"
              required
              autoFocus
              value={formulario.fimAtividades}
              onChange={(event) =>
                onChange({ ...formulario, fimAtividades: event.target.value })
              }
            />
          </label>
          <p className="text-xs text-slate-500">
            Uma data futura mantém a alocação em andamento até o término previsto.
          </p>
        </div>
      ) : null}
      {formulario.tipo === "datas" ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block text-xs font-medium text-slate-600">
            Início das atividades
            <input
              className={`${INPUT} mt-1`}
              type="date"
              autoFocus
              value={formulario.inicioAtividades}
              onChange={(event) =>
                onChange({ ...formulario, inicioAtividades: event.target.value })
              }
            />
          </label>
          <label className="block text-xs font-medium text-slate-600">
            Fim das atividades
            <input
              className={`${INPUT} mt-1`}
              type="date"
              value={formulario.fimAtividades}
              onChange={(event) =>
                onChange({ ...formulario, fimAtividades: event.target.value })
              }
            />
          </label>
        </div>
      ) : null}
      {formulario.tipo === "requisito" ? (
        <RequisitoCampos
          formulario={formulario}
          painel={painel}
          onChange={onChange}
        />
      ) : null}
      {formulario.tipo === "liberar" ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <input
            className={INPUT}
            type="date"
            autoFocus
            value={formulario.liberadoEm}
            onChange={(event) =>
              onChange({ ...formulario, liberadoEm: event.target.value })
            }
          />
          <input
            className={INPUT}
            placeholder="Responsável"
            value={formulario.responsavel}
            onChange={(event) =>
              onChange({ ...formulario, responsavel: event.target.value })
            }
          />
        </div>
      ) : null}
      <div className="flex gap-2">
        <button type="submit" className="btn btn-primary" disabled={salvando}>
          Salvar
        </button>
        <button type="button" className="btn" onClick={onCancelar}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function RequisitoCampos({
  formulario,
  painel,
  onChange,
}: {
  formulario: Extract<Formulario, { tipo: "requisito" }>;
  painel: Painel;
  onChange: (formulario: Formulario) => void;
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <select
        className={INPUT}
        autoFocus
        value={formulario.obraId}
        onChange={(event) =>
          onChange({ ...formulario, obraId: event.target.value })
        }
      >
        <option value="">Obra</option>
        {painel.obras.map((obra) => (
          <option key={obra.id} value={obra.id}>
            {obra.nome}
          </option>
        ))}
      </select>
      <select
        className={INPUT}
        value={formulario.abrangencia}
        onChange={(event) =>
          onChange({
            ...formulario,
            abrangencia: event.target.value as AbrangenciaRequisito,
          })
        }
      >
        {Object.entries(ABRANGENCIA_REQUISITO_LABEL).map(([valor, rotulo]) => (
          <option key={valor} value={valor}>
            {rotulo}
          </option>
        ))}
      </select>
      <select
        className={INPUT}
        value={formulario.tipoItem}
        onChange={(event) =>
          onChange({
            ...formulario,
            tipoItem: event.target.value as TipoRequisito,
          })
        }
      >
        {TIPOS_REQUISITO.map((tipo) => (
          <option key={tipo} value={tipo}>
            {TIPO_REQUISITO_LABEL[tipo]}
          </option>
        ))}
      </select>
      <input
        className={INPUT}
        placeholder="Título"
        value={formulario.titulo}
        onChange={(event) =>
          onChange({ ...formulario, titulo: event.target.value })
        }
      />
      {formulario.abrangencia === "funcao" ? (
        <input
          className={INPUT}
          placeholder="Função"
          value={formulario.cargo}
          onChange={(event) =>
            onChange({ ...formulario, cargo: event.target.value })
          }
        />
      ) : null}
      {formulario.abrangencia === "colaborador" ? (
        <select
          className={INPUT}
          value={formulario.colaboradorId}
          onChange={(event) =>
            onChange({ ...formulario, colaboradorId: event.target.value })
          }
        >
          <option value="">Colaborador</option>
          {painel.colaboradores.map((colaborador) => (
            <option key={colaborador.id} value={colaborador.id}>
              {colaborador.nome}
            </option>
          ))}
        </select>
      ) : null}
      <input
        className={INPUT}
        placeholder="Responsável"
        value={formulario.responsavel}
        onChange={(event) =>
          onChange({ ...formulario, responsavel: event.target.value })
        }
      />
      <label className="text-xs text-slate-500">
        Prazo
        <input
          className={INPUT}
          type="date"
          value={formulario.prazo}
          onChange={(event) =>
            onChange({ ...formulario, prazo: event.target.value })
          }
        />
      </label>
      <label className="text-xs text-slate-500">
        Validade
        <input
          className={INPUT}
          type="date"
          value={formulario.validade}
          onChange={(event) =>
            onChange({ ...formulario, validade: event.target.value })
          }
        />
      </label>
      <label className="text-xs text-slate-500">
        Data de postagem
        <input
          className={INPUT}
          type="date"
          value={formulario.postadoEm}
          onChange={(event) =>
            onChange({ ...formulario, postadoEm: event.target.value })
          }
        />
      </label>
      <select
        className={INPUT}
        value={formulario.situacao}
        onChange={(event) =>
          onChange({
            ...formulario,
            situacao: event.target.value as SituacaoRequisito,
          })
        }
      >
        {SITUACOES_REQUISITO.map((situacao) => (
          <option key={situacao} value={situacao}>
            {SITUACAO_REQUISITO_LABEL[situacao]}
          </option>
        ))}
      </select>
      {formulario.situacao === "recusado" ? (
        <input
          className={INPUT}
          placeholder="Motivo da recusa"
          value={formulario.motivoRecusa}
          onChange={(event) =>
            onChange({ ...formulario, motivoRecusa: event.target.value })
          }
        />
      ) : null}
      <label className="flex items-center gap-2 text-sm text-[#0b1f4d]">
        <input
          type="checkbox"
          checked={formulario.recorrente}
          onChange={(event) =>
            onChange({ ...formulario, recorrente: event.target.checked })
          }
        />
        Entrega recorrente
      </label>
      {formulario.recorrente ? (
        <input
          className={INPUT}
          placeholder="Competência AAAA-MM"
          value={formulario.competencia}
          onChange={(event) =>
            onChange({ ...formulario, competencia: event.target.value })
          }
        />
      ) : null}
      <select
        className={INPUT}
        value={formulario.agendamentoId}
        onChange={(event) =>
          onChange({ ...formulario, agendamentoId: event.target.value })
        }
      >
        <option value="">Sem exame vinculado</option>
        {painel.agendamentos.map((agendamento) => (
          <option key={agendamento.id} value={agendamento.id}>
            {formatDateIsoToBR(agendamento.data)} · {agendamento.colaborador} ·{" "}
            {agendamento.aso}
          </option>
        ))}
      </select>
    </div>
  );
}

function AcessoExternoModal({
  aberto,
  acessos,
  salvando,
  erro,
  onFechar,
  onEnviar,
}: {
  aberto: boolean;
  acessos: AcessoExternoRegistro[];
  salvando: boolean;
  erro: string;
  onFechar: () => void;
  onEnviar: (acao: AcaoGestaoPlataformas) => Promise<boolean>;
}) {
  const [revelar, setRevelar] = useState(false);
  const [email, setEmail] = useState("");
  const [nome, setNome] = useState("");

  useEffect(() => {
    if (aberto) return;
    setRevelar(false);
    setEmail("");
    setNome("");
  }, [aberto]);

  return (
    <Modal open={aberto} onClose={onFechar} title="Acesso externo da AGROVIAS">
      {erro ? (
        <p
          className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          role="alert"
        >
          {erro}
        </p>
      ) : null}
      <div className="flex justify-end">
        <button
          type="button"
          className="rounded-xl border border-[#c5cedd] bg-white px-4 py-2 text-sm font-semibold text-[#101D4A] hover:bg-[#f8fafc]"
          aria-expanded={revelar}
          onClick={() => setRevelar(true)}
        >
          Conceder acesso
        </button>
      </div>
      {revelar ? (
        <>
          <p className="mt-3 text-sm text-slate-500">
            O administrador cria o usuário no Auth e depois concede o acesso aqui. Revogar encerra a consulta e o envio.
          </p>
          <form
            className="mt-3 grid gap-2 sidebar:grid-cols-[1fr_1fr_auto]"
            onSubmit={(event) => {
              event.preventDefault();
              void onEnviar({ acao: "conceder_acesso", email, nome }).then((ok) => {
                if (!ok) return;
                setEmail("");
                setNome("");
                setRevelar(false);
              });
            }}
          >
            <input
              className="h-10 rounded-xl border border-[#DCE5F4] px-3 text-sm"
              type="email"
              placeholder="E-mail"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
            <input
              className="h-10 rounded-xl border border-[#DCE5F4] px-3 text-sm"
              placeholder="Nome"
              value={nome}
              onChange={(event) => setNome(event.target.value)}
              required
            />
            <button
              type="submit"
              className="rounded-xl bg-[#4945FF] px-4 text-sm font-semibold text-white disabled:opacity-60"
              disabled={salvando}
            >
              Conceder
            </button>
          </form>
        </>
      ) : null}
      <ul className="mt-4 space-y-2">
        {acessos.map((acesso) => (
          <li key={acesso.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="min-w-0 break-words">
              <span className="font-medium text-[#101D4A]">{acesso.nome}</span>
              <span className="text-slate-500"> · {acesso.email}</span>
              <span className="text-slate-500">
                {" "}
                · {acesso.revogadoEm ? `revogado em ${formatDateIsoToBR(acesso.revogadoEm.slice(0, 10))}` : "ativo"}
              </span>
            </span>
            {!acesso.revogadoEm ? (
              <button
                type="button"
                className="rounded-xl border border-[#DCE5F4] px-3 py-1 text-xs font-semibold text-[#101D4A]"
                disabled={salvando}
                onClick={() => void onEnviar({ acao: "revogar_acesso", id: acesso.id })}
              >
                Revogar
              </button>
            ) : null}
          </li>
        ))}
        {acessos.length === 0 ? <li className="text-sm text-slate-500">Nenhum acesso concedido.</li> : null}
      </ul>
    </Modal>
  );
}
