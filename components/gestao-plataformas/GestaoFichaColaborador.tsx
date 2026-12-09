"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { confirmacaoDocumentoRhAberta, ListaDocumentosRh } from "@/components/documentos-rh/ListaDocumentosRh";
import { PainelAsosAssinados } from "@/components/documentos-rh/PainelAsosAssinados";
import { abrirDocumentoRhGestao, postarDocumentoRhGestao, removerDocumentoRhGestao } from "@/components/documentos-rh/envio-gestao";
import { previaDocumentoRhAberta } from "@/components/documentos-rh/PreviaDocumentoRh";
import { FichaIdentificacaoCard, IconePessoaFicha } from "@/components/ficha-colaborador/FichaIdentificacao";
import {
  FichaListaPeriodosObras,
  FichaSecaoObrasVinculadas,
  type PeriodoFichaVisao,
} from "@/components/ficha-colaborador/FichaObrasPeriodos";
import { PortalAgendamentosFicha } from "@/components/portal-agrovias/PortalAgendamentosFicha";
import { formatDateIsoToBR } from "@/lib/agendamento-datetime";
import { montarLinhasAsoAssinadoFicha, opcoesVinculoAsoAssinado } from "@/lib/aso-assinado-ficha";
import { visaoDocumentoRh } from "@/lib/documentos-rh";
import {
  alocacaoEmAndamento,
  cursoAtivo,
  obrasDisponiveisParaColaborador,
  plataformaDaObra,
  rotuloSituacaoPeriodo,
  situacaoPeriodoAlocacao,
  type AcaoGestaoPlataformas,
  type AlocacaoRegistro,
  type CertificadoRegistro,
  type CursoCatalogo,
  type DocumentoRhEvento,
  type DocumentoRhRegistro,
  type ObraRegistro,
  type PlataformaRegistro,
} from "@/lib/gestao-plataformas";
import type { AtendimentoFichaPortal } from "@/lib/portal-agrovias-agendamentos";
import { labelDataPortal } from "@/lib/portal-agrovias-consulta";
import { caixaFichaNoConteudo } from "@/lib/portal-agrovias-ficha";
import type { ClienteColaboradorLinha } from "@/lib/portal-colaboradores";

const INPUT =
  "h-10 w-full rounded-xl border border-[#DCE5F4] bg-white px-3 text-sm text-[#101D4A] outline-none focus:border-[#4945FF]";

type AbaFicha = "obras" | "agendamentos" | "asos" | "esocial" | "cursos" | "rh";

type ExameLinha = {
  id: string;
  dataLabel: string;
  dataIso?: string | null;
  tipoExame: string;
  situacao: string;
};

type EventoEsocialLinha = {
  id: string;
  tipoEvento: string;
  dataTransmissao: string;
  recibo: string;
};

const ABAS: { id: AbaFicha; label: string }[] = [
  { id: "obras", label: "Obras e plataformas" },
  { id: "agendamentos", label: "Agendamentos" },
  { id: "asos", label: "ASOs" },
  { id: "esocial", label: "eSocial" },
  { id: "cursos", label: "Cursos e certificados" },
  { id: "rh", label: "Documentos de RH" },
];

function larguraMenuLateral(): number {
  const menu = document.querySelector<HTMLElement>("[data-menu-lateral]");
  if (!menu) return 0;
  const estilo = getComputedStyle(menu);
  if (estilo.display === "none" || estilo.visibility === "hidden") return 0;
  return menu.getBoundingClientRect().width;
}

function periodosVisaoGestao(params: {
  periodos: AlocacaoRegistro[];
  obras: ObraRegistro[];
  plataformas: PlataformaRegistro[];
  hoje: string;
  liberacoesAbertas: { obraId: string; colaboradorId: string }[];
  colaboradorId: string;
}): PeriodoFichaVisao[] {
  return params.periodos.map((alocacao) => {
    const obra = params.obras.find((item) => item.id === alocacao.obraId);
    const situacao = situacaoPeriodoAlocacao(alocacao, params.hoje);
    const plataformaId = plataformaDaObra(params.obras, alocacao.obraId);
    const liberado =
      situacao === "encerrada"
        ? null
        : params.liberacoesAbertas.some(
            (item) => item.obraId === alocacao.obraId && item.colaboradorId === params.colaboradorId
          );
    return {
      id: alocacao.id,
      obraNome: obra?.nome ?? "Obra",
      plataformaNome: plataformaId
        ? params.plataformas.find((item) => item.id === plataformaId)?.nome ?? "Plataforma"
        : "Sem plataforma",
      inicioAtividades: alocacao.inicioAtividades,
      fimAtividades: alocacao.fimAtividades,
      situacaoLabel: rotuloSituacaoPeriodo(situacao),
      liberado,
    };
  });
}

