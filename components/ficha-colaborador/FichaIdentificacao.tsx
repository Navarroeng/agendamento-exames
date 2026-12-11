"use client";

import { useState } from "react";
import { formatDataNascimentoBr } from "@/lib/date-br";

export function textoOuNaoInformado(valor: string | null | undefined): string {
  const texto = String(valor ?? "").trim();
  if (!texto || texto === "—") return "Não informado";
  return texto;
}

export function IconePessoaFicha({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="1.8">
      <circle cx="12" cy="8" r="3.2" />
      <path d="M5.5 19.2c1.2-2.8 3.4-4.2 6.5-4.2s5.3 1.4 6.5 4.2" strokeLinecap="round" />
    </svg>
  );
}

export function RostoPadraoFicha() {
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true" className="h-full w-full">
      <circle cx="60" cy="60" r="60" fill="#E7EEFF" />
      <circle cx="60" cy="48" r="18" fill="#C9D7F8" />
      <path d="M28 104c6-18 18-28 32-28s26 10 32 28" fill="#C9D7F8" />
      <circle cx="53" cy="46" r="2.2" fill="#101D4A" />
      <circle cx="67" cy="46" r="2.2" fill="#101D4A" />
      <path d="M54 56c2.2 2.4 4.4 3.4 6 3.4s3.8-1 6-3.4" fill="none" stroke="#101D4A" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function LinhaDado({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="grid grid-cols-1 gap-0.5 border-b border-[#DCE5F4] py-2.5 last:border-b-0 sidebar:grid-cols-[11rem_1fr] sidebar:items-center sidebar:gap-3">
      <dt className="text-sm text-slate-500">{rotulo}</dt>
      <dd className="break-words text-sm font-medium text-[#101D4A]">{valor}</dd>
    </div>
  );
}

export type FichaIdentificacaoDados = {
  nome: string;
  cpfMascarado?: string | null;
  dataNascimento?: string | null;
  cargo?: string | null;
  fotoUrl?: string | null;
};

export function FichaIdentificacaoCard({
  colaborador,
  onEditarCadastro,
}: {
  colaborador: FichaIdentificacaoDados;
  onEditarCadastro?: () => void;
}) {
  const [urlComFalha, setUrlComFalha] = useState<string | null>(null);
  const fotoUrl = colaborador.fotoUrl || null;
  const exibirFoto = Boolean(fotoUrl) && urlComFalha !== fotoUrl;

  return (
    <section className="overflow-hidden rounded-2xl border border-[#DCE5F4] border-t-[3px] border-t-[#C89219] bg-white shadow-sm">
      <div className="flex flex-col items-center sidebar:flex-row sidebar:items-stretch">
        <div className="flex w-full items-center justify-center px-4 py-5 sidebar:w-1/4 sidebar:border-r sidebar:border-[#DCE5F4]">
          <div className="h-28 w-28 overflow-hidden rounded-full bg-[#E7EEFF] sidebar:h-36 sidebar:w-36">
            {exibirFoto && fotoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={fotoUrl}
                src={fotoUrl}
                alt={`Foto 3×4 de ${textoOuNaoInformado(colaborador.nome)}`}
                className="h-full w-full object-cover object-center"
                onError={() => setUrlComFalha(fotoUrl)}
              />
            ) : (
              <RostoPadraoFicha />
            )}
          </div>
        </div>
        <div className="w-full min-w-0 flex-1 px-4 pb-4 sidebar:px-6 sidebar:py-5">
          <p className="break-words text-center text-xl font-bold text-[#101D4A] sidebar:text-left">
            {textoOuNaoInformado(colaborador.nome)}
          </p>
          <dl className="mt-2">
            <LinhaDado rotulo="CPF" valor={textoOuNaoInformado(colaborador.cpfMascarado)} />
            <LinhaDado
              rotulo="Data de nascimento"
              valor={textoOuNaoInformado(formatDataNascimentoBr(colaborador.dataNascimento))}
            />
            <LinhaDado rotulo="Cargo" valor={textoOuNaoInformado(colaborador.cargo)} />
          </dl>
          {onEditarCadastro ? (
            <button type="button" className="btn mt-3" onClick={onEditarCadastro}>
              Editar cadastro
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
