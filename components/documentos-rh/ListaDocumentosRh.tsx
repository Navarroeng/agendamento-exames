"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SITUACAO_DOCUMENTO_RH_LABEL } from "@/lib/gestao-plataformas";
import type { OpcaoVinculoAsoAssinado } from "@/lib/aso-assinado-ficha";
import {
  ACCEPT_ANEXO_RH,
  LIMITE_ANEXO_RH_TEXTO,
  acoesArquivoDocumentoRh,
  acoesCategoriaDocumentoRh,
  descricaoEnvioRh,
  montarDocumentosRh,
  mensagemOrganizacaoCategoriaRh,
  observacaoVisivelRh,
  rotuloSituacaoArquivoRh,
  validarAnexoDocumentoRh,
  type CategoriaDocumentoRh,
  type DocumentoRhVisao,
  type EnvioDocumentoRh,
  type GrupoDocumentosRh,
  type ResultadoUrlRh,
} from "@/lib/documentos-rh";
import { baixarArquivoRh, PreviaDocumentoRh, type PedidoPreviaRh } from "@/components/documentos-rh/PreviaDocumentoRh";

const BOTAO =
  "rounded-lg border border-[#DCE5F4] bg-white px-2.5 py-1 text-xs font-semibold text-[#101D4A] disabled:opacity-60";
const BOTAO_PRIMARIO =
  "rounded-lg bg-[#4945FF] px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-60";

export function confirmacaoDocumentoRhAberta(): boolean {
  return typeof document !== "undefined" && document.querySelector("[data-confirmacao-rh]") !== null;
}

