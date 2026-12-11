"use client";

import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import {
  estadoFormularioCursoNrParaEdicao,
  estadoInicialFormularioCursoNr,
  filtrarCursosCatalogoNr,
  montarAcaoSalvarCursoNr,
  type FormularioCursoNrEstado,
} from "@/lib/gestao-cursos-modal";
import {
  buscarModeloCertificadoNr,
  formatarTopicosNumerados,
  MODELOS_CERTIFICADO_NR,
} from "@/lib/certificado-nr-modelos";
import {
  rotuloCatalogoNr,
  TIPOS_TREINAMENTO_NR,
  TIPO_TREINAMENTO_NR_LABEL,
} from "@/lib/gestao-plataforma-treinamentos";
import {
  type AcaoGestaoPlataformas,
  type CursoCatalogo,
} from "@/lib/gestao-plataformas";
import { formatCurrency, maskMoneyInput } from "@/lib/money";

const INPUT =
  "h-10 w-full rounded-xl border border-[#e8edf5] bg-white px-3 text-sm text-[#0b1f4d] outline-none focus:border-[#c9972b]";
const LABEL = "block text-xs font-medium text-slate-600";
const SECAO_TITULO =
  "text-xs font-semibold uppercase tracking-wide text-[#0b1f4d]/80";
const FORM_ID = "gestao-curso-nr-form";

export type ResultadoSalvarCurso = { ok: boolean; error?: string };

