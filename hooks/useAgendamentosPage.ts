"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  consumeAgendamentoPrefill,
  parseAgendamentoPrefillFromSearchParams,
  peekAgendamentoPrefill,
  resolveClienteIdFromPrefill,
  shouldDeferAgendamentoPrefillApply,
} from "@/lib/agendamento-prefill";
import {
  agendamentoToExams,
  agendamentoToFormValues,
} from "@/lib/agendamento-mappers";
import { condicaoPagamentoClinicaEfetiva } from "@/lib/clinica-condicao-pagamento";
import {
  getAgendamentoValidationMessage,
  getDocumentacaoValidationMessage,
  isAgendamentoCompleto,
  isDocumentacaoCompleta,
  VALIDATION_TOAST_MESSAGE,
} from "@/lib/validate-agendamento";
import {
  CLINICO_NAO_REMOVIVEL_RETORNO_TOAST,
  filtrarNomesExamesParaAso,
  isAsoRetornoAoTrabalho,
  podeRemoverExameAgendamento,
} from "@/lib/agendamento-aso-retorno-trabalho";
import { cargoSemExamesVinculados } from "@/lib/agendamento-exames-cargo";
import { resolverProximoAvisoBeneficio } from "@/lib/agendamento-beneficios-contratuais";
import {
  aplicarPrefillPeriodicoDecision,
  continuarSaveAposDecisaoModalPeriodico,
  decisaoPeriodicoAposAlterarAso,
  decisaoPeriodicoAposConsultaSemPendencia,
  devePreservarDecisaoPeriodicoNoPrefill,
  deveVincularAgendamentoAVagaDoPrefill,
  resolverPeriodicoSaveGate,
} from "@/lib/agendamento-periodico-save-gate";
import {
  armAgendamentoSaveReentry,
  createAgendamentoSaveLock,
  exitAgendamentoSave,
  tryEnterAgendamentoSave,
} from "@/lib/agendamento-save-lock";
import type { CreditoAsoModalVariant } from "@/components/agendamentos/CreditoAsoDisponivelModal";
import {
  applyValoresCreditoContratoNosExames,
  applyValoresCreditoContratoNosExamesPayload,
  complementarZeradoIndevidoPeloCredito,
  examesIndicamUsoDeCreditoContrato,
  type ContratoCreditoAsoRecord,
} from "@/lib/contrato-creditos-aso";
import {
  listarExamesDisponiveisParaAdicionar,
  mensagemExameJaNoAgendamento,
  separarExamesCatalogoParaAdicionar,
} from "@/lib/agendamento-exames-adicionais";
import {
  DATA_AGENDAMENTO_PASSADA_MSG,
  INVALID_DATE_TOAST,
  INVALID_TIME_TOAST,
  isDataAgendamentoPermitida,
  isValidDateBR,
  isValidHorario24,
  parseDateBRToIso,
  todayIsoSaoPaulo,
} from "@/lib/agendamento-datetime";
import {
  EXAME_DUPLICADO_TOAST,
  verificarDuplicidadeExamesNoFormulario,
} from "@/lib/duplicidade-validations";
import {
  isAgendamentoDuplicidade90DiasError,
  AGENDAMENTO_DUPLICIDADE_90_DIAS_MSG,
  chaveConfirmacaoDuplicidadeAviso,
} from "@/lib/agendamento-duplicidade-90dias";
import {
  ESOCIAL_RECIBO_DUPLICADO_COMPLEMENTO,
  isEsocialReciboDuplicadoError,
} from "@/lib/esocial-recibo-duplicidade";
import {
  verificarDuplicidadeAgendamento90Dias,
  registrarTentativaBloqueadaDuplicidadeAgendamento,
  registrarConfirmacaoDuplicidadeAsoDiferente,
  type AgendamentoDuplicidade90DiasInfo,
} from "@/services/duplicidade.service";
import { useAgendamentoForm } from "@/hooks/useAgendamentoForm";
import { useContratoVigenciaCheck } from "@/hooks/useContratoVigenciaCheck";
import { useMensalidadeAgendamentoBloqueio } from "@/hooks/useMensalidadeAgendamentoBloqueio";
import { useExams, useExamesCatalogOptions } from "@/hooks/useExams";
import { useClinicasList } from "@/hooks/useClinicasList";
import { useClientesList } from "@/hooks/useClientesList";
import {
  buildCargoAgendamentoFields,
  buildCargosFormOptions,
  resolveCargoAtivoParaAgendamento,
} from "@/lib/agendamento-cargo";
import {
  buildClienteFilterOptionsHistorico,
} from "@/lib/cliente-display";
import {
  buildClinicaFilterOptionsHistorico,
  filterClinicasParaNovoAgendamento,
} from "@/lib/clinica-filters";
import { clienteProcuracaoRequerAtencao } from "@/lib/cliente-procuracao";
import { procuracaoEfetivaRequerAtencao } from "@/lib/cliente-procuracao-efetiva";
import {
  CLIENTE_DISPONIVEL_AGENDAMENTO_MSG,
  filterClientesParaNovoAgendamento,
} from "@/lib/cliente-disponivel-agendamento";
import {
  assertClienteDisponivelParaAgendamento,
  avaliarDisponibilidadeAgendamentoCliente,
  isClienteIndisponivelAgendamentoError,
  listarIdsClientesLiberadosParaAgendamento,
} from "@/services/cliente.service";
import { buildMensagemClinicaWhatsApp } from "@/lib/agendamento-mensagem-clinica";
import { escolherUnicoPorNome, mensagemErroSalvarAgendamento } from "@/lib/agendamento-cliente-lookup";
import {
  agendamentoPossuiComplementares,
  isOrdemChegada,
  suggestHorarioInicio,
  validateClinicaAtendimento,
} from "@/lib/clinica-regras-atendimento";
import { useHistoricoUsuario, useAuditoriaUsuario, useAuth } from "@/contexts/AuthContext";
import {
  buildHistoricoAlteracoes,
  buildHistoricoAlteracoesDocumentacao,
  buildHistoricoAsoRetido,
  buildHistoricoCancelamento,
  buildHistoricoCriacao,
  buildHistoricoLiberarAsoRetido,
} from "@/lib/agendamento-historico-diff";
import { buildDocumentacaoPayloadFromForm } from "@/lib/agendamento-documentacao";
import { isAgendamentoAsoRetido, AsoRetidoAnexoValidationError } from "@/lib/agendamento-aso-retido-anexo";
import {
  liberarAgendamentoAsoRetido,
  marcarAgendamentoAsoRetido,
  uploadAsoRetidoAnexo,
} from "@/services/agendamento-aso-retido.service";
import {
  CONTRATO_VIGENTE_ERROR_MESSAGE,
  verificarContratoVigenteDoAgendamento,
} from "@/lib/cliente-contrato-vigencia";
import {
  aplicarValorAdmissionalNoPayload,
  resolverValorAdmissionalDoAtendimento,
} from "@/lib/agendamento-admissional-preco";
import { CLINICO_VALOR_ASO_ADMISSIONAL } from "@/lib/exame-pricing";
import {
  atualizarAgendamentoComExames,
  atualizarDocumentacaoAgendamento,
  buscarAgendamentoComExamesPorId,
  cancelarAgendamento,
  salvarAgendamentoComExames,
} from "@/services/agendamento.service";
import {
  listarAgendamentosPagina,
  listarNomesClinicaAgendamentos,
} from "@/services/agendamento-lista.service";
import { invalidarContabilizacaoPorCancelamento } from "@/services/contrato-agendamentos.service";
import {
  listarCreditosDisponiveisDoCliente,
  vincularCreditoUtilizadoAoContrato,
} from "@/services/contrato-creditos-aso.service";
import {
  buscarVagaComprometidaPorCpf,
  vincularAgendamentoAVaga,
} from "@/services/contrato-vagas.service";
import type { ContratoVagaRecord } from "@/lib/contrato-vagas";
import { AUDITORIA_ACOES, AUDITORIA_MODULOS } from "@/lib/auditoria";
import { registrarAuditoria } from "@/services/auditoria.service";
import {
  marcarFaturaClienteNecessitaReemissao,
  obterFaturasClienteIdsPorAgendamento,
} from "@/services/fatura-historico.service";
import { listarCargosAtivos, listarExamesObrigatoriosPorCargo } from "@/services/cargo.service";
import { registrarHistorico } from "@/services/historico.service";
import {
  registrarCargoAlteradoExamesRecalculados,
  registrarExameRemovidoAgendamento,
  registrarExamesCarregadosPorCargo,
  registrarExamesComplementaresRemovidosRetornoTrabalho,
  auditarClinicoZeroDemissionalSeNecessario,
} from "@/services/agendamento-form-audit.service";
import { registrarAgendamentoClienteSemProcuracao } from "@/services/cliente-procuracao-audit.service";
import { obterProcuracaoEfetivaCliente } from "@/services/cliente-procuracao.service";
import {
  cancelarPeriodicosPorAgendamento,
  criarPeriodicosDeAgendamento,
} from "@/services/periodico-futuro.service";
import {
  listarPeriodicosPendentesAgrupadosColaborador,
  vincularPeriodicoAoAgendamento,
} from "@/services/contrato-programacao-futura.service";
import { createClient } from "@/lib/supabase/client";
import {
  MSG_NASCIMENTO_SEM_EMPRESA,
  mensagemDataNascimento,
} from "@/lib/agendamento-nascimento";
import {
  anunciarNascimentoAtualizado,
  consultarNascimentoCadastro,
  gravarNascimentoCadastroRemoto,
} from "@/lib/agendamento-nascimento-cliente";
import { formatDataNascimentoBr } from "@/lib/date-br";
import { isValidCPF, normalizeCpfDigits } from "@/lib/cpf";
import {
  encontrarGrupoPeriodicoPorIds,
  type PeriodicoFuturoGrupo,
} from "@/lib/periodico-agrupamento";
import {
  AGENDAMENTO_BLOQUEADO_FATURA_MSG,
  CANCELAMENTO_EXCEPCIONAL_POS_CANCEL_TOAST,
  isAgendamentoBloqueadoFaturaError,
  type AgendamentoFaturaBloqueio,
} from "@/lib/agendamento-fatura-bloqueio";
import { isPerfilAdmin } from "@/lib/permissions";
import {
  listarBloqueioFaturaPorAgendamentos,
  obterBloqueioFaturaAgendamento,
  registrarCancelamentoExcepcionalFaturaEmitida,
  registrarTentativaCancelamentoBloqueadaFatura,
  registrarTentativaEdicaoBloqueadaFatura,
} from "@/services/agendamento-fatura-bloqueio.service";
import {
  assertClienteSemInadimplencia,
  isClienteInadimplenteError,
  validarClienteParaNovoAgendamento,
} from "@/services/fatura-inadimplencia.service";
import {
  assertMensalidadePermiteNovoAgendamento,
  isMensalidadeAgendamentoBloqueioError,
  isMensalidadeAgendamentoConsultaError,
} from "@/services/agendamento-mensalidade-bloqueio.service";
import type { ParcelaMensalidadeBloqueante } from "@/lib/agendamento-mensalidade-bloqueio";
import type { InadimplenciaClienteInfo } from "@/components/modals/AgendamentoClienteInadimplenciaModal";
import {
  CLIENTE_INADIMPLENCIA_VALIDATION_MSG,
  type FaturaPendenciaInadimplencia,
} from "@/lib/fatura-inadimplencia";
import { mapAgendamentosToTableRows } from "@/lib/agendamentos-table";
import {
  AGENDAMENTOS_PAGE_SIZE,
  getDefaultAgendamentoFilters,
  agendamentoFiltersFromSearchParams,
  extractFilterOptions,
  type AgendamentoFilters,
} from "@/lib/agendamento-filters";
import { useFiltrosConsulta } from "@/hooks/useFiltrosConsulta";
import {
  cycleAgendamentoTableSort,
  type AgendamentoTableSortState,
} from "@/lib/agendamento-table-sort";
import type {
  AgendamentoStatus,
  AgendamentoWithExames,
  CargoRecord,
  ExameFormItem,
} from "@/lib/types";

const CAMPOS_TEXTO_AGENDAMENTO = [
  "cliente",
  "colaborador",
  "tipoExame",
  "aso",
  "responsavel",
] as const satisfies readonly (keyof AgendamentoFilters)[];

