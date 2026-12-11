import { formatDateIsoToBR } from "@/lib/agendamento-datetime";
import type { ConferenciaCertificado } from "@/lib/certificado-validacao";
import { rotuloCargaHorariaMinutos } from "@/lib/gestao-plataforma-treinamentos";

function formatarDataOuTraco(iso: string | null | undefined): string {
  const limpo = String(iso || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(limpo)) return "—";
  return formatDateIsoToBR(limpo);
}

export function ConferenciaCertificadoCard({
  conferencia,
}: {
  conferencia: ConferenciaCertificado;
}) {
  const { autenticidade, validade, dados, codigo } = conferencia;

  const cabecalhoStatus =
    autenticidade === "autentico"
      ? {
          badge: "Certificado autêntico",
          classeBadge: "border-emerald-200 bg-emerald-50 text-emerald-800",
          titulo: "Emissão confirmada pela Navarro Engenharia",
          descricao:
            "Os dados abaixo correspondem à versão vigente registrada no sistema. O CPF é exibido de forma mascarada por segurança.",
        }
      : autenticidade === "substituido"
        ? {
            badge: "Versão substituída",
            classeBadge: "border-amber-200 bg-amber-50 text-amber-900",
            titulo: "Este QR Code pertence a uma emissão anterior",
            descricao:
              "Este certificado foi substituído por uma reemissão mais recente e não representa mais a versão vigente. Solicite o PDF atualizado.",
          }
        : autenticidade === "removido"
          ? {
              badge: "Certificado removido",
              classeBadge: "border-rose-200 bg-rose-50 text-rose-800",
              titulo: "Este certificado foi removido ou cancelado",
              descricao:
                "O registro vinculado a este código não está mais vigente na base da Navarro Engenharia.",
            }
          : {
              badge: "Não encontrado",
              classeBadge: "border-slate-300 bg-slate-100 text-slate-700",
              titulo: "Certificado não encontrado",
              descricao:
                "Não localizamos nenhuma emissão com este código de validação. Verifique se o QR Code ou o endereço foi lido corretamente.",
            };

  return (
    <div className="mx-auto w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-[#0B1F4D] px-6 py-5 text-white">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo-navarro-relatorio-riscos.png"
            alt="Navarro Engenharia"
            className="h-9 w-auto rounded bg-white px-2.5 py-1 object-contain"
          />
        </div>
        <div className="text-right">
          <p className="text-[11px] font-medium uppercase tracking-wider text-amber-300">
            Validação de Certificado
          </p>
          {codigo ? (
            <p className="mt-0.5 font-mono text-xs text-slate-200">{codigo}</p>
          ) : null}
        </div>
      </div>

      <div className="h-1 w-full bg-[#B88C37]" />

      <div className="space-y-6 p-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${cabecalhoStatus.classeBadge}`}
            >
              {cabecalhoStatus.badge}
            </span>

            {validade ? (
              <span
                className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${
                  validade.situacao === "dentro_da_validade"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-rose-200 bg-rose-50 text-rose-800"
                }`}
              >
                {validade.situacao === "dentro_da_validade"
                  ? `Dentro da validade (até ${formatarDataOuTraco(validade.vencimentoEm)})`
                  : `Vencido em ${formatarDataOuTraco(validade.vencimentoEm)}`}
              </span>
            ) : autenticidade === "autentico" ? (
              <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700">
                Sem vencimento periódico fixo
              </span>
            ) : null}
          </div>

          <h1 className="text-lg font-semibold text-[#0B1F4D]">
            {cabecalhoStatus.titulo}
          </h1>
          <p className="text-sm text-slate-600">{cabecalhoStatus.descricao}</p>
        </div>

        {autenticidade === "autentico" && dados ? (
          <dl className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Participante
              </dt>
              <dd className="mt-0.5 text-sm font-semibold text-slate-900">
                {dados.participanteNome || "—"}
              </dd>
            </div>

            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                CPF
              </dt>
              <dd className="mt-0.5 font-mono text-sm text-slate-900">
                {dados.cpfMascarado}
              </dd>
            </div>

            <div className="sm:col-span-2">
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Treinamento
              </dt>
              <dd className="mt-0.5 text-sm font-medium text-slate-900">
                {[
                  dados.codigoNr,
                  dados.nomeTreinamento,
                  dados.classeInstalacaoNr20
                    ? `Instalação Classe ${dados.classeInstalacaoNr20}`
                    : "",
                ]
                  .filter(Boolean)
                  .join(" — ") || "—"}
              </dd>
              {dados.escopoAviso ? (
                <p className="mt-1 text-xs text-slate-600">{dados.escopoAviso}</p>
              ) : null}
            </div>

            {dados.maquinaEquipamento || dados.atividadeDesenvolvida ? (
              <div className="sm:col-span-2">
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Equipamento e atividade (NR-12)
                </dt>
                <dd className="mt-0.5 text-sm text-slate-900">
                  {[
                    dados.maquinaEquipamento ? `Equipamento: ${dados.maquinaEquipamento}` : "",
                    dados.atividadeDesenvolvida ? `Atividade: ${dados.atividadeDesenvolvida}` : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </dd>
              </div>
            ) : null}

            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Data de realização
              </dt>
              <dd className="mt-0.5 text-sm text-slate-900">
                {dados.dataConclusao && dados.dataConclusao !== dados.dataRealizacao
                  ? `${formatarDataOuTraco(dados.dataRealizacao)} a ${formatarDataOuTraco(dados.dataConclusao)}`
                  : formatarDataOuTraco(dados.dataRealizacao)}
              </dd>
            </div>

            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Carga horária
              </dt>
              <dd className="mt-0.5 text-sm text-slate-900">
                {rotuloCargaHorariaMinutos(dados.cargaHorariaMinutos)}
              </dd>
            </div>

            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Emissão
              </dt>
              <dd className="mt-0.5 text-sm text-slate-900">
                {formatarDataOuTraco(dados.emitidoEm)}
              </dd>
            </div>

            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                {dados.origemValidade === "interno"
                  ? "Validade (prazo interno)"
                  : dados.origemValidade === "normativo"
                    ? "Vencimento (periodicidade normativa)"
                    : "Vencimento"}
              </dt>
              <dd className="mt-0.5 text-sm text-slate-900">
                {dados.vencimentoEm
                  ? formatarDataOuTraco(dados.vencimentoEm)
                  : "Sem prazo periódico fixo na norma"}
              </dd>
            </div>

            <div className="sm:col-span-2">
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Responsável técnico
              </dt>
              <dd className="mt-0.5 text-sm text-slate-900">
                {[dados.responsavelNome, dados.responsavelQualificacao]
                  .filter(Boolean)
                  .join(" · ") || "—"}
              </dd>
            </div>
          </dl>
        ) : null}

        <footer className="border-t border-slate-200 pt-4 text-xs text-slate-500">
          Navarro Engenharia · CNPJ 45.206.250/0001-10 · Consulta pública de autenticidade de certificados NR.
        </footer>
      </div>
    </div>
  );
}