export function GestaoCursosAba({
  cursos,
  salvando,
  onEnviar,
  onSalvarCurso,
}: {
  cursos: CursoCatalogo[];
  salvando: boolean;
  onEnviar: (acao: AcaoGestaoPlataformas) => void;
  onSalvarCurso: (
    acao: Extract<AcaoGestaoPlataformas, { acao: "salvar_curso" }>
  ) => Promise<ResultadoSalvarCurso>;
}) {
  const [modalAberto, setModalAberto] = useState(false);
  const [modoModal, setModoModal] = useState<"novo" | "editar">("novo");
  const [form, setForm] = useState<FormularioCursoNrEstado>(
    estadoInicialFormularioCursoNr
  );
  const [erroModal, setErroModal] = useState("");
  const [mostrarInativos, setMostrarInativos] = useState(false);
  const [modeloSelecionadoId, setModeloSelecionadoId] = useState("");

  const modeloSelecionado = buscarModeloCertificadoNr(modeloSelecionadoId);

  const focoAntesRef = useRef<HTMLElement | null>(null);
  const nomeInputRef = useRef<HTMLInputElement | null>(null);

  const visiveis = filtrarCursosCatalogoNr(cursos, mostrarInativos);

  useEffect(() => {
    if (!modalAberto) return;
    const frame = requestAnimationFrame(() => {
      nomeInputRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [modalAberto]);

  function guardarFocoAtual() {
    focoAntesRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
  }

  function restaurarFoco() {
    const alvo = focoAntesRef.current;
    focoAntesRef.current = null;
    if (alvo && alvo.isConnected) {
      requestAnimationFrame(() => alvo.focus());
    }
  }

  function abrirNovo() {
    guardarFocoAtual();
    setModoModal("novo");
    setForm(estadoInicialFormularioCursoNr());
    setModeloSelecionadoId("");
    setErroModal("");
    setModalAberto(true);
  }

  function abrirEdicao(curso: CursoCatalogo) {
    guardarFocoAtual();
    setModoModal("editar");
    setForm(estadoFormularioCursoNrParaEdicao(curso));
    setModeloSelecionadoId("");
    setErroModal("");
    setModalAberto(true);
  }

  function aplicarModeloOficialNoCurso() {
    const modelo = buscarModeloCertificadoNr(modeloSelecionadoId);
    if (!modelo) return;
    if (
      form.conteudoProgramatico.trim() &&
      !window.confirm(
        "Este curso já possui conteúdo programático preenchido. Deseja substituir pelo modelo base oficial do MTE? (Preço e vínculos serão preservados.)"
      )
    ) {
      return;
    }
    setForm((atual) => ({
      ...atual,
      nome: atual.nome.trim() ? atual.nome : `${modelo.codigoNr} - ${modelo.variante}`,
      codigo: modelo.codigoNr,
      tituloTreinamento: modelo.tituloCertificado,
      conteudoProgramatico: formatarTopicosNumerados(modelo.topicos),
      cargaHorariaMinutos:
        modelo.cargaHorariaMinimaMinutos != null
          ? String(modelo.cargaHorariaMinimaMinutos)
          : atual.cargaHorariaMinutos,
      tipoTreinamento: modelo.tipoTreinamentoSugerido ?? atual.tipoTreinamento,
      modalidade: modelo.modalidadeSugerida ?? atual.modalidade,
      periodicidadeMeses:
        modelo.periodicidadeNormativaMeses != null
          ? String(modelo.periodicidadeNormativaMeses)
          : modelo.periodicidadeInternaSugeridaMeses != null
            ? String(modelo.periodicidadeInternaSugeridaMeses)
            : "",
    }));
  }

  function fecharModal() {
    if (salvando) return;
    setModalAberto(false);
    setErroModal("");
    restaurarFoco();
  }

  function atualizarCampo<K extends keyof FormularioCursoNrEstado>(
    campo: K,
    valor: FormularioCursoNrEstado[K]
  ) {
    setForm((atual) => ({ ...atual, [campo]: valor }));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErroModal("");
    const acao = montarAcaoSalvarCursoNr(form);
    const resultado = await onSalvarCurso(acao);
    if (!resultado.ok) {
      setErroModal(resultado.error || "Não foi possível salvar a NR.");
      return;
    }
    setModalAberto(false);
    setForm(estadoInicialFormularioCursoNr());
    setErroModal("");
    restaurarFoco();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e8edf5] bg-white px-4 py-3">
        <div>
          <h2 className="text-base font-bold text-[#0b1f4d]">
            {"NR's - Certificados"}
          </h2>
          <p className="text-xs text-slate-500">
            Catálogo de treinamentos e normas regulamentadoras vinculados à gestão.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={abrirNovo}
        >
          + Cadastrar NR
        </button>
      </div>

      <label className="flex w-fit items-center gap-2 text-sm text-[#0b1f4d]">
        <input
          type="checkbox"
          checked={mostrarInativos}
          onChange={(event) => setMostrarInativos(event.target.checked)}
        />
        Mostrar NRs inativas
      </label>

      <section className="overflow-hidden rounded-2xl border border-[#e8edf5] bg-white">
        <ul className="divide-y divide-[#e8edf5]">
          {visiveis.map((curso) => (
            <li
              key={curso.id}
              className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <p className="font-medium text-[#0b1f4d]">
                  {rotuloCatalogoNr(curso)}
                </p>
                <p className="text-xs text-slate-500">
                  {formatCurrency(curso.valorCentavos / 100)}
                  {curso.tipoTreinamento
                    ? ` · ${TIPO_TREINAMENTO_NR_LABEL[curso.tipoTreinamento]}`
                    : ""}
                  {curso.inativadoEm ? " · inativa" : ""}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="btn"
                  onClick={() => abrirEdicao(curso)}
                >
                  Editar
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={salvando}
                  onClick={() =>
                    onEnviar(
                      curso.inativadoEm
                        ? { acao: "reativar_curso", id: curso.id }
                        : { acao: "inativar_curso", id: curso.id }
                    )
                  }
                >
                  {curso.inativadoEm ? "Reativar" : "Inativar"}
                </button>
              </div>
            </li>
          ))}
          {visiveis.length === 0 ? (
            <li className="px-4 py-6 text-sm text-slate-500">
              {cursos.length === 0
                ? "Nenhuma NR cadastrada."
                : "Nenhuma NR ativa neste filtro."}
            </li>
          ) : null}
        </ul>
      </section>

      <Modal
        open={modalAberto}
        onClose={fecharModal}
        title={modoModal === "editar" ? "Editar NR" : "Cadastrar NR"}
        subtitle="Cadastre cada treinamento com código, escopo e carga horária próprios. O conteúdo deve seguir a NR oficial aplicável — este formulário não inventa cargas nem programas."
        size="extraWide"
        closeOnOverlayClick={!salvando}
        closeOnEscape={!salvando}
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              className="btn"
              onClick={fecharModal}
              disabled={salvando}
            >
              Cancelar
            </button>
            <button
              type="submit"
              form={FORM_ID}
              className="btn btn-primary"
              disabled={salvando}
            >
              {salvando ? "Salvando..." : "Salvar NR"}
            </button>
          </div>
        }
      >
        <form
          id={FORM_ID}
          className="space-y-6"
          onSubmit={(event) => void handleSubmit(event)}
        >
          {erroModal ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
            >
              {erroModal}
            </div>
          ) : null}

          <section className="space-y-3 rounded-xl border border-[#DCE5F4] bg-slate-50/70 p-3">
            <h4 className={SECAO_TITULO}>Modelo oficial de referência (MTE)</h4>
            <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
              <label className={LABEL}>
                Carregar base oficial (editável, sem sobrescrever sem confirmação)
                <select
                  className={`${INPUT} mt-1`}
                  value={modeloSelecionadoId}
                  onChange={(e) => setModeloSelecionadoId(e.target.value)}
                >
                  <option value="">Selecione um modelo oficial (opcional)</option>
                  {MODELOS_CERTIFICADO_NR.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.codigoNr} — {m.variante}
                      {m.status === "rascunho" ? " [Rascunho]" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="btn h-10"
                disabled={!modeloSelecionadoId}
                onClick={aplicarModeloOficialNoCurso}
              >
                Aplicar modelo
              </button>
            </div>
            {modeloSelecionado ? (
              <div className="space-y-1 text-xs text-slate-600">
                <p>{modeloSelecionado.orientacaoTecnica}</p>
                <p className="text-[11px] text-slate-500">
                  Fonte: {modeloSelecionado.fonteOficial.norma} ({modeloSelecionado.fonteOficial.itemAnexo}) ·{" "}
                  {modeloSelecionado.fonteOficial.versaoConsultada}.
                </p>
              </div>
            ) : null}
          </section>

          <section className="space-y-3">
            <h4 className={SECAO_TITULO}>Identificação e valor</h4>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className={`${LABEL} sm:col-span-2`}>
                Nome da NR / catálogo
                <input
                  ref={nomeInputRef}
                  className={`${INPUT} mt-1`}
                  value={form.nome}
                  onChange={(e) => atualizarCampo("nome", e.target.value)}
                  required
                />
              </label>
              <label className={LABEL}>
                Código da NR
                <input
                  className={`${INPUT} mt-1`}
                  value={form.codigo}
                  onChange={(e) => atualizarCampo("codigo", e.target.value)}
                  placeholder="Ex.: NR-35"
                />
              </label>
              <label className={LABEL}>
                Valor
                <input
                  className={`${INPUT} mt-1`}
                  inputMode="numeric"
                  value={form.valor}
                  onChange={(e) =>
                    atualizarCampo("valor", maskMoneyInput(e.target.value))
                  }
                  required
                />
              </label>
              <label className={`${LABEL} sm:col-span-2 lg:col-span-4`}>
                Nome do treinamento
                <input
                  className={`${INPUT} mt-1`}
                  value={form.tituloTreinamento}
                  onChange={(e) =>
                    atualizarCampo("tituloTreinamento", e.target.value)
                  }
                  placeholder="Escopo específico"
                />
              </label>
            </div>
          </section>

          <section className="space-y-3 border-t border-[#e8edf5] pt-5">
            <h4 className={SECAO_TITULO}>Carga horária e formato</h4>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className={LABEL}>
                Carga horária total (min)
                <input
                  className={`${INPUT} mt-1`}
                  inputMode="numeric"
                  value={form.cargaHorariaMinutos}
                  onChange={(e) =>
                    atualizarCampo(
                      "cargaHorariaMinutos",
                      e.target.value.replace(/\D/g, "")
                    )
                  }
                />
              </label>
              <label className={LABEL}>
                Teoria (min)
                <input
                  className={`${INPUT} mt-1`}
                  inputMode="numeric"
                  value={form.cargaHorariaTeoriaMinutos}
                  onChange={(e) =>
                    atualizarCampo(
                      "cargaHorariaTeoriaMinutos",
                      e.target.value.replace(/\D/g, "")
                    )
                  }
                />
              </label>
              <label className={LABEL}>
                Prática (min)
                <input
                  className={`${INPUT} mt-1`}
                  inputMode="numeric"
                  value={form.cargaHorariaPraticaMinutos}
                  onChange={(e) =>
                    atualizarCampo(
                      "cargaHorariaPraticaMinutos",
                      e.target.value.replace(/\D/g, "")
                    )
                  }
                />
              </label>
              <label className={LABEL}>
                Tipo
                <select
                  className={`${INPUT} mt-1`}
                  value={form.tipoTreinamento}
                  onChange={(e) =>
                    atualizarCampo(
                      "tipoTreinamento",
                      e.target.value as FormularioCursoNrEstado["tipoTreinamento"]
                    )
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
                  value={form.modalidade}
                  onChange={(e) => atualizarCampo("modalidade", e.target.value)}
                />
              </label>
              <label className={LABEL}>
                Periodicidade (meses)
                <input
                  className={`${INPUT} mt-1`}
                  inputMode="numeric"
                  value={form.periodicidadeMeses}
                  onChange={(e) =>
                    atualizarCampo(
                      "periodicidadeMeses",
                      e.target.value.replace(/\D/g, "")
                    )
                  }
                />
              </label>
            </div>
          </section>

          <section className="space-y-3 border-t border-[#e8edf5] pt-5">
            <h4 className={SECAO_TITULO}>Conteúdo programático</h4>
            <label className={LABEL}>
              Conteúdo programático
              <textarea
                className="mt-1 min-h-[110px] w-full rounded-xl border border-[#e8edf5] bg-white px-3 py-2 text-sm text-[#0b1f4d] outline-none focus:border-[#c9972b]"
                value={form.conteudoProgramatico}
                onChange={(e) =>
                  atualizarCampo("conteudoProgramatico", e.target.value)
                }
              />
            </label>
          </section>

          <section className="space-y-3 border-t border-[#e8edf5] pt-5">
            <h4 className={SECAO_TITULO}>
              Responsabilidade técnica e organização
            </h4>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className={LABEL}>
                Responsável técnico
                <input
                  className={`${INPUT} mt-1`}
                  value={form.responsavelTecnicoNome}
                  onChange={(e) =>
                    atualizarCampo("responsavelTecnicoNome", e.target.value)
                  }
                />
              </label>
              <label className={LABEL}>
                Qualificação do responsável
                <input
                  className={`${INPUT} mt-1`}
                  value={form.responsavelTecnicoQualificacao}
                  onChange={(e) =>
                    atualizarCampo(
                      "responsavelTecnicoQualificacao",
                      e.target.value
                    )
                  }
                />
              </label>
              <label className={LABEL}>
                Organização ministrante
                <input
                  className={`${INPUT} mt-1`}
                  value={form.organizacaoMinistrante}
                  onChange={(e) =>
                    atualizarCampo("organizacaoMinistrante", e.target.value)
                  }
                />
              </label>
            </div>
          </section>

          <section className="space-y-3 border-t border-[#e8edf5] pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className={SECAO_TITULO}>Instrutores e qualificações</h4>
              <button
                type="button"
                className="btn"
                onClick={() =>
                  atualizarCampo("instrutores", [
                    ...form.instrutores,
                    { nome: "", qualificacao: "" },
                  ])
                }
              >
                Incluir instrutor
              </button>
            </div>
            <div className="space-y-2">
              {form.instrutores.map((item, indice) => (
                <div
                  key={indice}
                  className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
                >
                  <input
                    className={INPUT}
                    placeholder="Nome"
                    value={item.nome}
                    onChange={(e) =>
                      atualizarCampo(
                        "instrutores",
                        form.instrutores.map((linha, i) =>
                          i === indice ? { ...linha, nome: e.target.value } : linha
                        )
                      )
                    }
                  />
                  <input
                    className={INPUT}
                    placeholder="Qualificação"
                    value={item.qualificacao}
                    onChange={(e) =>
                      atualizarCampo(
                        "instrutores",
                        form.instrutores.map((linha, i) =>
                          i === indice
                            ? { ...linha, qualificacao: e.target.value }
                            : linha
                        )
                      )
                    }
                  />
                  <button
                    type="button"
                    className="btn"
                    onClick={() =>
                      atualizarCampo(
                        "instrutores",
                        form.instrutores.filter((_, i) => i !== indice)
                      )
                    }
                  >
                    Remover
                  </button>
                </div>
              ))}
              {form.instrutores.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Nenhum instrutor informado. Clique em Incluir instrutor para adicionar.
                </p>
              ) : null}
            </div>
          </section>
        </form>
      </Modal>
    </div>
  );
}