export function ListaDocumentosRh({
  documentos,
  modo,
  salvando = false,
  opcoesAsoAssinado = [],
  onEnviar,
  onAbrir,
  onRemover,
  onConferir,
  onPedirReenvio,
  onSolicitar,
  onMarcarNaoAplicavel,
}: {
  documentos: DocumentoRhVisao[];
  modo: "interno" | "portal";
  salvando?: boolean;
  opcoesAsoAssinado?: OpcaoVinculoAsoAssinado[];
  onEnviar: (envio: EnvioDocumentoRh) => Promise<string | null>;
  onAbrir: (id: string, baixar: boolean) => Promise<ResultadoUrlRh>;
  onRemover: (id: string) => Promise<string | null>;
  onConferir?: (id: string) => Promise<string | null>;
  onPedirReenvio?: (id: string, observacao: string) => Promise<string | null>;
  onSolicitar?: (identificacao: string) => Promise<string | null>;
  onMarcarNaoAplicavel?: (categoria: CategoriaDocumentoRh) => Promise<string | null>;
}) {
  const lista = montarDocumentosRh(documentos);
  const [chave, setChave] = useState<string | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [outrosNome, setOutrosNome] = useState("");
  const [pedido, setPedido] = useState("");
  const [reenvioId, setReenvioId] = useState<string | null>(null);
  const [reenvioTexto, setReenvioTexto] = useState("");
  const [vinculoAso, setVinculoAso] = useState<string>("");
  const [previa, setPrevia] = useState<PedidoPreviaRh | null>(null);
  const [cicloPrevia, setCicloPrevia] = useState(0);
  const [remocao, setRemocao] = useState<{ id: string; nome: string; categoria: string; unica: boolean } | null>(null);
  const aguardandoAso = opcoesAsoAssinado.filter((item) => item.agendamentoId);
  const precisaEscolherAso = aguardandoAso.length > 1;
  const vinculoUnico = aguardandoAso.length === 1 ? aguardandoAso[0] : null;
  const focoPrevia = useRef<HTMLElement | null>(null);
  const focoRemocao = useRef<HTMLElement | null>(null);
  const listaRef = useRef<HTMLDivElement>(null);
  const rolagemRef = useRef<{ el: HTMLElement; top: number } | null>(null);

  async function enviar(chaveEnvio: string, envio: EnvioDocumentoRh): Promise<boolean> {
    const erroLocal = validarAnexoDocumentoRh({
      nome: envio.arquivo.name,
      tipo: envio.arquivo.type,
      tamanho: envio.arquivo.size,
    });
    if (erroLocal) {
      setErros((atual) => ({ ...atual, [chaveEnvio]: erroLocal }));
      return false;
    }
    setChave(chaveEnvio);
    setErros((atual) => {
      const proximo = { ...atual };
      delete proximo[chaveEnvio];
      return proximo;
    });
    try {
      const erro = await onEnviar(envio);
      if (erro) {
        setErros((atual) => ({ ...atual, [chaveEnvio]: erro }));
        return false;
      }
      return true;
    } catch (falha: unknown) {
      setErros((atual) => ({
        ...atual,
        [chaveEnvio]: falha instanceof Error ? falha.message : "Não foi possível enviar o arquivo.",
      }));
      return false;
    } finally {
      setChave(null);
    }
  }

  function visualizar(arquivo: DocumentoRhVisao, categoria: string, gatilho: HTMLElement) {
    focoPrevia.current = gatilho;
    setCicloPrevia((valor) => valor + 1);
    setPrevia({
      id: arquivo.id,
      nome: arquivo.arquivoNome || categoria,
      categoria,
    });
  }

  function fecharPrevia() {
    setPrevia(null);
    focoPrevia.current?.focus();
  }

  async function baixar(chaveEnvio: string, id: string, nome: string) {
    setErros((atual) => {
      const proximo = { ...atual };
      delete proximo[chaveEnvio];
      return proximo;
    });
    try {
      const resultado = await onAbrir(id, true);
      if (resultado.url === null) {
        const mensagem = resultado.erro;
        setErros((atual) => ({ ...atual, [chaveEnvio]: mensagem }));
        return;
      }
      baixarArquivoRh(resultado.url, nome);
    } catch (falha: unknown) {
      setErros((atual) => ({
        ...atual,
        [chaveEnvio]: falha instanceof Error ? falha.message : "Não foi possível abrir o arquivo.",
      }));
    }
  }

  function guardarRolagem() {
    let pai = listaRef.current?.parentElement ?? null;
    while (pai) {
      const estilo = getComputedStyle(pai);
      if (/(auto|scroll)/.test(estilo.overflowY)) {
        rolagemRef.current = { el: pai, top: pai.scrollTop };
        return;
      }
      pai = pai.parentElement;
    }
  }

  useLayoutEffect(() => {
    const guardada = rolagemRef.current;
    if (!guardada) return;
    guardada.el.scrollTop = guardada.top;
    rolagemRef.current = null;
  }, [documentos]);

  async function confirmarRemocao(id: string) {
    const chaveArquivo = `arquivo:${id}`;
    guardarRolagem();
    setChave(`remover:${id}`);
    setErros((atual) => {
      const proximo = { ...atual };
      delete proximo[chaveArquivo];
      return proximo;
    });
    if (previa?.id === id) fecharPrevia();
    try {
      const erro = await onRemover(id);
      if (erro) {
        rolagemRef.current = null;
        setErros((atual) => ({ ...atual, [chaveArquivo]: erro }));
        setRemocao(null);
        focoRemocao.current?.focus();
        return;
      }
      setRemocao(null);
      focoRemocao.current?.focus();
    } catch (falha: unknown) {
      rolagemRef.current = null;
      setErros((atual) => ({
        ...atual,
        [chaveArquivo]: falha instanceof Error ? falha.message : "Não foi possível remover o arquivo.",
      }));
      setRemocao(null);
      focoRemocao.current?.focus();
    } finally {
      setChave(null);
    }
  }

  return (
    <div ref={listaRef} className="space-y-4">
      <p className="text-xs text-slate-500">{LIMITE_ANEXO_RH_TEXTO}</p>
      <ul className="divide-y divide-[#E6EAF2] rounded-xl border border-[#E6EAF2]">
        {lista.categorias.map((categoria) => (
          <Categoria
            key={categoria.id}
            nome={categoria.nome}
            grupo={categoria}
            chaveAnexar={`anexar:${categoria.id}`}
            ocupado={chave !== null || salvando}
            enviando={chave}
            erros={erros}
            modo={modo}
            reenvioId={reenvioId}
            reenvioTexto={reenvioTexto}
            onReenvioTexto={setReenvioTexto}
            onAbrirReenvio={(id) => {
              setReenvioId(id);
              setReenvioTexto("");
            }}
            vinculoAso={
              categoria.id === "aso_assinado"
                ? {
                    precisaEscolher: precisaEscolherAso,
                    unico: vinculoUnico,
                    opcoes: opcoesAsoAssinado,
                    selecionado: vinculoAso,
                    onSelecionar: setVinculoAso,
                  }
                : null
            }
            onMarcarNaoAplicavel={
              categoria.id === "cnh" && modo === "interno" && onMarcarNaoAplicavel
                ? async () => {
                    const erro = await onMarcarNaoAplicavel("cnh");
                    if (erro) setErros((atual) => ({ ...atual, [`anexar:${categoria.id}`]: erro }));
                  }
                : undefined
            }
            onEnviar={(chaveEnvio, arquivo, substituirId) => {
              if (categoria.id === "aso_assinado" && !substituirId) {
                if (precisaEscolherAso) {
                  if (!vinculoAso) {
                    setErros((atual) => ({
                      ...atual,
                      [chaveEnvio]: "Selecione o atendimento correspondente ao ASO assinado.",
                    }));
                    return;
                  }
                  const semAgendamento = vinculoAso === "sem";
                  void enviar(chaveEnvio, {
                    arquivo,
                    categoria: categoria.id,
                    identificacao: "",
                    substituirId,
                    documentoId: null,
                    agendamentoId: semAgendamento ? null : vinculoAso,
                    semAgendamento,
                  });
                  return;
                }
                void enviar(chaveEnvio, {
                  arquivo,
                  categoria: categoria.id,
                  identificacao: "",
                  substituirId,
                  documentoId: null,
                  agendamentoId: vinculoUnico?.agendamentoId ?? null,
                  semAgendamento: !vinculoUnico,
                });
                return;
              }
              void enviar(chaveEnvio, {
                arquivo,
                categoria: categoria.id,
                identificacao: "",
                substituirId,
                documentoId: null,
              });
            }}
            onVisualizar={(arquivo, gatilho) => visualizar(arquivo, categoria.nome, gatilho)}
            onBaixar={(chaveEnvio, id, nome) => void baixar(chaveEnvio, id, nome)}
            onPedirRemocao={(arquivo, gatilho) => {
              focoRemocao.current = gatilho;
              setRemocao({
                id: arquivo.id,
                nome: arquivo.arquivoNome || categoria.nome,
                categoria: categoria.nome,
                unica: categoria.arquivos.length === 1,
              });
            }}
            onConferir={
              modo === "interno" && onConferir
                ? async (id) => {
                    const erro = await onConferir(id);
                    if (erro) setErros((atual) => ({ ...atual, [`arquivo:${id}`]: erro }));
                  }
                : undefined
            }
            onPedirReenvio={
              modo === "interno" && onPedirReenvio
                ? async (id) => {
                    const erro = await onPedirReenvio(id, reenvioTexto);
                    if (erro) {
                      setErros((atual) => ({ ...atual, [`arquivo:${id}`]: erro }));
                      return;
                    }
                    setReenvioId(null);
                    setReenvioTexto("");
                  }
                : undefined
            }
          />
        ))}
      </ul>

      <section className="space-y-2 border-t border-[#E6EAF2] pt-3">
        <h4 className="text-sm font-semibold text-[#101D4A]">Outros documentos</h4>
        <div className="flex flex-wrap items-center gap-2">
          <input
            className="h-9 min-w-0 flex-1 rounded-lg border border-[#DCE5F4] px-3 text-sm text-[#101D4A] outline-none focus:border-[#4945FF]"
            placeholder="Identificação do documento"
            value={outrosNome}
            onChange={(event) => setOutrosNome(event.target.value)}
            aria-label="Identificação do outro documento"
          />
          <SeletorArquivo
            rotulo={chave === "outros" ? "Enviando…" : "Anexar"}
            ariaLabel="Anexar outro documento"
            disabled={chave !== null || salvando || outrosNome.trim().length < 2}
            primario
            onArquivo={(arquivo) => {
              const identificacao = outrosNome.trim();
              void enviar("outros", {
                arquivo,
                categoria: null,
                identificacao,
                substituirId: null,
                documentoId: null,
              }).then((ok) => {
                if (ok) setOutrosNome("");
              });
            }}
          />
        </div>
        {erros.outros ? <p className="text-xs text-rose-700" role="alert">{erros.outros}</p> : null}
        <Arquivos
          grupo={lista.outros}
          categoria={null}
          nome="Outros documentos"
          ocupado={chave !== null || salvando}
          enviando={chave}
          erros={erros}
          modo={modo}
          reenvioId={reenvioId}
          reenvioTexto={reenvioTexto}
          onReenvioTexto={setReenvioTexto}
          onAbrirReenvio={(id) => {
            setReenvioId(id);
            setReenvioTexto("");
          }}
          onEnviar={(chaveEnvio, arquivo, substituirId) =>
            void enviar(chaveEnvio, {
              arquivo,
              categoria: null,
              identificacao: "",
              substituirId,
              documentoId: null,
            })
          }
          onVisualizar={(arquivo, gatilho) => visualizar(arquivo, "Outros documentos", gatilho)}
          onBaixar={(chaveEnvio, id, nome) => void baixar(chaveEnvio, id, nome)}
          onPedirRemocao={(arquivo, gatilho) => {
            focoRemocao.current = gatilho;
            setRemocao({
              id: arquivo.id,
              nome: arquivo.arquivoNome || "Outros documentos",
              categoria: "Outros documentos",
              unica: lista.outros.arquivos.length === 1,
            });
          }}
          onConferir={
            modo === "interno" && onConferir
              ? async (id) => {
                  const erro = await onConferir(id);
                  if (erro) setErros((atual) => ({ ...atual, [`arquivo:${id}`]: erro }));
                }
              : undefined
          }
          onPedirReenvio={
            modo === "interno" && onPedirReenvio
              ? async (id) => {
                  const erro = await onPedirReenvio(id, reenvioTexto);
                  if (erro) {
                    setErros((atual) => ({ ...atual, [`arquivo:${id}`]: erro }));
                    return;
                  }
                  setReenvioId(null);
                  setReenvioTexto("");
                }
              : undefined
          }
        />
      </section>

      <section className="space-y-2 border-t border-[#E6EAF2] pt-3">
        <h4 className="text-sm font-semibold text-[#101D4A]">Solicitações</h4>
        {modo === "interno" && onSolicitar ? (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const identificacao = pedido.trim();
              if (identificacao.length < 2) return;
              void onSolicitar(identificacao).then((erro) => {
                if (erro) {
                  setErros((atual) => ({ ...atual, solicitar: erro }));
                  return;
                }
                setPedido("");
                setErros((atual) => {
                  const proximo = { ...atual };
                  delete proximo.solicitar;
                  return proximo;
                });
              });
            }}
          >
            <input
              className="h-9 min-w-0 flex-1 rounded-lg border border-[#DCE5F4] px-3 text-sm text-[#101D4A] outline-none focus:border-[#4945FF]"
              placeholder="Documento a solicitar"
              value={pedido}
              onChange={(event) => setPedido(event.target.value)}
              aria-label="Documento a solicitar"
              required
            />
            <button type="submit" className={BOTAO} disabled={salvando || chave !== null}>
              Solicitar documento
            </button>
          </form>
        ) : null}
        {erros.solicitar ? <p className="text-xs text-rose-700" role="alert">{erros.solicitar}</p> : null}
        <ul className="divide-y divide-[#E6EAF2]">
          {lista.solicitacoes.map((item) => {
            const chaveItem = `pedido:${item.id}`;
            return (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2" aria-busy={chave === chaveItem}>
                <div className="min-w-0">
                  <p className="break-words text-sm font-medium text-[#101D4A]">{item.identificacao}</p>
                  <p className="text-xs text-slate-500">{SITUACAO_DOCUMENTO_RH_LABEL[item.situacao]}</p>
                  {item.observacao ? <p className="text-xs text-amber-800">{item.observacao}</p> : null}
                  {erros[chaveItem] ? <p className="text-xs text-rose-700" role="alert">{erros[chaveItem]}</p> : null}
                </div>
                <SeletorArquivo
                  rotulo={chave === chaveItem ? "Enviando…" : "Anexar"}
                  ariaLabel={`Anexar ${item.identificacao}`}
                  disabled={chave !== null || salvando}
                  primario
                  onArquivo={(arquivo) =>
                    void enviar(chaveItem, {
                      arquivo,
                      categoria: null,
                      identificacao: item.identificacao,
                      substituirId: null,
                      documentoId: item.id,
                    })
                  }
                />
              </li>
            );
          })}
          {lista.solicitacoes.length === 0 ? (
            <li className="py-2 text-sm text-slate-500">Nenhuma solicitação em aberto.</li>
          ) : null}
        </ul>
      </section>
      <PreviaDocumentoRh
        key={previa ? `${previa.id}:${cicloPrevia}` : "sem-previa"}
        pedido={previa}
        solicitar={onAbrir}
        onFechar={fecharPrevia}
      />
      <ConfirmacaoRemocaoRh
        pedido={remocao}
        ocupado={chave === (remocao ? `remover:${remocao.id}` : "")}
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

