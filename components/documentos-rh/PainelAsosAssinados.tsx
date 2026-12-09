"use client";

import { useRef, useState } from "react";
import {
  ACCEPT_ANEXO_RH,
  LIMITE_ANEXO_RH_TEXTO,
  validarAnexoDocumentoRh,
  type EnvioDocumentoRh,
  type ResultadoUrlRh,
} from "@/lib/documentos-rh";
import type { LinhaAsoAssinadoFicha } from "@/lib/aso-assinado-ficha";
import { baixarArquivoRh, PreviaDocumentoRh, type PedidoPreviaRh } from "@/components/documentos-rh/PreviaDocumentoRh";

const BOTAO =
  "rounded-lg border border-[#DCE5F4] bg-white px-2.5 py-1 text-xs font-semibold text-[#101D4A] disabled:opacity-60";
const BOTAO_PRIMARIO =
  "rounded-lg bg-[#4945FF] px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-60";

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
  const focoPrevia = useRef<HTMLElement | null>(null);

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

  async function remover(chave: string, id: string) {
    if (!onRemover) return;
    setOcupado(chave);
    try {
      const erro = await onRemover(id);
      if (erro) setErros((atual) => ({ ...atual, [chave]: erro }));
      else if (previa?.id === id) setPrevia(null);
    } catch (falha: unknown) {
      setErros((atual) => ({
        ...atual,
        [chave]: falha instanceof Error ? falha.message : "Não foi possível remover o arquivo.",
      }));
    } finally {
      setOcupado(null);
    }
  }

  return (
    <div className="space-y-4">
      {somenteConsulta ? null : <p className="text-xs text-slate-500">{LIMITE_ANEXO_RH_TEXTO}</p>}
      <section className="space-y-3">
        <h3 className="font-semibold text-[#101D4A]">ASOs assinados</h3>
        <ul className="divide-y divide-[#E6EAF2] rounded-xl border border-[#E6EAF2]">
          {linhas.map((linha) => {
            const chave = `aso:${linha.chave}`;
            return (
              <li key={linha.chave} className="flex flex-wrap items-start justify-between gap-3 px-3 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#101D4A]">ASO · {linha.tipoExame}</p>
                  <p className="text-xs text-slate-500">Data do exame: {linha.dataLabel}</p>
                  <p className="text-xs text-slate-500">Situação: {linha.situacaoLabel}</p>
                  {linha.arquivoNome ? (
                    <p className="mt-1 break-words text-xs text-[#101D4A]">{linha.arquivoNome}</p>
                  ) : null}
                  {erros[chave] ? (
                    <p className="mt-1 text-xs text-rose-700" role="alert">
                      {erros[chave]}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  {linha.situacao === "aguardando" ? (
                    somenteConsulta ? null : (
                      <label className={`${BOTAO_PRIMARIO} cursor-pointer`}>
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
                      <button
                        type="button"
                        className={BOTAO}
                        disabled={!linha.documentoId || ocupado !== null || salvando}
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
                        Visualizar
                      </button>
                      <button
                        type="button"
                        className={BOTAO}
                        disabled={!linha.documentoId || ocupado !== null || salvando}
                        onClick={() => {
                          if (!linha.documentoId) return;
                          void baixar(chave, linha.documentoId, linha.arquivoNome || "aso-assinado");
                        }}
                      >
                        Baixar
                      </button>
                      {somenteConsulta ? null : (
                        <>
                          <label className={`${BOTAO} cursor-pointer`}>
                            {ocupado === `sub:${chave}` ? "Enviando…" : "Substituir"}
                            <input
                              type="file"
                              accept={ACCEPT_ANEXO_RH}
                              className="sr-only"
                              disabled={!linha.documentoId || ocupado !== null || salvando}
                              onChange={(event) => {
                                const arquivo = event.target.files?.[0];
                                event.target.value = "";
                                if (!arquivo || !linha.documentoId) return;
                                void enviar(`sub:${chave}`, arquivo, {
                                  categoria: "aso_assinado",
                                  identificacao: "",
                                  substituirId: linha.documentoId,
                                  documentoId: null,
                                  agendamentoId: linha.agendamentoId,
                                });
                              }}
                            />
                          </label>
                          <button
                            type="button"
                            className={BOTAO}
                            disabled={!linha.documentoId || ocupado !== null || salvando}
                            onClick={() => {
                              if (!linha.documentoId) return;
                              void remover(chave, linha.documentoId);
                            }}
                          >
                            Remover
                          </button>
                        </>
                      )}
                    </>
                  )}
                </div>
              </li>
            );
          })}
          {linhas.length === 0 ? (
            <li className="px-3 py-3 text-sm text-slate-500">Nenhum agendamento ocupacional com ASO esperado.</li>
          ) : null}
        </ul>
      </section>

      {onBaixarPublicado ? (
        <section className="space-y-3">
          <h3 className="font-semibold text-[#101D4A]">ASOs disponibilizados</h3>
          <ul className="divide-y divide-[#E6EAF2] rounded-xl border border-[#E6EAF2]">
            {publicados.map((aso) => (
              <li key={aso.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-3 text-sm">
                <span>
                  <span className="block font-medium text-[#101D4A]">{aso.tipoExame}</span>
                  <span className="block text-xs text-slate-500">
                    {aso.data || "Data não informada"} · ASO publicado
                  </span>
                </span>
                <button
                  type="button"
                  className={BOTAO_PRIMARIO}
                  onClick={() => onBaixarPublicado(aso.id)}
                >
                  Baixar PDF
                </button>
              </li>
            ))}
            {publicados.length === 0 ? (
              <li className="px-3 py-3 text-sm text-slate-500">Nenhum ASO disponibilizado.</li>
            ) : null}
          </ul>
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
    </div>
  );
}
