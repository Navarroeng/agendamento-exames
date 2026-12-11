import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { normalizarCodigoValidacao } from "@/lib/certificado-validacao";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Validação de Certificado | Navarro Engenharia",
  description: "Informe o código de validação ou leia o QR Code do certificado NR.",
  robots: { index: false, follow: false },
};

export default function ValidarIndicePage({
  searchParams,
}: {
  searchParams?: { codigo?: string };
}) {
  const informado = String(searchParams?.codigo ?? "").trim();
  if (informado) {
    const normalizado = normalizarCodigoValidacao(informado);
    redirect(`/validar/${encodeURIComponent(normalizado ?? informado)}`);
  }

  return (
    <main className="min-h-screen bg-slate-100 px-4 py-10 sm:py-14">
      <div className="mx-auto w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-200 bg-[#0B1F4D] px-6 py-5 text-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo-navarro-relatorio-riscos.png"
            alt="Navarro Engenharia"
            className="h-9 w-auto rounded bg-white px-2.5 py-1 object-contain"
          />
          <span className="text-[11px] font-medium uppercase tracking-wider text-amber-300">
            Validação de Certificado
          </span>
        </div>
        <div className="h-1 w-full bg-[#B88C37]" />
        <form method="GET" action="/validar" className="space-y-4 p-6">
          <div className="space-y-1">
            <h1 className="text-lg font-semibold text-[#0B1F4D]">
              Confira a autenticidade
            </h1>
            <p className="text-sm text-slate-600">
              Aponte a câmera do celular para o QR Code impresso no certificado ou informe o código de 16 caracteres abaixo.
            </p>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="codigo" className="block text-xs font-medium text-slate-700">
              Código de validação
            </label>
            <input
              id="codigo"
              name="codigo"
              type="text"
              required
              placeholder="XXXX-XXXX-XXXX-XXXX"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase text-slate-900 focus:border-[#0B1F4D] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="w-full rounded-lg bg-[#0B1F4D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#132f6e]"
          >
            Consultar certificado
          </button>
        </form>
      </div>
    </main>
  );
}
