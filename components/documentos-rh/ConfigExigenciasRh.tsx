"use client";

import { useMemo, useState } from "react";
import { CATEGORIAS_DOCUMENTO_RH } from "@/lib/documentos-rh";
import type { ExigenciaRhRegistro } from "@/lib/colaborador-exigencias-rh";

type Props = {
  colaboradorId: string;
  exigencias: readonly ExigenciaRhRegistro[];
  salvando?: boolean;
  onIncluir: (params: { chave?: string; nome?: string }) => Promise<string | null>;
  onRemover: (chave: string) => Promise<string | null>;
  onRestaurar: (chave: string) => Promise<string | null>;
};

export function ConfigExigenciasRh({
  colaboradorId,
  exigencias,
  salvando = false,
  onIncluir,
  onRemover,
  onRestaurar,
}: Props) {
  const [aberto, setAberto] = useState(false);
  const [nomePersonalizado, setNomePersonalizado] = useState("");
  const [chavePadrao, setChavePadrao] = useState("");
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const daPessoa = useMemo(
    () => exigencias.filter((item) => item.colaboradorId === colaboradorId),
    [exigencias, colaboradorId]
  );
  const ativas = daPessoa.filter((item) => item.ativa);
  const removidas = daPessoa.filter((item) => !item.ativa);
  const chavesAtivas = new Set(ativas.map((item) => item.chave));
  const padroesDisponiveis = CATEGORIAS_DOCUMENTO_RH.filter((item) => !chavesAtivas.has(item.id));

  async function executar(acao: () => Promise<string | null>) {
    setOcupado(true);
    setMensagem(null);
    try {
      const erro = await acao();
      if (erro) setMensagem(erro);
      else {
        setNomePersonalizado("");
        setChavePadrao("");
      }
    } finally {
      setOcupado(false);
    }
  }

  if (!aberto) {
    return (
      <div className="rounded-xl border border-[#E6EAF2] bg-[#FBFCFE] px-3 py-2">
        <button
          type="button"
          className="text-sm font-semibold text-[#0B1F4D] underline-offset-2 hover:underline"
          onClick={() => setAberto(true)}
        >
          Configurar documentos exigidos
        </button>
        <p className="mt-1 text-[12px] text-slate-500">
          Inclua ou remova exigências só deste colaborador. Remover exigência não apaga anexos.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-[#E6EAF2] bg-[#FBFCFE] p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-[#0B1F4D]">Documentos exigidos deste colaborador</p>
          <p className="mt-0.5 text-[12px] text-slate-500">
            Remover anexo mantém a exigência pendente. Remover exigência retira o campo da lista.
          </p>
        </div>
        <button
          type="button"
          className="text-sm font-semibold text-slate-600 underline-offset-2 hover:underline"
          onClick={() => setAberto(false)}
        >
          Fechar
        </button>
      </div>

      <ul className="divide-y divide-[#E8ECF3] overflow-hidden rounded-lg border border-[#E6EAF2] bg-white">
        {ativas.length === 0 ? (
          <li className="px-3 py-3 text-sm text-slate-500">
            Nenhuma exigência ativa. A documentação deste colaborador está completa.
          </li>
        ) : (
          ativas.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
              <span className="min-w-0 text-sm font-medium text-[#0B1F4D]">{item.nome}</span>
              <button
                type="button"
                disabled={ocupado || salvando}
                className="rounded-lg border border-[#F1C4C9] bg-white px-2.5 py-1 text-[12px] font-semibold text-[#9f1239] disabled:opacity-60"
                onClick={() => void executar(() => onRemover(item.chave))}
              >
                Remover exigência
              </button>
            </li>
          ))
        )}
      </ul>

      <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
        <label className="text-[12px] font-medium text-slate-600">
          Incluir documento padrão
          <select
            className="mt-1 w-full rounded-lg border border-[#DCE5F4] bg-white px-3 py-2 text-sm text-[#0B1F4D]"
            value={chavePadrao}
            disabled={ocupado || salvando || padroesDisponiveis.length === 0}
            onChange={(event) => setChavePadrao(event.target.value)}
          >
            <option value="">Selecione</option>
            {padroesDisponiveis.map((item) => (
              <option key={item.id} value={item.id}>
                {item.nome}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={!chavePadrao || ocupado || salvando}
          className="self-end rounded-lg bg-[#0B1F4D] px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"
          onClick={() => void executar(() => onIncluir({ chave: chavePadrao }))}
        >
          Incluir
        </button>
      </div>

      <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
        <label className="text-[12px] font-medium text-slate-600">
          Incluir documento personalizado
          <input
            className="mt-1 w-full rounded-lg border border-[#DCE5F4] bg-white px-3 py-2 text-sm text-[#0B1F4D]"
            value={nomePersonalizado}
            disabled={ocupado || salvando}
            placeholder="Ex.: Cartão de vacina"
            onChange={(event) => setNomePersonalizado(event.target.value)}
          />
        </label>
        <button
          type="button"
          disabled={nomePersonalizado.trim().length < 2 || ocupado || salvando}
          className="self-end rounded-lg bg-[#0B1F4D] px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"
          onClick={() => void executar(() => onIncluir({ nome: nomePersonalizado.trim() }))}
        >
          Incluir
        </button>
      </div>

      {removidas.length > 0 ? (
        <div className="space-y-2">
          <p className="text-[12px] font-semibold uppercase tracking-wide text-slate-500">
            Exigências removidas
          </p>
          <ul className="divide-y divide-[#E8ECF3] overflow-hidden rounded-lg border border-dashed border-[#DCE5F4] bg-white">
            {removidas.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                <span className="min-w-0 text-sm text-slate-600">{item.nome}</span>
                <button
                  type="button"
                  disabled={ocupado || salvando}
                  className="rounded-lg border border-[#DCE5F4] bg-white px-2.5 py-1 text-[12px] font-semibold text-[#0B1F4D] disabled:opacity-60"
                  onClick={() => void executar(() => onRestaurar(item.chave))}
                >
                  Restaurar
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {mensagem ? <p className="text-sm text-rose-700">{mensagem}</p> : null}
    </div>
  );
}