export function useAgendamentosPage() {
  const searchParams = useSearchParams();
  const prefillAppliedRef = useRef(false);
  const examsManuallyModifiedRef = useRef(false);
  const prevAsoRef = useRef("");
  const historicoUsuario = useHistoricoUsuario();
  const auditContext = useAuditoriaUsuario();
  const { profile } = useAuth();
  const isAdmin = isPerfilAdmin(profile?.perfil);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingSomenteDocumentacao, setEditingSomenteDocumentacao] =
    useState(false);
  const [viewAgendamento, setViewAgendamento] =
    useState<AgendamentoWithExames | null>(null);
  const [historicoOpen, setHistoricoOpen] = useState(false);
  const [historicoAgendamentoId, setHistoricoAgendamentoId] = useState<
    string | null
  >(null);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelModalVariant, setCancelModalVariant] = useState<
    "normal" | "excepcional"
  >("normal");
  const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);
  const [editingStatus, setEditingStatus] = useState<AgendamentoStatus | null>(
    null
  );
  const [dataFieldError, setDataFieldError] = useState<string | null>(null);
  const [nascimentoFieldError, setNascimentoFieldError] = useState<
    string | null
  >(null);
  const nascimentoIdentidadeRef = useRef<string | null>(null);
  const nascimentoPedidoRef = useRef(0);
  const [asoRetidoModalOpen, setAsoRetidoModalOpen] = useState(false);
  const [asoRetidoTargetId, setAsoRetidoTargetId] = useState<string | null>(
    null
  );
  const [liberarAsoRetidoModalOpen, setLiberarAsoRetidoModalOpen] =
    useState(false);
  const [liberarAsoRetidoTargetId, setLiberarAsoRetidoTargetId] = useState<
    string | null
  >(null);
  const [duplicidade90DiasOpen, setDuplicidade90DiasOpen] = useState(false);
  const [duplicidade90DiasInfo, setDuplicidade90DiasInfo] =
    useState<AgendamentoDuplicidade90DiasInfo | null>(null);
  const [duplicidade90DiasAvisoOpen, setDuplicidade90DiasAvisoOpen] =
    useState(false);
  const [duplicidade90DiasAvisoInfo, setDuplicidade90DiasAvisoInfo] =
    useState<AgendamentoDuplicidade90DiasInfo | null>(null);
  const [duplicidade90DiasAvisoConfirming, setDuplicidade90DiasAvisoConfirming] =
    useState(false);
  const duplicidadeAvisoConfirmadaRef = useRef<string | null>(null);
  const [periodicoVinculoOpen, setPeriodicoVinculoOpen] = useState(false);
  const [periodicoVinculoList, setPeriodicoVinculoList] = useState<
    PeriodicoFuturoGrupo[]
  >([]);
  const [periodicoContratoNumeros, setPeriodicoContratoNumeros] = useState<
    Record<string, string>
  >({});
  const periodicoDecisionRef = useRef<"none" | "skip" | "link">("none");
  const periodicoLinkIdsRef = useRef<string[]>([]);
  const periodicoAlertKeyRef = useRef<string | null>(null);
  const pendingSaveStatusRef = useRef<AgendamentoStatus | null>(null);
  const [cargoChangeModalOpen, setCargoChangeModalOpen] = useState(false);
  const [pendingCargoId, setPendingCargoId] = useState<string | null>(null);
  const [cargoChangeLoading, setCargoChangeLoading] = useState(false);
  const [examesAdicionaisModalOpen, setExamesAdicionaisModalOpen] =
    useState(false);
  const [examesAdicionaisLoading, setExamesAdicionaisLoading] = useState(false);
  const [clienteProcuracaoModalOpen, setClienteProcuracaoModalOpen] =
    useState(false);
  const [pendingClienteId, setPendingClienteId] = useState<string | null>(null);
  const [clienteProcuracaoConfirmLoading, setClienteProcuracaoConfirmLoading] =
    useState(false);
  const [inadimplenciaModalOpen, setInadimplenciaModalOpen] = useState(false);
  const [inadimplenciaPendencias, setInadimplenciaPendencias] = useState<
    FaturaPendenciaInadimplencia[]
  >([]);
  const [inadimplenciaCliente, setInadimplenciaCliente] =
    useState<InadimplenciaClienteInfo | null>(null);
  const [clienteValidacaoLoading, setClienteValidacaoLoading] = useState(false);
  const clienteValidacaoSeqRef = useRef(0);
  const [clienteId, setClienteId] = useState("");
  const [creditoAsoModalOpen, setCreditoAsoModalOpen] = useState(false);
  const [creditoAsoModalVariant, setCreditoAsoModalVariant] =
    useState<CreditoAsoModalVariant>("padrao");
  const [creditosAsoDisponiveis, setCreditosAsoDisponiveis] = useState<
    Array<
      ContratoCreditoAsoRecord & {
        contrato_numero: string | null;
        contrato_data_inicio: string | null;
        contrato_data_fim: string | null;
      }
    >
  >([]);
  const [creditoAsoSelectedId, setCreditoAsoSelectedId] = useState<string | null>(
    null
  );
  const [creditoAsoEmUsoId, setCreditoAsoEmUsoId] = useState<string | null>(null);
  const [creditoAsoNumeroContrato, setCreditoAsoNumeroContrato] = useState<
    string | null
  >(null);
  const creditoDecisionRef = useRef<"none" | "skip" | "use">("none");
  const creditoAlertKeyRef = useRef<string | null>(null);
  const creditoAsoEmUsoIdRef = useRef<string | null>(null);
  const [vagaComprometidaModalOpen, setVagaComprometidaModalOpen] =
    useState(false);
  const [vagaComprometida, setVagaComprometida] = useState<
    (ContratoVagaRecord & { contrato_numero: string | null }) | null
  >(null);
  const vagaDecisionRef = useRef<"none" | "skip" | "link">("none");
  const vagaEmUsoIdRef = useRef<string | null>(null);
  const vagaContratoIdRef = useRef<string | null>(null);
  const periodicoContratoIdRef = useRef<string | null>(null);
  const creditoContratoIdRef = useRef<string | null>(null);
  const [periodicoContratoId, setPeriodicoContratoId] = useState<string | null>(
    null
  );
  const [contratoPreferidoId, setContratoPreferidoId] = useState<string | null>(
    null
  );
  const [valorAdmissionalAuto, setValorAdmissionalAuto] = useState(
    CLINICO_VALOR_ASO_ADMISSIONAL
  );
  const editPrecoSnapshotRef = useRef<{
    id: string;
    clienteId: string;
    contratoId: string;
  } | null>(null);
  const admissionalPrecoSeqRef = useRef(0);
  const chaveClienteContratoRef = useRef("");
  const vagaContratoNumeroRef = useRef<string | null>(null);
  const vagaAlertKeyRef = useRef<string | null>(null);
  const vagaLockRef = useRef(false);
  const saveLockRef = useRef(createAgendamentoSaveLock());
  const continuarSaveAposCreditoRef = useRef<(() => void) | null>(null);
  const pendingPrefillCargoRef = useRef<{
    cargoId: string;
    cargoNome?: string;
  } | null>(null);
  const [cargoId, setCargoId] = useState("");
  const [cargoNomeSalvo, setCargoNomeSalvo] = useState("");
  const [cargosAtivos, setCargosAtivos] = useState<CargoRecord[]>([]);
  const [cargosLoading, setCargosLoading] = useState(true);

  const formularioClienteLiberado = useMemo(() => {
    const isNovo = !editingId && !editingSomenteDocumentacao;
    return !isNovo || (Boolean(clienteId) && !clienteValidacaoLoading);
  }, [editingId, editingSomenteDocumentacao, clienteId, clienteValidacaoLoading]);

  const {
    form,
    setField,
    reset,
    loadForm,
    buildPayload,
    buildDocumentacaoPayload,
    saving,
    setSaving,
  } = useAgendamentoForm();

  const { clinicas: clinicasList } = useClinicasList();
  const { clientes, loading: clientesLoading } = useClientesList();
  const [clientesLiberadosIds, setClientesLiberadosIds] =
    useState<Set<string> | null>(null);

  useEffect(() => {
    if (clientesLoading) return;
    let cancelled = false;
    void listarIdsClientesLiberadosParaAgendamento(clientes)
      .then((ids) => {
        if (!cancelled) setClientesLiberadosIds(ids);
      })
      .catch((err) => {
        console.error("Erro ao avaliar liberação de agendamento:", err);
        if (!cancelled) setClientesLiberadosIds(null);
      });
    return () => {
      cancelled = true;
    };
  }, [clientes, clientesLoading]);

  const clientesParaAgendamento = useMemo(
    () =>
      filterClientesParaNovoAgendamento(clientes, {
        editingId,
        clienteNomeAtual: form.cliente_nome,
        liberadosIds: clientesLiberadosIds,
      }),
    [clientes, clientesLiberadosIds, editingId, form.cliente_nome]
  );
  const contratoVigencia = useContratoVigenciaCheck(
    form.cliente_nome,
    form.data_agendamento,
    clienteId
  );
  const contratoInvalido = contratoVigencia.status === "invalid";
  const creditoContratoId = useMemo(() => {
    const id = (creditoAsoEmUsoId ?? "").trim();
    if (!id) return null;
    return (
      creditosAsoDisponiveis.find((item) => item.id === id)?.contrato_id ??
      null
    );
  }, [creditoAsoEmUsoId, creditosAsoDisponiveis]);
  const mensalidadeAgendamento = useMensalidadeAgendamentoBloqueio({
    ativo: !editingId && !editingSomenteDocumentacao,
    clienteId,
    clienteNome: form.cliente_nome,
    dataAgendamento: form.data_agendamento,
    vagaContratoId: contratoPreferidoId,
    periodicoContratoId,
    creditoContratoId,
  });
  const mensalidadeBloqueada =
    mensalidadeAgendamento.state.status === "bloqueado";
  const [mensalidadeModalAberto, setMensalidadeModalAberto] = useState(false);
  const [mensalidadeModalParcelas, setMensalidadeModalParcelas] = useState<
    ParcelaMensalidadeBloqueante[]
  >([]);
  const clinicasAtivas = useMemo(
    () => filterClinicasParaNovoAgendamento(clinicasList),
    [clinicasList]
  );
  const selectedClinica = useMemo(() => {
    const nome = form.clinica_nome.trim();
    if (!nome) return null;
    return (
      clinicasList.find(
        (clinica) =>
          clinica.nome_fantasia === nome || clinica.razao_social === nome
      ) ?? null
    );
  }, [clinicasList, form.clinica_nome]);

  const {
    exams,
    totals,
    pricingLoading,
    hasExamWarnings,
    removeExam,
    updateExam,
    resetExams,
    loadExams,
    getExamesPayload,
    refreshAllPricing,
    replaceExamesFromCargo,
    appendExamesFromNomes,
    enforceRetornoTrabalhoExames,
    reaplicarValorClinicoAutomatico,
  } = useExams(form.clinica_nome, form.aso, valorAdmissionalAuto);

  const reaplicarValorClinicoRef = useRef(reaplicarValorClinicoAutomatico);
  reaplicarValorClinicoRef.current = reaplicarValorClinicoAutomatico;

  useEffect(() => {
    if (!showForm) return;

    const snapshot = editPrecoSnapshotRef.current;
    const contratoId = (contratoPreferidoId ?? "").trim();
    const preservarPrecoCarregado =
      Boolean(editingId) &&
      snapshot?.id === editingId &&
      snapshot.clienteId === clienteId &&
      snapshot.contratoId === contratoId;

    const chave = `${clienteId}|${contratoId}`;
    if (preservarPrecoCarregado) {
      chaveClienteContratoRef.current = chave;
    } else if (chaveClienteContratoRef.current !== chave) {
      chaveClienteContratoRef.current = chave;
      setValorAdmissionalAuto(CLINICO_VALOR_ASO_ADMISSIONAL);
      reaplicarValorClinicoRef.current(CLINICO_VALOR_ASO_ADMISSIONAL);
    }

    const dataIso = isValidDateBR(form.data_agendamento)
      ? parseDateBRToIso(form.data_agendamento)
      : "";
    if (!dataIso || (!clienteId.trim() && !form.cliente_nome.trim())) return;

    let cancelled = false;
    const seq = ++admissionalPrecoSeqRef.current;
    void resolverValorAdmissionalDoAtendimento({
      clienteId: clienteId || null,
      clienteNome: form.cliente_nome,
      clienteCnpj: clientes.find((item) => item.id === clienteId)?.cnpj ?? null,
      dataAgendamento: dataIso,
      contratoId: contratoPreferidoId,
    })
      .then((valor) => {
        if (cancelled || seq !== admissionalPrecoSeqRef.current) return;
        setValorAdmissionalAuto(valor);
        if (!preservarPrecoCarregado) {
          reaplicarValorClinicoRef.current(valor);
        }
      })
      .catch((err) => {
        console.error("Erro ao resolver o valor do admissional:", err);
        if (cancelled || seq !== admissionalPrecoSeqRef.current) return;
        setValorAdmissionalAuto(CLINICO_VALOR_ASO_ADMISSIONAL);
        if (!preservarPrecoCarregado) {
          reaplicarValorClinicoRef.current(CLINICO_VALOR_ASO_ADMISSIONAL);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    clienteId,
    clientes,
    contratoPreferidoId,
    editingId,
    form.cliente_nome,
    form.data_agendamento,
    showForm,
  ]);

  const handleRemoveExam = useCallback(
    (id: string) => {
      const exam = exams.find((item) => item.id === id);
      if (
        exam?.tipo_exame.trim() &&
        !podeRemoverExameAgendamento(form.aso, exam.tipo_exame)
      ) {
        toast.error(CLINICO_NAO_REMOVIVEL_RETORNO_TOAST);
        return;
      }
      examsManuallyModifiedRef.current = true;
      removeExam(id);
      if (exam?.tipo_exame.trim()) {
        void registrarExameRemovidoAgendamento(auditContext, {
          exameNome: exam.tipo_exame,
          cargoNome: cargoNomeSalvo,
          colaborador: form.colaborador,
          agendamentoId: editingId,
        });
      }
    },
    [
      exams,
      removeExam,
      auditContext,
      cargoNomeSalvo,
      form.colaborador,
      editingId,
      form.aso,
    ]
  );

  useEffect(() => {
    const prev = prevAsoRef.current;
    const next = form.aso;
    if (prev === next) return;
    prevAsoRef.current = next;

    if (isAsoRetornoAoTrabalho(next)) {
      void (async () => {
        const removed = await enforceRetornoTrabalhoExames();
        if (removed) {
          examsManuallyModifiedRef.current = false;
          await registrarExamesComplementaresRemovidosRetornoTrabalho(
            auditContext,
            {
              colaborador: form.colaborador,
              agendamentoId: editingId,
            }
          );
        }
      })();
      return;
    }

    if (
      isAsoRetornoAoTrabalho(prev) &&
      cargoId &&
      !examsManuallyModifiedRef.current
    ) {
      void (async () => {
        try {
          const examesObrigatorios =
            await listarExamesObrigatoriosPorCargo(cargoId);
          await replaceExamesFromCargo(
            examesObrigatorios.map((exame) => exame.nome)
          );
        } catch (err) {
          console.error(err);
          toast.error("Erro ao recarregar exames do cargo.");
        }
      })();
    }
  }, [
    form.aso,
    form.colaborador,
    cargoId,
    enforceRetornoTrabalhoExames,
    auditContext,
    editingId,
    replaceExamesFromCargo,
  ]);

  const handleUpdateExam = useCallback(
    (id: string, field: keyof ExameFormItem, value: string) => {
      updateExam(id, field, value);
    },
    [updateExam]
  );

  const hasComplementares = useMemo(
    () => agendamentoPossuiComplementares(exams),
    [exams]
  );

  useEffect(() => {
    if (!selectedClinica || !isOrdemChegada(selectedClinica)) return;
    const suggested = suggestHorarioInicio(selectedClinica, hasComplementares);
    if (suggested) setField("horario", suggested);
  }, [selectedClinica?.id, hasComplementares, setField, selectedClinica]);

  const { exames: catalogExames, loading: catalogLoading } =
    useExamesCatalogOptions();

  const examesDisponiveisParaAdicionar = useMemo(
    () => listarExamesDisponiveisParaAdicionar(catalogExames, exams),
    [catalogExames, exams]
  );

  const handleOpenExamesAdicionais = useCallback(() => {
    if (editingSomenteDocumentacao) return;
    if (!formularioClienteLiberado) {
      toast.error("Selecione e valide o cliente antes de incluir exames.");
      return;
    }
    if (!cargoId.trim()) {
      toast.error("Selecione um cargo antes de incluir exames adicionais.");
      return;
    }
    if (isAsoRetornoAoTrabalho(form.aso)) {
      toast.error(
        "Para ASO Retorno ao Trabalho, apenas o exame Clínico é permitido."
      );
      return;
    }
    setExamesAdicionaisModalOpen(true);
  }, [cargoId, editingSomenteDocumentacao, form.aso, formularioClienteLiberado]);

  const closeExamesAdicionaisModal = useCallback(() => {
    if (examesAdicionaisLoading) return;
    setExamesAdicionaisModalOpen(false);
  }, [examesAdicionaisLoading]);

  const handleConfirmExamesAdicionais = useCallback(
    async (selectedIds: string[]) => {
      if (selectedIds.length === 0) return;

      const selecionados = catalogExames.filter((exame) =>
        selectedIds.includes(exame.id)
      );
      const { novos, duplicados } = separarExamesCatalogoParaAdicionar(
        selecionados,
        exams
      );

      duplicados.forEach((exame) => {
        toast.error(mensagemExameJaNoAgendamento(exame.nome));
      });

      if (novos.length === 0) {
        setExamesAdicionaisModalOpen(false);
        return;
      }

      setExamesAdicionaisLoading(true);
      try {
        const { added, duplicates } = await appendExamesFromNomes(
          novos.map((exame) => exame.nome)
        );

        duplicates.forEach((nome) => {
          toast.error(mensagemExameJaNoAgendamento(nome));
        });

        if (added > 0) {
          examsManuallyModifiedRef.current = true;
          toast.success(
            added === 1
              ? "1 exame adicional incluído."
              : `${added} exames adicionais incluídos.`
          );
          setExamesAdicionaisModalOpen(false);
        }
      } catch (err) {
        console.error(err);
        toast.error(
          err instanceof Error ? err.message : "Erro ao incluir exames adicionais."
        );
      } finally {
        setExamesAdicionaisLoading(false);
      }
    },
    [appendExamesFromNomes, catalogExames, exams]
  );

  const [agendamentos, setAgendamentos] = useState<AgendamentoWithExames[]>([]);
  const [totalFiltrados, setTotalFiltrados] = useState(0);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const consultaSeq = useRef(0);
  const possuiResultado = useRef(false);
  const [nomesClinicaHistorico, setNomesClinicaHistorico] = useState<string[]>(
    []
  );

  const refresh = useCallback(() => {
    setRefreshKey((key) => key + 1);
  }, []);

  const getById = useCallback(
    (id: string) => agendamentos.find((item) => item.id === id) ?? null,
    [agendamentos]
  );

  const [filters, setFilters] = useState<AgendamentoFilters>(() =>
    agendamentoFiltersFromSearchParams(searchParams).filters
  );
  const [filtersExpanded, setFiltersExpanded] = useState(
    () => agendamentoFiltersFromSearchParams(searchParams).expanded
  );
  const [page, setPage] = useState(1);
  const [tableSort, setTableSort] = useState<AgendamentoTableSortState | null>(
    null
  );
  const consultaFilters = useFiltrosConsulta(
    filters,
    setPage,
    CAMPOS_TEXTO_AGENDAMENTO
  );
  const [bloqueioPorAgendamento, setBloqueioPorAgendamento] = useState<
    Map<string, AgendamentoFaturaBloqueio>
  >(new Map());

  useEffect(() => {
    const ids = agendamentos.map((agendamento) => agendamento.id);
    if (ids.length === 0) {
      setBloqueioPorAgendamento(new Map());
      return;
    }

    let cancelled = false;

    void listarBloqueioFaturaPorAgendamentos(ids)
      .then((map) => {
        if (!cancelled) setBloqueioPorAgendamento(map);
      })
      .catch((err) => {
        console.error("Erro ao carregar bloqueio por fatura:", err);
      });

    return () => {
      cancelled = true;
    };
  }, [agendamentos]);

  const bloquearEdicaoAgendamentoFaturado = useCallback(
    async (id: string): Promise<boolean> => {
      let bloqueio = bloqueioPorAgendamento.get(id);
      if (bloqueio === undefined) {
        bloqueio = await obterBloqueioFaturaAgendamento(id);
        setBloqueioPorAgendamento((prev) => {
          const next = new Map(prev);
          next.set(id, bloqueio!);
          return next;
        });
      }

      if (!bloqueio?.bloqueado) return false;

      toast.error(AGENDAMENTO_BLOQUEADO_FATURA_MSG);
      const agendamento = getById(id);
      if (
        agendamento &&
        bloqueio.faturaNumero &&
        bloqueio.faturaStatusLabel
      ) {
        await registrarTentativaEdicaoBloqueadaFatura(auditContext, {
          agendamentoId: id,
          cliente: agendamento.cliente_nome,
          colaborador: agendamento.colaborador,
          dataAgendamento: agendamento.data_agendamento,
          faturaNumero: bloqueio.faturaNumero,
          faturaStatusLabel: bloqueio.faturaStatusLabel,
        });
      }

      return true;
    },
    [auditContext, bloqueioPorAgendamento, getById]
  );

  const obterBloqueioAtualizado = useCallback(
    async (id: string): Promise<AgendamentoFaturaBloqueio> => {
      let bloqueio = bloqueioPorAgendamento.get(id);
      if (bloqueio === undefined) {
        bloqueio = await obterBloqueioFaturaAgendamento(id);
        setBloqueioPorAgendamento((prev) => {
          const next = new Map(prev);
          next.set(id, bloqueio!);
          return next;
        });
      }
      return bloqueio ?? { bloqueado: false };
    },
    [bloqueioPorAgendamento]
  );

  const [totalPages, setTotalPages] = useState(1);

  useEffect(() => {
    const seq = ++consultaSeq.current;
    const atualizacao = possuiResultado.current;
    if (atualizacao) setUpdating(true);
    else setLoading(true);
    setError(null);

    void listarAgendamentosPagina({
      filters: consultaFilters,
      page,
      pageSize: AGENDAMENTOS_PAGE_SIZE,
      sort: tableSort,
    })
      .then((result) => {
        if (seq !== consultaSeq.current) return;
        setAgendamentos(result.records);
        setTotalFiltrados(result.total);
        setTotalPages(result.totalPages);
        possuiResultado.current = true;
        if (page > result.totalPages) setPage(result.totalPages);
      })
      .catch((err) => {
        if (seq !== consultaSeq.current) return;
        console.error("Erro ao carregar agendamentos:", err);
        const message =
          err && typeof err === "object" && "message" in err
            ? String((err as { message: unknown }).message)
            : "Erro ao carregar agendamentos";
        setError(message);
        if (!atualizacao) {
          setAgendamentos([]);
          setTotalFiltrados(0);
          setTotalPages(1);
        }
      })
      .finally(() => {
        if (seq !== consultaSeq.current) return;
        setLoading(false);
        setUpdating(false);
      });
  }, [consultaFilters, page, tableSort, refreshKey]);

  useEffect(() => {
    let cancelled = false;
    void listarNomesClinicaAgendamentos()
      .then((nomes) => {
        if (!cancelled) setNomesClinicaHistorico(nomes);
      })
      .catch((err) => {
        console.error("Erro ao carregar nomes de clínica:", err);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const filterOptions = useMemo(() => {
    const fromAgendamentos = extractFilterOptions(agendamentos);
    return {
      ...fromAgendamentos,
      clientes: buildClienteFilterOptionsHistorico(
        clientes,
        agendamentos.map((ag) => ag.cliente_nome)
      ),
      clinicas: buildClinicaFilterOptionsHistorico(clinicasList, [
        ...nomesClinicaHistorico,
        ...agendamentos.map((ag) => ag.clinica_nome),
      ]),
    };
  }, [agendamentos, clientes, clinicasList, nomesClinicaHistorico]);

  const filteredAgendamentos = agendamentos;

  const paginatedRows = useMemo(() => {
    return mapAgendamentosToTableRows(agendamentos).map((row) => {
      const bloqueio = bloqueioPorAgendamento.get(row.agendamentoId);
      return {
        ...row,
        bloqueadoPorFatura: bloqueio?.bloqueado ?? false,
        podeCancelarExcepcionalAdmin:
          Boolean(bloqueio?.bloqueado && isAdmin),
        faturaBloqueioNumero: bloqueio?.faturaNumero ?? null,
        faturaBloqueioStatus: bloqueio?.faturaStatusLabel ?? null,
      };
    });
  }, [agendamentos, bloqueioPorAgendamento, isAdmin]);

  const viewFaturaBloqueio = useMemo(() => {
    if (!viewAgendamento) return null;
    return bloqueioPorAgendamento.get(viewAgendamento.id) ?? null;
  }, [viewAgendamento, bloqueioPorAgendamento]);

  useEffect(() => {
    let cancelled = false;

    async function loadCargos() {
      setCargosLoading(true);
      try {
        const data = await listarCargosAtivos();
        if (!cancelled) setCargosAtivos(data);
      } catch (err) {
        console.error("Erro ao carregar cargos:", err);
        if (!cancelled) setCargosAtivos([]);
      } finally {
        if (!cancelled) setCargosLoading(false);
      }
    }

    loadCargos();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleFilterChange = useCallback(
    <K extends keyof AgendamentoFilters>(
      field: K,
      value: AgendamentoFilters[K]
    ) => {
      setFilters((prev) => ({ ...prev, [field]: value }));
    },
    []
  );

  const handleClearFilters = useCallback(() => {
    setFilters(getDefaultAgendamentoFilters());
  }, []);

  const handleSortColumn = useCallback(
    (column: AgendamentoTableSortState["column"]) => {
      setTableSort((prev) => cycleAgendamentoTableSort(prev, column));
      setPage(1);
    },
    []
  );

  const cargosFormOptions = useMemo(
    () => buildCargosFormOptions(cargosAtivos, cargoId, cargoNomeSalvo),
    [cargosAtivos, cargoId, cargoNomeSalvo]
  );

  const cargoSemExames = useMemo(
    () =>
      cargoSemExamesVinculados(
        cargoId,
        exams,
        pricingLoading || cargosLoading
      ),
    [cargoId, exams, pricingLoading, cargosLoading]
  );

  const resetForm = useCallback(() => {
    reset();
    resetExams();
    examsManuallyModifiedRef.current = false;
    setClienteId("");
    setCargoId("");
    setCargoNomeSalvo("");
    setEditingId(null);
    setEditingStatus(null);
    setEditingSomenteDocumentacao(false);
    setPendingCargoId(null);
    setCargoChangeModalOpen(false);
    setClienteProcuracaoModalOpen(false);
    setPendingClienteId(null);
    setCreditoAsoModalOpen(false);
    setCreditoAsoModalVariant("padrao");
    setCreditosAsoDisponiveis([]);
    setCreditoAsoSelectedId(null);
    setCreditoAsoEmUsoId(null);
    creditoAsoEmUsoIdRef.current = null;
    creditoContratoIdRef.current = null;
    setCreditoAsoNumeroContrato(null);
    creditoDecisionRef.current = "none";
    creditoAlertKeyRef.current = null;
    setVagaComprometidaModalOpen(false);
    setVagaComprometida(null);
    vagaDecisionRef.current = "none";
    vagaEmUsoIdRef.current = null;
    vagaContratoIdRef.current = null;
    setContratoPreferidoId(null);
    editPrecoSnapshotRef.current = null;
    chaveClienteContratoRef.current = "";
    vagaContratoNumeroRef.current = null;
    vagaAlertKeyRef.current = null;
    vagaLockRef.current = false;
    periodicoDecisionRef.current = "none";
    periodicoLinkIdsRef.current = [];
    periodicoAlertKeyRef.current = null;
    periodicoContratoIdRef.current = null;
    setPeriodicoContratoId(null);
    setPeriodicoVinculoOpen(false);
    setPeriodicoVinculoList([]);
    setInadimplenciaModalOpen(false);
    setInadimplenciaPendencias([]);
    setInadimplenciaCliente(null);
    setClienteValidacaoLoading(false);
    clienteValidacaoSeqRef.current += 1;
    prevAsoRef.current = "";
    pendingPrefillCargoRef.current = null;
  }, [reset, resetExams]);

  const clearFormPorInadimplencia = useCallback(() => {
    setClienteId("");
    setField("cliente_nome", "");
    setCargoId("");
    setCargoNomeSalvo("");
    setField("clinica_nome", "");
    resetExams();
    examsManuallyModifiedRef.current = false;
    pendingPrefillCargoRef.current = null;
  }, [setField, resetExams]);

  const resolverInfoClienteInadimplencia = useCallback(
    (clienteNome: string): InadimplenciaClienteInfo => {
      const nome = clienteNome.trim();
      const found = clientes.find((c) => c.nome.trim() === nome);
      return {
        razaoSocial: found?.nome ?? nome,
        cnpj: found?.cnpj ?? "",
      };
    },
    [clientes]
  );

  const exibirBloqueioInadimplencia = useCallback(
    (
      pendencias: FaturaPendenciaInadimplencia[],
      clienteInfo?: InadimplenciaClienteInfo
    ) => {
      setInadimplenciaPendencias(pendencias);
      setInadimplenciaCliente(
        clienteInfo ??
          (form.cliente_nome.trim()
            ? resolverInfoClienteInadimplencia(form.cliente_nome)
            : null)
      );
      setInadimplenciaModalOpen(true);
      clearFormPorInadimplencia();
    },
    [clearFormPorInadimplencia, form.cliente_nome, resolverInfoClienteInadimplencia]
  );

  const validarESelecionarCliente = useCallback(
    async (nextClienteId: string): Promise<boolean> => {
      const cliente = clientes.find((c) => c.id === nextClienteId);
      if (!cliente) return false;

      const mesmoClienteEmEdicao =
        Boolean(editingId) &&
        form.cliente_nome.trim().toLowerCase() ===
          cliente.nome.trim().toLowerCase();

      const seq = ++clienteValidacaoSeqRef.current;
      setClienteValidacaoLoading(true);

      if (!mesmoClienteEmEdicao) {
        try {
          const disponibilidade = await avaliarDisponibilidadeAgendamentoCliente(
            cliente.id
          );
          if (seq !== clienteValidacaoSeqRef.current) return false;
          if (!disponibilidade.disponivel) {
            setClienteValidacaoLoading(false);
            toast.error(
              disponibilidade.motivo ?? CLIENTE_DISPONIVEL_AGENDAMENTO_MSG
            );
            return false;
          }
        } catch (dispErr) {
          if (seq !== clienteValidacaoSeqRef.current) return false;
          setClienteValidacaoLoading(false);
          console.error("Erro ao avaliar liberação de agendamento:", dispErr);
          toast.error(CLIENTE_DISPONIVEL_AGENDAMENTO_MSG);
          return false;
        }
      }

      try {
        const pendencias = await validarClienteParaNovoAgendamento(
          cliente.nome,
          {
            auditContext,
            clienteId: cliente.id,
          }
        );

        if (seq !== clienteValidacaoSeqRef.current) return false;

        if (pendencias.length > 0) {
          exibirBloqueioInadimplencia(pendencias, {
            razaoSocial: cliente.nome,
            cnpj: cliente.cnpj,
          });
          return false;
        }

        const procuracaoEfetiva = await obterProcuracaoEfetivaCliente(
          cliente.id,
          cliente.procuracao
        );
        if (seq !== clienteValidacaoSeqRef.current) return false;
        const procuracaoPedeAtencao =
          procuracaoEfetiva == null
            ? clienteProcuracaoRequerAtencao(cliente.procuracao)
            : procuracaoEfetivaRequerAtencao(procuracaoEfetiva);
        if (procuracaoPedeAtencao) {
          setPendingClienteId(nextClienteId);
          setClienteProcuracaoModalOpen(true);
          return false;
        }

        setClienteId(nextClienteId);
        setField("cliente_nome", cliente.nome);

        // Prefill da Implantação/Periódico Futuro: não apagar a decisão já aplicada.
        if (
          !devePreservarDecisaoPeriodicoNoPrefill({
            vagaLock: vagaLockRef.current,
            periodicoIds: periodicoLinkIdsRef.current,
          })
        ) {
          periodicoDecisionRef.current = "none";
          periodicoLinkIdsRef.current = [];
          periodicoAlertKeyRef.current = null;
          periodicoContratoIdRef.current = null;
          setPeriodicoContratoId(null);
          setPeriodicoVinculoOpen(false);
          setPeriodicoVinculoList([]);
          creditoDecisionRef.current = "none";
          creditoAlertKeyRef.current = null;
          setCreditoAsoModalOpen(false);
          setCreditoAsoModalVariant("padrao");
          setCreditoAsoEmUsoId(null);
          creditoAsoEmUsoIdRef.current = null;
          creditoContratoIdRef.current = null;
          setCreditoAsoNumeroContrato(null);
          setCreditoAsoSelectedId(null);
        }

        if (vagaDecisionRef.current !== "link") {
          vagaDecisionRef.current = "none";
          vagaEmUsoIdRef.current = null;
          vagaContratoIdRef.current = null;
          setContratoPreferidoId(null);
          vagaAlertKeyRef.current = null;
          setVagaComprometida(null);
          setVagaComprometidaModalOpen(false);
        }

        if (!editingId) {
          try {
            // Carrega silenciosamente — modal só após CPF.
            const creditos = await listarCreditosDisponiveisDoCliente({
              clienteId: cliente.id,
              clienteCnpj: cliente.cnpj,
            });
            if (seq !== clienteValidacaoSeqRef.current) return false;
            setCreditosAsoDisponiveis(creditos);
            setCreditoAsoSelectedId(
              creditos.length === 1 ? creditos[0].id : null
            );
          } catch (credErr) {
            console.error("Erro ao consultar créditos ASO:", credErr);
            setCreditosAsoDisponiveis([]);
          }
        }

        return true;
      } catch (err) {
        if (seq !== clienteValidacaoSeqRef.current) return false;
        console.error("Erro ao validar situação financeira do cliente:", err);
        toast.error(CLIENTE_INADIMPLENCIA_VALIDATION_MSG);
        clearFormPorInadimplencia();
        return false;
      } finally {
        if (seq === clienteValidacaoSeqRef.current) {
          setClienteValidacaoLoading(false);
        }
      }
    },
    [clientes, editingId, form.cliente_nome, auditContext, setField, clearFormPorInadimplencia, exibirBloqueioInadimplencia]
  );

  const closeInadimplenciaModal = useCallback(() => {
    setInadimplenciaModalOpen(false);
    setInadimplenciaPendencias([]);
    setInadimplenciaCliente(null);
    clearFormPorInadimplencia();
  }, [clearFormPorInadimplencia]);

  const isNovoAgendamento = !editingId && !editingSomenteDocumentacao;
  const formularioDependeClienteValido = isNovoAgendamento;

  const openFormForCreate = useCallback(() => {
    nascimentoIdentidadeRef.current = null;
    nascimentoPedidoRef.current += 1;
    setNascimentoFieldError(null);
    resetForm();
    setShowForm(true);
    setFiltersExpanded(false);
    requestAnimationFrame(() => {
      document
        .getElementById("novo-agendamento")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, [resetForm]);

  const handleNovoAgendamento = useCallback(() => {
    openFormForCreate();
  }, [openFormForCreate]);

  useEffect(() => {
    if (prefillAppliedRef.current) return;

    const staged =
      peekAgendamentoPrefill() ??
      parseAgendamentoPrefillFromSearchParams(searchParams);
    if (!staged) return;

    if (
      shouldDeferAgendamentoPrefillApply({
        clientesLoading,
        cargosLoading,
        cargoId: staged.cargo_id,
        cargoNome: staged.cargo_nome,
      })
    ) {
      return;
    }

    prefillAppliedRef.current = true;
    consumeAgendamentoPrefill();

    let cancelled = false;

    void (async () => {
      nascimentoIdentidadeRef.current = null;
      nascimentoPedidoRef.current += 1;
      setNascimentoFieldError(null);
      resetForm();
      setField("cliente_nome", staged.cliente_nome);
      setField("colaborador", staged.colaborador);
      if (staged.colaborador_cpf) {
        setField("colaborador_cpf", staged.colaborador_cpf);
      }
      if (staged.aso) setField("aso", staged.aso);

        if (staged.vaga_id) {
        vagaDecisionRef.current = "link";
        vagaEmUsoIdRef.current = staged.vaga_id;
        vagaContratoIdRef.current = staged.contrato_id ?? null;
        setContratoPreferidoId(staged.contrato_id ?? null);
        vagaContratoNumeroRef.current = staged.contrato_numero ?? null;
        vagaLockRef.current = true;
        creditoDecisionRef.current = "skip";
      }

      periodicoDecisionRef.current = aplicarPrefillPeriodicoDecision(
        staged.periodico_ids
      );
      if (periodicoDecisionRef.current === "link") {
        periodicoLinkIdsRef.current = staged.periodico_ids ?? [];
        creditoDecisionRef.current = "skip";
      }

      setShowForm(true);
      setFiltersExpanded(false);

      const clienteResolved = resolveClienteIdFromPrefill(clientes, staged);
      const cargoAtivo = resolveCargoAtivoParaAgendamento(cargosAtivos, staged);
      if (cargoAtivo) {
        pendingPrefillCargoRef.current = cargoAtivo;
      }

      let clienteOk = false;
      if (clienteResolved) {
        clienteOk = await validarESelecionarCliente(clienteResolved);
      }
      if (cancelled) return;

      const cargoPendente = pendingPrefillCargoRef.current;
      if (cargoPendente && (clienteOk || !clienteResolved)) {
        setCargoId(cargoPendente.cargoId);
        if (cargoPendente.cargoNome) {
          setCargoNomeSalvo(cargoPendente.cargoNome);
        }
        pendingPrefillCargoRef.current = null;
        try {
          const examesObrigatorios = await listarExamesObrigatoriosPorCargo(
            cargoPendente.cargoId
          );
          if (cancelled) return;
          const nomes = examesObrigatorios.map((exame) => exame.nome);
          await replaceExamesFromCargo(nomes);
        } catch (err) {
          console.error("Erro ao carregar exames do cargo (prefill):", err);
        }
      }

      requestAnimationFrame(() => {
        document
          .getElementById("novo-agendamento")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [
    searchParams,
    clientes,
    clientesLoading,
    cargosAtivos,
    cargosLoading,
    resetForm,
    setField,
    replaceExamesFromCargo,
    auditContext,
    validarESelecionarCliente,
  ]);

  const handleClear = useCallback(() => {
    resetForm();
  }, [resetForm]);

  const closeForm = useCallback(() => {
    nascimentoIdentidadeRef.current = null;
    nascimentoPedidoRef.current += 1;
    setShowForm(false);
    resetForm();
    setDataFieldError(null);
    setNascimentoFieldError(null);
    setFiltersExpanded(false);
  }, [resetForm]);

  const getDataOriginalIso = useCallback((): string | null => {
    if (!editingId) return null;
    return getById(editingId)?.data_agendamento ?? null;
  }, [editingId, getById]);

  const validateDataAgendamentoField = useCallback(
    (opts?: { fromSave?: boolean }): boolean => {
      const value = form.data_agendamento.trim();
      if (!value) {
        setDataFieldError(null);
        return true;
      }
      if (!isValidDateBR(value)) {
        // Formato incompleto/inválido: sem mensagem de data passada no blur.
        if (!opts?.fromSave) setDataFieldError(null);
        return true;
      }
      const dataIso = parseDateBRToIso(value);
      if (
        dataIso &&
        !isDataAgendamentoPermitida({
          dataIso,
          dataOriginalIso: getDataOriginalIso(),
        })
      ) {
        setDataFieldError(DATA_AGENDAMENTO_PASSADA_MSG);
        return false;
      }
      setDataFieldError(null);
      return true;
    },
    [form.data_agendamento, getDataOriginalIso]
  );

  const handleFormFieldChange = useCallback(
    (field: Parameters<typeof setField>[0], value: string) => {
      setField(field, value);
      if (field === "data_nascimento") {
        setNascimentoFieldError(null);
      }
      if (field === "colaborador_cpf" || field === "aso") {
        // Reabre verificação quando CPF/ASO mudam
        periodicoDecisionRef.current = decisaoPeriodicoAposAlterarAso();
        periodicoLinkIdsRef.current = [];
        periodicoAlertKeyRef.current = null;
        creditoDecisionRef.current = "none";
        creditoAlertKeyRef.current = null;
        setCreditoAsoEmUsoId(null);
        creditoAsoEmUsoIdRef.current = null;
        setCreditoAsoNumeroContrato(null);
        setCreditoAsoModalOpen(false);
        setCreditoAsoModalVariant("padrao");
        if (field === "colaborador_cpf" && !vagaLockRef.current) {
          vagaDecisionRef.current = "none";
          vagaEmUsoIdRef.current = null;
          vagaAlertKeyRef.current = null;
          setVagaComprometida(null);
          setVagaComprometidaModalOpen(false);
        }
      }
      if (field !== "data_agendamento") return;

      const trimmed = value.trim();
      if (!trimmed || trimmed.length < 10 || !isValidDateBR(trimmed)) {
        setDataFieldError(null);
        return;
      }
      const dataIso = parseDateBRToIso(trimmed);
      const dataOriginalIso = editingId
        ? getById(editingId)?.data_agendamento ?? null
        : null;
      if (
        dataIso &&
        !isDataAgendamentoPermitida({
          dataIso,
          dataOriginalIso,
        })
      ) {
        setDataFieldError((prev) =>
          prev ? DATA_AGENDAMENTO_PASSADA_MSG : null
        );
        return;
      }
      setDataFieldError(null);
    },
    [setField, editingId, getById]
  );

  const verificarPeriodicoFuturoPendente = useCallback(
    async (opts?: { force?: boolean; fromSave?: boolean }) => {
      if (editingId) return false;
      if (periodicoDecisionRef.current !== "none" && !opts?.force) {
        return false;
      }

      const cpfValido = isValidCPF(form.colaborador_cpf);
      if (!cpfValido && !form.colaborador.trim()) return false;
      if (!form.cliente_nome.trim()) return false;

      const cpf = cpfValido ? normalizeCpfDigits(form.colaborador_cpf) : "";

      const alertKey = `${cpf}|${form.cliente_nome.trim().toLowerCase()}|${form.aso.trim().toLowerCase()}`;
      if (
        !opts?.force &&
        !opts?.fromSave &&
        periodicoAlertKeyRef.current === alertKey
      ) {
        return false;
      }

      try {
        const grupos = await listarPeriodicosPendentesAgrupadosColaborador({
          clienteNome: form.cliente_nome,
          colaborador: form.colaborador,
          colaboradorCpf: cpfValido ? form.colaborador_cpf : null,
          tipoAso: form.aso || null,
          clienteId: clienteId || null,
        });
        if (grupos.length === 0) {
          setPeriodicoVinculoList([]);
          periodicoDecisionRef.current = decisaoPeriodicoAposConsultaSemPendencia(
            periodicoDecisionRef.current
          );
          return false;
        }

        periodicoAlertKeyRef.current = alertKey;
        setPeriodicoVinculoList(grupos);

        const contratoIds = Array.from(
          new Set(
            grupos
              .map((p) => p.contrato_id)
              .filter((id): id is string => Boolean(id))
          )
        );
        if (contratoIds.length > 0) {
          const supabase = createClient();
          const { data } = await supabase
            .from("cliente_contratos")
            .select("id, numero")
            .in("id", contratoIds);
          const map: Record<string, string> = {};
          for (const row of data ?? []) {
            if (row.id && row.numero) map[String(row.id)] = String(row.numero);
          }
          setPeriodicoContratoNumeros(map);
        } else {
          setPeriodicoContratoNumeros({});
        }

        setPeriodicoVinculoOpen(true);
        return true;
      } catch (periodicoErr) {
        console.error(
          "Erro ao verificar periódico futuro pendente:",
          periodicoErr
        );
        return false;
      }
    },
    [
      editingId,
      form.aso,
      form.cliente_nome,
      form.colaborador,
      form.colaborador_cpf,
      clienteId,
    ]
  );

  const oferecerCreditoAsoSeDisponivel = useCallback(
    (variant: CreditoAsoModalVariant) => {
      if (editingId) return false;
      if (creditoDecisionRef.current !== "none") return false;
      if (periodicoDecisionRef.current === "link") return false;
      if (creditosAsoDisponiveis.length === 0) return false;

      setCreditoAsoModalVariant(variant);
      setCreditoAsoSelectedId(
        creditosAsoDisponiveis.length === 1
          ? creditosAsoDisponiveis[0].id
          : creditoAsoSelectedId
      );
      setCreditoAsoModalOpen(true);
      return true;
    },
    [creditoAsoSelectedId, creditosAsoDisponiveis, editingId]
  );

  const avaliarBeneficiosAposCpf = useCallback(
    async (opts?: { force?: boolean; fromSave?: boolean }) => {
      if (editingId) return false;
      const cpf = normalizeCpfDigits(form.colaborador_cpf);
      if (cpf.length !== 11) return false;
      if (!form.cliente_nome.trim()) return false;

      const alertKey = `${cpf}|${form.cliente_nome.trim().toLowerCase()}`;
      if (
        !opts?.force &&
        !opts?.fromSave &&
        creditoAlertKeyRef.current === alertKey &&
        periodicoAlertKeyRef.current?.startsWith(alertKey)
      ) {
        // Já avaliamos este par empresa+CPF nesta sessão de formulário.
        // periodicoAlertKey inclui ASO; se mudou ASO o periodico reabre via effect.
      }

      // 0) Vaga comprometida daquele CPF (antes de ASO genérico)
      const cliente = clientes.find((c) => c.id === clienteId);
      if (vagaDecisionRef.current === "none") {
        try {
          const vaga = await buscarVagaComprometidaPorCpf({
            clienteId: clienteId || undefined,
            clienteCnpj: cliente?.cnpj ?? null,
            cpf,
          });
          setVagaComprometida(vaga);
          if (vaga) {
            vagaAlertKeyRef.current = alertKey;
            setVagaComprometidaModalOpen(true);
            return true;
          }
        } catch (vagaErr) {
          console.error("Erro ao consultar vaga comprometida:", vagaErr);
        }
      }

      // 1) Periódico Futuro (prioridade após vaga nomeada)
      if (periodicoDecisionRef.current === "none") {
        const openedPeriodico = await verificarPeriodicoFuturoPendente({
          force: opts?.force,
          fromSave: opts?.fromSave,
        });
        if (openedPeriodico) {
          creditoAlertKeyRef.current = alertKey;
          return true;
        }
      }

      // 2) ASO genérico — só se não vinculou periódico nem vaga nomeada
      const proximo = resolverProximoAvisoBeneficio({
        temVagaComprometida: vagaDecisionRef.current !== "none",
        vagaDecisao: vagaDecisionRef.current,
        temPeriodicoFuturo: false,
        periodicoDecisao: periodicoDecisionRef.current,
        temAsoAberto: creditosAsoDisponiveis.length > 0,
        creditoDecisao: creditoDecisionRef.current,
      });

      if (proximo === "aso_apos_recusa_periodico") {
        creditoAlertKeyRef.current = alertKey;
        return oferecerCreditoAsoSeDisponivel("apos_recusa_periodico");
      }
      if (proximo === "aso_aberto") {
        creditoAlertKeyRef.current = alertKey;
        return oferecerCreditoAsoSeDisponivel("padrao");
      }

      return false;
    },
    [
      creditosAsoDisponiveis.length,
      clienteId,
      clientes,
      editingId,
      form.cliente_nome,
      form.colaborador_cpf,
      oferecerCreditoAsoSeDisponivel,
      verificarPeriodicoFuturoPendente,
    ]
  );

  const handleCpfBlur = useCallback(() => {
    const cpf = normalizeCpfDigits(form.colaborador_cpf);
    if (cpf.length === 11) {
      void avaliarBeneficiosAposCpf();
    }
  }, [avaliarBeneficiosAposCpf, form.colaborador_cpf]);

  useEffect(() => {
    if (editingId || !showForm) return;
    if (!form.aso.trim()) return;
    const cpf = normalizeCpfDigits(form.colaborador_cpf);
    if (cpf.length !== 11) return;
    if (!form.cliente_nome.trim()) return;
    void avaliarBeneficiosAposCpf();
    // Revalida ao mudar o tipo de ASO (CPF/cliente já podem estar preenchidos).
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intencional: só reage a ASO
  }, [editingId, form.aso, showForm, avaliarBeneficiosAposCpf]);

  // Se a empresa foi escolhida com CPF já preenchido, avalia após o load silencioso.
  useEffect(() => {
    if (editingId || !showForm || !clienteId) return;
    const cpf = normalizeCpfDigits(form.colaborador_cpf);
    if (cpf.length !== 11) return;
    void avaliarBeneficiosAposCpf();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reage à troca de cliente
  }, [clienteId]);

  const handleDataBlur = useCallback(() => {
    validateDataAgendamentoField();
  }, [validateDataAgendamentoField]);

  const handleNascimentoBlur = useCallback(() => {
    setNascimentoFieldError(
      mensagemDataNascimento(form.data_nascimento, {
        obrigatoria: !editingId,
      })
    );
  }, [editingId, form.data_nascimento]);

  useEffect(() => {
    if (!showForm || editingSomenteDocumentacao) return;
    const cpf = isValidCPF(form.colaborador_cpf)
      ? normalizeCpfDigits(form.colaborador_cpf)
      : "";
    const cliente = clienteId.trim();
    const proxima = cliente && cpf ? `${cliente}|${cpf}` : "";
    const anterior = nascimentoIdentidadeRef.current;
    const trocou = anterior !== null && anterior !== proxima;
    nascimentoIdentidadeRef.current = proxima || null;

    if (!proxima) {
      if (trocou) {
        setField("data_nascimento", "");
        setNascimentoFieldError(null);
      }
      return;
    }

    if (trocou) {
      setField("data_nascimento", "");
      setNascimentoFieldError(null);
    }

    const pedido = ++nascimentoPedidoRef.current;
    void consultarNascimentoCadastro(cliente, cpf)
      .then((iso) => {
        if (nascimentoPedidoRef.current !== pedido) return;
        if (iso) {
          setField("data_nascimento", formatDataNascimentoBr(iso));
          setNascimentoFieldError(null);
          return;
        }
        if (trocou) setField("data_nascimento", "");
      })
      .catch((err) => {
        console.error("Erro ao carregar data de nascimento:", err);
      });
  }, [
    showForm,
    editingSomenteDocumentacao,
    clienteId,
    form.colaborador_cpf,
    setField,
  ]);
  const toggleFilters = useCallback(() => {
    setFiltersExpanded((prev) => !prev);
  }, []);

  const handleClienteChange = useCallback(
    (nextClienteId: string) => {
      if (clienteValidacaoLoading) return;
      if (nextClienteId === clienteId) return;

      if (!nextClienteId) {
        clienteValidacaoSeqRef.current += 1;
        setClienteValidacaoLoading(false);
        setClienteId("");
        setField("cliente_nome", "");
        periodicoDecisionRef.current = "none";
        periodicoLinkIdsRef.current = [];
        periodicoAlertKeyRef.current = null;
        periodicoContratoIdRef.current = null;
        setPeriodicoContratoId(null);
        setPeriodicoVinculoOpen(false);
        setPeriodicoVinculoList([]);
        creditoDecisionRef.current = "none";
        creditoAlertKeyRef.current = null;
        setCreditoAsoModalOpen(false);
        setCreditosAsoDisponiveis([]);
        setCreditoAsoSelectedId(null);
        setCreditoAsoEmUsoId(null);
        creditoAsoEmUsoIdRef.current = null;
        creditoContratoIdRef.current = null;
        setCreditoAsoNumeroContrato(null);
        vagaDecisionRef.current = "none";
        vagaEmUsoIdRef.current = null;
        vagaContratoIdRef.current = null;
        setContratoPreferidoId(null);
        vagaAlertKeyRef.current = null;
        vagaLockRef.current = false;
        setVagaComprometida(null);
        setVagaComprometidaModalOpen(false);
        return;
      }

      void validarESelecionarCliente(nextClienteId);
    },
    [clienteId, clienteValidacaoLoading, setField, validarESelecionarCliente]
  );

  const closeClienteProcuracaoModal = useCallback(() => {
    setClienteProcuracaoModalOpen(false);
    setPendingClienteId(null);
    setClienteId("");
    setField("cliente_nome", "");
    pendingPrefillCargoRef.current = null;
  }, [setField]);

  const handleConfirmClienteProcuracao = useCallback(async () => {
    if (!pendingClienteId) return;

    const cliente = clientes.find((c) => c.id === pendingClienteId);
    if (!cliente) {
      closeClienteProcuracaoModal();
      return;
    }

    setClienteProcuracaoConfirmLoading(true);
    try {
      setClienteId(pendingClienteId);
      setField("cliente_nome", cliente.nome);
      await registrarAgendamentoClienteSemProcuracao(auditContext, {
        clienteId: cliente.id,
        clienteNome: cliente.nome,
        agendamentoId: editingId,
        colaborador: form.colaborador.trim() || null,
      });
      setClienteProcuracaoModalOpen(false);
      setPendingClienteId(null);

      const cargoPendente = pendingPrefillCargoRef.current;
      if (cargoPendente) {
        setCargoId(cargoPendente.cargoId);
        if (cargoPendente.cargoNome) {
          setCargoNomeSalvo(cargoPendente.cargoNome);
        }
        pendingPrefillCargoRef.current = null;
        try {
          const examesObrigatorios = await listarExamesObrigatoriosPorCargo(
            cargoPendente.cargoId
          );
          const nomes = examesObrigatorios.map((exame) => exame.nome);
          await replaceExamesFromCargo(nomes);
        } catch (err) {
          console.error("Erro ao carregar exames do cargo (prefill):", err);
        }
      }

      if (!editingId) {
        try {
          const creditos = await listarCreditosDisponiveisDoCliente({
            clienteId: cliente.id,
            clienteCnpj: cliente.cnpj,
          });
          setCreditosAsoDisponiveis(creditos);
          setCreditoAsoSelectedId(
            creditos.length === 1 ? creditos[0].id : null
          );
          // Sem modal aqui — aguarda CPF.
          setCreditoAsoModalOpen(false);
          setCreditoAsoEmUsoId(null);
          creditoAsoEmUsoIdRef.current = null;
          setCreditoAsoNumeroContrato(null);
          creditoDecisionRef.current = "none";
        } catch (credErr) {
          console.error("Erro ao consultar créditos ASO:", credErr);
        }
      }
    } finally {
      setClienteProcuracaoConfirmLoading(false);
    }
  }, [
    pendingClienteId,
    clientes,
    closeClienteProcuracaoModal,
    setField,
    auditContext,
    editingId,
    form.colaborador,
    replaceExamesFromCargo,
  ]);

  const handleCreditoAsoNaoUtilizar = useCallback(() => {
    creditoDecisionRef.current = "skip";
    setCreditoAsoModalOpen(false);
    setCreditoAsoEmUsoId(null);
    creditoAsoEmUsoIdRef.current = null;
    setCreditoAsoNumeroContrato(null);
    setCreditoAsoSelectedId(null);
    const pending = pendingSaveStatusRef.current;
    if (pending) {
      if (!armAgendamentoSaveReentry(saveLockRef.current)) return;
      setSaving(true);
      pendingSaveStatusRef.current = pending;
      queueMicrotask(() => {
        const fn = continuarSaveAposCreditoRef.current;
        if (fn) fn();
      });
    }
  }, [setSaving]);

  const handleCreditoAsoUtilizar = useCallback(() => {
    const id =
      creditoAsoSelectedId ||
      (creditosAsoDisponiveis.length === 1
        ? creditosAsoDisponiveis[0].id
        : null);
    if (!id) {
      toast.error("Selecione o ASO contratual que deseja utilizar.");
      return;
    }
    const credito = creditosAsoDisponiveis.find((c) => c.id === id);
    creditoDecisionRef.current = "use";
    creditoAsoEmUsoIdRef.current = id;
    creditoContratoIdRef.current = credito?.contrato_id ?? null;
    setCreditoAsoEmUsoId(id);
    setCreditoAsoNumeroContrato(credito?.contrato_numero ?? null);
    setCreditoAsoModalOpen(false);

    loadExams(applyValoresCreditoContratoNosExames(exams));

    const pending = pendingSaveStatusRef.current;
    if (pending) {
      if (!armAgendamentoSaveReentry(saveLockRef.current)) return;
      setSaving(true);
      queueMicrotask(() => {
        const fn = continuarSaveAposCreditoRef.current;
        if (fn) fn();
      });
    }
  }, [
    creditoAsoSelectedId,
    creditosAsoDisponiveis,
    exams,
    loadExams,
    setSaving,
  ]);

  const handleVagaComprometidaNaoVincular = useCallback(() => {
    vagaDecisionRef.current = "skip";
    vagaEmUsoIdRef.current = null;
    vagaContratoIdRef.current = null;
    setContratoPreferidoId(null);
    vagaLockRef.current = false;
    setVagaComprometidaModalOpen(false);
    creditoDecisionRef.current = "skip";
    const pending = pendingSaveStatusRef.current;
    if (pending) {
      if (!armAgendamentoSaveReentry(saveLockRef.current)) return;
      setSaving(true);
      pendingSaveStatusRef.current = pending;
      queueMicrotask(() => {
        const fn = continuarSaveAposCreditoRef.current;
        if (fn) fn();
      });
    }
  }, [setSaving]);

  const handleVagaComprometidaVincular = useCallback(() => {
    const vaga = vagaComprometida;
    if (!vaga) {
      toast.error("Vaga contratual não encontrada.");
      return;
    }
    vagaDecisionRef.current = "link";
    vagaEmUsoIdRef.current = vaga.id;
    vagaContratoIdRef.current = vaga.contrato_id;
    setContratoPreferidoId(vaga.contrato_id);
    vagaContratoNumeroRef.current = vaga.contrato_numero;
    vagaLockRef.current = true;
    creditoDecisionRef.current = "skip";
    setCreditoAsoEmUsoId(null);
    creditoAsoEmUsoIdRef.current = null;
    setVagaComprometidaModalOpen(false);

    if (vaga.colaborador && !form.colaborador.trim()) {
      setField("colaborador", vaga.colaborador);
    }

    const cargoAtivo = resolveCargoAtivoParaAgendamento(cargosAtivos, vaga);
    if (cargoAtivo) {
      setCargoId(cargoAtivo.cargoId);
      setCargoNomeSalvo(cargoAtivo.cargoNome);
    }

    const pending = pendingSaveStatusRef.current;
    if (pending) {
      if (!armAgendamentoSaveReentry(saveLockRef.current)) return;
      setSaving(true);
      queueMicrotask(() => {
        const fn = continuarSaveAposCreditoRef.current;
        if (fn) fn();
      });
      return;
    }

    if (!cargoAtivo) return;

    void (async () => {
      try {
        const examesObrigatorios = await listarExamesObrigatoriosPorCargo(
          cargoAtivo.cargoId
        );
        const nomes = examesObrigatorios.map((exame) => exame.nome);
        await replaceExamesFromCargo(nomes);
        examsManuallyModifiedRef.current = false;
      } catch (err) {
        console.error(
          "Erro ao carregar exames do cargo (vaga comprometida):",
          err
        );
      }
    })();
  }, [
    vagaComprometida,
    form.colaborador,
    setField,
    setSaving,
    cargosAtivos,
    replaceExamesFromCargo,
  ]);

  const [procuracaoAlerta, setProcuracaoAlerta] = useState(false);
  useEffect(() => {
    const id = (clienteId ?? "").trim();
    if (!id) {
      setProcuracaoAlerta(false);
      return;
    }
    const cliente = clientes.find((item) => item.id === id);
    if (!cliente) {
      setProcuracaoAlerta(false);
      return;
    }
    let cancelado = false;
    void obterProcuracaoEfetivaCliente(id, cliente.procuracao)
      .then((status) => {
        if (cancelado) return;
        setProcuracaoAlerta(
          status == null
            ? clienteProcuracaoRequerAtencao(cliente.procuracao)
            : procuracaoEfetivaRequerAtencao(status)
        );
      })
      .catch(() => {
        if (cancelado) return;
        setProcuracaoAlerta(clienteProcuracaoRequerAtencao(cliente.procuracao));
      });
    return () => {
      cancelado = true;
    };
  }, [clienteId, clientes]);

  const showClienteProcuracaoAlert = procuracaoAlerta;

  const applyCargoChange = useCallback(
    async (nextCargoId: string) => {
      const previousCargoId = cargoId;
      const cargoAnteriorNome =
        cargosAtivos.find((cargo) => cargo.id === previousCargoId)?.nome ??
        cargoNomeSalvo;
      const found = cargosAtivos.find((cargo) => cargo.id === nextCargoId);
      setCargoId(nextCargoId);
      if (found) setCargoNomeSalvo(found.nome);

      try {
        const examesObrigatorios =
          await listarExamesObrigatoriosPorCargo(nextCargoId);
        const nomes = examesObrigatorios.map((exame) => exame.nome);
        const examesAudit = filtrarNomesExamesParaAso(nomes, form.aso);

        if (nomes.length === 0) {
          await replaceExamesFromCargo([]);
          examsManuallyModifiedRef.current = false;
          return;
        }

        await replaceExamesFromCargo(nomes);
        examsManuallyModifiedRef.current = false;

        const cargoNovoNome = found?.nome ?? cargoNomeSalvo;
        if (
          previousCargoId &&
          previousCargoId !== nextCargoId &&
          cargoAnteriorNome &&
          editingId
        ) {
          await registrarCargoAlteradoExamesRecalculados(auditContext, {
            cargoAnterior: cargoAnteriorNome,
            cargoNovo: cargoNovoNome,
            exames: examesAudit,
            colaborador: form.colaborador,
            agendamentoId: editingId,
          });
        }
      } catch (err) {
        console.error(err);
        toast.error("Erro ao carregar exames do cargo.");
      }
    },
    [
      cargosAtivos,
      replaceExamesFromCargo,
      cargoId,
      cargoNomeSalvo,
      auditContext,
      form.colaborador,
      editingId,
      form.aso,
    ]
  );

  const handleCargoChange = useCallback(
    async (nextCargoId: string) => {
      if (nextCargoId === cargoId) return;

      if (!nextCargoId) {
        setCargoId("");
        setCargoNomeSalvo("");
        await replaceExamesFromCargo([]);
        examsManuallyModifiedRef.current = false;
        return;
      }

      if (!formularioClienteLiberado) {
        toast.error("Selecione e valide o cliente antes de escolher o cargo.");
        return;
      }

      if (examsManuallyModifiedRef.current) {
        setPendingCargoId(nextCargoId);
        setCargoChangeModalOpen(true);
        return;
      }

      setCargoChangeLoading(true);
      try {
        await applyCargoChange(nextCargoId);
      } finally {
        setCargoChangeLoading(false);
      }
    },
    [cargoId, applyCargoChange, replaceExamesFromCargo, formularioClienteLiberado]
  );

  const closeCargoChangeModal = useCallback(() => {
    setCargoChangeModalOpen(false);
    setPendingCargoId(null);
  }, []);

  const handleConfirmCargoChange = useCallback(async () => {
    if (!pendingCargoId) return;

    setCargoChangeLoading(true);
    try {
      await applyCargoChange(pendingCargoId);
      setCargoChangeModalOpen(false);
      setPendingCargoId(null);
    } finally {
      setCargoChangeLoading(false);
    }
  }, [applyCargoChange, pendingCargoId]);

  const handleEditar = useCallback(
    async (id: string) => {
      nascimentoIdentidadeRef.current = null;
      nascimentoPedidoRef.current += 1;
      setNascimentoFieldError(null);
      const bloqueio = await obterBloqueioAtualizado(id);

      const agendamento = getById(id);
      if (!agendamento) {
        toast.error("Agendamento não encontrado.");
        return;
      }
      loadForm(agendamentoToFormValues(agendamento));
      const examesForm = agendamentoToExams(agendamento);
      loadExams(examesForm);
      prevAsoRef.current = agendamento.aso ?? "";
      const clienteEdicaoId =
        (agendamento.cliente_id ?? "").trim() ||
        (escolherUnicoPorNome(clientes, agendamento.cliente_nome ?? "").item
          ?.id ?? "");
      editPrecoSnapshotRef.current = {
        id,
        clienteId: clienteEdicaoId,
        contratoId: (vagaContratoIdRef.current ?? "").trim(),
      };
      setClienteId(clienteEdicaoId);
      setCargoId(agendamento.cargo_id ?? "");
      setCargoNomeSalvo(agendamento.cargo_nome ?? "");
      examsManuallyModifiedRef.current = false;
      setEditingSomenteDocumentacao(bloqueio.bloqueado);
      setEditingStatus(agendamento.status);
      setEditingId(id);
      setShowForm(true);
      setFiltersExpanded(false);
      requestAnimationFrame(() => {
        document
          .getElementById("novo-agendamento")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
      if (isAsoRetornoAoTrabalho(agendamento.aso ?? "")) {
        void enforceRetornoTrabalhoExames();
      } else if (examesForm.some(complementarZeradoIndevidoPeloCredito)) {
        void refreshAllPricing();
      }
    },
    [
      getById,
      loadForm,
      loadExams,
      clientes,
      enforceRetornoTrabalhoExames,
      obterBloqueioAtualizado,
      refreshAllPricing,
    ]
  );

  const handleVisualizar = useCallback(
    async (id: string) => {
      const local = getById(id);
      if (local) {
        setViewAgendamento(local);
        return;
      }
      try {
        const remoto = await buscarAgendamentoComExamesPorId(id);
        if (!remoto) {
          toast.error("Agendamento não encontrado.");
          return;
        }
        setViewAgendamento(remoto);
      } catch (err) {
        console.error(err);
        toast.error("Não foi possível abrir o agendamento.");
      }
    },
    [getById]
  );

  useEffect(() => {
    const abrirId = searchParams.get("abrirAgendamento")?.trim();
    if (!abrirId) return;
    void handleVisualizar(abrirId);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.delete("abrirAgendamento");
      window.history.replaceState({}, "", url.pathname + url.search);
    }
  }, [searchParams, handleVisualizar]);

  const handleHistorico = useCallback((id: string) => {
    setHistoricoAgendamentoId(id);
    setHistoricoOpen(true);
  }, []);

  const handleCancelar = useCallback(
    async (id: string) => {
      const agendamento = getById(id);
      if (!agendamento) {
        toast.error("Agendamento não encontrado.");
        return;
      }
      if (agendamento.status === "cancelado") {
        toast.error("Este agendamento já está cancelado.");
        return;
      }

      const bloqueio = await obterBloqueioAtualizado(id);

      if (bloqueio.bloqueado) {
        if (!isAdmin) {
          toast.error(AGENDAMENTO_BLOQUEADO_FATURA_MSG);
          if (bloqueio.faturaNumero && bloqueio.faturaStatusLabel) {
            await registrarTentativaCancelamentoBloqueadaFatura(auditContext, {
              agendamentoId: id,
              cliente: agendamento.cliente_nome,
              colaborador: agendamento.colaborador,
              dataAgendamento: agendamento.data_agendamento,
              faturaNumero: bloqueio.faturaNumero,
              faturaStatusLabel: bloqueio.faturaStatusLabel,
            });
          }
          return;
        }

        setCancelModalVariant("excepcional");
        setCancelTargetId(id);
        setCancelModalOpen(true);
        return;
      }

      setCancelModalVariant("normal");
      setCancelTargetId(id);
      setCancelModalOpen(true);
    },
    [auditContext, getById, isAdmin, obterBloqueioAtualizado]
  );

  const closeHistoricoModal = useCallback(() => {
    setHistoricoOpen(false);
    setHistoricoAgendamentoId(null);
  }, []);

  const closeCancelModal = useCallback(() => {
    setCancelModalOpen(false);
    setCancelModalVariant("normal");
    setCancelTargetId(null);
  }, []);

  const closeAsoRetidoModal = useCallback(() => {
    setAsoRetidoModalOpen(false);
    setAsoRetidoTargetId(null);
  }, []);

  const closeLiberarAsoRetidoModal = useCallback(() => {
    setLiberarAsoRetidoModalOpen(false);
    setLiberarAsoRetidoTargetId(null);
  }, []);

  const handleAsoRetido = useCallback(
    (id: string) => {
      const agendamento = getById(id);
      if (!agendamento) {
        toast.error("Agendamento não encontrado.");
        return;
      }
      if (agendamento.status !== "agendado") {
        toast.error("ASO Retido disponível apenas para agendamentos confirmados.");
        return;
      }
      setAsoRetidoTargetId(id);
      setAsoRetidoModalOpen(true);
    },
    [getById]
  );

  const handleLiberarAsoRetido = useCallback(
    (id: string) => {
      const agendamento = getById(id);
      if (!agendamento) {
        toast.error("Agendamento não encontrado.");
        return;
      }
      if (agendamento.status !== "aso_retido") {
        toast.error("Este agendamento não está com status ASO Retido.");
        return;
      }
      setLiberarAsoRetidoTargetId(id);
      setLiberarAsoRetidoModalOpen(true);
    },
    [getById]
  );

  const handleConfirmarAsoRetido = useCallback(
    async (file: File, observacao: string) => {
      if (!asoRetidoTargetId) return;

      const agendamento = getById(asoRetidoTargetId);
      if (!agendamento) {
        toast.error("Agendamento não encontrado.");
        return;
      }

      setSaving(true);
      try {
        const { path, nome } = await uploadAsoRetidoAnexo(asoRetidoTargetId, file);
        await marcarAgendamentoAsoRetido(asoRetidoTargetId, {
          anexoPath: path,
          anexoNome: nome,
          observacao: observacao.trim() || null,
          usuario: historicoUsuario,
        });
        await registrarHistorico(
          asoRetidoTargetId,
          historicoUsuario,
          buildHistoricoAsoRetido(historicoUsuario, nome, observacao),
          {
            auditContext,
            registroNome: agendamento.colaborador,
          }
        );
        toast.success("Agendamento marcado como ASO Retido.");
        closeAsoRetidoModal();
        refresh();
      } catch (err) {
        console.error("Erro ao marcar ASO Retido:", err);
        if (err instanceof AsoRetidoAnexoValidationError) {
          toast.error(err.message);
          return;
        }
        const message =
          err && typeof err === "object" && "message" in err
            ? String((err as { message: unknown }).message)
            : "";
        toast.error(message || "Erro ao marcar ASO Retido.");
      } finally {
        setSaving(false);
      }
    },
    [
      asoRetidoTargetId,
      auditContext,
      closeAsoRetidoModal,
      getById,
      historicoUsuario,
      refresh,
    ]
  );

  const handleConfirmarLiberarAsoRetido = useCallback(async () => {
    if (!liberarAsoRetidoTargetId) return;

    const agendamento = getById(liberarAsoRetidoTargetId);
    if (!agendamento) {
      toast.error("Agendamento não encontrado.");
      return;
    }

    setSaving(true);
    try {
      await liberarAgendamentoAsoRetido(liberarAsoRetidoTargetId);
      await registrarHistorico(
        liberarAsoRetidoTargetId,
        historicoUsuario,
        buildHistoricoLiberarAsoRetido(historicoUsuario),
        {
          auditContext,
          registroNome: agendamento.colaborador,
        }
      );
      toast.success("ASO Retido liberado. Status voltou para Agendado.");
      closeLiberarAsoRetidoModal();
      refresh();
    } catch (err) {
      console.error("Erro ao liberar ASO Retido:", err);
      const message =
        err && typeof err === "object" && "message" in err
          ? String((err as { message: unknown }).message)
          : "";
      toast.error(message || "Erro ao liberar ASO Retido.");
    } finally {
      setSaving(false);
    }
  }, [
    auditContext,
    closeLiberarAsoRetidoModal,
    getById,
    historicoUsuario,
    liberarAsoRetidoTargetId,
    refresh,
  ]);

  const handleConfirmarCancelamento = useCallback(
    async (motivo: string) => {
      if (!cancelTargetId) return;
      if (!motivo.trim()) {
        toast.error("Informe o motivo do cancelamento.");
        return;
      }

      const agendamento = getById(cancelTargetId);
      if (!agendamento) {
        toast.error("Agendamento não encontrado.");
        return;
      }

      const isExcepcional = cancelModalVariant === "excepcional";
      const bloqueio = isExcepcional
        ? await obterBloqueioAtualizado(cancelTargetId)
        : null;

      if (!isExcepcional && (await bloquearEdicaoAgendamentoFaturado(cancelTargetId))) {
        return;
      }

      if (isExcepcional && !bloqueio?.bloqueado) {
        toast.error(
          "Cancelamento excepcional disponível apenas para agendamentos vinculados a fatura emitida."
        );
        return;
      }

      setSaving(true);
      try {
        await cancelarAgendamento(cancelTargetId, motivo, {
          cancelamentoExcepcionalAdmin: isExcepcional,
        });
        await cancelarPeriodicosPorAgendamento(cancelTargetId);
        await registrarHistorico(
          cancelTargetId,
          historicoUsuario,
          buildHistoricoCancelamento(historicoUsuario, motivo),
          {
            auditContext,
            registroNome: agendamento.colaborador,
          }
        );

        if (
          isExcepcional &&
          bloqueio?.faturaNumero &&
          bloqueio.faturaStatusLabel
        ) {
          await registrarCancelamentoExcepcionalFaturaEmitida(auditContext, {
            agendamentoId: cancelTargetId,
            cliente: agendamento.cliente_nome,
            colaborador: agendamento.colaborador,
            dataAgendamento: agendamento.data_agendamento,
            faturaNumero: bloqueio.faturaNumero,
            faturaStatusLabel: bloqueio.faturaStatusLabel,
            motivo,
          });

          const faturaIds = bloqueio.faturaId
            ? [bloqueio.faturaId]
            : await obterFaturasClienteIdsPorAgendamento(cancelTargetId);

          for (const faturaId of faturaIds) {
            await marcarFaturaClienteNecessitaReemissao(faturaId, {
              auditContext,
            }, {
              agendamentoId: cancelTargetId,
              cliente: agendamento.cliente_nome,
              colaborador: agendamento.colaborador,
              motivo,
            });
          }
        }

        toast.success("Agendamento cancelado com sucesso!");
        try {
          await invalidarContabilizacaoPorCancelamento(
            cancelTargetId,
            historicoUsuario
          );
        } catch (err) {
          console.error(
            "Erro ao invalidar contabilização do contrato após cancelamento:",
            err
          );
        }
        if (isExcepcional) {
          toast.warning(CANCELAMENTO_EXCEPCIONAL_POS_CANCEL_TOAST);
        }

        setCancelModalOpen(false);
        setCancelModalVariant("normal");
        setCancelTargetId(null);
        if (editingId === cancelTargetId) {
          closeForm();
        }
        if (viewAgendamento?.id === cancelTargetId) {
          setViewAgendamento({
            ...viewAgendamento,
            status: "cancelado",
            motivo_cancelamento: motivo,
          });
        }
        refresh();
      } catch (err) {
        console.error("Erro completo ao cancelar:", err);
        if (isAgendamentoBloqueadoFaturaError(err)) {
          toast.error(err.message);
          return;
        }
        const message =
          err && typeof err === "object" && "message" in err
            ? String((err as { message: unknown }).message)
            : "";
        toast.error(message || "Erro ao cancelar agendamento");
      } finally {
        setSaving(false);
      }
    },
    [
      auditContext,
      cancelModalVariant,
      cancelTargetId,
      closeForm,
      editingId,
      getById,
      historicoUsuario,
      obterBloqueioAtualizado,
      refresh,
      viewAgendamento,
      bloquearEdicaoAgendamentoFaturado,
    ]
  );

  const bloquearDuplicidade90Dias = useCallback(
    async (
      existente: AgendamentoDuplicidade90DiasInfo,
      novaDataIso: string
    ) => {
      setDuplicidade90DiasAvisoOpen(false);
      setDuplicidade90DiasAvisoInfo(null);
      setDuplicidade90DiasInfo({ ...existente, decisao: "bloquear" });
      setDuplicidade90DiasOpen(true);
      await registrarTentativaBloqueadaDuplicidadeAgendamento(auditContext, {
        existente,
        novaDataAgendamento: novaDataIso,
        colaborador: form.colaborador,
        colaboradorCpf: form.colaborador_cpf,
        clienteNome: form.cliente_nome,
        tipoAsoNovo: form.aso,
      });
    },
    [
      auditContext,
      form.aso,
      form.colaborador,
      form.colaborador_cpf,
      form.cliente_nome,
    ]
  );

  const avisarDuplicidade90Dias = useCallback(
    (
      existente: AgendamentoDuplicidade90DiasInfo,
      status: AgendamentoStatus
    ) => {
      pendingSaveStatusRef.current = status;
      setDuplicidade90DiasOpen(false);
      setDuplicidade90DiasInfo(null);
      setDuplicidade90DiasAvisoInfo({ ...existente, decisao: "avisar" });
      setDuplicidade90DiasAvisoOpen(true);
    },
    []
  );

  const executeSave = useCallback(
    async (status: AgendamentoStatus) => {
      if (!tryEnterAgendamentoSave(saveLockRef.current)) {
        return;
      }
      setSaving(true);
      try {
      const bloquearCamposAso = isAgendamentoAsoRetido(editingStatus);

      if (!editingId && !editingSomenteDocumentacao) {
        const dataInformada = isValidDateBR(form.data_agendamento)
          ? parseDateBRToIso(form.data_agendamento)
          : null;
        try {
          await assertMensalidadePermiteNovoAgendamento({
            clienteId: clienteId || null,
            clienteNome: form.cliente_nome,
            clienteCnpj:
              clientes.find((item) => item.id === clienteId)?.cnpj ?? null,
            dataAgendamento: dataInformada || todayIsoSaoPaulo(),
            vagaContratoId: vagaContratoIdRef.current,
            periodicoContratoId:
              periodicoDecisionRef.current === "link"
                ? periodicoContratoIdRef.current
                : null,
            creditoContratoId: creditoAsoEmUsoIdRef.current
              ? creditoContratoIdRef.current
              : null,
            contratoVigenteId:
              vagaContratoIdRef.current ||
              periodicoContratoIdRef.current ||
              creditoContratoIdRef.current,
          });
        } catch (err) {
          if (isMensalidadeAgendamentoBloqueioError(err)) {
            setMensalidadeModalParcelas(err.parcelas);
            setMensalidadeModalAberto(true);
            return;
          }
          if (isMensalidadeAgendamentoConsultaError(err)) {
            toast.error(err.message);
            return;
          }
          throw err;
        }
      }

      if (editingId && editingSomenteDocumentacao) {
        if (!isDocumentacaoCompleta(form, { bloquearCamposAso })) {
          toast.error(
            getDocumentacaoValidationMessage(form) ?? VALIDATION_TOAST_MESSAGE
          );
          return;
        }

        try {
          const anterior = getById(editingId);
          if (!anterior) {
            toast.error("Agendamento não encontrado.");
            return;
          }
          const docPayload = buildDocumentacaoPayloadFromForm(form, {
            bloquearCamposAso,
            asoFieldsFrom: bloquearCamposAso ? anterior : undefined,
          });
          const alteracoes = buildHistoricoAlteracoesDocumentacao(
            anterior,
            docPayload,
            historicoUsuario,
            { bloquearCamposAso }
          );
          await atualizarDocumentacaoAgendamento(editingId, docPayload);
          if (alteracoes.length > 0) {
            await registrarHistorico(
              editingId,
              historicoUsuario,
              alteracoes,
              {
                auditContext,
                registroNome: anterior.colaborador,
              }
            );
          }
          toast.success("Documentação atualizada com sucesso!");
          setShowForm(false);
          resetForm();
          setFiltersExpanded(false);
          refresh();
        } catch (err) {
          console.error("Erro ao salvar documentação:", err);
          if (isEsocialReciboDuplicadoError(err)) {
            toast.error(
              `${err.message} ${ESOCIAL_RECIBO_DUPLICADO_COMPLEMENTO}`
            );
            return;
          }
          const message =
            err && typeof err === "object" && "message" in err
              ? String((err as { message: unknown }).message)
              : "";
          toast.error(message || "Erro ao salvar documentação");
        }
        return;
      }

      if (editingId && (await bloquearEdicaoAgendamentoFaturado(editingId))) {
        return;
      }

      if (!editingId && !editingSomenteDocumentacao) {
        const clienteNome = form.cliente_nome.trim();
        if (!clienteNome) {
          toast.error(VALIDATION_TOAST_MESSAGE);
          return;
        }
        try {
          await assertClienteDisponivelParaAgendamento(clienteNome, {
            clienteId: clienteId || null,
            clienteCnpj:
              clientes.find((item) => item.id === clienteId)?.cnpj ?? null,
          });
        } catch (err) {
          if (isClienteIndisponivelAgendamentoError(err)) {
            toast.error(err.message);
            clearFormPorInadimplencia();
            return;
          }
          throw err;
        }
        try {
          await assertClienteSemInadimplencia(clienteNome, {
            clienteId: clienteId || null,
          });
        } catch (err) {
          if (isClienteInadimplenteError(err)) {
            exibirBloqueioInadimplencia(
              err.pendencias,
              resolverInfoClienteInadimplencia(clienteNome)
            );
            return;
          }
          toast.error(CLIENTE_INADIMPLENCIA_VALIDATION_MSG);
          return;
        }
      }

      if (hasExamWarnings) {
        toast.error(
          "Corrija os exames: há combinações que a clínica não realiza."
        );
        return;
      }

      if (!form.data_agendamento.trim()) {
        toast.error(VALIDATION_TOAST_MESSAGE);
        return;
      }
      if (!isValidDateBR(form.data_agendamento)) {
        setDataFieldError(INVALID_DATE_TOAST);
        toast.error(INVALID_DATE_TOAST);
        return;
      }

      const dataIso = parseDateBRToIso(form.data_agendamento);
      const dataOriginalIso = editingId
        ? getById(editingId)?.data_agendamento ?? null
        : null;
      if (
        dataIso &&
        !isDataAgendamentoPermitida({
          dataIso,
          dataOriginalIso,
        })
      ) {
        setDataFieldError(DATA_AGENDAMENTO_PASSADA_MSG);
        toast.error(DATA_AGENDAMENTO_PASSADA_MSG);
        return;
      }
      setDataFieldError(null);

      if (!form.horario.trim()) {
        toast.error(VALIDATION_TOAST_MESSAGE);
        return;
      }
      if (!isValidHorario24(form.horario)) {
        toast.error(INVALID_TIME_TOAST);
        return;
      }

      const regraClinicaErro = validateClinicaAtendimento({
        clinica: selectedClinica,
        dataAgendamento: form.data_agendamento,
        horario: form.horario,
        exams,
      });
      if (regraClinicaErro) {
        toast.error(regraClinicaErro);
        return;
      }

      const erroNascimento = mensagemDataNascimento(form.data_nascimento, {
        obrigatoria: !editingId,
      });
      if (erroNascimento) {
        setNascimentoFieldError(erroNascimento);
        toast.error(erroNascimento);
        return;
      }
      setNascimentoFieldError(null);

      if (
        !isAgendamentoCompleto(form, exams, cargoId, {
          bloquearCamposAso,
          exigirDataNascimento: !editingId,
        })
      ) {
        toast.error(
          getAgendamentoValidationMessage(form, exams, cargoId, {
            exigirDataNascimento: !editingId,
          }) ?? VALIDATION_TOAST_MESSAGE
        );
        return;
      }

      const examesValidos = exams.filter((e) => e.tipo_exame.trim() && !e.aviso);
      const dupExames = verificarDuplicidadeExamesNoFormulario(examesValidos);
      if (dupExames.duplicado) {
        toast.error(dupExames.mensagem ?? EXAME_DUPLICADO_TOAST);
        return;
      }

      if (dataIso) {
        const contrato = await verificarContratoVigenteDoAgendamento({
          clienteId: clienteId || null,
          clienteNome: form.cliente_nome,
          clienteCnpj:
            clientes.find((item) => item.id === clienteId)?.cnpj ?? null,
          dataAgendamento: dataIso,
          contratoId: vagaContratoIdRef.current,
        });
        if (!contrato.vigente) {
          toast.error(contrato.motivo ?? CONTRATO_VIGENTE_ERROR_MESSAGE);
          return;
        }
      }

      if (dataIso) {
        const existente = await verificarDuplicidadeAgendamento90Dias({
          clienteNome: form.cliente_nome,
          colaboradorCpf: form.colaborador_cpf,
          dataAgendamentoIso: dataIso,
          tipoAso: form.aso,
          ignorarAgendamentoId: editingId,
        });

        if (existente?.decisao === "bloquear") {
          await bloquearDuplicidade90Dias(existente, dataIso);
          return;
        }

        if (existente?.decisao === "avisar") {
          const chave = chaveConfirmacaoDuplicidadeAviso({
            existenteId: existente.id,
            cpf: form.colaborador_cpf,
            empresa: form.cliente_nome,
            tipoAsoNovo: form.aso,
            dataNovaIso: dataIso,
          });
          if (duplicidadeAvisoConfirmadaRef.current !== chave) {
            avisarDuplicidade90Dias(existente, status);
            return;
          }
          await registrarConfirmacaoDuplicidadeAsoDiferente(auditContext, {
            existente,
            novaDataAgendamento: dataIso,
            colaborador: form.colaborador,
            colaboradorCpf: form.colaborador_cpf,
            clienteNome: form.cliente_nome,
            tipoAsoNovo: form.aso,
          });
          duplicidadeAvisoConfirmadaRef.current = null;
        }
      }

      if (!editingId) {
        const gateAntes = resolverPeriodicoSaveGate({
          isNovoAgendamento: true,
          periodicoDecision: periodicoDecisionRef.current,
          modalJaAberto: periodicoVinculoOpen,
        });

        if (gateAntes.acao === "aguardar_modal") {
          pendingSaveStatusRef.current = status;
          return;
        }

        if (gateAntes.acao === "consultar") {
          try {
            const opened = await avaliarBeneficiosAposCpf({
              force: true,
              fromSave: true,
            });
            if (opened) {
              pendingSaveStatusRef.current = status;
              return;
            }
            periodicoDecisionRef.current =
              decisaoPeriodicoAposConsultaSemPendencia(
                periodicoDecisionRef.current
              );
          } catch (benefErr) {
            console.error(
              "Erro ao verificar benefícios contratuais:",
              benefErr
            );
            periodicoDecisionRef.current =
              decisaoPeriodicoAposConsultaSemPendencia(
                periodicoDecisionRef.current
              );
          }
        }
      }

      if (
        !editingId &&
        periodicoDecisionRef.current === "skip" &&
        creditoDecisionRef.current === "none" &&
        vagaDecisionRef.current === "none" &&
        creditosAsoDisponiveis.length > 0
      ) {
        pendingSaveStatusRef.current = status;
        setCreditoAsoModalVariant("apos_recusa_periodico");
        setCreditoAsoSelectedId(
          creditosAsoDisponiveis.length === 1
            ? creditosAsoDisponiveis[0].id
            : null
        );
        setCreditoAsoModalOpen(true);
        return;
      }

      // Vínculo específico do periódico ou da vaga prevalece — não consome ASO genérico.
      const usandoPeriodico = periodicoDecisionRef.current === "link";
      const usandoVaga = vagaDecisionRef.current === "link";
      const creditoEmUsoEfetivo =
        usandoPeriodico || usandoVaga ? null : creditoAsoEmUsoIdRef.current;

      if (!editingId && creditoEmUsoEfetivo) {
        try {
          const cliente = clientes.find((c) => c.id === clienteId);
          const frescos = await listarCreditosDisponiveisDoCliente({
            clienteId: clienteId || undefined,
            clienteCnpj: cliente?.cnpj ?? null,
          });
          const aindaDisponivel = frescos.some(
            (c) => c.id === creditoEmUsoEfetivo
          );
          if (!aindaDisponivel) {
            toast.error(
              "O ASO contratual selecionado não está mais disponível. Refaça a escolha."
            );
            setCreditoAsoEmUsoId(null);
            creditoAsoEmUsoIdRef.current = null;
            setCreditoAsoNumeroContrato(null);
            creditoDecisionRef.current = "none";
            setCreditosAsoDisponiveis(frescos);
            return;
          }
          setCreditosAsoDisponiveis(frescos);
        } catch (credErr) {
          console.error(credErr);
          toast.error(
            "Não foi possível revalidar o ASO contratual. Tente novamente."
          );
          return;
        }
      }

      const periodicoLinkIds = usandoPeriodico
        ? periodicoLinkIdsRef.current
        : [];
      let periodicoIdsParaVincular = periodicoLinkIds;

      if (!editingId && periodicoLinkIds.length > 0) {
        try {
          const grupos = await listarPeriodicosPendentesAgrupadosColaborador({
            clienteNome: form.cliente_nome,
            colaborador: form.colaborador,
            colaboradorCpf: form.colaborador_cpf,
            tipoAso: form.aso || null,
            clienteId: clienteId || null,
          });
          const grupo = encontrarGrupoPeriodicoPorIds(grupos, periodicoLinkIds);
          if (!grupo) {
            toast.error(
              "O periódico futuro selecionado não está mais disponível. Refaça a escolha."
            );
            periodicoDecisionRef.current = "none";
            periodicoLinkIdsRef.current = [];
            periodicoContratoIdRef.current = null;
            setPeriodicoContratoId(null);
            return;
          }
          periodicoIdsParaVincular = grupo.ids;
        } catch (perErr) {
          console.error(perErr);
          toast.error(
            "Não foi possível revalidar o Periódico Futuro. Tente novamente."
          );
          return;
        }
      }

      const restaurarNascimento: { current: (() => Promise<void>) | null } = {
        current: null,
      };
      let agendamentoGravado = false;
      try {
        const cargoFields = buildCargoAgendamentoFields(
          cargoId,
          cargosAtivos,
          cargoNomeSalvo
        );
        const payloadStatus =
          editingId && isAgendamentoAsoRetido(editingStatus)
            ? "aso_retido"
            : status;
        let payload = buildPayload(payloadStatus, cargoFields);

        const clienteIdResolvido = (() => {
          const id = clienteId.trim();
          if (id) return id;
          const chosen = escolherUnicoPorNome(clientes, payload.cliente_nome);
          return chosen.status === "unique" && chosen.item
            ? chosen.item.id
            : null;
        })();
        payload = {
          ...payload,
          cliente_id: clienteIdResolvido,
        };

        if (editingId) {
          const atual = getById(editingId);
          // Preserva campos legados; a seleção de previsão fica em contrato_agendamentos.
          // A condição gravada não acompanha mudança posterior no cadastro da clínica.
          const condicaoGravada = atual?.condicao_pagamento_clinica;
          payload = {
            ...payload,
            contrato_id: atual?.contrato_id ?? null,
            consome_saldo_contrato: atual?.consome_saldo_contrato ?? null,
            vinculado_contrato_em: atual?.vinculado_contrato_em ?? null,
            vinculado_contrato_por: atual?.vinculado_contrato_por ?? null,
            condicao_pagamento_clinica:
              condicaoGravada === "a_vista" ||
              condicaoGravada === "fechamento_mensal"
                ? condicaoGravada
                : null,
          };
        } else {
          payload = {
            ...payload,
            contrato_id: null,
            consome_saldo_contrato: false,
            vinculado_contrato_em: null,
            vinculado_contrato_por: null,
            condicao_pagamento_clinica: condicaoPagamentoClinicaEfetiva(
              selectedClinica?.condicao_pagamento
            ),
          };
        }

        const examesPayloadRaw = getExamesPayload();
        let examesPayload = examesPayloadRaw;

        const aplicarValoresCredito =
          Boolean(!editingId && creditoEmUsoEfetivo) ||
          examesIndicamUsoDeCreditoContrato(examesPayloadRaw) ||
          examesIndicamUsoDeCreditoContrato(exams);
        if (aplicarValoresCredito) {
          examesPayload = applyValoresCreditoContratoNosExamesPayload(
            examesPayload
          );
        }

        if (!editingId && (payload.aso ?? "").trim() === "Admissional" && dataIso) {
          const valorAdmissional = await resolverValorAdmissionalDoAtendimento({
            clienteId: payload.cliente_id,
            clienteNome: payload.cliente_nome,
            clienteCnpj:
              clientes.find((item) => item.id === clienteId)?.cnpj ?? null,
            dataAgendamento: dataIso,
            contratoId: vagaContratoIdRef.current,
          });
          examesPayload = aplicarValorAdmissionalNoPayload(
            examesPayload,
            payload.aso ?? "",
            valorAdmissional
          );
          if (!aplicarValoresCredito) {
            setValorAdmissionalAuto(valorAdmissional);
            reaplicarValorClinicoAutomatico(valorAdmissional);
          }
        }

        const sincronizarNascimentoDoCadastro = async () => {
          const iso = payload.data_nascimento ?? null;
          if (!iso) return true;
          if (!clienteIdResolvido) {
            setNascimentoFieldError(MSG_NASCIMENTO_SEM_EMPRESA);
            toast.error(MSG_NASCIMENTO_SEM_EMPRESA);
            return false;
          }
          const gravacao = await gravarNascimentoCadastroRemoto({
            clienteId: clienteIdResolvido,
            cpf: payload.colaborador_cpf,
            agendamentoId: editingId,
            dataNascimento: iso,
          });
          if (!gravacao.ok) {
            setNascimentoFieldError(gravacao.error);
            toast.error(gravacao.error);
            return false;
          }
          const anteriorIso = gravacao.anterior;
          restaurarNascimento.current = async () => {
            const volta = await gravarNascimentoCadastroRemoto({
              clienteId: clienteIdResolvido,
              cpf: payload.colaborador_cpf,
              agendamentoId: editingId,
              dataNascimento: anteriorIso,
            });
            if (!volta.ok) {
              console.error(
                "Falha ao reverter a data de nascimento:",
                volta.error
              );
            }
          };
          return true;
        };

        if (editingId) {
          const anterior = getById(editingId);
          if (!anterior) {
            toast.error("Agendamento não encontrado.");
            return;
          }
          const anteriorParaHistorico: typeof anterior = {
            ...anterior,
            agendamento_exames: (anterior.agendamento_exames ?? []).map(
              (exame) => ({ ...exame })
            ),
          };
          if (bloquearCamposAso) {
            payload.aso_enviado_clinica = anterior.aso_enviado_clinica;
            payload.data_aso_enviado_clinica = anterior.data_aso_enviado_clinica;
            payload.aso_assinado = anterior.aso_assinado;
            payload.data_aso_assinado = anterior.data_aso_assinado;
            payload.aso_enviado_cliente = anterior.aso_enviado_cliente;
            payload.data_aso_enviado_cliente = anterior.data_aso_enviado_cliente;
          }
          const alteracoes = buildHistoricoAlteracoes(
            anteriorParaHistorico,
            payload,
            examesPayload,
            historicoUsuario
          );
          if (!(await sincronizarNascimentoDoCadastro())) return;
          await atualizarAgendamentoComExames(editingId, payload, examesPayload);
          agendamentoGravado = true;
          await auditarClinicoZeroDemissionalSeNecessario(auditContext, {
            aso: payload.aso,
            exams,
            anterior: anteriorParaHistorico,
            agendamentoId: editingId,
            colaborador: payload.colaborador,
          });
          if (alteracoes.length > 0) {
            await registrarHistorico(
              editingId,
              historicoUsuario,
              alteracoes,
              {
                auditContext,
                registroNome: payload.colaborador,
              }
            );
          }

          const cargoAlterou =
            (anterior.cargo_id ?? "") !== (cargoFields.cargo_id ?? "");
          if (cargoFields.cargo_id && dataIso && cargoAlterou) {
            try {
              const criados = await criarPeriodicosDeAgendamento(editingId, {
                cliente_nome: payload.cliente_nome,
                colaborador: payload.colaborador,
                colaborador_cpf: payload.colaborador_cpf,
                cargo_id: cargoFields.cargo_id,
                cargo_nome: cargoFields.cargo_nome ?? null,
                data_agendamento: dataIso,
                exames: examesPayload,
                tipoAso: payload.aso,
              });
              if (criados > 0) {
                toast.message(
                  `${criados} periódico(s) futuro(s) recalculado(s) conforme o novo cargo.`
                );
              }
            } catch (periodicoErr) {
              console.error("Erro ao recalcular periódicos futuros:", periodicoErr);
            }
          }

          toast.success("Agendamento atualizado com sucesso!");
        } else {
          if (!(await sincronizarNascimentoDoCadastro())) return;
          const novoId = await salvarAgendamentoComExames(
            payload,
            examesPayload,
            {
              contratoIdPreferido: vagaContratoIdRef.current,
              vagaContratoId: vagaContratoIdRef.current,
              periodicoContratoId:
                periodicoDecisionRef.current === "link"
                  ? periodicoContratoIdRef.current
                  : null,
              creditoContratoId: creditoAsoEmUsoIdRef.current
                ? creditoContratoIdRef.current
                : null,
            }
          );
          agendamentoGravado = true;
          await auditarClinicoZeroDemissionalSeNecessario(auditContext, {
            aso: payload.aso,
            exams,
            anterior: null,
            agendamentoId: novoId,
            colaborador: payload.colaborador,
          });

          if (creditoEmUsoEfetivo) {
            const credito = creditosAsoDisponiveis.find(
              (c) => c.id === creditoEmUsoEfetivo
            );
            if (credito) {
              try {
                await vincularCreditoUtilizadoAoContrato({
                  creditoId: credito.id,
                  agendamentoId: novoId,
                  contratoId: credito.contrato_id,
                  colaborador: payload.colaborador,
                  colaboradorCpf: payload.colaborador_cpf ?? null,
                  usuarioNome: historicoUsuario,
                  numeroContrato: credito.contrato_numero,
                });
              } catch (creditoErr) {
                console.error(creditoErr);
                toast.error(
                  creditoErr instanceof Error
                    ? creditoErr.message
                    : "Agendamento salvo, mas o crédito contratual não pôde ser vinculado."
                );
              }
            }
          }

          const vagaIdParaVinculo = (vagaEmUsoIdRef.current ?? "").trim();
          if (
            deveVincularAgendamentoAVagaDoPrefill({
              vagaId: vagaIdParaVinculo,
              vagaDecision: vagaDecisionRef.current,
              vagaLock: vagaLockRef.current,
            })
          ) {
            try {
              await vincularAgendamentoAVaga({
                vagaId: vagaIdParaVinculo,
                agendamentoId: novoId,
                contratoId: vagaContratoIdRef.current ?? "",
                colaborador: payload.colaborador,
                colaboradorCpf: payload.colaborador_cpf ?? null,
                cargoId: cargoFields.cargo_id,
                cargoNome: cargoFields.cargo_nome ?? null,
                usuarioNome: historicoUsuario,
                numeroContrato: vagaContratoNumeroRef.current,
              });
              toast.message("Vaga contratual marcada como Agendada.");
            } catch (vagaErr) {
              console.error(vagaErr);
              toast.error(
                vagaErr instanceof Error
                  ? vagaErr.message
                  : "Agendamento salvo, mas a vaga contratual não pôde ser vinculada."
              );
            }
          }

          await registrarHistorico(
            novoId,
            historicoUsuario,
            buildHistoricoCriacao(historicoUsuario),
            {
              auditContext,
              registroNome: payload.colaborador,
            }
          );

          if (periodicoIdsParaVincular.length > 0) {
            try {
              await vincularPeriodicoAoAgendamento({
                periodicoIds: periodicoIdsParaVincular,
                agendamentoId: novoId,
                usuarioNome: historicoUsuario,
                dataAgendamentoIso: dataIso,
                usuarioEmail: auditContext.usuarioEmail,
                usuarioId: auditContext.usuarioId,
              });
              toast.message(
                "Periódico Futuro vinculado a este agendamento."
              );
            } catch (vinculoErr) {
              console.error(
                "Erro ao vincular periódico futuro:",
                vinculoErr
              );
              toast.error(
                "Agendamento salvo, mas não foi possível vincular o Periódico Futuro."
              );
            }
          }

          if (cargoFields.cargo_id && dataIso) {
            try {
              const criados = await criarPeriodicosDeAgendamento(novoId, {
                cliente_nome: payload.cliente_nome,
                colaborador: payload.colaborador,
                colaborador_cpf: payload.colaborador_cpf,
                cargo_id: cargoFields.cargo_id,
                cargo_nome: cargoFields.cargo_nome ?? null,
                data_agendamento: dataIso,
                exames: examesPayload,
                tipoAso: payload.aso,
                cumprindoPeriodicoExistente:
                  periodicoIdsParaVincular.length > 0,
              });
              if (criados > 0) {
                toast.message(
                  `${criados} periódico(s) futuro(s) registrado(s) para acompanhamento.`
                );
              }
            } catch (periodicoErr) {
              console.error("Erro ao criar periódicos futuros:", periodicoErr);
            }
          }

          toast.success(
            status === "rascunho"
              ? "Rascunho salvo com sucesso!"
              : "Agendamento salvo com sucesso!"
          );
        }

        setDuplicidade90DiasOpen(false);
        setDuplicidade90DiasInfo(null);
        setDuplicidade90DiasAvisoOpen(false);
        setDuplicidade90DiasAvisoInfo(null);
        duplicidadeAvisoConfirmadaRef.current = null;
        setPeriodicoVinculoOpen(false);
        setPeriodicoVinculoList([]);
        periodicoDecisionRef.current = "none";
        periodicoLinkIdsRef.current = [];
        pendingSaveStatusRef.current = null;
        periodicoAlertKeyRef.current = null;
        if (
          agendamentoGravado &&
          payload.data_nascimento &&
          clienteIdResolvido
        ) {
          anunciarNascimentoAtualizado({
            clienteId: clienteIdResolvido,
            cpf: payload.colaborador_cpf,
            dataNascimento: payload.data_nascimento,
          });
        }
        setShowForm(false);
        resetForm();
        setFiltersExpanded(false);
        refresh();
      } catch (err) {
        if (restaurarNascimento.current && !agendamentoGravado) {
          try {
            await restaurarNascimento.current();
          } catch (reversao) {
            console.error("Falha ao reverter a data de nascimento:", reversao);
          }
        }
        console.error("Erro completo ao salvar:", err);
        if (isAgendamentoBloqueadoFaturaError(err)) {
          toast.error(err.message);
          return;
        }
        if (isClienteInadimplenteError(err)) {
          exibirBloqueioInadimplencia(
            err.pendencias,
            resolverInfoClienteInadimplencia(form.cliente_nome)
          );
          return;
        }
        if (isMensalidadeAgendamentoBloqueioError(err)) {
          setMensalidadeModalParcelas(err.parcelas);
          setMensalidadeModalAberto(true);
          return;
        }
        if (isMensalidadeAgendamentoConsultaError(err)) {
          toast.error(err.message);
          return;
        }
        if (isAgendamentoDuplicidade90DiasError(err) && dataIso) {
          await bloquearDuplicidade90Dias(err.info, dataIso);
          return;
        }
        if (isEsocialReciboDuplicadoError(err)) {
          toast.error(
            `${err.message} ${ESOCIAL_RECIBO_DUPLICADO_COMPLEMENTO}`
          );
          return;
        }
        if (isClienteIndisponivelAgendamentoError(err)) {
          toast.error(err.message);
          return;
        }
        const message =
          err && typeof err === "object" && "message" in err
            ? String((err as { message: unknown }).message)
            : "";
        if (message === AGENDAMENTO_DUPLICIDADE_90_DIAS_MSG && dataIso) {
          const existente = await verificarDuplicidadeAgendamento90Dias({
            clienteNome: form.cliente_nome,
            colaboradorCpf: form.colaborador_cpf,
            dataAgendamentoIso: dataIso,
            tipoAso: form.aso,
            ignorarAgendamentoId: editingId,
          });
          if (existente?.decisao === "bloquear") {
            await bloquearDuplicidade90Dias(existente, dataIso);
            return;
          }
          if (existente?.decisao === "avisar") {
            avisarDuplicidade90Dias(existente, status);
            return;
          }
        }
        toast.error(mensagemErroSalvarAgendamento(err) || "Erro ao salvar agendamento");
      }
      } finally {
        exitAgendamentoSave(saveLockRef.current);
        setSaving(false);
      }
    },
    [
      hasExamWarnings,
      bloquearEdicaoAgendamentoFaturado,
      editingSomenteDocumentacao,
      editingStatus,
      form,
      exams,
      selectedClinica,
      setSaving,
      buildPayload,
      getExamesPayload,
      reaplicarValorClinicoAutomatico,
      cargoId,
      cargoNomeSalvo,
      cargosAtivos,
      clienteId,
      editingId,
      getById,
      resetForm,
      refresh,
      historicoUsuario,
      auditContext,
      bloquearDuplicidade90Dias,
      avisarDuplicidade90Dias,
      auditContext,
      exibirBloqueioInadimplencia,
      resolverInfoClienteInadimplencia,
      historicoUsuario,
      clientes,
      verificarPeriodicoFuturoPendente,
      avaliarBeneficiosAposCpf,
      creditosAsoDisponiveis,
      periodicoVinculoOpen,
    ]
  );

  const handleSave = useCallback(
    async (status: AgendamentoStatus) => {
      if (
        saveLockRef.current.inFlight &&
        !saveLockRef.current.allowReentry
      ) {
        return;
      }
      await executeSave(status);
    },
    [executeSave]
  );

  continuarSaveAposCreditoRef.current = () => {
    const pending = pendingSaveStatusRef.current;
    if (pending) {
      void executeSave(pending);
    }
  };

  const auditarDecisaoPeriodico = useCallback(
    async (
      decisao: "cancelou" | "continuou_sem_vinculo" | "antecipou_e_vinculou",
      grupoKey?: string | null
    ) => {
      const periodico =
        periodicoVinculoList.find((p) => p.grupoKey === grupoKey) ??
        periodicoVinculoList[0] ??
        null;
      const dataPrevista =
        periodico?.data_prevista_original?.slice(0, 10) ||
        periodico?.proxima_data?.slice(0, 10) ||
        "";
      const decisaoLabel =
        decisao === "cancelou"
          ? "cancelou o aviso de periódico futuro"
          : decisao === "continuou_sem_vinculo"
            ? "optou por continuar sem vincular ao periódico futuro"
            : "optou por antecipar/vincular ao periódico futuro";
      try {
        await registrarAuditoria({
          usuarioId: auditContext.usuarioId,
          usuarioNome: historicoUsuario,
          usuarioEmail: auditContext.usuarioEmail,
          modulo: AUDITORIA_MODULOS.periodicos_futuros,
          acao:
            decisao === "cancelou"
              ? AUDITORIA_ACOES.cancelamento
              : decisao === "continuou_sem_vinculo"
                ? AUDITORIA_ACOES.sem_vinculo_contrato_implantacao
                : AUDITORIA_ACOES.reagendamento,
          registroId: periodico?.id ?? null,
          registroNome: form.colaborador || periodico?.colaborador || "",
          descricao: `${historicoUsuario} ${decisaoLabel} para ${form.colaborador || periodico?.colaborador || "colaborador"} (CPF ${normalizeCpfDigits(form.colaborador_cpf) || "—"})${dataPrevista ? `, previsto para ${dataPrevista}` : ""}.`,
          dadosDepois: {
            decisao,
            colaborador: form.colaborador,
            colaborador_cpf: normalizeCpfDigits(form.colaborador_cpf),
            periodico_futuro_id: periodico?.id ?? null,
            periodico_futuro_ids: periodico?.ids ?? [],
            ciclo: periodico?.examesLabel ?? null,
            data_prevista: dataPrevista || null,
            aso: form.aso || null,
          },
        });
      } catch (err) {
        console.error("Erro ao auditar decisão de periódico futuro:", err);
      }
    },
    [
      auditContext.usuarioEmail,
      auditContext.usuarioId,
      form.aso,
      form.colaborador,
      form.colaborador_cpf,
      historicoUsuario,
      periodicoVinculoList,
    ]
  );

  const handleCancelarPeriodicoVinculo = useCallback(() => {
    void auditarDecisaoPeriodico("cancelou");
    const fromSave = pendingSaveStatusRef.current !== null;
    const resultado = continuarSaveAposDecisaoModalPeriodico("cancelou");
    setPeriodicoVinculoOpen(false);
    setPeriodicoVinculoList([]);
    periodicoDecisionRef.current = resultado.periodicoDecision;
    periodicoLinkIdsRef.current = [];
    periodicoContratoIdRef.current = null;
    setPeriodicoContratoId(null);
    pendingSaveStatusRef.current = null;
    periodicoAlertKeyRef.current = null;
    if (!fromSave) {
      setField("colaborador_cpf", "");
      setField("colaborador", "");
    }
  }, [auditarDecisaoPeriodico, setField]);

  const handleContinuarComPeriodicoPendente = useCallback(() => {
    void auditarDecisaoPeriodico("continuou_sem_vinculo");
    const resultado = continuarSaveAposDecisaoModalPeriodico(
      "continuou_sem_vinculo"
    );
    periodicoDecisionRef.current = resultado.periodicoDecision;
    periodicoLinkIdsRef.current = [];
    setPeriodicoVinculoOpen(false);

    // Após recusar antecipação, exige confirmação explícita do ASO genérico.
    if (
      creditosAsoDisponiveis.length > 0 &&
      creditoDecisionRef.current === "none"
    ) {
      setCreditoAsoModalVariant("apos_recusa_periodico");
      setCreditoAsoSelectedId(
        creditosAsoDisponiveis.length === 1
          ? creditosAsoDisponiveis[0].id
          : null
      );
      setCreditoAsoModalOpen(true);
      return;
    }

    const pending = pendingSaveStatusRef.current;
    if (resultado.continuarSavePendente && pending) {
      void executeSave(pending);
    }
  }, [auditarDecisaoPeriodico, creditosAsoDisponiveis, executeSave]);

  const handleUtilizarPeriodicoPendente = useCallback(
    (grupoKey: string) => {
      const grupo = periodicoVinculoList.find((g) => g.grupoKey === grupoKey);
      if (!grupo || grupo.ids.length === 0) {
        handleCancelarPeriodicoVinculo();
        return;
      }
      void auditarDecisaoPeriodico("antecipou_e_vinculou", grupo.grupoKey);
      const resultado = continuarSaveAposDecisaoModalPeriodico(
        "antecipou_e_vinculou"
      );
      periodicoDecisionRef.current = resultado.periodicoDecision;
      periodicoLinkIdsRef.current = grupo.ids;
      periodicoContratoIdRef.current = grupo.contrato_id ?? null;
      setPeriodicoContratoId(grupo.contrato_id ?? null);
      // Não consumir ASO genérico junto com o vínculo específico.
      creditoDecisionRef.current = "skip";
      setCreditoAsoEmUsoId(null);
      creditoAsoEmUsoIdRef.current = null;
      creditoContratoIdRef.current = null;
      setCreditoAsoNumeroContrato(null);
      setCreditoAsoModalOpen(false);
      setPeriodicoVinculoOpen(false);
      const pending = pendingSaveStatusRef.current;
      if (resultado.continuarSavePendente && pending) {
        void executeSave(pending);
      }
    },
    [auditarDecisaoPeriodico, executeSave, handleCancelarPeriodicoVinculo, periodicoVinculoList]
  );

  const closeDuplicidade90DiasModal = useCallback(() => {
    setDuplicidade90DiasOpen(false);
    setDuplicidade90DiasInfo(null);
  }, []);

  const closeDuplicidade90DiasAvisoModal = useCallback(() => {
    setDuplicidade90DiasAvisoOpen(false);
    setDuplicidade90DiasAvisoInfo(null);
    setDuplicidade90DiasAvisoConfirming(false);
    duplicidadeAvisoConfirmadaRef.current = null;
    pendingSaveStatusRef.current = null;
  }, []);

  const handleConfirmarDuplicidade90DiasAviso = useCallback(async () => {
    const existente = duplicidade90DiasAvisoInfo;
    const pending = pendingSaveStatusRef.current;
    if (!existente || !pending) {
      closeDuplicidade90DiasAvisoModal();
      return;
    }
    const dataIso = parseDateBRToIso(form.data_agendamento);
    if (!dataIso) {
      toast.error("Informe a data do agendamento.");
      return;
    }
    const chave = chaveConfirmacaoDuplicidadeAviso({
      existenteId: existente.id,
      cpf: form.colaborador_cpf,
      empresa: form.cliente_nome,
      tipoAsoNovo: form.aso,
      dataNovaIso: dataIso,
    });
    duplicidadeAvisoConfirmadaRef.current = chave;
    setDuplicidade90DiasAvisoConfirming(true);
    setDuplicidade90DiasAvisoOpen(false);
    try {
      await executeSave(pending);
    } finally {
      setDuplicidade90DiasAvisoConfirming(false);
      setDuplicidade90DiasAvisoInfo(null);
    }
  }, [
    closeDuplicidade90DiasAvisoModal,
    duplicidade90DiasAvisoInfo,
    executeSave,
    form.aso,
    form.cliente_nome,
    form.colaborador_cpf,
    form.data_agendamento,
  ]);

  // Se o usuário alterar empresa/CPF/ASO/data após confirmar aviso, exige nova confirmação.
  useEffect(() => {
    duplicidadeAvisoConfirmadaRef.current = null;
  }, [
    form.cliente_nome,
    form.colaborador_cpf,
    form.aso,
    form.data_agendamento,
  ]);

  const handleCopyMensagemClinica = useCallback(async () => {
    const message = buildMensagemClinicaWhatsApp({
      form,
      clientes,
      clinicas: clinicasList,
      exams,
      catalogExames,
    });

    try {
      await navigator.clipboard.writeText(message);
      toast.success("Mensagem copiada");
    } catch (err) {
      console.error("Erro ao copiar mensagem:", err);
      toast.error("Não foi possível copiar a mensagem.");
    }
  }, [form, clientes, clinicasList, exams, catalogExames]);

  const bloquearCamposAsoDocumentacao = isAgendamentoAsoRetido(editingStatus);

  const condicaoPagamentoRegistrada = editingId
    ? (getById(editingId)?.condicao_pagamento_clinica ?? null)
    : null;

  return {
    showForm,
    editingId,
    condicaoPagamentoRegistrada,
    editingSomenteDocumentacao,
    viewAgendamento,
    setViewAgendamento,
    viewFaturaBloqueio,
    historicoOpen,
    historicoAgendamentoId,
    cancelModalOpen,
    cancelModalVariant,
    saving,
    form,
    setField: handleFormFieldChange,
    dataFieldError,
    handleDataBlur,
    nascimentoFieldError,
    handleNascimentoBlur,
    nascimentoObrigatorio: !editingId,
    clinicasAtivas,
    clientes: clientesParaAgendamento,
    clientesFormulario: clientesParaAgendamento,
    clientesLoading,
    clienteId,
    handleClienteChange,
    creditoAsoModalOpen,
    creditoAsoModalVariant,
    creditosAsoDisponiveis,
    creditoAsoSelectedId,
    setCreditoAsoSelectedId,
    creditoAsoEmUsoId,
    creditoAsoNumeroContrato,
    handleCreditoAsoNaoUtilizar,
    handleCreditoAsoUtilizar,
    vagaComprometidaModalOpen,
    vagaComprometida,
    handleVagaComprometidaNaoVincular,
    handleVagaComprometidaVincular,
    cargoId,
    cargosAtivos: cargosFormOptions,
    cargosLoading,
    handleCargoChange,
    exams,
    totals,
    catalogExames,
    catalogLoading,
    pricingLoading,
    cargoSemExames,
    removeExam: handleRemoveExam,
    updateExam: handleUpdateExam,
    loading,
    updating,
    error,
    filters,
    filterOptions,
    filtersExpanded,
    filteredAgendamentos,
    totalFiltrados,
    agendamentos,
    paginatedRows,
    page,
    totalPages,
    handleFilterChange,
    handleClearFilters,
    tableSort,
    handleSortColumn,
    toggleFilters,
    closeForm,
    setPage,
    handleNovoAgendamento,
    handleClear,
    handleEditar,
    handleVisualizar,
    handleHistorico,
    handleCancelar,
    closeHistoricoModal,
    closeCancelModal,
    handleConfirmarCancelamento,
    asoRetidoModalOpen,
    closeAsoRetidoModal,
    handleAsoRetido,
    handleConfirmarAsoRetido,
    liberarAsoRetidoModalOpen,
    closeLiberarAsoRetidoModal,
    handleLiberarAsoRetido,
    handleConfirmarLiberarAsoRetido,
    bloquearCamposAsoDocumentacao,
    handleSave,
    handleCopyMensagemClinica,
    duplicidade90DiasOpen,
    duplicidade90DiasInfo,
    closeDuplicidade90DiasModal,
    duplicidade90DiasAvisoOpen,
    duplicidade90DiasAvisoInfo,
    duplicidade90DiasAvisoConfirming,
    closeDuplicidade90DiasAvisoModal,
    handleConfirmarDuplicidade90DiasAviso,
    periodicoVinculoOpen,
    periodicoVinculoList,
    periodicoContratoNumeros,
    handleCpfBlur,
    handleCancelarPeriodicoVinculo,
    handleContinuarComPeriodicoPendente,
    handleUtilizarPeriodicoPendente,
    cargoChangeModalOpen,
    cargoChangeLoading,
    closeCargoChangeModal,
    handleConfirmCargoChange,
    contratoVigencia,
    contratoInvalido,
    mensalidadeAgendamento: mensalidadeAgendamento.state,
    tentarNovamenteMensalidade: mensalidadeAgendamento.tentarNovamente,
    mensalidadeBloqueada,
    mensalidadeModalAberto,
    mensalidadeModalParcelas,
    abrirModalMensalidade: () => {
      if (mensalidadeAgendamento.state.status === "bloqueado") {
        setMensalidadeModalParcelas(mensalidadeAgendamento.state.parcelas);
      }
      setMensalidadeModalAberto(true);
    },
    fecharModalMensalidade: () => setMensalidadeModalAberto(false),
    showClienteProcuracaoAlert,
    clienteProcuracaoModalOpen,
    clienteProcuracaoConfirmLoading,
    closeClienteProcuracaoModal,
    handleConfirmClienteProcuracao,
    examesAdicionaisModalOpen,
    examesAdicionaisLoading,
    examesDisponiveisParaAdicionar,
    handleOpenExamesAdicionais,
    closeExamesAdicionaisModal,
    handleConfirmExamesAdicionais,
    inadimplenciaModalOpen,
    inadimplenciaPendencias,
    inadimplenciaCliente,
    closeInadimplenciaModal,
    clienteValidacaoLoading,
    formularioClienteLiberado,
  };
}
