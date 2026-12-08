"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { ClienteContratoAtualCard } from "@/components/clientes/ClienteContratoAtualCard";
import { ClienteContratoFormModal } from "@/components/clientes/ClienteContratoFormModal";
import { ClienteContratosHistoricoTable } from "@/components/clientes/ClienteContratosHistoricoTable";
import { ClienteEncerrarContratoModal } from "@/components/clientes/ClienteEncerrarContratoModal";
import { ClienteIncluirRiscosModal } from "@/components/clientes/ClienteIncluirRiscosModal";
import { ClienteServicosPontuaisSection } from "@/components/clientes/ClienteServicosPontuaisSection";
import { ClienteColaboradoresSection } from "@/components/clientes/ClienteColaboradoresSection";
import { Field, RequiredMark } from "@/components/ui/Field";
import { IconUsers } from "@/components/ui/icons/OutlineIcons";
import { useAuditoriaUsuario } from "@/contexts/AuthContext";
import { useClienteContratos } from "@/hooks/useClienteContratos";
import { useClienteEdit } from "@/hooks/useClienteEdit";
import { useClienteServicosPontuais } from "@/hooks/useClienteServicosPontuais";
import { AUDITORIA_ACOES, AUDITORIA_MODULOS } from "@/lib/auditoria";
import { resolveClienteCnpjError } from "@/lib/cliente-cnpj";
import {
  CLIENTE_DADO_NAO_INFORMADO,
  CLIENTE_SETOR_MAX_LENGTH,
  completarDadosCadastraisCliente,
  textoCadastral,
  type OrcamentoDadosCadastraisFonte,
} from "@/lib/cliente-dados-cadastrais";
import { formatVigenciaContrato } from "@/lib/cliente-contrato-mappers";
import { normalizeClienteProcuracao } from "@/lib/cliente-procuracao";
import {
  formatProcuracaoEfetivaLabel,
  resolverProcuracaoEfetiva,
} from "@/lib/cliente-procuracao-efetiva";
import {
  boolToDisponivelAgendamentoForm,
  formatDisponibilidadeAgendamentoLabel,
  isClienteDisponivelAgendamento,
} from "@/lib/cliente-disponivel-agendamento";
import { SIM_NAO } from "@/lib/constants";
import { formatCNPJ, maskCNPJInput } from "@/lib/cnpj";
import { formatClienteNomeDisplay } from "@/lib/cliente-display";
import { clienteTemContratoVigente } from "@/lib/cliente-contrato-vigencia";
import { resolveDisponibilidadeAgendamentoCliente } from "@/lib/cliente-disponibilidade-agendamento";
import type { ClienteRecord } from "@/lib/types";
import { registrarAuditoria } from "@/services/auditoria.service";
import {
  registrarDisponivelAgendamentoClienteAlterada,
  registrarProcuracaoClienteAlterada,
} from "@/services/cliente-procuracao-audit.service";
import { listarFontesCadastraisDeOrcamentosAprovados } from "@/services/cliente-dados-cadastrais.service";
import { urlLogoModalCliente } from "@/services/cliente-logo-modal.service";
import { atualizarCliente } from "@/services/cliente.service";

interface ClienteViewModalProps {
  cliente: ClienteRecord | null;
  onClose: () => void;
  onUpdated?: (cliente: ClienteRecord) => void;
  /** Rola até a seção Contrato SST depois que os contratos carregam. */
  scrollToContratoSst?: boolean;
  /** Abre a seção Colaboradores já expandida. */
  secaoInicial?: "colaboradores" | null;
  colaboradorFocoId?: string | null;
}

function leituraCadastral(
  valor: string,
  cadastro: string | null | undefined,
  carregando: boolean,
  formatar?: (valor: string) => string
): string {
  if (textoCadastral(valor)) {
    return formatar ? formatar(valor) : valor;
  }
  if (carregando && !textoCadastral(cadastro)) return "…";
  return CLIENTE_DADO_NAO_INFORMADO;
}

