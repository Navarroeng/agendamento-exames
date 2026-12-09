"use client";

import { useMemo, useState } from "react";
import { formatDateIsoToBR } from "@/lib/agendamento-datetime";
import {
  aptoParaEmitirCertificado,
  calcularProximoTreinamento,
  pendenciasEmissaoCertificado,
  rotuloCargaHorariaMinutos,
  rotuloCatalogoNr,
  SITUACAO_TREINAMENTO_NR_LABEL,
  TIPOS_TREINAMENTO_NR,
  TIPO_TREINAMENTO_NR_LABEL,
  type InstrutorTreinamentoNr,
  type TreinamentoNrRegistro,
} from "@/lib/gestao-plataforma-treinamentos";
import {
  cursoAtivo,
  type CertificadoRegistro,
  type CursoCatalogo,
} from "@/lib/gestao-plataformas";
import type { ClienteColaboradorLinha } from "@/lib/portal-colaboradores";

const INPUT =
  "h-10 w-full rounded-xl border border-[#DCE5F4] bg-white px-3 text-sm text-[#101D4A] outline-none focus:border-[#4945FF]";
const LABEL = "block text-xs font-medium text-slate-600";
const BTN =
  "rounded-xl bg-[#101D4A] px-3 py-2 text-sm font-semibold text-white shadow-sm disabled:opacity-60";
const BTN_SEC =
  "rounded-xl border border-[#DCE5F4] bg-white px-3 py-2 text-sm font-medium text-[#101D4A]";

type PainelParcial = { escopo?: { clienteId: string }; treinamentos?: TreinamentoNrRegistro[] };

function periodoLabel(inicio: string | null, fim: string | null): string {
  if (!inicio && !fim) return "Período não informado";
  if (inicio && (!fim || fim === inicio)) return formatDateIsoToBR(inicio);
  return `${formatDateIsoToBR(inicio || "")} a ${formatDateIsoToBR(fim || "")}`;
}