export function GestaoFichaColaborador({
  colaborador,
  plataformas,
  obras,
  alocacoes,
  hoje,
  liberacoesAbertas,
  cursos,
  certificados,
  documentosRh,
  salvando,
  escBloqueado = false,
  onFechar,
  onEnviar,
  onEncerrarAlocacao,
  onCorrigirDatas,
  onRecarregar,
  onEditarCadastro,
  examesIniciais,
}: {
  colaborador: ClienteColaboradorLinha;
  plataformas: PlataformaRegistro[];
  obras: ObraRegistro[];
  alocacoes: AlocacaoRegistro[];
  hoje: string;
  liberacoesAbertas: { obraId: string; colaboradorId: string }[];
  cursos: CursoCatalogo[];
  certificados: CertificadoRegistro[];
  documentosRh: DocumentoRhRegistro[];
  documentosRhEventos?: DocumentoRhEvento[];
  salvando: boolean;
  escBloqueado?: boolean;
  onFechar: () => void;
  onEnviar: (acao: AcaoGestaoPlataformas) => Promise<boolean> | boolean;
  onEncerrarAlocacao: (alocacao: AlocacaoRegistro) => void;
  onCorrigirDatas: (alocacao: AlocacaoRegistro) => void;
  onRecarregar: (painel: { escopo?: { clienteId: string } }) => void;
  onEditarCadastro: () => void;
  examesIniciais?: {
    proximos: ExameLinha[];
    realizados: ExameLinha[];
  };
}) {
  const tituloId = useId();
  const dialogRef = useRef<HTMLElement>(null);
  const fecharRef = useRef<HTMLButtonElement>(null);
  const [aba, setAba] = useState<AbaFicha>("obras");
  const [escolhendoObras, setEscolhendoObras] = useState(false);
  const [obrasEscolhidas, setObrasEscolhidas] = useState<string[]>([]);
  const [inicioVinculo, setInicioVinculo] = useState("");
  const [fimVinculo, setFimVinculo] = useState("");
  const [cursoId, setCursoId] = useState("");
  const [realizadoEm, setRealizadoEm] = useState("");
  const [validade, setValidade] = useState("");
  const [proximos, setProximos] = useState<ExameLinha[]>(examesIniciais?.proximos ?? []);
  const [realizados, setRealizados] = useState<ExameLinha[]>(examesIniciais?.realizados ?? []);
  const [atendimentos, setAtendimentos] = useState<{
    proximos: AtendimentoFichaPortal[];
    historico: AtendimentoFichaPortal[];
  } | null>(null);
  const [esocial, setEsocial] = useState<EventoEsocialLinha[]>([]);
  const [examesEstado, setExamesEstado] = useState<"idle" | "carregando" | "ok" | "falha">(
    examesIniciais ? "ok" : "idle"
  );
  const [examesErro, setExamesErro] = useState("");
  const [examesPedido, setExamesPedido] = useState(0);
  const examesProntosRef = useRef(Boolean(examesIniciais));
  const [versaoMenu, setVersaoMenu] = useState(0);
  const caixa = useMemo(() => {
    if (typeof window === "undefined") return null;
    return caixaFichaNoConteudo({
      larguraJanela: window.innerWidth,
      larguraMenu: larguraMenuLateral(),
    });
  }, [versaoMenu, colaborador.id]);

  useEffect(() => {
    setAba("obras");
    setEscolhendoObras(false);
    setObrasEscolhidas([]);
    setInicioVinculo("");
    setFimVinculo("");
    setCursoId("");
    setRealizadoEm("");
    setValidade("");
    setAtendimentos(null);
    setEsocial([]);
    setExamesPedido(0);
    examesProntosRef.current = Boolean(examesIniciais);
    if (!examesIniciais) {
      setProximos([]);
      setRealizados([]);
      setExamesEstado("idle");
      setExamesErro("");
    } else {
      setProximos(examesIniciais.proximos);
      setRealizados(examesIniciais.realizados);
      setExamesEstado("ok");
      setExamesErro("");
    }
    fecharRef.current?.focus();
  }, [colaborador.id, examesIniciais]);

  useEffect(() => {
    const anterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = anterior;
    };
  }, []);

  useEffect(() => {
    const atualizar = () => setVersaoMenu((valor) => valor + 1);
    const menu = document.querySelector<HTMLElement>("[data-menu-lateral]");
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(atualizar) : null;
    if (menu && observer) observer.observe(menu);
    window.addEventListener("resize", atualizar);
    const media = window.matchMedia("(min-width: 850px)");
    media.addEventListener("change", atualizar);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", atualizar);
      media.removeEventListener("change", atualizar);
    };
  }, []);

  useEffect(() => {
    function aoTeclar(event: KeyboardEvent) {
      if (event.key !== "Escape" || escBloqueado || previaDocumentoRhAberta() || confirmacaoDocumentoRhAberta()) return;
      event.preventDefault();
      onFechar();
    }
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [escBloqueado, onFechar]);

  const precisaExames = aba === "agendamentos" || aba === "asos" || aba === "esocial";

  useEffect(() => {
    if (examesIniciais || !precisaExames || examesProntosRef.current) return;
    let ativo = true;
    const pedido = colaborador.id;
    setExamesEstado("carregando");
    setExamesErro("");
    void fetch(
      `/api/gestao-plataformas/exames?colaboradorId=${encodeURIComponent(colaborador.id)}`,
      { cache: "no-store" }
    )
      .then(async (resposta) => {
        const json = (await resposta.json()) as {
          proximos?: ExameLinha[];
          realizados?: ExameLinha[];
          atendimentos?: { proximos?: AtendimentoFichaPortal[]; historico?: AtendimentoFichaPortal[] };
          esocial?: EventoEsocialLinha[];
          error?: string;
        };
        if (!ativo || pedido !== colaborador.id) return;
        if (!resposta.ok) {
          examesProntosRef.current = false;
          setExamesEstado("falha");
          setExamesErro(json.error || "Não foi possível carregar os agendamentos.");
          return;
        }
        setProximos(json.proximos ?? []);
        setRealizados(json.realizados ?? []);
        setAtendimentos({
          proximos: json.atendimentos?.proximos ?? [],
          historico: json.atendimentos?.historico ?? [],
        });
        setEsocial(json.esocial ?? []);
        examesProntosRef.current = true;
        setExamesEstado("ok");
      })
      .catch(() => {
        if (!ativo || pedido !== colaborador.id) return;
        examesProntosRef.current = false;
        setExamesEstado("falha");
        setExamesErro("Não foi possível carregar os agendamentos.");
      });
    return () => {
      ativo = false;
    };
  }, [colaborador.id, examesIniciais, precisaExames, examesPedido]);

  const daPessoa = alocacoes.filter((item) => item.colaboradorId === colaborador.id);
  const abertas = daPessoa.filter((item) => alocacaoEmAndamento(item, hoje));
  const historico = daPessoa.filter((item) => !alocacaoEmAndamento(item, hoje));
  const obrasDisponiveis = obrasDisponiveisParaColaborador({
    colaboradorId: colaborador.id,
    obras,
    alocacoes,
    hoje,
  });
  const obrasDisponiveisIds = obrasDisponiveis.map((obra) => obra.id).join("\n");
  useEffect(() => {
    const permitidas = new Set(obrasDisponiveisIds.split("\n").filter(Boolean));
    setObrasEscolhidas((atual) => atual.filter((id) => permitidas.has(id)));
  }, [obrasDisponiveisIds]);
  const alocacaoPorId = new Map(daPessoa.map((item) => [item.id, item]));
  const periodosAbertos = periodosVisaoGestao({
    periodos: abertas,
    obras,
    plataformas,
    hoje,
    liberacoesAbertas,
    colaboradorId: colaborador.id,
  });
  const periodosHistorico = periodosVisaoGestao({
    periodos: historico,
    obras,
    plataformas,
    hoje,
    liberacoesAbertas,
    colaboradorId: colaborador.id,
  });
  const certificadosPessoa = certificados.filter(
    (item) => item.colaboradorId === colaborador.id
  );
  const documentosPessoa = documentosRh.filter(
    (item) => item.colaboradorId === colaborador.id
  );
  const agendamentosAso = [...proximos, ...realizados].map((item) => ({
    id: item.id,
    tipoExame: item.tipoExame,
    dataIso: item.dataIso ?? null,
    situacao: item.situacao,
  }));
  const documentosAsoFonte = documentosPessoa.map((doc) => ({
    id: doc.id,
    agendamentoId: doc.agendamentoId ?? null,
    arquivoNome: doc.arquivoNome,
    vigente: doc.vigente,
    temArquivo: Boolean(doc.arquivoPath),
    removidoEm: doc.removidoEm ?? null,
    substituidoEm: doc.substituidoEm ?? null,
    enviadoEm: doc.enviadoEm ?? null,
    enviadoPor: doc.enviadoPor ?? null,
    origem: doc.origem ?? null,
  }));
  const linhasAsoAssinado = montarLinhasAsoAssinadoFicha({
    agendamentos: agendamentosAso,
    documentos: documentosAsoFonte,
  });
  const opcoesAsoAssinado = opcoesVinculoAsoAssinado({
    agendamentos: agendamentosAso,
    documentos: documentosAsoFonte,
  });

  async function enviarArquivo(tipo: "certificado" | "rh", arquivo: File) {
    const dados = new FormData();
    dados.set("tipo", tipo);
    dados.set("colaboradorId", colaborador.id);
    dados.set("arquivo", arquivo);
    dados.set("cursoId", cursoId);
    dados.set("realizadoEm", realizadoEm);
    dados.set("validade", validade);
    const resposta = await fetch("/api/gestao-plataformas/anexos", {
      method: "POST",
      body: dados,
    });
    const json = (await resposta.json()) as { error?: string; escopo?: { clienteId: string } };
    if (!resposta.ok) {
      window.alert(json.error || "Não foi possível guardar o arquivo.");
      return;
    }
    onRecarregar(json);
  }

  async function abrirArquivo(tipo: "certificado" | "rh", id: string) {
    const resposta = await fetch(
      `/api/gestao-plataformas/anexos?tipo=${tipo}&id=${encodeURIComponent(id)}`
    );
    const json = (await resposta.json()) as { url?: string; error?: string };
    if (!resposta.ok || !json.url) {
      window.alert(json.error || "Não foi possível abrir o arquivo.");
      return;
    }
    window.open(json.url, "_blank", "noopener,noreferrer");
  }

  if (!caixa) return null;

  const painel = (
    <section
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={tituloId}
      className="relative z-[71] flex h-[90dvh] max-w-[1400px] flex-col overflow-hidden rounded-none bg-[#F3F6FD] shadow-2xl sidebar:rounded-2xl"
      style={{ width: caixa.largura, height: "90dvh", marginLeft: caixa.esquerda }}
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
            onClick={onFechar}
          >
            ×
          </button>
        </header>

        <div className="shrink-0 space-y-4 px-4 sm:px-5">
          <FichaIdentificacaoCard colaborador={colaborador} onEditarCadastro={onEditarCadastro} />

          <div role="tablist" aria-label="Seções da ficha" className="flex gap-2 overflow-x-auto pb-1">
            {ABAS.map((item) => {
              const ativa = aba === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  id={`ficha-aba-${item.id}`}
                  aria-selected={ativa}
                  aria-controls={`ficha-painel-${item.id}`}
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

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden break-words px-4 pb-6 pt-4 sm:px-5">
          {aba === "obras" ? (
            <div role="tabpanel" id="ficha-painel-obras" aria-labelledby="ficha-aba-obras">
              <FichaSecaoObrasVinculadas
                acaoPrincipal={
                  <button
                    type="button"
                    className="rounded-xl bg-[#4945FF] px-4 py-2 text-sm font-semibold text-white shadow-md"
                    onClick={() => setEscolhendoObras((atual) => !atual)}
                  >
                    Vincular a obras
                  </button>
                }
                formularioVinculo={
                  escolhendoObras ? (
                    <form
                      className="mt-3 space-y-2 rounded-xl border border-[#DCE5F4] p-3"
                      onSubmit={(event) => {
                        event.preventDefault();
                        if (obrasEscolhidas.length === 0 || !inicioVinculo) return;
                        const escolhidas = obrasEscolhidas;
                        void Promise.resolve(
                          onEnviar({
                            acao: "vincular",
                            colaboradorId: colaborador.id,
                            obraIds: escolhidas,
                            inicioAtividades: inicioVinculo,
                            fimAtividades: fimVinculo || null,
                          })
                        ).then((ok) => {
                          if (ok === false) return;
                          setObrasEscolhidas((atual) => atual.filter((id) => !escolhidas.includes(id)));
                          setInicioVinculo("");
                          setFimVinculo("");
                          setEscolhendoObras(false);
                        });
                      }}
                    >
                      {obrasDisponiveis.length === 0 ? (
                        <p className="text-sm text-slate-500">Não há outras obras para vincular.</p>
                      ) : (
                        obrasDisponiveis.map((obra) => (
                          <label key={obra.id} className="flex items-center gap-2 text-sm text-[#101D4A]">
                            <input
                              type="checkbox"
                              checked={obrasEscolhidas.includes(obra.id)}
                              onChange={() =>
                                setObrasEscolhidas((atual) =>
                                  atual.includes(obra.id)
                                    ? atual.filter((id) => id !== obra.id)
                                    : [...atual, obra.id]
                                )
                              }
                            />
                            {obra.nome}
                            <span className="text-slate-500">
                              ·{" "}
                              {obra.plataformaId
                                ? plataformas.find((item) => item.id === obra.plataformaId)?.nome ?? "Plataforma"
                                : "Sem plataforma"}
                            </span>
                          </label>
                        ))
                      )}
                      <label className="block text-xs font-medium text-slate-600">
                        Início das atividades
                        <input
                          className={`${INPUT} mt-1`}
                          type="date"
                          required
                          value={inicioVinculo}
                          onChange={(event) => setInicioVinculo(event.target.value)}
                        />
                      </label>
                      <label className="block text-xs font-medium text-slate-600">
                        Fim das atividades
                        <input
                          className={`${INPUT} mt-1`}
                          type="date"
                          value={fimVinculo}
                          onChange={(event) => setFimVinculo(event.target.value)}
                        />
                      </label>
                      <button
                        type="submit"
                        className="rounded-xl bg-[#4945FF] px-4 py-2 text-sm font-semibold text-white shadow-md disabled:opacity-60"
                        disabled={salvando || obrasEscolhidas.length === 0 || !inicioVinculo}
                      >
                        Confirmar vínculo
                      </button>
                    </form>
                  ) : null
                }
                filhos={
                  <>
                    <FichaListaPeriodosObras
                      titulo="Obras atuais"
                      periodos={periodosAbertos}
                      vazio="Sem obra atual"
                      onAjustarDatas={(periodoId) => {
                        const alocacao = alocacaoPorId.get(periodoId);
                        if (alocacao) onCorrigirDatas(alocacao);
                      }}
                      onEncerrarAlocacao={(periodoId) => {
                        const alocacao = alocacaoPorId.get(periodoId);
                        if (alocacao) onEncerrarAlocacao(alocacao);
                      }}
                    />
                    <FichaListaPeriodosObras
                      titulo="Histórico de obras"
                      periodos={periodosHistorico}
                      vazio="Nenhuma obra anterior"
                      onAjustarDatas={(periodoId) => {
                        const alocacao = alocacaoPorId.get(periodoId);
                        if (alocacao) onCorrigirDatas(alocacao);
                      }}
                      onEncerrarAlocacao={(periodoId) => {
                        const alocacao = alocacaoPorId.get(periodoId);
                        if (alocacao) onEncerrarAlocacao(alocacao);
                      }}
                    />
                  </>
                }
              />
            </div>
          ) : null}

          {aba === "agendamentos" ? (
            <div role="tabpanel" id="ficha-painel-agendamentos" aria-labelledby="ficha-aba-agendamentos" className="space-y-3">
              {examesEstado === "carregando" ? (
                <p className="text-sm text-slate-500">Carregando agendamentos…</p>
              ) : null}
              {examesEstado === "falha" ? (
                <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
                  <p>{examesErro}</p>
                  <button
                    type="button"
                    className="mt-2 rounded-xl border border-rose-300 bg-white px-3 py-1.5 text-sm font-medium text-rose-800"
                    onClick={() => {
                      examesProntosRef.current = false;
                      setExamesEstado("idle");
                      setExamesPedido((valor) => valor + 1);
                    }}
                  >
                    Tentar novamente
                  </button>
                </div>
              ) : null}
              {examesEstado === "ok" ? (
                atendimentos ? (
                  <PortalAgendamentosFicha proximos={atendimentos.proximos} historico={atendimentos.historico} />
                ) : (
                  <div className="space-y-3">
                    <section className="rounded-2xl border border-[#DCE5F4] border-t-[3px] border-t-[#C89219] bg-white p-4 shadow-sm">
                      <h3 className="font-semibold text-[#101D4A]">Próximos agendamentos</h3>
                      {proximos.length === 0 ? (
                        <p className="mt-2 text-sm text-slate-500">Nenhum agendamento futuro para este colaborador.</p>
                      ) : null}
                      <ul className="mt-2 space-y-2">
                        {proximos.map((exame) => (
                          <li key={exame.id} className="text-sm text-[#101D4A]">
                            {exame.dataLabel} · {exame.tipoExame} · {exame.situacao}
                          </li>
                        ))}
                      </ul>
                    </section>
                    <section className="rounded-2xl border border-[#DCE5F4] border-t-[3px] border-t-[#C89219] bg-white p-4 shadow-sm">
                      <h3 className="font-semibold text-[#101D4A]">Histórico</h3>
                      {realizados.length === 0 ? (
                        <p className="mt-2 text-sm text-slate-500">Nenhum atendimento no histórico.</p>
                      ) : null}
                      <ul className="mt-2 space-y-2">
                        {realizados.map((exame) => (
                          <li key={exame.id} className="text-sm text-[#101D4A]">
                            {exame.dataLabel} · {exame.tipoExame} · {exame.situacao}
                          </li>
                        ))}
                      </ul>
                    </section>
                  </div>
                )
              ) : null}
            </div>
          ) : null}

          {aba === "esocial" ? (
            <section
              role="tabpanel"
              id="ficha-painel-esocial"
              aria-labelledby="ficha-aba-esocial"
              className="rounded-2xl border border-[#E6EAF2] bg-white p-4"
            >
              <h3 className="font-semibold text-[#101D4A]">Eventos de SST transmitidos</h3>
              {examesEstado === "carregando" ? (
                <p className="mt-3 text-sm text-slate-500">Carregando eSocial…</p>
              ) : null}
              {examesEstado === "falha" ? (
                <p className="mt-3 text-sm text-rose-700">{examesErro || "Não foi possível carregar o eSocial."}</p>
              ) : null}
              {examesEstado === "ok" ? (
                <ul className="mt-3 space-y-3">
                  {esocial.map((evento) => (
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
                  {esocial.length === 0 ? (
                    <li className="text-sm text-slate-500">Nenhum evento transmitido com sucesso.</li>
                  ) : null}
                </ul>
              ) : null}
            </section>
          ) : null}

          {aba === "cursos" ? (
            <section
              role="tabpanel"
              id="ficha-painel-cursos"
              aria-labelledby="ficha-aba-cursos"
              className="space-y-3 rounded-2xl border border-[#DCE5F4] border-t-[3px] border-t-[#C89219] bg-white p-4 shadow-sm"
            >
              <h3 className="font-semibold text-[#101D4A]">Cursos e certificados</h3>
              <form
                className="grid gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const arquivo = (event.currentTarget.elements.namedItem("certificado") as HTMLInputElement)
                    .files?.[0];
                  if (!arquivo) return;
                  void enviarArquivo("certificado", arquivo);
                  event.currentTarget.reset();
                  setCursoId("");
                  setRealizadoEm("");
                  setValidade("");
                }}
              >
                <select className={INPUT} value={cursoId} onChange={(event) => setCursoId(event.target.value)} required>
                  <option value="">Curso do catálogo</option>
                  {cursos.filter(cursoAtivo).map((curso) => (
                    <option key={curso.id} value={curso.id}>
                      {curso.nome}
                    </option>
                  ))}
                </select>
                <input className={INPUT} type="date" value={realizadoEm} onChange={(event) => setRealizadoEm(event.target.value)} required aria-label="Data de realização" />
                <input className={INPUT} type="date" value={validade} onChange={(event) => setValidade(event.target.value)} aria-label="Validade" />
                <input className={INPUT} name="certificado" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required aria-label="Certificado" />
                <button type="submit" className="rounded-xl bg-[#4945FF] px-4 py-2 text-sm font-semibold text-white shadow-md disabled:opacity-60" disabled={salvando}>
                  Registrar treinamento
                </button>
              </form>
              <ul className="space-y-2">
                {certificadosPessoa.map((item) => {
                  const curso = cursos.find((cursoItem) => cursoItem.id === item.cursoId);
                  return (
                    <li key={item.id} className="rounded-xl border border-[#DCE5F4] px-3 py-2 text-sm">
                      <p className="font-semibold text-[#101D4A]">{curso?.nome ?? "Curso"}</p>
                      <p className="text-xs text-slate-500">
                        {formatDateIsoToBR(item.realizadoEm)}
                        {item.validade ? ` · validade ${formatDateIsoToBR(item.validade)}` : " · validade não informada"}
                      </p>
                      {item.arquivoPath ? (
                        <button type="button" className="btn mt-2" onClick={() => void abrirArquivo("certificado", item.id)}>
                          Abrir certificado
                        </button>
                      ) : null}
                    </li>
                  );
                })}
                {certificadosPessoa.length === 0 ? (
                  <li className="text-sm text-slate-500">Nenhum curso registrado nesta ficha.</li>
                ) : null}
              </ul>
            </section>
          ) : null}

          {aba === "asos" ? (
            <section
              role="tabpanel"
              id="ficha-painel-asos"
              aria-labelledby="ficha-aba-asos"
              className="space-y-3 rounded-2xl border border-[#DCE5F4] border-t-[3px] border-t-[#C89219] bg-white p-4 shadow-sm"
            >
              {examesEstado === "carregando" ? (
                <p className="text-sm text-slate-500">Carregando ASOs…</p>
              ) : examesEstado === "falha" ? (
                <p className="text-sm text-rose-700">{examesErro || "Não foi possível carregar os ASOs."}</p>
              ) : (
                <PainelAsosAssinados
                  modo="interno"
                  linhas={linhasAsoAssinado}
                  salvando={salvando}
                  onEnviar={async (envio) => {
                    const resultado = await postarDocumentoRhGestao(colaborador.id, envio);
                    if (resultado.json) onRecarregar(resultado.json);
                    return resultado.erro;
                  }}
                  onAbrir={abrirDocumentoRhGestao}
                  onRemover={async (id) => {
                    const resultado = await removerDocumentoRhGestao(id);
                    if (resultado.json) onRecarregar(resultado.json);
                    return resultado.erro;
                  }}
                />
              )}
            </section>
          ) : null}

          {aba === "rh" ? (
            <section
              role="tabpanel"
              id="ficha-painel-rh"
              aria-labelledby="ficha-aba-rh"
              className="space-y-3 rounded-2xl border border-[#DCE5F4] border-t-[3px] border-t-[#C89219] bg-white p-4 shadow-sm"
            >
              <h3 className="font-semibold text-[#101D4A]">Documentos de RH</h3>
              <ListaDocumentosRh
                modo="interno"
                documentos={documentosPessoa.map(visaoDocumentoRh)}
                opcoesAsoAssinado={opcoesAsoAssinado}
                salvando={salvando}
                onEnviar={async (envio) => {
                  const resultado = await postarDocumentoRhGestao(colaborador.id, envio);
                  if (resultado.json) onRecarregar(resultado.json);
                  return resultado.erro;
                }}
                onAbrir={abrirDocumentoRhGestao}
                onRemover={async (id) => {
                  const resultado = await removerDocumentoRhGestao(id);
                  if (resultado.json) onRecarregar(resultado.json);
                  return resultado.erro;
                }}
                onConferir={async (id) => {
                  const ok = await onEnviar({ acao: "conferir_documento", id });
                  return ok === false ? "Não foi possível conferir o documento." : null;
                }}
                onPedirReenvio={async (id, observacao) => {
                  const ok = await onEnviar({ acao: "solicitar_reenvio", id, observacao });
                  return ok === false ? "Não foi possível pedir o reenvio." : null;
                }}
                onSolicitar={async (identificacao) => {
                  const ok = await onEnviar({
                    acao: "solicitar_documento",
                    colaboradorId: colaborador.id,
                    identificacao,
                  });
                  return ok === false ? "Não foi possível solicitar o documento." : null;
                }}
                onMarcarNaoAplicavel={async (categoria) => {
                  if (categoria !== "cnh") return "Categoria inválida.";
                  const ok = await onEnviar({
                    acao: "marcar_documento_nao_aplicavel",
                    colaboradorId: colaborador.id,
                    categoria: "cnh",
                  });
                  return ok === false ? "Não foi possível marcar a CNH como não se aplica." : null;
                }}
              />
            </section>
          ) : null}
        </div>
    </section>
  );

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center">
      <button type="button" className="absolute inset-0 bg-black/45" aria-label="Fechar ficha" onClick={onFechar} />
      {painel}
    </div>,
    document.body
  );
}
