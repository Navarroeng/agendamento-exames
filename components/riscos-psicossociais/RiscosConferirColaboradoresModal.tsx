"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { EditarColaboradorDialog } from "@/components/clientes/ClienteColaboradoresSection";
import { Modal } from "@/components/ui/Modal";
import { formatDateIsoToBR } from "@/lib/agendamento-datetime";
import { formatCPF } from "@/lib/cpf";
import type { ClienteColaboradorLinha } from "@/lib/portal-colaboradores";
import {
  CAMPO_LISTA_PESQUISA_LABEL,
  MSG_LISTA_CONGELADA,
  MSG_SEM_COLABORADORES_ATIVOS,
  mesclarConferenciaPreservandoOrdem,
  type CampoListaPesquisa,
  type LinhaConferenciaPesquisa,
} from "@/lib/riscos-lista-colaboradores";
import type { RiscosPsicossociaisProcesso } from "@/lib/riscos-psicossociais";

type Conferencia = {
  clienteId: string;
  totalAtivos: number;
  linhas: LinhaConferenciaPesquisa[];
  confirmada: boolean;
  reconfirmacaoNecessaria: boolean;
  congelada: boolean;
  mensagem: string | null;
};

function clienteDoProcesso(processo: RiscosPsicossociaisProcesso): {
  orcamentoId: string | null;
  campanhaId: string | null;
} {
  if (processo.origem === "manual_cliente") {
    return { orcamentoId: null, campanhaId: processo.campanha?.id ?? processo.processoKey };
  }
  return {
    orcamentoId: processo.implantacao.orcamento.id,
    campanhaId: processo.campanha?.id ?? null,
  };
}

function celula(
  linha: LinhaConferenciaPesquisa,
  campo: CampoListaPesquisa,
  texto: string
) {
  const falta = linha.camposFaltantes.includes(campo);
  return (
    <span
      className={
        falta
          ? "rounded bg-[#fef3c7] px-1.5 py-0.5 font-semibold text-[#92400e]"
          : "text-[#334155]"
      }
    >
      {falta ? texto || "Pendente" : texto}
    </span>
  );
}

