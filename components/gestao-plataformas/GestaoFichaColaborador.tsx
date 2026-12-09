"use client";

import { useEffect, useId, useRef, useState } from "react";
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
import type { ClienteColaboradorLinha } from "@/lib/portal-colaboradores";

const INPUT =
  "h-10 w-full rounded-xl border border-[#DCE5F4] bg-white px-3 text-sm text-[#101D4A] outline-none focus:border-[#4945FF]";

type AbaFicha = "obras" | "exames" | "asos" | "cursos" | "rh";

type ExameLinha = {
  id: string;
  dataLabel: string;
  dataIso?: string | null;
  tipoExame: string;
  situacao: string;
};

const ABAS: { id: AbaFicha; label: string }[] = [
  { id: "obras", label: "Obras e plataformas" },
  { id: "exames", label: "Exames" },
  { id: "asos", label: "ASOs" },
  { id: "cursos", label: "Cursos e certificados" },
  { id: "rh", label: "Documentos de RH" },
];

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
  const [examesEstado, setExamesEstado] = useState<"carregando" | "ok" | "falha">(
    examesIniciais ? "ok" : "carregando"
  );
  const [examesErro, setExamesErro] = useState("");

  useEffect(() => {
    setAba("obras");
    setEscolhendoObras(false);
    setObrasEscolhidas([]);
    setInicioVinculo("");
    setFimVinculo("");
    setCursoId("");
    setRealizadoEm("");
    setValidade("");
    fecharRef.current?.focus();
  }, [colaborador.id]);

  useEffect(() => {
    const anterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = anterior;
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

  useEffect(() => {
    if (examesIniciais) return;
    let ativo = true;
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
          error?: string;
        };
        if (!ativo) return;
        if (!resposta.ok) {
          setExamesEstado("falha");
          setExamesErro(json.error || "Não foi possível carregar os exames.");
          return;
        }
        setProximos(json.proximos ?? []);
        setRealizados(json.realizados ?? []);
        setExamesEstado("ok");
      })
      .catch(() => {
        if (!ativo) return;
        setExamesEstado("falha");
        setExamesErro("Não foi possível carregar os exames.");
      });
    return () => {
      ativo = false;
    };
  }, [colaborador.id, examesIniciais]);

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

  return (
    <div className="fixed inset-0 z-40">
      <div className="absolute inset-0 bg-[#101D4A]/40" aria-hidden="true" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        className="absolute inset-0 flex flex-col bg-[#F3F6FD] shadow-2xl sidebar:inset-y-0 sidebar:left-auto sidebar:right-0 sidebar:w-[62%]"
      >
        <header className="flex items-center gap-3 px-4 py-4 sm:px-6">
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

        <div className="flex-1 space-y-4 overflow-y-auto px-4 pb-6 sm:px-6">
          <FichaIdentificacaoCard colaborador={colaborador} onEditarCadastro={onEditarCadastro} />

          <div
            role="tablist"
            aria-label="Seções da ficha"
            className="flex gap-2 overflow-x-auto pb-1 sidebar:grid sidebar:grid-cols-4 sidebar:overflow-visible"
          >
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
                  className={`shrink-0 rounded-xl border px-3 py-2 text-sm sidebar:min-w-0 ${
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

          {aba === "exames" ? (
            <div role="tabpanel" id="ficha-painel-exames" aria-labelledby="ficha-aba-exames" className="space-y-3">
              {examesEstado === "carregando" ? (
                <p className="text-sm text-slate-500">Carregando exames…</p>
              ) : null}
              {examesEstado === "falha" ? (
                <p className="text-sm text-rose-700">{examesErro}</p>
              ) : null}
              <section className="rounded-2xl border border-[#DCE5F4] border-t-[3px] border-t-[#C89219] bg-white p-4 shadow-sm">
                <h3 className="font-semibold text-[#101D4A]">Próximos agendamentos</h3>
                {examesEstado === "ok" && proximos.length === 0 ? (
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
                <h3 className="font-semibold text-[#101D4A]">Exames realizados</h3>
                {examesEstado === "ok" && realizados.length === 0 ? (
                  <p className="mt-2 text-sm text-slate-500">Nenhum exame realizado para este colaborador.</p>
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
      </aside>
    </div>
  );
}