function MarcaClienteModal({
  nome,
  url,
}: {
  nome: string;
  url: string | null;
}) {
  const [falhou, setFalhou] = useState(false);

  if (!url || falhou) {
    return (
      <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#5668ff] to-[#4354e8] text-white shadow-[0_8px_24px_rgba(79,99,255,0.35)] sm:h-12 sm:w-12 sm:rounded-2xl">
        <IconUsers size={20} />
      </div>
    );
  }

  return (
    <div className="flex h-10 w-[4.5rem] shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#e8edf5] bg-white p-1 sm:h-12 sm:w-[7rem] sm:p-1.5 lg:h-14 lg:w-[9rem]">
      <img
        src={url}
        alt={nome ? `Logo de ${nome}` : "Logo da empresa"}
        className="h-full w-full object-contain"
        onError={() => setFalhou(true)}
      />
    </div>
  );
}

function InfoItem({
  label,
  value,
  className = "",
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <p className="text-[10px] font-bold uppercase tracking-wide text-[#8b95a8]">
        {label}
      </p>
      <p className="mt-0.5 text-sm font-semibold text-[#1f2937]">
        {value || "—"}
      </p>
    </div>
  );
}

export function ClienteViewModal({
  cliente,
  onClose,
  onUpdated,
  scrollToContratoSst = false,
  secaoInicial = null,
  colaboradorFocoId = null,
}: ClienteViewModalProps) {
  const auditContext = useAuditoriaUsuario();
  const [incluirRiscosOpen, setIncluirRiscosOpen] = useState(false);
  const contratoSectionRef = useRef<HTMLDivElement>(null);
  const aguardandoRolagemContrato = useRef(false);

  const {
    editing: editingCliente,
    form: clienteForm,
    setField: setClienteField,
    startEditing,
    cancelEditing,
    buildPayload: buildClientePayload,
    validate: validateCliente,
    erros: errosCliente,
    reportarErroSalvar,
    saving: savingCliente,
    setSaving: setSavingCliente,
  } = useClienteEdit(cliente);
  const [fontesOrcamento, setFontesOrcamento] = useState<
    OrcamentoDadosCadastraisFonte[]
  >([]);
  const [fontesLoading, setFontesLoading] = useState(false);
  const [fontesErro, setFontesErro] = useState<string | null>(null);

  const {
    contratos,
    contratoAtual,
    historico,
    loading,
    formOpen,
    editingId,
    form,
    setField,
    saving,
    encerrarTarget,
    encerrarSaving,
    podeEncerrarContrato,
    handleNovoContrato,
    handleEditarContrato,
    handleSave,
    handleEncerrar,
    confirmEncerrar,
    closeForm,
    closeEncerrar,
  } = useClienteContratos(cliente?.id ?? null, cliente?.nome ?? null);

  const { itens: servicosPontuais, loading: loadingPontuais } =
    useClienteServicosPontuais(cliente?.id ?? null);

  const procuracaoEfetiva = useMemo(() => {
    if (loading || !cliente) return null;
    const preparados = contratos.map((contrato) =>
      contrato.procuracaoStatus !== undefined
        ? contrato
        : { ...contrato, procuracaoStatus: cliente.procuracao }
    );
    const efetivo = resolverProcuracaoEfetiva(preparados);
    if (efetivo) return efetivo;
    if (contratos.length === 0) {
      return normalizeClienteProcuracao(cliente.procuracao);
    }
    return efetivo;
  }, [cliente, contratos, loading]);
  const procuracaoLabel = loading
    ? "…"
    : formatProcuracaoEfetivaLabel(procuracaoEfetiva);

  const podeIncluirRiscos = clienteTemContratoVigente(contratos);
  const disponibilidadeAgendamento = resolveDisponibilidadeAgendamentoCliente({
    cliente: {
      disponivel_agendamento: cliente?.disponivel_agendamento,
      agendamento_bloqueio_manual: cliente?.agendamento_bloqueio_manual,
      agendamento_bloqueio_motivo: cliente?.agendamento_bloqueio_motivo,
    },
    contratos,
  });

  // Não abrir modal se o contrato deixar de ser vigente.
  useEffect(() => {
    if (!podeIncluirRiscos && incluirRiscosOpen) {
      setIncluirRiscosOpen(false);
    }
  }, [podeIncluirRiscos, incluirRiscosOpen]);

  useEffect(() => {
    if (!cliente) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      if (formOpen) {
        closeForm();
        return;
      }
      if (encerrarTarget) {
        if (!encerrarSaving) closeEncerrar();
        return;
      }
      if (incluirRiscosOpen) {
        setIncluirRiscosOpen(false);
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [
    cliente,
    closeEncerrar,
    closeForm,
    encerrarSaving,
    encerrarTarget,
    formOpen,
    incluirRiscosOpen,
    onClose,
  ]);

  useEffect(() => {
    if (!cliente || secaoInicial !== "colaboradores" || loading) return;
    document
      .getElementById("cliente-colaboradores")
      ?.scrollIntoView({ block: "start" });
  }, [cliente, loading, secaoInicial]);

  useEffect(() => {
    if (!cliente || !scrollToContratoSst) {
      aguardandoRolagemContrato.current = false;
      return;
    }
    if (loading) {
      aguardandoRolagemContrato.current = true;
      return;
    }
    if (!aguardandoRolagemContrato.current) return;
    aguardandoRolagemContrato.current = false;
    contratoSectionRef.current?.scrollIntoView({ block: "start" });
  }, [cliente, scrollToContratoSst, loading]);

  useEffect(() => {
    if (!cliente?.id) {
      setFontesOrcamento([]);
      setFontesLoading(false);
      setFontesErro(null);
      return;
    }

    let cancelado = false;
    setFontesLoading(true);
    setFontesErro(null);
    void listarFontesCadastraisDeOrcamentosAprovados(cliente.id)
      .then((fontes) => {
        if (!cancelado) setFontesOrcamento(fontes);
      })
      .catch((err) => {
        console.error(err);
        if (!cancelado) {
          setFontesOrcamento([]);
          setFontesErro(
            "Não foi possível consultar os orçamentos vinculados."
          );
        }
      })
      .finally(() => {
        if (!cancelado) setFontesLoading(false);
      });

    return () => {
      cancelado = true;
    };
  }, [cliente?.id]);

  const [logoUrl, setLogoUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!cliente?.id || loading) {
      setLogoUrl(null);
      return;
    }
    let cancelado = false;
    setLogoUrl(null);
    const doCliente = contratos.filter(
      (contrato) => contrato.cliente_id === cliente.id
    );
    void urlLogoModalCliente(doCliente)
      .then((url) => {
        if (!cancelado) setLogoUrl(url);
      })
      .catch((err) => {
        console.error(err);
        if (!cancelado) setLogoUrl(null);
      });
    return () => {
      cancelado = true;
    };
  }, [cliente?.id, contratos, loading]);

  const dadosEfetivos = useMemo(
    () =>
      cliente
        ? completarDadosCadastraisCliente(cliente, fontesOrcamento)
        : null,
    [cliente, fontesOrcamento]
  );

  if (!cliente || !dadosEfetivos) return null;

  const handleSaveCliente = async () => {
    if (!validateCliente()) return;

    setSavingCliente(true);
    try {
      const payload = buildClientePayload();
      const procuracaoAnterior = normalizeClienteProcuracao(cliente.procuracao);
      const disponivelAnterior = isClienteDisponivelAgendamento(
        cliente.disponivel_agendamento
      );
      const updated = await atualizarCliente(cliente.id, payload, {
        usuarioNome: auditContext.usuarioNome,
      });
      if (procuracaoAnterior !== payload.procuracao) {
        await registrarProcuracaoClienteAlterada(auditContext, {
          clienteId: updated.id,
          clienteNome: updated.nome,
          procuracaoAnterior,
          procuracaoNova: payload.procuracao,
        });
      }
      if (disponivelAnterior !== payload.disponivel_agendamento) {
        await registrarDisponivelAgendamentoClienteAlterada(auditContext, {
          clienteId: updated.id,
          clienteNome: updated.nome,
          disponivelAnterior,
          disponivelNova: payload.disponivel_agendamento,
        });
      }
      await registrarAuditoria({
        usuarioId: auditContext.usuarioId,
        usuarioNome: auditContext.usuarioNome,
        usuarioEmail: auditContext.usuarioEmail,
        modulo: AUDITORIA_MODULOS.clientes,
        acao: AUDITORIA_ACOES.edicao,
        registroId: updated.id,
        registroNome: updated.nome,
        descricao: `${auditContext.usuarioNome} editou o cliente ${updated.nome}.`,
      });
      toast.success("Cliente atualizado com sucesso!");
      cancelEditing();
      onUpdated?.(updated);
    } catch (err) {
      console.error(err);
      const cnpjMessage = resolveClienteCnpjError(err);
      const message =
        cnpjMessage ||
        (err && typeof err === "object" && "message" in err
          ? String((err as { message: unknown }).message)
          : "");
      reportarErroSalvar(message || "Erro ao atualizar cliente");
    } finally {
      setSavingCliente(false);
    }
  };

  const displayNome = formatClienteNomeDisplay(
    editingCliente ? clienteForm.nome : dadosEfetivos.nome
  );
  const displayCnpj = editingCliente
    ? clienteForm.cnpj
    : leituraCadastral(
        dadosEfetivos.cnpj,
        cliente.cnpj,
        fontesLoading,
        formatCNPJ
      );

  return (
    <>
      <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-4">
        <button
          type="button"
          className="absolute inset-0 bg-[#1a1333]/55 backdrop-blur-md"
          onClick={onClose}
          aria-label="Fechar"
        />

        <div
          className="animate-modal-in relative flex max-h-[92vh] w-full max-w-[980px] flex-col overflow-hidden rounded-t-[28px] bg-[#f6f8fc] shadow-[0_32px_64px_rgba(45,35,95,0.28)] sm:rounded-[28px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="shrink-0 border-b border-[#e8edf5] bg-white px-4 py-4 sm:px-6 sm:py-5">
            <div className="flex items-center gap-3 sm:gap-4">
              <div className="min-w-0 flex-1 text-left">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#8b95a8]">
                  Cliente
                </p>
                <h2 className="truncate text-lg font-extrabold text-[#2d2a4a] sm:text-xl lg:text-2xl">
                  {displayNome}
                </h2>
                <p className="truncate text-sm text-[#64748b]">
                  {editingCliente ? maskCNPJInput(displayCnpj) : displayCnpj}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2 sm:gap-4">
                <MarcaClienteModal
                  key={logoUrl ?? "icone"}
                  nome={displayNome}
                  url={logoUrl}
                />
                <button
                  type="button"
                  onClick={onClose}
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[#e8edf5] text-xl text-[#8b95a8] transition-colors hover:bg-[#f4f6fb]"
                  aria-label="Fechar"
                >
                  ×
                </button>
              </div>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-6">
            <div className="rounded-[20px] border border-[#e8edf5] bg-gradient-to-b from-white to-[#fbfdff] p-5 shadow-[0_6px_22px_rgba(15,23,42,0.04)]">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h4 className="text-[15px] font-extrabold text-[#2d2a4a]">
                  Dados do cliente
                </h4>
                {!editingCliente ? (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn !px-4 !py-2 text-xs"
                      onClick={() => startEditing(dadosEfetivos)}
                      disabled={fontesLoading}
                    >
                      Editar cliente
                    </button>
                    {podeIncluirRiscos ? (
                      <button
                        type="button"
                        className="btn btn-primary !px-4 !py-2 text-xs"
                        onClick={() => setIncluirRiscosOpen(true)}
                      >
                        Incluir em Riscos Psicossociais
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn !px-4 !py-2 text-xs"
                      onClick={cancelEditing}
                      disabled={savingCliente}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary !px-4 !py-2 text-xs"
                      onClick={handleSaveCliente}
                      disabled={savingCliente}
                    >
                      {savingCliente ? "Salvando…" : "Salvar"}
                    </button>
                  </div>
                )}
              </div>

              {fontesErro ? (
                <p className="mb-3 text-xs font-medium text-brand-red" role="alert">
                  {fontesErro}
                </p>
              ) : null}

              {editingCliente ? (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {errosCliente.form ? (
                    <p
                      className="rounded-xl border border-[#fecaca] bg-[#fef2f2] px-3 py-2 text-sm font-semibold text-[#b91c1c] md:col-span-2"
                      role="alert"
                    >
                      {errosCliente.form}
                    </p>
                  ) : null}
                  <Field label={<>Nome / Razão social <RequiredMark /></>}>
                    <input
                      className="field-input uppercase"
                      value={clienteForm.nome}
                      onChange={(e) => setClienteField("nome", e.target.value)}
                    />
                    {errosCliente.nome ? (
                      <p className="text-xs font-medium text-brand-red">
                        {errosCliente.nome}
                      </p>
                    ) : null}
                  </Field>
                  <Field label={<>CNPJ <RequiredMark /></>}>
                    <input
                      className="field-input"
                      value={clienteForm.cnpj}
                      onChange={(e) =>
                        setClienteField("cnpj", maskCNPJInput(e.target.value))
                      }
                    />
                    {errosCliente.cnpj ? (
                      <p className="text-xs font-medium text-brand-red">
                        {errosCliente.cnpj}
                      </p>
                    ) : null}
                  </Field>
                  <Field label="Setor / atividade">
                    <div className="relative">
                      <input
                        className="field-input pr-14 uppercase"
                        maxLength={CLIENTE_SETOR_MAX_LENGTH}
                        value={clienteForm.setor}
                        onChange={(e) =>
                          setClienteField(
                            "setor",
                            e.target.value.slice(0, CLIENTE_SETOR_MAX_LENGTH)
                          )
                        }
                      />
                      <span
                        aria-hidden
                        className="pointer-events-none absolute bottom-1.5 right-2.5 text-[10px] tabular-nums text-[#94a3b8]"
                      >
                        {clienteForm.setor.length} / {CLIENTE_SETOR_MAX_LENGTH}
                      </span>
                    </div>
                    {errosCliente.setor ? (
                      <p className="text-xs font-medium text-brand-red">
                        {errosCliente.setor}
                      </p>
                    ) : null}
                  </Field>
                  <Field label="Nome do contato">
                    <input
                      className="field-input uppercase"
                      value={clienteForm.contato}
                      onChange={(e) =>
                        setClienteField("contato", e.target.value)
                      }
                    />
                  </Field>
                  <Field label="Endereço completo" className="md:col-span-2">
                    <input
                      className="field-input"
                      value={clienteForm.endereco}
                      onChange={(e) =>
                        setClienteField("endereco", e.target.value)
                      }
                    />
                  </Field>
                  <Field label="E-mail">
                    <input
                      type="email"
                      className="field-input"
                      value={clienteForm.email}
                      onChange={(e) => setClienteField("email", e.target.value)}
                    />
                    {errosCliente.email ? (
                      <p className="text-xs font-medium text-brand-red">
                        {errosCliente.email}
                      </p>
                    ) : null}
                  </Field>
                  <Field label="Telefone">
                    <input
                      className="field-input"
                      value={clienteForm.telefone}
                      onChange={(e) =>
                        setClienteField("telefone", e.target.value)
                      }
                    />
                  </Field>
                  <InfoItem label="Procuração" value={procuracaoLabel} />
                  <Field label="Disponível para agendamento">
                    <select
                      className="field-input"
                      value={clienteForm.disponivel_agendamento}
                      onChange={(e) =>
                        setClienteField("disponivel_agendamento", e.target.value)
                      }
                    >
                      {SIM_NAO.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <InfoItem
                    label="Nome / Razão social"
                    value={leituraCadastral(
                      dadosEfetivos.nome,
                      cliente.nome,
                      fontesLoading,
                      formatClienteNomeDisplay
                    )}
                  />
                  <InfoItem
                    label="CNPJ"
                    value={leituraCadastral(
                      dadosEfetivos.cnpj,
                      cliente.cnpj,
                      fontesLoading,
                      formatCNPJ
                    )}
                  />
                  <InfoItem
                    label="Setor / atividade"
                    value={leituraCadastral(
                      dadosEfetivos.setor,
                      cliente.setor,
                      fontesLoading,
                      formatClienteNomeDisplay
                    )}
                  />
                  <InfoItem
                    label="Nome do contato"
                    value={leituraCadastral(
                      dadosEfetivos.contato,
                      cliente.contato,
                      fontesLoading,
                      formatClienteNomeDisplay
                    )}
                  />
                  <InfoItem
                    label="Endereço completo"
                    className="md:col-span-2"
                    value={leituraCadastral(
                      dadosEfetivos.endereco,
                      cliente.endereco,
                      fontesLoading
                    )}
                  />
                  <InfoItem
                    label="E-mail"
                    value={leituraCadastral(
                      dadosEfetivos.email,
                      cliente.email,
                      fontesLoading
                    )}
                  />
                  <InfoItem
                    label="Telefone"
                    value={leituraCadastral(
                      dadosEfetivos.telefone,
                      cliente.telefone,
                      fontesLoading
                    )}
                  />
                  <InfoItem label="Procuração" value={procuracaoLabel} />
                  <InfoItem
                    label="Disponível para agendamento"
                    value={formatDisponibilidadeAgendamentoLabel(
                      disponibilidadeAgendamento
                    )}
                  />
                </div>
              )}
            </div>

            <div
              id="cliente-contrato-sst"
              ref={contratoSectionRef}
              className={`mt-5 scroll-mt-4 rounded-[20px] border bg-gradient-to-b from-white to-[#fbfdff] p-5 shadow-[0_6px_22px_rgba(15,23,42,0.04)] ${
                scrollToContratoSst
                  ? "border-brand-blue/40 ring-2 ring-brand-blue/20"
                  : "border-[#e8edf5]"
              }`}
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-[15px] font-extrabold text-[#2d2a4a]">
                    Contrato SST
                  </h4>
                  <p className="mt-0.5 text-xs text-[#8b95a8]">
                    Vínculo operacional de SST: vigência, colaboradores,
                    agendamento e financeiro do contrato.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn btn-primary !px-4 !py-2 text-xs"
                    onClick={handleNovoContrato}
                  >
                    Novo contrato
                  </button>
                  {contratoAtual ? (
                    <>
                      <button
                        type="button"
                        className="btn !px-4 !py-2 text-xs"
                        onClick={() => handleEditarContrato(contratoAtual)}
                      >
                        Editar contrato
                      </button>
                      {podeEncerrarContrato ? (
                        <button
                          type="button"
                          className="btn !px-4 !py-2 text-xs"
                          onClick={() => handleEncerrar(contratoAtual)}
                        >
                          Encerrar contrato
                        </button>
                      ) : null}
                    </>
                  ) : null}
                </div>
              </div>

              <ClienteContratoAtualCard
                contrato={contratoAtual}
                disponibilidade={disponibilidadeAgendamento}
              />

              <div className="mt-5">
                <p className="mb-3 text-xs font-bold uppercase tracking-wide text-[#8b95a8]">
                  Histórico de contratos SST
                </p>
                <ClienteContratosHistoricoTable
                  contratos={historico}
                  contratoAtualId={contratoAtual?.id}
                  loading={loading}
                  podeEncerrarContrato={podeEncerrarContrato}
                  onEditar={handleEditarContrato}
                  onEncerrar={handleEncerrar}
                />
              </div>
            </div>

            <ClienteColaboradoresSection
              clienteId={cliente.id}
              abertoInicial={secaoInicial === "colaboradores"}
              colaboradorFocoId={colaboradorFocoId}
            />

            <ClienteServicosPontuaisSection
              itens={servicosPontuais}
              loading={loadingPontuais}
            />
          </div>
          <div className="flex justify-end border-t border-[#e8edf5] bg-white px-6 py-4">
            <button type="button" className="btn" onClick={onClose}>
              Fechar
            </button>
          </div>
        </div>
      </div>

      {cliente ? (
        <ClienteIncluirRiscosModal
          open={incluirRiscosOpen}
          cliente={cliente}
          onClose={() => setIncluirRiscosOpen(false)}
        />
      ) : null}

      <ClienteContratoFormModal
        open={formOpen}
        saving={saving}
        editing={Boolean(editingId)}
        form={form}
        onChange={setField}
        onClose={closeForm}
        onSave={handleSave}
      />

      <ClienteEncerrarContratoModal
        open={Boolean(encerrarTarget)}
        saving={encerrarSaving}
        vigenciaLabel={
          encerrarTarget
            ? formatVigenciaContrato(
                encerrarTarget.data_inicio,
                encerrarTarget.data_fim
              )
            : ""
        }
        onClose={closeEncerrar}
        onConfirm={confirmEncerrar}
      />
    </>
  );
}
