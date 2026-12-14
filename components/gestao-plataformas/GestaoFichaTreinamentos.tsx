"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { formatDateIsoToBR } from "@/lib/agendamento-datetime";
import { nomeArquivoCertificadoNr } from "@/lib/certificado-nome-arquivo";
import { CURSO_NR20_LABEL } from "@/lib/certificado-nr-modelos";
import {
  aptoParaEmitirCertificado,
  MENSAGEM_ERRO_TREINAMENTO_NR,
  pendenciasEmissaoCertificado,
  rotuloCargaHorariaMinutos,
  rotuloCatalogoNr,
  SITUACAO_TREINAMENTO_NR_LABEL,
  treinamentosVigentesNaFicha,
  type TreinamentoNrRegistro,
} from "@/lib/gestao-plataforma-treinamentos";
import {
  mensagemLacunasCatalogo,
  resolverPadraoCursoNr,
} from "@/lib/treinamento-modelo-catalogo";
import {
  cursoAtivo,
  type CertificadoRegistro,
  type CursoCatalogo,
} from "@/lib/gestao-plataformas";
import type { ClienteColaboradorLinha } from "@/lib/portal-colaboradores";
import { formatCurrency } from "@/lib/money";
import {
  precoCatalogoDefinido,
  reaisTextoParaCentavos,
} from "@/lib/treinamento-financeiro";

const INPUT =
  "h-10 w-full rounded-xl border border-[#DCE5F4] bg-white px-3 text-sm text-[#101D4A] outline-none focus:border-[#4945FF]";
const LABEL = "block text-xs font-medium text-slate-600";
const BTN =
  "rounded-xl bg-[#101D4A] px-3 py-2 text-sm font-semibold text-white shadow-sm disabled:opacity-60";
const BTN_SEC =
  "rounded-xl border border-[#DCE5F4] bg-white px-3 py-2 text-sm font-medium text-[#101D4A]";
const BTN_PERIGO =
  "rounded-xl border border-rose-200 bg-white px-3 py-2 text-sm font-medium text-rose-800 hover:bg-rose-50 disabled:opacity-60";