export function GestaoFichaTreinamentos({
  colaborador,
  cursos,
  certificados,
  treinamentos,
  salvando,
  onRecarregar,
}: {
  colaborador: ClienteColaboradorLinha;
  cursos: CursoCatalogo[];
  certificados: CertificadoRegistro[];
  treinamentos: TreinamentoNrRegistro[];
  salvando: boolean;
  onRecarregar: (painel: PainelParcial) => void;
}) {
  const ativos = useMemo(() => cursos.filter(cursoAtivo), [cursos]);
  const [busca, setBusca] = useState("");
  const [cursoId, setCursoId] = useState("");
  const [detalhesAbertos, setDetalhesAbertos] = useState(false);
  const [codigoNr, setCodigoNr] = useState("");
  const [nomeTreinamento, setNomeTreinamento] = useState("");
  const [dataInicio, setDataInicio] = useState("");
  const [dataConclusao, setDataConclusao] = useState("");
  const [cargaHorariaMinutos, setCargaHorariaMinutos] = useState("");
  const [localRealizacao, setLocalRealizacao] = useState("");
  const [tipoTreinamento, setTipoTreinamento] = useState<"" | "inicial" | "periodico" | "eventual">("");
  const [modalidade, setModalidade] = useState("");
  const [conteudoProgramatico, setConteudoProgramatico] = useState("");
  const [instrutores, setInstrutores] = useState<InstrutorTreinamentoNr[]>([
    { nome: "", qualificacao: "" },
  ]);
  const [responsavelTecnicoNome, setResponsavelTecnicoNome] = useState("");
  const [responsavelTecnicoQualificacao, setResponsavelTecnicoQualificacao] = useState("");
  const [organizacaoMinistrante, setOrganizacaoMinistrante] = useState("NAVARRO ENGENHARIA");
  const [proximoTreinamentoEm, setProximoTreinamentoEm] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [pendencias, setPendencias] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [previa, setPrevia] = useState<{ id: string; url: string; titulo: string } | null>(null);

  const filtrados = ativos.filter((curso) => {
    const q = busca.trim().toLowerCase();
    if (!q) return true;
    return rotuloCatalogoNr(curso).toLowerCase().includes(q);
  });

  const daPessoa = treinamentos.filter((item) => item.colaboradorId === colaborador.id);
  const certificadosLegado = certificados.filter((item) => item.colaboradorId === colaborador.id);

  function aplicarCatalogo(id: string) {
    setCursoId(id);
    const curso = ativos.find((item) => item.id === id);
    if (!curso) return;
    setCodigoNr(curso.codigo ?? "");
    setNomeTreinamento(curso.tituloTreinamento || curso.nome);
    setConteudoProgramatico(curso.conteudoProgramatico ?? "");
    setCargaHorariaMinutos(curso.cargaHorariaMinutos ? String(curso.cargaHorariaMinutos) : "");
    setTipoTreinamento(curso.tipoTreinamento ?? "");
    setModalidade(curso.modalidade ?? "");
    setInstrutores(
      curso.instrutores && curso.instrutores.length > 0
        ? curso.instrutores
        : [{ nome: "", qualificacao: "" }]
    );
    setResponsavelTecnicoNome(curso.responsavelTecnicoNome ?? "");
    setResponsavelTecnicoQualificacao(curso.responsavelTecnicoQualificacao ?? "");
    setOrganizacaoMinistrante(curso.organizacaoMinistrante || "NAVARRO ENGENHARIA");
    if (dataConclusao || dataInicio) {
      setProximoTreinamentoEm(
        calcularProximoTreinamento(dataConclusao || dataInicio, curso.periodicidadeMeses) ?? ""
      );
    }
  }

  async function salvar(confirmarConclusao: boolean) {
    setEnviando(true);
    setMensagem("");
    try {
      const resposta = await fetch("/api/gestao-plataformas/treinamentos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          colaboradorId: colaborador.id,
          cursoId: cursoId || null,
          situacao: confirmarConclusao ? "concluido" : "rascunho",
          confirmarConclusao,
          codigoNr,
          nomeTreinamento,
          conteudoProgramatico,
          dataInicio: dataInicio || null,
          dataConclusao: dataConclusao || dataInicio || null,
          cargaHorariaMinutos: cargaHorariaMinutos ? Number(cargaHorariaMinutos) : null,
          localRealizacao,
          tipoTreinamento: tipoTreinamento || null,
          modalidade,
          instrutores: instrutores.filter((item) => item.nome.trim()),
          responsavelTecnicoNome,
          responsavelTecnicoQualificacao,
          organizacaoMinistrante,
          proximoTreinamentoEm: proximoTreinamentoEm || null,
        }),
      });
      const json = (await resposta.json()) as PainelParcial & {
        error?: string;
        pendencias?: string[];
      };
      if (!resposta.ok) {
        setMensagem(json.error || "Não foi possível salvar o treinamento.");
        return;
      }
      setPendencias(json.pendencias ?? []);
      setMensagem(
        confirmarConclusao
          ? "Treinamento concluído. Revise os dados antes de gerar o certificado."
          : "Rascunho salvo."
      );
      onRecarregar(json);
    } finally {
      setEnviando(false);
    }
  }

  async function anexarExterno(arquivo: File) {
    setEnviando(true);
    setMensagem("");
    try {
      const criar = await fetch("/api/gestao-plataformas/treinamentos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          colaboradorId: colaborador.id,
          cursoId: cursoId || null,
          situacao: "anexo_externo",
          codigoNr,
          nomeTreinamento: nomeTreinamento || arquivo.name,
          dataInicio: dataInicio || new Date().toISOString().slice(0, 10),
          dataConclusao: dataConclusao || dataInicio || new Date().toISOString().slice(0, 10),
          organizacaoMinistrante,
        }),
      });
      const criado = (await criar.json()) as PainelParcial & {
        error?: string;
        treinamento?: TreinamentoNrRegistro;
      };
      if (!criar.ok || !criado.treinamento) {
        setMensagem(criado.error || "Não foi possível registrar o anexo.");
        return;
      }
      const form = new FormData();
      form.set("id", criado.treinamento.id);
      form.set("tipo", "externo");
      form.set("arquivo", arquivo);
      const anexo = await fetch("/api/gestao-plataformas/treinamentos", {
        method: "POST",
        body: form,
      });
      const json = (await anexo.json()) as PainelParcial & { error?: string };
      if (!anexo.ok) {
        setMensagem(json.error || "Não foi possível anexar o certificado.");
        return;
      }
      setMensagem("Certificado existente anexado.");
      onRecarregar(json);
    } finally {
      setEnviando(false);
    }
  }

  async function emitir(id: string) {
    setEnviando(true);
    setMensagem("");
    try {
      const resposta = await fetch("/api/gestao-plataformas/treinamentos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "emitir", id }),
      });
      const json = (await resposta.json()) as PainelParcial & {
        error?: string;
        pdfBase64?: string;
        numeroCertificado?: string;
      };
      if (!resposta.ok || !json.pdfBase64) {
        setMensagem(json.error || "Não foi possível gerar o certificado.");
        return;
      }
      const bytes = Uint8Array.from(atob(json.pdfBase64), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      setPrevia({
        id,
        url,
        titulo: `Certificado ${json.numeroCertificado ?? ""}`.trim(),
      });
      onRecarregar(json);
    } finally {
      setEnviando(false);
    }
  }

  async function abrirArquivo(id: string, kind: "gerado" | "assinado" | "externo", baixar = false) {
    const resposta = await fetch(
      `/api/gestao-plataformas/treinamentos?id=${encodeURIComponent(id)}&kind=${kind}${
        baixar ? "&baixar=1" : ""
      }`
    );
    const json = (await resposta.json()) as { url?: string; error?: string };
    if (!resposta.ok || !json.url) {
      setMensagem(json.error || "Não foi possível abrir o arquivo.");
      return;
    }
    if (baixar) {
      window.open(json.url, "_blank", "noopener,noreferrer");
      return;
    }
    setPrevia({ id, url: json.url, titulo: "Certificado" });
  }

  async function anexarAssinado(id: string, arquivo: File) {
    const form = new FormData();
    form.set("id", id);
    form.set("tipo", "assinado");
    form.set("arquivo", arquivo);
    const resposta = await fetch("/api/gestao-plataformas/treinamentos", {
      method: "POST",
      body: form,
    });
    const json = (await resposta.json()) as PainelParcial & { error?: string };
    if (!resposta.ok) {
      setMensagem(json.error || "Não foi possível anexar a versão assinada.");
      return;
    }
    setMensagem("Versão assinada anexada.");
    onRecarregar(json);
  }

  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-2xl border border-[#DCE5F4] border-t-[3px] border-t-[#C89219] bg-white p-4 shadow-sm">
        <h3 className="font-semibold text-[#101D4A]">{"NR's - Certificados"}</h3>
        <p className="text-xs text-slate-500">
          Selecione a NR/treinamento do catálogo, registre a capacitação e só então gere o certificado.
          O PDF gerado aguarda assinaturas e não autoriza, por si só, a execução de atividades.
        </p>

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <label className={`${LABEL} md:col-span-2 xl:col-span-3`}>
            Buscar NR/treinamento
            <input
              className={`${INPUT} mt-1`}
              value={busca}
              onChange={(event) => setBusca(event.target.value)}
              placeholder="Código ou nome do treinamento"
            />
          </label>
          <label className={`${LABEL} md:col-span-2 xl:col-span-3`}>
            Selecionar NR/treinamento
            <select
              className={`${INPUT} mt-1`}
              value={cursoId}
              onChange={(event) => aplicarCatalogo(event.target.value)}
            >
              <option value="">Selecione no catálogo</option>
              {filtrados.map((curso) => (
                <option key={curso.id} value={curso.id}>
                  {rotuloCatalogoNr(curso)}
                </option>
              ))}
            </select>
          </label>
          <label className={LABEL}>
            Data de início
            <input
              className={`${INPUT} mt-1`}
              type="date"
              value={dataInicio}
              onChange={(event) => {
                setDataInicio(event.target.value);
                if (!dataConclusao) setDataConclusao(event.target.value);
              }}
            />
          </label>
          <label className={LABEL}>
            Data de conclusão
            <input
              className={`${INPUT} mt-1`}
              type="date"
              value={dataConclusao}
              onChange={(event) => setDataConclusao(event.target.value)}
            />
          </label>
          <label className={LABEL}>
            Carga horária (minutos)
            <input
              className={`${INPUT} mt-1`}
              inputMode="numeric"
              value={cargaHorariaMinutos}
              onChange={(event) => setCargaHorariaMinutos(event.target.value.replace(/\D/g, ""))}
            />
            <span className="mt-1 block text-[11px] text-slate-500">
              {rotuloCargaHorariaMinutos(cargaHorariaMinutos ? Number(cargaHorariaMinutos) : null)}
            </span>
          </label>
          <label className={LABEL}>
            Local de realização
            <input
              className={`${INPUT} mt-1`}
              value={localRealizacao}
              onChange={(event) => setLocalRealizacao(event.target.value)}
            />
          </label>
          <label className={LABEL}>
            Tipo
            <select
              className={`${INPUT} mt-1`}
              value={tipoTreinamento}
              onChange={(event) =>
                setTipoTreinamento(event.target.value as typeof tipoTreinamento)
              }
            >
              <option value="">Selecione</option>
              {TIPOS_TREINAMENTO_NR.map((tipo) => (
                <option key={tipo} value={tipo}>
                  {TIPO_TREINAMENTO_NR_LABEL[tipo]}
                </option>
              ))}
            </select>
          </label>
          <label className={LABEL}>
            Modalidade
            <input
              className={`${INPUT} mt-1`}
              value={modalidade}
              onChange={(event) => setModalidade(event.target.value)}
              placeholder="Presencial, EAD…"
            />
          </label>
        </div>

        <button
          type="button"
          className={BTN_SEC}
          onClick={() => setDetalhesAbertos((atual) => !atual)}
        >
          {detalhesAbertos ? "Ocultar detalhes" : "Detalhes do treinamento"}
        </button>

        {detalhesAbertos ? (
          <div className="grid gap-3 md:grid-cols-2">
            <label className={`${LABEL} md:col-span-2`}>
              Conteúdo programático
              <textarea
                className="mt-1 min-h-[110px] w-full rounded-xl border border-[#DCE5F4] bg-white px-3 py-2 text-sm text-[#101D4A]"
                value={conteudoProgramatico}
                onChange={(event) => setConteudoProgramatico(event.target.value)}
              />
            </label>
            <label className={LABEL}>
              Código da NR
              <input className={`${INPUT} mt-1`} value={codigoNr} onChange={(e) => setCodigoNr(e.target.value)} />
            </label>
            <label className={LABEL}>
              Nome do treinamento
              <input
                className={`${INPUT} mt-1`}
                value={nomeTreinamento}
                onChange={(e) => setNomeTreinamento(e.target.value)}
              />
            </label>
            <div className="space-y-2 md:col-span-2">
              <p className={LABEL}>Instrutores</p>
              {instrutores.map((item, indice) => (
                <div key={indice} className="grid gap-2 md:grid-cols-[1fr_1fr_auto]">
                  <input
                    className={INPUT}
                    placeholder="Nome"
                    value={item.nome}
                    onChange={(event) =>
                      setInstrutores((atual) =>
                        atual.map((linha, i) =>
                          i === indice ? { ...linha, nome: event.target.value } : linha
                        )
                      )
                    }
                  />
                  <input
                    className={INPUT}
                    placeholder="Qualificação"
                    value={item.qualificacao}
                    onChange={(event) =>
                      setInstrutores((atual) =>
                        atual.map((linha, i) =>
                          i === indice ? { ...linha, qualificacao: event.target.value } : linha
                        )
                      )
                    }
                  />
                  <button
                    type="button"
                    className={BTN_SEC}
                    onClick={() =>
                      setInstrutores((atual) => atual.filter((_, i) => i !== indice))
                    }
                  >
                    Remover
                  </button>
                </div>
              ))}
              <button
                type="button"
                className={BTN_SEC}
                onClick={() =>
                  setInstrutores((atual) => [...atual, { nome: "", qualificacao: "" }])
                }
              >
                Incluir instrutor
              </button>
            </div>
            <label className={LABEL}>
              Responsável técnico
              <input
                className={`${INPUT} mt-1`}
                value={responsavelTecnicoNome}
                onChange={(e) => setResponsavelTecnicoNome(e.target.value)}
              />
            </label>
            <label className={LABEL}>
              Qualificação do responsável técnico
              <input
                className={`${INPUT} mt-1`}
                value={responsavelTecnicoQualificacao}
                onChange={(e) => setResponsavelTecnicoQualificacao(e.target.value)}
              />
            </label>
            <label className={LABEL}>
              Organização que ministrou
              <input
                className={`${INPUT} mt-1`}
                value={organizacaoMinistrante}
                onChange={(e) => setOrganizacaoMinistrante(e.target.value)}
              />
            </label>
            <label className={LABEL}>
              Próximo treinamento previsto
              <input
                className={`${INPUT} mt-1`}
                type="date"
                value={proximoTreinamentoEm}
                onChange={(e) => setProximoTreinamentoEm(e.target.value)}
              />
            </label>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={BTN}
            disabled={enviando || salvando}
            onClick={() => void salvar(false)}
          >
            Salvar rascunho
          </button>
          <button
            type="button"
            className={BTN}
            disabled={enviando || salvando}
            onClick={() => void salvar(true)}
          >
            Confirmar conclusão
          </button>
          <label className={`${BTN_SEC} cursor-pointer`}>
            Anexar certificado existente
            <input
              type="file"
              className="hidden"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              onChange={(event) => {
                const arquivo = event.target.files?.[0];
                if (arquivo) void anexarExterno(arquivo);
                event.currentTarget.value = "";
              }}
            />
          </label>
        </div>
        {mensagem ? <p className="text-sm text-[#101D4A]">{mensagem}</p> : null}
        {pendencias.length > 0 ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <p className="font-medium">Pendências para emitir certificado</p>
            <ul className="mt-1 list-disc pl-5">
              {pendencias.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      <section className="space-y-2">
        <h4 className="text-sm font-semibold text-[#101D4A]">Treinamentos registrados</h4>
        {daPessoa.map((item) => {
          const podeEmitir = aptoParaEmitirCertificado(item);
          const faltas = pendenciasEmissaoCertificado(item);
          const temArquivo =
            Boolean(item.arquivoAssinadoPath) ||
            Boolean(item.arquivoGeradoPath) ||
            Boolean(item.arquivoExternoPath);
          return (
            <article
              key={item.id}
              className="rounded-2xl border border-[#DCE5F4] bg-white px-4 py-3 shadow-sm"
            >
              <p className="font-semibold text-[#101D4A]">
                {item.codigoNr ? `${item.codigoNr} — ` : ""}
                {item.nomeTreinamento}
              </p>
              <p className="text-xs text-slate-500">
                {periodoLabel(item.dataInicio, item.dataConclusao)} ·{" "}
                {rotuloCargaHorariaMinutos(item.cargaHorariaMinutos)} ·{" "}
                {SITUACAO_TREINAMENTO_NR_LABEL[item.situacao]}
              </p>
              {item.emitidoEm || item.vencimentoEm ? (
                <p className="text-xs text-slate-500">
                  {item.emitidoEm
                    ? `Emitido em ${formatDateIsoToBR(item.emitidoEm.slice(0, 10))}`
                    : null}
                  {item.emitidoEm && item.vencimentoEm ? " · " : null}
                  {item.vencimentoEm
                    ? `Vencimento do certificado: ${formatDateIsoToBR(item.vencimentoEm)}`
                    : null}
                </p>
              ) : null}
              {item.proximoTreinamentoEm ? (
                <p className="text-xs text-slate-500">
                  Próximo treinamento previsto: {formatDateIsoToBR(item.proximoTreinamentoEm)}
                </p>
              ) : null}
              {item.situacao === "rascunho" && faltas.length > 0 ? (
                <p className="mt-1 text-xs text-amber-700">
                  Rascunho incompleto: {faltas.slice(0, 3).join("; ")}
                  {faltas.length > 3 ? "…" : ""}
                </p>
              ) : null}
              <div className="mt-2 flex flex-wrap gap-2">
                {podeEmitir ? (
                  <button
                    type="button"
                    className={BTN}
                    disabled={enviando}
                    onClick={() => void emitir(item.id)}
                  >
                    Gerar certificado
                  </button>
                ) : null}
                {item.arquivoGeradoPath ? (
                  <>
                    <button type="button" className={BTN_SEC} onClick={() => void abrirArquivo(item.id, "gerado")}>
                      Visualizar PDF
                    </button>
                    <button
                      type="button"
                      className={BTN_SEC}
                      onClick={() => void abrirArquivo(item.id, "gerado", true)}
                    >
                      Baixar
                    </button>
                  </>
                ) : null}
                {item.arquivoAssinadoPath ? (
                  <>
                    <button type="button" className={BTN_SEC} onClick={() => void abrirArquivo(item.id, "assinado")}>
                      Visualizar assinado
                    </button>
                    <button
                      type="button"
                      className={BTN_SEC}
                      onClick={() => void abrirArquivo(item.id, "assinado", true)}
                    >
                      Baixar assinado
                    </button>
                  </>
                ) : null}
                {item.arquivoExternoPath ? (
                  <>
                    <button type="button" className={BTN_SEC} onClick={() => void abrirArquivo(item.id, "externo")}>
                      Visualizar anexo
                    </button>
                    <button
                      type="button"
                      className={BTN_SEC}
                      onClick={() => void abrirArquivo(item.id, "externo", true)}
                    >
                      Baixar anexo
                    </button>
                  </>
                ) : null}
                {item.situacao === "aguardando_assinaturas" ? (
                  <label className={`${BTN_SEC} cursor-pointer`}>
                    Anexar versão assinada
                    <input
                      type="file"
                      className="hidden"
                      accept="application/pdf,image/jpeg,image/png,image/webp"
                      onChange={(event) => {
                        const arquivo = event.target.files?.[0];
                        if (arquivo) void anexarAssinado(item.id, arquivo);
                        event.currentTarget.value = "";
                      }}
                    />
                  </label>
                ) : null}
                {!temArquivo && !podeEmitir ? (
                  <span className="text-xs text-slate-500">Emissão bloqueada até concluir os dados.</span>
                ) : null}
              </div>
            </article>
          );
        })}

        {certificadosLegado.map((item) => {
          const curso = cursos.find((c) => c.id === item.cursoId);
          return (
            <article
              key={`legado-${item.id}`}
              className="rounded-2xl border border-[#DCE5F4] bg-white px-4 py-3 shadow-sm"
            >
              <p className="font-semibold text-[#101D4A]">{curso?.nome ?? "Certificado"}</p>
              <p className="text-xs text-slate-500">
                {formatDateIsoToBR(item.realizadoEm)} · Certificado anexado (legado)
              </p>
            </article>
          );
        })}

        {daPessoa.length === 0 && certificadosLegado.length === 0 ? (
          <p className="text-sm text-slate-500">Nenhuma NR registrada nesta ficha.</p>
        ) : null}
      </section>

      {previa ? (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 p-3">
          <div className="flex h-[90dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <header className="flex items-center justify-between gap-3 border-b border-[#DCE5F4] px-4 py-3">
              <h3 className="font-semibold text-[#101D4A]">{previa.titulo || "Prévia do certificado"}</h3>
              <div className="flex gap-2">
                <a className={BTN_SEC} href={previa.url} download>
                  Baixar PDF
                </a>
                <button
                  type="button"
                  className={BTN}
                  onClick={() => {
                    URL.revokeObjectURL(previa.url);
                    setPrevia(null);
                  }}
                >
                  Fechar
                </button>
              </div>
            </header>
            <iframe title="Prévia do certificado" src={previa.url} className="min-h-0 flex-1 w-full" />
          </div>
        </div>
      ) : null}
    </div>
  );
}