export function RiscosConferirColaboradoresModal({
  open,
  processo,
  onClose,
  onAlterada,
}: {
  open: boolean;
  processo: RiscosPsicossociaisProcesso;
  onClose: () => void;
  onAlterada?: () => Promise<void> | void;
}) {
  const [dados, setDados] = useState<Conferencia | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const alvo = clienteDoProcesso(processo);
  const orcamentoId = alvo.orcamentoId ?? "";
  const campanhaId = alvo.campanhaId ?? "";
  const onAlteradaRef = useRef(onAlterada);
  onAlteradaRef.current = onAlterada;
  const pedidoRef = useRef(0);
  const botoesEditar = useRef(new Map<string, HTMLButtonElement>());
  const [editor, setEditor] = useState<ClienteColaboradorLinha | null>(null);

  const consultar = useCallback(
    async (
      acao: "conferencia" | "atualizar" | "confirmar" | "selecionar",
      extra?: {
        colaboradorId?: string;
        selecionado?: boolean;
      }
    ) => {
      const pedido = ++pedidoRef.current;
      setCarregando(true);
      try {
        const res =
          acao === "conferencia"
            ? await fetch(
                `/api/riscos/lista-colaboradores?orcamentoId=${encodeURIComponent(
                  orcamentoId
                )}&campanhaId=${encodeURIComponent(campanhaId)}`,
                { cache: "no-store" }
              )
            : await fetch("/api/riscos/lista-colaboradores", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  acao,
                  orcamentoId: orcamentoId || null,
                  campanhaId: campanhaId || null,
                  ...extra,
                }),
              });
        const json = (await res.json().catch(() => ({}))) as Conferencia & {
          error?: string;
        };
        if (pedido !== pedidoRef.current) return;
        if (!res.ok) {
          setErro(json.error ?? "Não foi possível atualizar a lista.");
          if (json.linhas) {
            setDados(json);
            setErro(json.error ?? json.mensagem ?? "Não foi possível atualizar a lista.");
          }
          return;
        }
        setDados(json);
        setErro(json.mensagem);
        if (acao === "conferencia") {
          if (json.reconfirmacaoNecessaria) await onAlteradaRef.current?.();
          return;
        }
        if (acao === "confirmar") {
          toast.success("Lista de colaboradores confirmada.");
          await onAlteradaRef.current?.();
        } else if (json.reconfirmacaoNecessaria) {
          toast.message("A lista mudou. Confirme novamente.");
          await onAlteradaRef.current?.();
        } else if (acao === "selecionar") {
          await onAlteradaRef.current?.();
        }
      } catch {
        if (pedido !== pedidoRef.current) return;
        setErro("Não foi possível atualizar a lista.");
      } finally {
        if (pedido === pedidoRef.current) setCarregando(false);
      }
    },
    [orcamentoId, campanhaId]
  );

  const atualizarLinhaEditada = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/riscos/lista-colaboradores?orcamentoId=${encodeURIComponent(
          orcamentoId
        )}&campanhaId=${encodeURIComponent(campanhaId)}`,
        { cache: "no-store" }
      );
      const json = (await res.json().catch(() => ({}))) as Conferencia & {
        error?: string;
      };
      if (!res.ok) {
        setErro(json.error ?? "Não foi possível atualizar a lista.");
        return;
      }
      setDados((atual) =>
        atual
          ? {
              ...json,
              linhas: mesclarConferenciaPreservandoOrdem(atual.linhas, json.linhas),
            }
          : json
      );
      setErro(json.mensagem);
      if (json.reconfirmacaoNecessaria) await onAlteradaRef.current?.();
    } catch {
      setErro("Não foi possível atualizar a lista.");
    }
  }, [orcamentoId, campanhaId]);

  const abrirEditor = useCallback(
    async (clienteId: string, colaboradorId: string) => {
      try {
        const res = await fetch(
          `/api/clientes/${encodeURIComponent(clienteId)}/colaboradores`,
          { cache: "no-store" }
        );
        const json = (await res.json().catch(() => ({}))) as {
          error?: string;
          colaboradores?: ClienteColaboradorLinha[];
        };
        if (!res.ok) {
          toast.error(json.error ?? "Não foi possível abrir o cadastro.");
          return;
        }
        const row = (json.colaboradores ?? []).find(
          (linha) =>
            linha.colaboradorId === colaboradorId ||
            linha.id === colaboradorId ||
            linha.cadastroId === colaboradorId
        );
        if (!row) {
          toast.error("Colaborador não encontrado no cadastro de Clientes.");
          return;
        }
        setEditor(row);
      } catch {
        toast.error("Não foi possível abrir o cadastro.");
      }
    },
    []
  );

  const fecharEditor = useCallback((colaboradorId: string | null) => {
    setEditor(null);
    if (!colaboradorId) return;
    requestAnimationFrame(() => {
      botoesEditar.current.get(colaboradorId)?.focus();
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    void consultar("conferencia");
    // A consulta fica estável enquanto o modal está aberto. orcamentoId e
    // campanhaId são os únicos dados do processo que mudam o alvo.
  }, [open, orcamentoId, campanhaId, consultar]);

  const selecionados = dados?.linhas.filter((linha) => linha.selecionado).length ?? 0;

  return (
    <>
    <Modal
      open={open}
      onClose={onClose}
      closeOnEscape={!editor}
      title="Colaboradores da pesquisa"
      subtitle={
        dados
          ? `${dados.totalAtivos} ativo${dados.totalAtivos === 1 ? "" : "s"} no cliente · ${selecionados} na pesquisa`
          : "Carregando colaboradores ativos"
      }
      size="xl"
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            className="rounded-xl border border-[#e2e8f0] bg-white px-4 py-2 text-sm font-bold text-navy"
            onClick={onClose}
          >
            Fechar
          </button>
          {erro && !dados ? (
            <button
              type="button"
              className="rounded-xl border border-[#cbd5e1] bg-white px-4 py-2 text-sm font-bold text-navy disabled:opacity-60"
              disabled={carregando}
              onClick={() => void consultar("atualizar")}
            >
              Atualizar lista
            </button>
          ) : null}
          {dados && !dados.congelada ? (
            <>
              <button
                type="button"
                className="rounded-xl border border-[#cbd5e1] bg-white px-4 py-2 text-sm font-bold text-navy disabled:opacity-60"
                disabled={carregando}
                onClick={() => void consultar("atualizar")}
              >
                Atualizar lista
              </button>
              <button
                type="button"
                className="rounded-xl bg-[#082b63] px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
                disabled={carregando || dados.totalAtivos === 0}
                onClick={() => void consultar("confirmar")}
              >
                Confirmar lista
              </button>
            </>
          ) : null}
        </div>
      }
    >
      {carregando && !dados ? (
        <p className="text-sm text-[#64748b]">Carregando colaboradores ativos...</p>
      ) : null}
      {dados?.congelada ? (
        <p className="mb-3 text-sm font-semibold text-[#1d4ed8]">{MSG_LISTA_CONGELADA}</p>
      ) : null}
      {dados?.reconfirmacaoNecessaria ? (
        <p className="mb-3 text-sm font-semibold text-[#b45309]">
          A composição ou os dados dos selecionados mudaram. Confirme a lista novamente.
        </p>
      ) : null}
      {erro && !dados?.congelada ? (
        <p className="mb-3 text-sm font-semibold text-[#b45309]">{erro}</p>
      ) : null}
      {dados && dados.linhas.length === 0 ? (
        <p className="text-sm text-[#334155]">{MSG_SEM_COLABORADORES_ATIVOS}</p>
      ) : null}
      {dados && dados.linhas.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="text-[11px] uppercase tracking-wide text-[#94a3b8]">
              <tr>
                <th className="px-2 py-2">Na pesquisa</th>
                <th className="px-2 py-2">Nome completo</th>
                <th className="px-2 py-2">CPF</th>
                <th className="px-2 py-2">Data de nascimento</th>
                <th className="px-2 py-2">Cargo</th>
                <th className="px-2 py-2">Cadastro</th>
              </tr>
            </thead>
            <tbody>
              {dados.linhas.map((linha) => (
                <tr key={linha.colaboradorId} className="border-t border-[#eef2f7]">
                  <td className="px-2 py-2">
                    <input
                      type="checkbox"
                      aria-label={`Incluir ${linha.nome || "colaborador"} na pesquisa`}
                      checked={linha.selecionado}
                      disabled={carregando || dados.congelada}
                      onChange={(event) =>
                        void consultar("selecionar", {
                          colaboradorId: linha.colaboradorId,
                          selecionado: event.target.checked,
                        })
                      }
                    />
                  </td>
                  <td className="px-2 py-2">
                    {celula(linha, "nome_completo", linha.nome)}
                  </td>
                  <td className="px-2 py-2 font-mono text-xs">
                    {celula(
                      linha,
                      "cpf",
                      linha.cpf ? formatCPF(linha.cpf) : ""
                    )}
                  </td>
                  <td className="px-2 py-2">
                    {linha.nascimentoConflito && !linha.dataNascimento ? (
                      <span
                        className="font-semibold text-[#b45309]"
                        title="Datas de nascimento diferentes entre campanhas. Edite o cadastro."
                      >
                        Conferir
                      </span>
                    ) : (
                      celula(
                        linha,
                        "data_nascimento",
                        linha.dataNascimento
                          ? formatDateIsoToBR(linha.dataNascimento.slice(0, 10))
                          : ""
                      )
                    )}
                  </td>
                  <td className="px-2 py-2">
                    {celula(linha, "cargo", linha.cargo)}
                  </td>
                  <td className="px-2 py-2">
                    {linha.camposFaltantes.length > 0 && !dados.congelada ? (
                      <button
                        type="button"
                        className="text-[11px] font-bold text-[#0b1f4d] underline-offset-2 hover:underline"
                        ref={(node) => {
                          if (node) botoesEditar.current.set(linha.colaboradorId, node);
                          else botoesEditar.current.delete(linha.colaboradorId);
                        }}
                        onClick={() =>
                          void abrirEditor(dados.clienteId, linha.colaboradorId)
                        }
                      >
                        Editar em Clientes
                      </button>
                    ) : (
                      <span className="text-[11px] text-[#94a3b8]">
                        {linha.camposFaltantes
                          .map((campo) => CAMPO_LISTA_PESQUISA_LABEL[campo])
                          .join(", ") || "—"}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </Modal>
    {editor ? (
      <EditarColaboradorDialog
        clienteId={dados?.clienteId ?? ""}
        row={editor}
        onClose={() => fecharEditor(editor.colaboradorId ?? null)}
        onDone={() => {
          const colaboradorId = editor.colaboradorId ?? null;
          setEditor(null);
          void atualizarLinhaEditada().finally(() => {
            if (!colaboradorId) return;
            requestAnimationFrame(() => {
              botoesEditar.current.get(colaboradorId)?.focus();
            });
          });
        }}
      />
    ) : null}
    </>
  );
}