export function confirmacaoRemocaoTreinamentoAberta(): boolean {
  return (
    typeof document !== "undefined" &&
    document.querySelector("[data-confirmacao-treinamento-nr]") !== null
  );
}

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
  const [cursoId, setCursoId] = useState("");
  const [semCobranca, setSemCobranca] = useState(false);
  const [motivoSemCobranca, setMotivoSemCobranca] = useState("");
  const [valorTexto, setValorTexto] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [pendencias, setPendencias] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [previa, setPrevia] = useState<{
    id: string;
    url: string;
    downloadUrl: string;
    nomeArquivo: string;
    titulo: string;
    revogarAoFechar: boolean;
  } | null>(null);
  const [confirmacaoRemocao, setConfirmacaoRemocao] = useState<TreinamentoNrRegistro | null>(null);
  const requestIdRegistroRef = useRef<string | null>(null);
  const [removendo, setRemovendo] = useState(false);

  const daPessoa = treinamentosVigentesNaFicha(treinamentos, colaborador.id);
  const certificadosLegado = certificados.filter((item) => item.colaboradorId === colaborador.id);
  const cursoSelecionado = ativos.find((item) => item.id === cursoId) ?? null;
  const resolucao = useMemo(
    () => (cursoSelecionado ? resolverPadraoCursoNr(cursoSelecionado) : null),
    [cursoSelecionado]
  );

  function selecionarCurso(id: string) {
    setCursoId(id);
    setMensagem("");
    setPendencias([]);
    const curso = ativos.find((item) => item.id === id);
    setSemCobranca(false);
    setMotivoSemCobranca("");
    setValorTexto(
      curso && precoCatalogoDefinido(curso.valorCentavos)
        ? (curso.valorCentavos / 100).toFixed(2).replace(".", ",")
        : ""
    );
  }

  async function registrar() {
    if (!cursoId || !resolucao?.ok) {
      setMensagem(
        resolucao && !resolucao.ok
          ? mensagemLacunasCatalogo(resolucao.lacunas)
          : "Selecione a NR."
      );
      return;
    }
    if (semCobranca && motivoSemCobranca.trim().length < 3) {
      setMensagem("Informe a justificativa de Sem cobrança.");
      return;
    }
    const valorInformado = reaisTextoParaCentavos(valorTexto);
    const catalogo = precoCatalogoDefinido(cursoSelecionado?.valorCentavos)
      ? cursoSelecionado?.valorCentavos
      : null;
    if (!semCobranca && catalogo == null && valorInformado == null) {
      setMensagem("O catálogo não tem preço. Informe o valor a cobrar ou marque Sem cobrança.");
      return;
    }
    if (!requestIdRegistroRef.current) requestIdRegistroRef.current = crypto.randomUUID();
    setEnviando(true);
    setMensagem("");
    try {
      const resposta = await fetch("/api/gestao-plataformas/treinamentos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: requestIdRegistroRef.current,
          colaboradorId: colaborador.id,
          cursoId,
          situacao: "concluido",
          confirmarConclusao: true,
          semCobranca,
          motivoSemCobranca: semCobranca ? motivoSemCobranca.trim() : null,
          valorCobradoCentavos:
            semCobranca || valorInformado == null || valorInformado === catalogo
              ? null
              : valorInformado,
        }),
      });
      const json = (await resposta.json()) as PainelParcial & {
        error?: string;
        pendencias?: string[];
      };
      if (!resposta.ok) {
        setMensagem(json.error || MENSAGEM_ERRO_TREINAMENTO_NR.REGISTRO);
        return;
      }
      requestIdRegistroRef.current = null;
      setPendencias(json.pendencias ?? []);
      setMensagem(
        (json.pendencias ?? []).length > 0
          ? "Treinamento registrado, mas o certificado ainda tem pendências."
          : "Treinamento registrado."
      );
      setCursoId("");
      onRecarregar(json);
    } catch {
      setMensagem(MENSAGEM_ERRO_TREINAMENTO_NR.REGISTRO);
    } finally {
      setEnviando(false);
    }
  }

  async function reemitirCertificado(id: string) {
    const confirmou = window.confirm(
      "Reemitir o certificado com o CPF completo? A versão atual, inclusive assinatura ou anexo, será arquivada no histórico e o certificado voltará a aguardar assinaturas."
    );
    if (!confirmou) return;
    await emitir(id, true);
  }

  function nomeArquivoParaItem(
    id: string,
    kind: "gerado" | "assinado" | "externo",
    versaoHistorica?: number | null
  ): string {
    const item = treinamentos.find((t) => t.id === id);
    return nomeArquivoCertificadoNr({
      codigoNr: item?.codigoNr,
      colaboradorNome: colaborador.nome,
      dataTreinamento: item?.dataInicio || item?.dataConclusao,
      assinado: kind === "assinado",
      versaoHistorica,
    });
  }

  function urlEntregaArquivo(
    id: string,
    kind: "gerado" | "assinado" | "externo",
    nomeArquivo: string,
    opcoes?: { baixar?: boolean; versao?: number | null; cacheBust?: number }
  ): string {
    const base = `/api/gestao-plataformas/treinamentos/${encodeURIComponent(id)}/${kind}/${encodeURIComponent(
      nomeArquivo
    )}`;
    const qs = new URLSearchParams();
    if (opcoes?.baixar) qs.set("baixar", "1");
    if (opcoes?.versao && opcoes.versao >= 1) qs.set("versao", String(opcoes.versao));
    if (opcoes?.cacheBust) qs.set("t", String(opcoes.cacheBust));
    const query = qs.toString();
    return query ? `${base}?${query}` : base;
  }

  async function emitir(id: string, forcarNovaVersao = false) {
    setEnviando(true);
    setMensagem("");
    try {
      const resposta = await fetch("/api/gestao-plataformas/treinamentos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "emitir", id, forcarNovaVersao }),
      });
      const json = (await resposta.json()) as PainelParcial & {
        error?: string;
        pdfBase64?: string;
        numeroCertificado?: string;
        nomeArquivo?: string;
      };
      if (!resposta.ok || !json.pdfBase64) {
        setMensagem(json.error || MENSAGEM_ERRO_TREINAMENTO_NR.PDF);
        return;
      }
      // Usa a rota autenticada com o nome amigável no último segmento da URL (nunca blob: com UUID),
      // para que o visualizador nativo de PDF exiba e baixe com o nome padronizado.
      const nomeArquivo = json.nomeArquivo || nomeArquivoParaItem(id, "gerado");
      const cacheBust = Date.now();
      setPrevia({
        id,
        url: urlEntregaArquivo(id, "gerado", nomeArquivo, { cacheBust }),
        downloadUrl: urlEntregaArquivo(id, "gerado", nomeArquivo, { baixar: true, cacheBust }),
        nomeArquivo,
        titulo: `Certificado ${json.numeroCertificado ?? ""}`.trim(),
        revogarAoFechar: false,
      });
      onRecarregar(json);
    } catch {
      setMensagem(MENSAGEM_ERRO_TREINAMENTO_NR.PDF);
    } finally {
      setEnviando(false);
    }
  }

  async function abrirArquivo(
    id: string,
    kind: "gerado" | "assinado" | "externo",
    baixar = false,
    versao?: number | null
  ) {
    const nomeArquivo = nomeArquivoParaItem(id, kind, versao);
    if (baixar) {
      const link = document.createElement("a");
      link.href = urlEntregaArquivo(id, kind, nomeArquivo, { baixar: true, versao });
      link.download = nomeArquivo;
      link.rel = "noopener noreferrer";
      document.body.appendChild(link);
      link.click();
      link.remove();
      return;
    }
    setPrevia({
      id,
      url: urlEntregaArquivo(id, kind, nomeArquivo, { versao }),
      downloadUrl: urlEntregaArquivo(id, kind, nomeArquivo, { baixar: true, versao }),
      nomeArquivo,
      titulo: kind === "assinado" ? "Certificado assinado" : "Certificado",
      revogarAoFechar: false,
    });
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

  async function confirmarRemocaoTreinamento() {
    if (!confirmacaoRemocao) return;
    const alvo = confirmacaoRemocao;
    setRemovendo(true);
    setMensagem("");
    try {
      const resposta = await fetch("/api/gestao-plataformas/treinamentos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "remover", id: alvo.id }),
      });
      const json = (await resposta.json()) as PainelParcial & { error?: string };
      if (!resposta.ok) {
        setMensagem(json.error || "Não foi possível remover o treinamento.");
        return;
      }
      setConfirmacaoRemocao(null);
      setMensagem("Treinamento removido da ficha.");
      onRecarregar(json);
    } finally {
      setRemovendo(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-2xl border border-[#DCE5F4] border-t-[3px] border-t-[#C89219] bg-white p-4 shadow-sm">
        <h3 className="font-semibold text-[#101D4A]">{"NR's - Certificados"}</h3>
        <p className="text-xs text-slate-500">
          Selecione a NR e registre o treinamento. Conteúdo, carga horária, modalidade e instrutor
          vêm do catálogo e ficam gravados no registro.
        </p>

        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
          <label className={LABEL}>
            Selecionar NR
            <select
              className={`${INPUT} mt-1`}
              value={cursoId}
              onChange={(event) => selecionarCurso(event.target.value)}
            >
              <option value="">Selecione no catálogo</option>
              {ativos.map((curso) => (
                <option key={curso.id} value={curso.id}>
                  {rotuloCatalogoNr(curso)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className={`${BTN} h-10`}
            disabled={enviando || salvando || !cursoId || resolucao?.ok !== true}
            onClick={() => void registrar()}
          >
            Registrar treinamento
          </button>
        </div>

        {resolucao?.ok ? (
          <div className="space-y-2 rounded-xl border border-[#DCE5F4] bg-slate-50/70 p-3 text-sm text-[#101D4A]">
            <p className="font-medium">
              {resolucao.padrao.codigoNr} — {resolucao.padrao.nomeTreinamento}
            </p>
            <p className="text-xs text-slate-600">
              {rotuloCargaHorariaMinutos(resolucao.padrao.cargaHorariaMinutos)} ·{" "}
              {resolucao.padrao.modalidade} · {resolucao.padrao.instrutores[0]?.nome}
              {resolucao.padrao.instrutores[0]?.qualificacao
                ? ` (${resolucao.padrao.instrutores[0].qualificacao})`
                : ""}
              {" · "}validade interna de 1 ano, contada na emissão
            </p>
            <p className="text-xs text-slate-500">
              Data de realização: o dia do registro, no horário de São Paulo. Emissão e reemissão
              não alteram essa data.
            </p>
            {resolucao.padrao.escopoAviso ? (
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {resolucao.padrao.escopoAviso}
              </p>
            ) : null}
            <details>
              <summary className="cursor-pointer text-xs font-medium text-slate-600">
                Conteúdo programático do catálogo
              </summary>
              <pre className="mt-2 whitespace-pre-wrap font-sans text-xs text-slate-600">
                {resolucao.padrao.conteudoProgramatico}
              </pre>
            </details>
          </div>
        ) : resolucao && !resolucao.ok ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <p className="font-medium">Falta configurar no catálogo</p>
            <ul className="mt-1 list-disc pl-5">
              {resolucao.lacunas.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="grid gap-3 md:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)]">
          <label className={LABEL}>
            Valor a cobrar
            <input
              className={`${INPUT} mt-1`}
              inputMode="decimal"
              placeholder="0,00"
              value={valorTexto}
              disabled={semCobranca}
              onChange={(event) => setValorTexto(event.target.value)}
            />
            <span className="mt-1 block text-[11px] text-slate-500">
              {(() => {
                const curso = ativos.find((item) => item.id === cursoId);
                if (!curso) return "O valor do catálogo fica congelado neste registro.";
                return precoCatalogoDefinido(curso.valorCentavos)
                  ? `Catálogo: ${formatCurrency(curso.valorCentavos / 100)}. Só um administrador altera o valor.`
                  : "Este curso não tem preço no catálogo. Informe o valor ou marque Sem cobrança.";
              })()}
            </span>
          </label>
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm text-[#101D4A]">
              <input
                type="checkbox"
                checked={semCobranca}
                onChange={(event) => setSemCobranca(event.target.checked)}
              />
              Sem cobrança
            </label>
            {semCobranca ? (
              <input
                className={INPUT}
                placeholder="Justificativa (cortesia, incluído em contrato…)"
                value={motivoSemCobranca}
                onChange={(event) => setMotivoSemCobranca(event.target.value)}
              />
            ) : null}
          </div>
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
          const cursoDoItem = ativos.find((curso) => curso.id === item.cursoId);
          const lacunaCatalogo = resolverPadraoCursoNr(
            cursoDoItem ?? {
              codigo: item.codigoNr,
              nome: item.nomeTreinamento,
              tituloTreinamento: item.nomeTreinamento,
            }
          );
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
                {item.classeInstalacaoNr20 ? ` · Classe ${item.classeInstalacaoNr20}` : ""}
              </p>
              <p className="text-xs text-slate-500">
                {periodoLabel(item.dataInicio, item.dataConclusao)} ·{" "}
                {rotuloCargaHorariaMinutos(item.cargaHorariaMinutos)} ·{" "}
                {SITUACAO_TREINAMENTO_NR_LABEL[item.situacao]}
                {item.cursoNr20 ? ` · ${CURSO_NR20_LABEL[item.cursoNr20]}` : ""}
              </p>
              {item.maquinaEquipamento || item.atividadeDesenvolvida ? (
                <p className="text-xs text-slate-500">
                  {[
                    item.maquinaEquipamento ? `Equipamento: ${item.maquinaEquipamento}` : "",
                    item.atividadeDesenvolvida ? `Atividade: ${item.atividadeDesenvolvida}` : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              ) : null}
              {item.emitidoEm || item.vencimentoEm ? (
                <p className="text-xs text-slate-500">
                  {item.emitidoEm
                    ? `Emitido em ${formatDateIsoToBR(item.emitidoEm.slice(0, 10))}`
                    : null}
                  {item.emitidoEm ? " · " : null}
                  {item.vencimentoEm
                    ? `Vencimento do certificado${
                        item.origemValidade === "normativo"
                          ? " (normativo)"
                          : item.origemValidade === "interno"
                            ? " (prazo interno)"
                            : ""
                      }: ${formatDateIsoToBR(item.vencimentoEm)}`
                    : "Sem vencimento periódico fixo"}
                </p>
              ) : null}
              {item.proximoTreinamentoEm ? (
                <p className="text-xs text-slate-500">
                  Próximo treinamento previsto: {formatDateIsoToBR(item.proximoTreinamentoEm)}
                </p>
              ) : null}
              {!podeEmitir && (!lacunaCatalogo.ok || faltas.length > 0) ? (
                <p className="mt-1 text-xs text-amber-700">
                  {!lacunaCatalogo.ok
                    ? mensagemLacunasCatalogo(lacunaCatalogo.lacunas)
                    : `Pendências: ${faltas.slice(0, 3).join("; ")}${faltas.length > 3 ? "…" : ""}`}
                </p>
              ) : null}
              {item.arquivoGeradoPath && (item.cpfImpressoCompleto === false || !item.codigoValidacao) ? (
                <p className="mt-1 text-xs text-amber-700">
                  {item.cpfImpressoCompleto === false
                    ? "O PDF emitido traz o CPF mascarado. Reemita o certificado para imprimir o CPF completo e o QR Code de validação."
                    : "O PDF foi emitido antes do QR Code de validação. Reemita o certificado se quiser incluir a validação por QR Code."}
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
                {item.arquivoGeradoPath && (item.cpfImpressoCompleto === false || !item.codigoValidacao) ? (
                  <button
                    type="button"
                    className={BTN}
                    disabled={enviando}
                    onClick={() => void reemitirCertificado(item.id)}
                  >
                    Reemitir certificado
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
                <button
                  type="button"
                  className={BTN_PERIGO}
                  disabled={enviando || removendo}
                  onClick={() => setConfirmacaoRemocao(item)}
                >
                  Remover treinamento
                </button>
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
                <a
                  className={BTN_SEC}
                  href={previa.downloadUrl}
                  download={previa.nomeArquivo || true}
                >
                  Baixar PDF
                </a>
                <button
                  type="button"
                  className={BTN}
                  onClick={() => {
                    if (previa.revogarAoFechar) {
                      URL.revokeObjectURL(previa.url);
                    }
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

      <ConfirmacaoRemocaoTreinamento
        aberto={Boolean(confirmacaoRemocao)}
        ocupado={removendo}
        onCancelar={() => {
          if (!removendo) setConfirmacaoRemocao(null);
        }}
        onConfirmar={() => void confirmarRemocaoTreinamento()}
      />
    </div>
  );
}

function ConfirmacaoRemocaoTreinamento({
  aberto,
  ocupado,
  onCancelar,
  onConfirmar,
}: {
  aberto: boolean;
  ocupado: boolean;
  onCancelar: () => void;
  onConfirmar: () => void;
}) {
  const tituloId = useId();
  const cancelarRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [montado, setMontado] = useState(false);

  useEffect(() => {
    setMontado(true);
  }, []);

  useEffect(() => {
    if (!aberto || !montado) return;
    cancelarRef.current?.focus();
    function aoTeclar(event: KeyboardEvent) {
      if (event.key === "Escape" && !ocupado) {
        event.preventDefault();
        event.stopPropagation();
        onCancelar();
      }
    }
    function conter(event: KeyboardEvent) {
      if (event.key !== "Tab" || !dialogRef.current) return;
      const foco = dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (foco.length === 0) return;
      const primeiro = foco[0];
      const ultimo = foco[foco.length - 1];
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
  }, [aberto, montado, ocupado, onCancelar]);

  if (!aberto || !montado) return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[130] flex items-end justify-center bg-black/55 p-3 sm:items-center"
      data-confirmacao-treinamento-nr=""
    >
      <button
        type="button"
        className="absolute inset-0"
        aria-label="Cancelar remoção"
        disabled={ocupado}
        onClick={onCancelar}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        className="relative z-10 w-full max-w-md rounded-2xl bg-white p-5 shadow-xl"
      >
        <h2 id={tituloId} className="text-base font-bold text-[#101D4A]">
          Remover treinamento?
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          O treinamento será removido da ficha deste colaborador e os certificados vinculados
          deixarão de estar disponíveis no sistema. Deseja continuar?
        </p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            ref={cancelarRef}
            type="button"
            className={BTN_SEC}
            disabled={ocupado}
            onClick={onCancelar}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="rounded-xl bg-[#9f1239] px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"
            disabled={ocupado}
            onClick={onConfirmar}
          >
            {ocupado ? "Removendo…" : "Remover treinamento"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