function Categoria({
  nome,
  grupo,
  chaveAnexar,
  vinculoAso,
  onMarcarNaoAplicavel,
  ...acoes
}: {
  nome: string;
  grupo: GrupoDocumentosRh;
  chaveAnexar: string;
  vinculoAso: {
    precisaEscolher: boolean;
    unico: OpcaoVinculoAsoAssinado | null;
    opcoes: OpcaoVinculoAsoAssinado[];
    selecionado: string;
    onSelecionar: (valor: string) => void;
  } | null;
  onMarcarNaoAplicavel?: () => Promise<void>;
} & AcoesArquivo) {
  const acoesCategoria = acoesCategoriaDocumentoRh(grupo.arquivos.length);
  const organizar = mensagemOrganizacaoCategoriaRh(
    grupo.arquivos.map((arquivo) => arquivo.arquivoNome || nome)
  );
  const naoAplicavel = grupo.arquivos.some((arquivo) => arquivo.situacao === "nao_aplicavel");
  return (
    <li className="px-3 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-[#101D4A]">{nome}</p>
          {naoAplicavel ? <p className="text-xs text-slate-500">Não se aplica</p> : null}
          {acoesCategoria.anexar && !naoAplicavel ? <p className="text-xs text-slate-500">Não anexado</p> : null}
          {acoesCategoria.anexar && vinculoAso?.unico ? (
            <p className="text-xs text-slate-500">Vínculo: {vinculoAso.unico.rotulo}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {acoesCategoria.anexar && !naoAplicavel ? (
            <SeletorArquivo
              rotulo={acoes.enviando === chaveAnexar ? "Enviando…" : "Anexar"}
              ariaLabel={`Anexar ${nome}`}
              disabled={acoes.ocupado || Boolean(vinculoAso?.precisaEscolher && !vinculoAso.selecionado)}
              primario
              onArquivo={(arquivo) => acoes.onEnviar(chaveAnexar, arquivo, null)}
            />
          ) : null}
          {acoesCategoria.anexar && onMarcarNaoAplicavel && !naoAplicavel ? (
            <button
              type="button"
              className={BOTAO}
              disabled={acoes.ocupado}
              onClick={() => void onMarcarNaoAplicavel()}
            >
              Não se aplica
            </button>
          ) : null}
        </div>
      </div>
      {acoesCategoria.anexar && vinculoAso?.precisaEscolher ? (
        <label className="mt-2 block text-xs text-slate-600">
          Atendimento do ASO
          <select
            className="mt-1 h-9 w-full rounded-lg border border-[#DCE5F4] bg-white px-2 text-sm text-[#101D4A]"
            value={vinculoAso.selecionado}
            onChange={(event) => vinculoAso.onSelecionar(event.target.value)}
            aria-label="Selecionar atendimento do ASO assinado"
          >
            <option value="">Selecione o atendimento</option>
            {vinculoAso.opcoes.map((opcao) => (
              <option
                key={opcao.agendamentoId ?? "sem"}
                value={opcao.agendamentoId ?? "sem"}
              >
                {opcao.rotulo}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {acoes.erros[chaveAnexar] ? <p className="mt-1 text-xs text-rose-700" role="alert">{acoes.erros[chaveAnexar]}</p> : null}
      {organizar ? <p className="mt-1 text-xs text-amber-800" role="status">{organizar}</p> : null}
      <Arquivos grupo={grupo} nome={nome} categoria={null} {...acoes} />
    </li>
  );
}

type AcoesArquivo = {
  ocupado: boolean;
  enviando: string | null;
  erros: Record<string, string>;
  modo: "interno" | "portal";
  reenvioId: string | null;
  reenvioTexto: string;
  onReenvioTexto: (valor: string) => void;
  onAbrirReenvio: (id: string) => void;
  onEnviar: (chave: string, arquivo: File, substituirId: string | null) => void;
  onVisualizar: (arquivo: DocumentoRhVisao, gatilho: HTMLElement) => void;
  onBaixar: (chave: string, id: string, nome: string) => void;
  onPedirRemocao: (arquivo: DocumentoRhVisao, gatilho: HTMLElement) => void;
  onConferir?: (id: string) => Promise<void>;
  onPedirReenvio?: (id: string) => Promise<void>;
};

function Arquivos({
  grupo,
  nome,
  ...acoes
}: { grupo: GrupoDocumentosRh; nome: string; categoria: CategoriaDocumentoRh | null } & AcoesArquivo) {
  return (
    <ul className="mt-1">
      {grupo.arquivos.map((arquivo) => (
        <Arquivo key={arquivo.id} arquivo={arquivo} nome={nome} {...acoes} />
      ))}
    </ul>
  );
}

function Arquivo({
  arquivo,
  nome,
  ocupado,
  enviando,
  erros,
  modo,
  reenvioId,
  reenvioTexto,
  onReenvioTexto,
  onAbrirReenvio,
  onEnviar,
  onVisualizar,
  onBaixar,
  onPedirRemocao,
  onConferir,
  onPedirReenvio,
}: {
  arquivo: DocumentoRhVisao;
  nome: string;
} & AcoesArquivo) {
  const chaveArquivo = `arquivo:${arquivo.id}`;
  const chaveSubstituir = `substituir:${arquivo.id}`;
  const acoesLinha = acoesArquivoDocumentoRh(false);
  const observacao = observacaoVisivelRh(arquivo);
  const situacao = rotuloSituacaoArquivoRh(arquivo.situacao);
  return (
    <li className="mt-2 flex flex-wrap items-start justify-between gap-2" aria-busy={enviando === chaveSubstituir}>
      <div className="min-w-0">
        <button
          type="button"
          className="break-words text-left text-sm font-medium text-[#101D4A] hover:underline"
          onClick={(event) => onVisualizar(arquivo, event.currentTarget)}
        >
          {arquivo.arquivoNome || nome}
        </button>
        <p className="text-xs text-slate-500">
          {situacao} · {descricaoEnvioRh(arquivo)}
        </p>
        {observacao ? <p className="text-xs text-amber-800">{observacao}</p> : null}
        {erros[chaveArquivo] ? <p className="text-xs text-rose-700" role="alert">{erros[chaveArquivo]}</p> : null}
        {erros[chaveSubstituir] ? <p className="text-xs text-rose-700" role="alert">{erros[chaveSubstituir]}</p> : null}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className={BOTAO} onClick={(event) => onVisualizar(arquivo, event.currentTarget)}>
          Visualizar
        </button>
        <button type="button" className={BOTAO} onClick={() => onBaixar(chaveArquivo, arquivo.id, arquivo.arquivoNome || nome)}>
          Baixar
        </button>
        {acoesLinha.substituir ? (
          <SeletorArquivo
            rotulo={enviando === chaveSubstituir ? "Enviando…" : "Substituir"}
            ariaLabel={`Substituir ${arquivo.arquivoNome || nome}`}
            disabled={ocupado}
            onArquivo={(arquivoNovo) => onEnviar(chaveSubstituir, arquivoNovo, arquivo.id)}
          />
        ) : null}
        {acoesLinha.remover ? (
          <button
            type="button"
            className={BOTAO}
            disabled={ocupado}
            onClick={(event) => onPedirRemocao(arquivo, event.currentTarget)}
          >
            Remover
          </button>
        ) : null}
        {modo === "interno" && arquivo.situacao === "recebido" && onConferir && onPedirReenvio ? (
          <>
            <button type="button" className={BOTAO} disabled={ocupado} onClick={() => void onConferir(arquivo.id)}>
              Conferir
            </button>
            <button type="button" className={BOTAO} disabled={ocupado} onClick={() => onAbrirReenvio(arquivo.id)}>
              Pedir reenvio
            </button>
          </>
        ) : null}
      </div>
      {reenvioId === arquivo.id && onPedirReenvio ? (
        <form
          className="mt-1 grid w-full gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void onPedirReenvio(arquivo.id);
          }}
        >
          <textarea
            className="min-h-16 w-full rounded-lg border border-[#DCE5F4] px-3 py-2 text-sm"
            value={reenvioTexto}
            onChange={(event) => onReenvioTexto(event.target.value)}
            placeholder="Observação visível para a AgroVias"
            required
          />
          <button type="submit" className={BOTAO_PRIMARIO} disabled={ocupado}>
            Enviar pedido de reenvio
          </button>
        </form>
      ) : null}
    </li>
  );
}

function SeletorArquivo({
  rotulo,
  ariaLabel,
  disabled,
  primario = false,
  onArquivo,
}: {
  rotulo: string;
  ariaLabel: string;
  disabled: boolean;
  primario?: boolean;
  onArquivo: (arquivo: File) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        className={primario ? BOTAO_PRIMARIO : BOTAO}
        disabled={disabled}
        aria-label={ariaLabel}
        onClick={() => ref.current?.click()}
      >
        {rotulo}
      </button>
      <input
        ref={ref}
        type="file"
        accept={ACCEPT_ANEXO_RH}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          const arquivo = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (arquivo) onArquivo(arquivo);
        }}
      />
    </>
  );
}

function ConfirmacaoRemocaoRh({
  pedido,
  ocupado,
  onCancelar,
  onConfirmar,
}: {
  pedido: { id: string; nome: string; categoria: string; unica: boolean } | null;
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
    function conter(event: KeyboardEvent) {
      if (event.key !== "Tab" || !dialogRef.current) return;
      const itens = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>("button, [tabindex]:not([tabindex='-1'])")
      ).filter((item) => !item.hasAttribute("disabled"));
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
    const dialogo = dialogRef.current;
    window.addEventListener("keydown", aoTeclar, true);
    dialogo?.addEventListener("keydown", conter);
    return () => {
      window.removeEventListener("keydown", aoTeclar, true);
      dialogo?.removeEventListener("keydown", conter);
    };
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
        <h2 id={tituloId} className="text-base font-bold text-[#101D4A]">Remover arquivo</h2>
        <p className="mt-2 text-sm text-slate-600">
          Remover {pedido.nome} de {pedido.categoria}? O arquivo deixa esta ficha e nenhuma versão anterior volta a aparecer.
          {pedido.unica && pedido.categoria !== "Outros documentos" ? " A categoria volta a Não anexado." : ""}
        </p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button ref={cancelarRef} type="button" className={BOTAO} disabled={ocupado} onClick={onCancelar}>
            Cancelar
          </button>
          <button
            type="button"
            className="rounded-lg bg-[#9f1239] px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"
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
