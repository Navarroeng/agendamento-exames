"use client";

import { useId, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ACCEPT_ANEXO_RH,
  LIMITE_ANEXO_RH_TEXTO,
  formatarDataHoraRh,
  rotuloOrigemDocumentoRh,
  validarAnexoDocumentoRh,
  type EnvioDocumentoRh,
  type ResultadoUrlRh,
} from "@/lib/documentos-rh";
import type { LinhaAsoAssinadoFicha } from "@/lib/aso-assinado-ficha";
import { baixarArquivoRh, PreviaDocumentoRh, type PedidoPreviaRh } from "@/components/documentos-rh/PreviaDocumentoRh";
import {
  BOTAO_PRI,
  BOTAO_SEC,
  BotaoBaixar,
  BotaoVisualizar,
  DataComIcone,
  Etiqueta,
  IconUploadMini,
  IconeDocumentoSuave,
  MenuAcoes,
} from "@/components/documentos-rh/ui-ficha-docs";
import { IconFileText } from "@/components/ui/icons/OutlineIcons";

export function PainelAsosAssinados({
  modo = "interno",
  linhas,
  publicados = [],
  salvando = false,
  onEnviar,
  onAbrir,
  onRemover,
  onBaixarPublicado,
}: {
  modo?: "portal" | "interno";
  linhas: LinhaAsoAssinadoFicha[];
  publicados?: { id: string; tipoExame: string; data: string; arquivoNome: string }[];
  salvando?: boolean;
  onEnviar?: (envio: EnvioDocumentoRh) => Promise<string | null>;
  onAbrir: (id: string, baixar: boolean) => Promise<ResultadoUrlRh>;
  onRemover?: (id: string) => Promise<string | null>;
  onBaixarPublicado?: (id: string) => void;
}) {
  const somenteConsulta = modo === "portal";
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [previa, setPrevia] = useState<PedidoPreviaRh | null>(null);
  const [cicloPrevia, setCicloPrevia] = useState(0);
  const [remocao, setRemocao] = useState<{ id: string; nome: string } | null>(null);
  const focoPrevia = useRef<HTMLElement | null>(null);
  const focoRemocao = useRef<HTMLElement | null>(null);

  async function enviar(chave: string, arquivo: File, envio: Omit<EnvioDocumentoRh, "arquivo">) {
    if (!onEnviar) return;
    const erroLocal = validarAnexoDocumentoRh({
      nome: arquivo.name,
      tipo: arquivo.type,
      tamanho: arquivo.size,
    });
    if (erroLocal) {
      setErros((atual) => ({ ...atual, [chave]: erroLocal }));
      return;
    }
    setOcupado(chave);
    setErros((atual) => {
      const proximo = { ...atual };
      delete proximo[chave];
      return proximo;
    });
    try {
      const erro = await onEnviar({ ...envio, arquivo });
      if (erro) setErros((atual) => ({ ...atual, [chave]: erro }));
    } catch (falha: unknown) {
      setErros((atual) => ({
        ...atual,
        [chave]: falha instanceof Error ? falha.message : "Não foi possível enviar o arquivo.",
      }));
    } finally {
      setOcupado(null);
    }
  }

  async function baixar(chave: string, id: string, nome: string) {
    try {
      const resultado = await onAbrir(id, true);
      if (resultado.url === null) {
        setErros((atual) => ({ ...atual, [chave]: resultado.erro }));
        return;
      }
      baixarArquivoRh(resultado.url, nome);
    } catch (falha: unknown) {
      setErros((atual) => ({
        ...atual,
        [chave]: falha instanceof Error ? falha.message : "Não foi possível baixar o arquivo.",
      }));
    }
  }

  async function confirmarRemocao(id: string) {
    if (!onRemover) return;
    const chave = `aso:remover:${id}`;
    setOcupado(chave);
    try {
      const erro = await onRemover(id);
      if (erro) setErros((atual) => ({ ...atual, [chave]: erro }));
      else if (previa?.id === id) setPrevia(null);
      setRemocao(null);
      focoRemocao.current?.focus();
    } catch (falha: unknown) {
      setErros((atual) => ({
        ...atual,
        [chave]: falha instanceof Error ? falha.message : "Não foi possível remover o arquivo.",
      }));
      setRemocao(null);
      focoRemocao.current?.focus();
    } finally {
      setOcupado(null);
    }
  }

  return (
    <div className="space-y-5">
      {somenteConsulta ? null : <p className="text-[12px] text-slate-500">{LIMITE_ANEXO_RH_TEXTO}</p>}

      <section className="space-y-3">
        <h3 className="text-[15px] font-semibold text-[#101D4A]">ASOs por atendimento</h3>
        {linhas.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#E6EAF2] px-3 py-6 text-center text-sm text-slate-500">
            Nenhum agendamento ocupacional com ASO esperado.
          </p>
        ) : (
          <ul className="space-y-3">
            {linhas.map((linha) => {
              const chave = `aso:${linha.chave}`;
              const meta = [
                linha.enviadoPor?.trim() || null,
                rotuloOrigemDocumentoRh(linha.origem),
                linha.enviadoEm ? formatarDataHoraRh(linha.enviadoEm) : null,
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <li
                  key={linha.chave}
                  className="rounded-xl border border-[#E6EAF2] bg-white px-3 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <IconeDocumentoSuave />
                      <div className="min-w-0 flex-1">
                        <p className="text-[14px] font-semibold leading-snug text-[#101D4A]">
                          ASO · {linha.tipoExame}
                        </p>
                        <DataComIcone texto={linha.dataLabel} />
                        {linha.arquivoNome ? (
                          <button
                            type="button"
                            className="mt-1 break-words text-left text-[13px] font-medium text-[#101D4A] hover:underline"
                            onClick={(event) => {
                              if (!linha.documentoId) return;
                              focoPrevia.current = event.currentTarget;
                              setCicloPrevia((valor) => valor + 1);
                              setPrevia({
                                id: linha.documentoId,
                                nome: linha.arquivoNome || `ASO · ${linha.tipoExame}`,
                                categoria: "ASO Assinado",
                              });
                            }}
                          >
                            {linha.arquivoNome}
                          </button>
                        ) : null}
                        {meta ? <p className="mt-0.5 text-[12px] text-slate-500">{meta}</p> : null}
                        {erros[chave] || erros[`aso:remover:${linha.documentoId ?? ""}`] ? (
                          <p className="mt-1 text-[12px] text-rose-700" role="alert">
                            {erros[chave] || erros[`aso:remover:${linha.documentoId ?? ""}`]}
                          </p>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                      <Etiqueta tom={linha.situacao === "aguardando" ? "ambar" : "verde"}>
                        {linha.situacaoLabel}
                      </Etiqueta>
                      {linha.situacao === "aguardando" ? (
                        somenteConsulta ? null : (
                          <label className={`${BOTAO_PRI} cursor-pointer`}>
                            <IconUploadMini />
                            {ocupado === chave ? "Enviando…" : "Anexar ASO assinado"}
                            <input
                              type="file"
                              accept={ACCEPT_ANEXO_RH}
                              className="sr-only"
                              disabled={ocupado !== null || salvando}
                              onChange={(event) => {
                                const arquivo = event.target.files?.[0];
                                event.target.value = "";
                                if (!arquivo) return;
                                void enviar(chave, arquivo, {
                                  categoria: "aso_assinado",
                                  identificacao: "",
                                  substituirId: null,
                                  documentoId: null,
                                  agendamentoId: linha.agendamentoId,
                                });
                              }}
                            />
                          </label>
                        )
                      ) : (
                        <>
                          <BotaoVisualizar
                            disabled={!linha.documentoId || ocupado !== null || salvando}
                            onClick={(gatilho) => {
                              if (!linha.documentoId) return;
                              focoPrevia.current = gatilho;
                              setCicloPrevia((valor) => valor + 1);
                              setPrevia({
                                id: linha.documentoId,
                                nome: linha.arquivoNome || `ASO · ${linha.tipoExame}`,
                                categoria: "ASO Assinado",
                              });
                            }}
                          />
                          <BotaoBaixar
                            disabled={!linha.documentoId || ocupado !== null || salvando}
                            onClick={() => {
                              if (!linha.documentoId) return;
                              void baixar(chave, linha.documentoId, linha.arquivoNome || "aso-assinado");
                            }}
                          />
                          {somenteConsulta ? null : (
                            <MenuAcoes
                              disabled={!linha.documentoId || ocupado !== null || salvando}
                              itens={[
                                {
                                  id: "substituir",
                                  rotulo: ocupado === `sub:${chave}` ? "Enviando…" : "Substituir",
                                  arquivo: true,
                                  accept: ACCEPT_ANEXO_RH,
                                  disabled: !linha.documentoId || ocupado !== null || salvando,
                                  onClick: () => undefined,
                                  onArquivo: (arquivo) => {
                                    if (!linha.documentoId) return;
                                    void enviar(`sub:${chave}`, arquivo, {
                                      categoria: "aso_assinado",
                                      identificacao: "",
                                      substituirId: linha.documentoId,
                                      documentoId: null,
                                      agendamentoId: linha.agendamentoId,
                                    });
                                  },
                                },
                                {
                                  id: "remover",
                                  rotulo: "Remover",
                                  perigo: true,
                                  disabled: !linha.documentoId || ocupado !== null || salvando,
                                  onClick: () => {
                                    if (!linha.documentoId) return;
                                    focoRemocao.current = document.activeElement as HTMLElement;
                                    setRemocao({
                                      id: linha.documentoId,
                                      nome: linha.arquivoNome || `ASO · ${linha.tipoExame}`,
                                    });
                                  },
                                },
                              ]}
                            />
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {onBaixarPublicado ? (
        <section className="space-y-3">
          <h3 className="text-[15px] font-semibold text-[#101D4A]">ASOs emitidos</h3>
          {publicados.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-3 py-6 text-center">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-[#F4EBD7] text-[#8A6A1F]">
                <IconFileText size={18} />
              </span>
              <p className="text-sm text-slate-500">Nenhum ASO emitido disponibilizado</p>
            </div>
          ) : (
            <ul className="space-y-3">
              {publicados.map((aso) => (
                <li
                  key={aso.id}
                  className="rounded-xl border border-[#E6EAF2] bg-white px-3 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <IconeDocumentoSuave />
                      <div className="min-w-0">
                        <p className="text-[14px] font-semibold text-[#101D4A]">ASO · {aso.tipoExame}</p>
                        <DataComIcone texto={aso.data || "Data não informada"} />
                        {aso.arquivoNome ? (
                          <p className="mt-1 break-words text-[13px] text-[#101D4A]">{aso.arquivoNome}</p>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                      <Etiqueta tom="azul">Emitido</Etiqueta>
                      <button
                        type="button"
                        className={BOTAO_PRI}
                        onClick={() => onBaixarPublicado(aso.id)}
                      >
                        Baixar PDF
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <PreviaDocumentoRh
        key={previa ? `${previa.id}:${cicloPrevia}` : "sem-previa"}
        pedido={previa}
        solicitar={onAbrir}
        onFechar={() => {
          setPrevia(null);
          focoPrevia.current?.focus();
        }}
      />
      <ConfirmacaoRemocaoAso
        pedido={remocao}
        ocupado={Boolean(remocao && ocupado === `aso:remover:${remocao.id}`)}
        onCancelar={() => {
          setRemocao(null);
          focoRemocao.current?.focus();
        }}
        onConfirmar={() => {
          if (!remocao) return;
          void confirmarRemocao(remocao.id);
        }}
      />
    </div>
  );
}

function ConfirmacaoRemocaoAso({
  pedido,
  ocupado,
  onCancelar,
  onConfirmar,
}: {
  pedido: { id: string; nome: string } | null;
  ocupado: boolean;
  onCancelar: () => void;
  onConfirmar: () => void;
}) {
  const tituloId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelarRef = useRef<HTMLButtonElement>(null);
  const [montado, setMontado] = useState(false);

  useEffect(() => {
    setMontado(true);
  }, []);

  useEffect(() => {
    if (!pedido || !montado) return;
    const anterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    cancelarRef.current?.focus();
    return () => {
      document.body.style.overflow = anterior;
    };
  }, [pedido, montado]);

  useEffect(() => {
    if (!pedido || !montado) return;
    function aoTeclar(event: KeyboardEvent) {
      if (event.key !== "Escape" || ocupado) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      onCancelar();
    }
    window.addEventListener("keydown", aoTeclar, true);
    return () => window.removeEventListener("keydown", aoTeclar, true);
  }, [pedido, montado, ocupado, onCancelar]);

  if (!pedido || !montado) return null;
  return createPortal(
    <div className="fixed inset-0 z-[130] flex items-end justify-center bg-black/55 p-3 sm:items-center" data-confirmacao-rh="">
      <button type="button" className="absolute inset-0" aria-label="Cancelar remoção" disabled={ocupado} onClick={onCancelar} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        className="relative z-10 w-full max-w-md rounded-2xl bg-white p-5 shadow-xl"
      >
        <h2 id={tituloId} className="text-base font-bold text-[#101D4A]">
          Remover arquivo
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          Remover {pedido.nome}? O arquivo deixa esta ficha e nenhuma versão anterior volta a aparecer.
        </p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button ref={cancelarRef} type="button" className={BOTAO_SEC} disabled={ocupado} onClick={onCancelar}>
            Cancelar
          </button>
          <button
            type="button"
            className="inline-flex h-8 items-center rounded-lg bg-[#9f1239] px-3 text-[12px] font-semibold text-white disabled:opacity-60"
            disabled={ocupado}
            onClick={onConfirmar}
          >
            {ocupado ? "Removendo…" : "Remover"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
