import type { Metadata } from "next";
import { ConferenciaCertificadoCard } from "@/components/certificados/ConferenciaCertificadoCard";
import { consultarCertificadoPublico } from "@/services/certificado-validacao.server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Validação de Certificado | Navarro Engenharia",
  description: "Confira a autenticidade e validade de certificados NR emitidos pela Navarro Engenharia.",
  robots: { index: false, follow: false },
};

export default async function ValidarCertificadoPage({
  params,
}: {
  params: { codigo: string };
}) {
  const conferencia = await consultarCertificadoPublico(params.codigo);

  return (
    <main className="min-h-screen bg-slate-100 px-4 py-10 sm:py-14">
      <ConferenciaCertificadoCard conferencia={conferencia} />
    </main>
  );
}
