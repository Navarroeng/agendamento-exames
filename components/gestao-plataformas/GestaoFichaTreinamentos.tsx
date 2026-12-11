"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { formatDateIsoToBR, todayIsoSaoPaulo } from "@/lib/agendamento-datetime";
import { nomeArquivoCertificadoNr } from "@/lib/certificado-nome-arquivo";
import {
  CERTIFICADO_NR_ORG_NAVARRO,
  ehCodigoNr06,
  NR06_CARGA_HORARIA_MINUTOS,
  NR06_HORARIO_FIM_SUGERIDO,
  NR06_HORARIO_INICIO_SUGERIDO,
  qualificacaoResponsavelNavarro,
} from "@/lib/certificado-nr-modelo-navarro";
import {
  buscarModeloCertificadoNr,
  cargaHorariaMinimaNr20Minutos,
  codigoNrCanonico,
  CURSO_NR20_LABEL,
  formatarTopicosNumerados,
  inferirCursoNr20Explicito,
  listarModelosPorCodigoNr,
  modeloIdPorCursoNr20,
  NR18_AVISO_ESCOPO_BASICO,
  periodicidadeNormativaNr20Meses,
  type ClasseInstalacaoNr20,
  type CursoNr20Tipo,
  type OrigemValidadeCertificado,
} from "@/lib/certificado-nr-modelos";
import {
  aptoParaEmitirCertificado,
  calcularProximoTreinamento,
  MENSAGEM_ERRO_TREINAMENTO_NR,
  pendenciasEmissaoCertificado,
  rotuloCargaHorariaMinutos,
  rotuloCatalogoNr,
  SITUACAO_TREINAMENTO_NR_LABEL,
  TIPOS_TREINAMENTO_NR,
  TIPO_TREINAMENTO_NR_LABEL,
  treinamentosVigentesNaFicha,
  type InstrutorTreinamentoNr,
  type TreinamentoNrRegistro,
} from "@/lib/gestao-plataforma-treinamentos";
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
  const [detalhesAbertos, setDetalhesAbertos] = useState(false);
  const [codigoNr, setCodigoNr] = useState("");
  const [nomeTreinamento, setNomeTreinamento] = useState("");
  const [dataRealizacao, setDataRealizacao] = useState(todayIsoSaoPaulo());
  const [dataConclusao, setDataConclusao] = useState(todayIsoSaoPaulo());
  const [cargaHorariaMinutos, setCargaHorariaMinutos] = useState("");
  const [horarioInicio, setHorarioInicio] = useState<string>("");
  const [horarioFim, setHorarioFim] = useState<string>("");
  const [localRealizacao, setLocalRealizacao] = useState<string>(CERTIFICADO_NR_ORG_NAVARRO.endereco);
  const [tipoTreinamento, setTipoTreinamento] = useState<"" | "inicial" | "periodico" | "eventual">(
    ""
  );
  const [modalidade, setModalidade] = useState("");
  const [conteudoProgramatico, setConteudoProgramatico] = useState("");
  const [conteudoEditadoManualmente, setConteudoEditadoManualmente] = useState(false);
  const [modeloNrId, setModeloNrId] = useState("");
  const [maquinaEquipamento, setMaquinaEquipamento] = useState("");
  const [atividadeDesenvolvida, setAtividadeDesenvolvida] = useState("");
  const [cursoNr20, setCursoNr20] = useState<"" | CursoNr20Tipo>("");
  const [classeInstalacaoNr20, setClasseInstalacaoNr20] = useState<"" | ClasseInstalacaoNr20>("");
  const [periodicidadeMeses, setPeriodicidadeMeses] = useState("");
  const [origemValidade, setOrigemValidade] = useState<"" | OrigemValidadeCertificado>("");
  const [instrutores, setInstrutores] = useState<InstrutorTreinamentoNr[]>([
    {
      nome: CERTIFICADO_NR_ORG_NAVARRO.responsavelNome,
      qualificacao: `CREA ${CERTIFICADO_NR_ORG_NAVARRO.crea}`,
    },
  ]);
  const [responsavelTecnicoNome, setResponsavelTecnicoNome] = useState<string>(
    CERTIFICADO_NR_ORG_NAVARRO.responsavelNome
  );
  const [responsavelTecnicoQualificacao, setResponsavelTecnicoQualificacao] = useState<string>(
    `CREA ${CERTIFICADO_NR_ORG_NAVARRO.crea}`
  );
  const [organizacaoMinistrante, setOrganizacaoMinistrante] = useState<string>(
    CERTIFICADO_NR_ORG_NAVARRO.nome
  );
  const [proximoTreinamentoEm, setProximoTreinamentoEm] = useState("");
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
  // Mantido entre tentativas que falharam: repetir o envio não cria outro treinamento.
  const requestIdRegistroRef = useRef<string | null>(null);
  const [removendo, setRemovendo] = useState(false);

  const daPessoa = treinamentosVigentesNaFicha(treinamentos, colaborador.id);
  const certificadosLegado = certificados.filter((item) => item.colaboradorId === colaborador.id);
  const nrCanonica = codigoNrCanonico(codigoNr);
  const modelosDaNr = useMemo(() => listarModelosPorCodigoNr(codigoNr), [codigoNr]);
  const modeloAtual = buscarModeloCertificadoNr(modeloNrId);

  function podeSobrescreverPrograma(novoConteudo: string): boolean {
    if (!conteudoProgramatico.trim() || !conteudoEditadoManualmente) return true;
    if (conteudoProgramatico.trim() === novoConteudo.trim()) return true;
    return window.confirm(
      "O conteúdo programático foi editado manualmente. Deseja substituir pelo programa do modelo selecionado?"
    );
  }

  function aplicarModeloNr(idModelo: string, opcoes?: { classeOverride?: "" | ClasseInstalacaoNr20; tipoOverride?: "" | "inicial" | "periodico" | "eventual" }) {
    setModeloNrId(idModelo);
    const modelo = buscarModeloCertificadoNr(idModelo);
    if (!modelo) return;

    const novoConteudo = formatarTopicosNumerados(modelo.topicos);
    if (podeSobrescreverPrograma(novoConteudo)) {
      setConteudoProgramatico(novoConteudo);
      setConteudoEditadoManualmente(false);
    }
    setNomeTreinamento(modelo.tituloCertificado);

    const tipoFinal = opcoes?.tipoOverride ?? modelo.tipoTreinamentoSugerido ?? tipoTreinamento;
    if (tipoFinal) setTipoTreinamento(tipoFinal);
    if (modelo.modalidadeSugerida) setModalidade(modelo.modalidadeSugerida);

    if (modelo.codigoNr === "NR20" && modelo.cursoNr20) {
      setCursoNr20(modelo.cursoNr20);
      let classeFinal: "" | ClasseInstalacaoNr20 =
        opcoes?.classeOverride !== undefined ? opcoes.classeOverride : classeInstalacaoNr20;
      if (modelo.classesInstalacaoPermitidas?.length === 1) {
        classeFinal = modelo.classesInstalacaoPermitidas[0];
        setClasseInstalacaoNr20(classeFinal);
      } else if (
        classeFinal &&
        modelo.classesInstalacaoPermitidas &&
        !modelo.classesInstalacaoPermitidas.includes(classeFinal)
      ) {
        classeFinal = "";
        setClasseInstalacaoNr20("");
      }
      const cargaNr20 = cargaHorariaMinimaNr20Minutos({
        curso: modelo.cursoNr20,
        classe: classeFinal || null,
        tipoTreinamento: tipoFinal || null,
      });
      setCargaHorariaMinutos(cargaNr20 ? String(cargaNr20) : "");
      const perNr20 = periodicidadeNormativaNr20Meses({
        curso: modelo.cursoNr20,
        classe: classeFinal || null,
      });
      setPeriodicidadeMeses(perNr20 ? String(perNr20) : "");
      setOrigemValidade(perNr20 ? "normativo" : "");
      setProximoTreinamentoEm(
        calcularProximoTreinamento(dataConclusao || dataRealizacao, perNr20) ?? ""
      );
      return;
    }

    if (modelo.cargaHorariaMinimaMinutos != null) {
      setCargaHorariaMinutos(String(modelo.cargaHorariaMinimaMinutos));
    } else if (modelo.codigoNr === "NR12" || modelo.id === "nr35_eventual") {
      setCargaHorariaMinutos("");
    }

    const perModelo =
      modelo.periodicidadeNormativaMeses ?? modelo.periodicidadeInternaSugeridaMeses ?? null;
    setPeriodicidadeMeses(perModelo ? String(perModelo) : "");
    setOrigemValidade(perModelo ? (modelo.origemValidadePadrao ?? "") : "");
    setProximoTreinamentoEm(
      calcularProximoTreinamento(dataConclusao || dataRealizacao, perModelo) ?? ""
    );
  }

  function aplicarCatalogo(id: string) {
    setCursoId(id);
    const curso = ativos.find((item) => item.id === id);
    if (!curso) return;

    const codigo = curso.codigo ?? "";
    const canonico = codigoNrCanonico(codigo) ?? codigoNrCanonico(curso.nome);
    const codigoEfetivo = codigo || canonico || "";
    const ehNr06 = ehCodigoNr06(codigoEfetivo);

    setCodigoNr(codigoEfetivo);
    setNomeTreinamento(curso.tituloTreinamento || curso.nome);
    setConteudoEditadoManualmente(false);
    setMaquinaEquipamento("");
    setAtividadeDesenvolvida("");
    setCursoNr20("");
    setClasseInstalacaoNr20("");
    setModeloNrId("");

    // Nunca herda horários ou carga horária da NR06 para outras NRs.
    if (ehNr06) {
      setHorarioInicio(NR06_HORARIO_INICIO_SUGERIDO);
      setHorarioFim(NR06_HORARIO_FIM_SUGERIDO);
      setCargaHorariaMinutos(String(curso.cargaHorariaMinutos || NR06_CARGA_HORARIA_MINUTOS));
      setConteudoProgramatico(curso.conteudoProgramatico ?? "");
      setTipoTreinamento(curso.tipoTreinamento ?? "inicial");
      setModalidade(curso.modalidade || "Presencial");
      const per06 = curso.periodicidadeMeses ?? 12;
      setPeriodicidadeMeses(String(per06));
      setOrigemValidade("interno");
      setProximoTreinamentoEm(calcularProximoTreinamento(dataConclusao || dataRealizacao, per06) ?? "");
    } else {
      setHorarioInicio("");
      setHorarioFim("");
      setCargaHorariaMinutos(curso.cargaHorariaMinutos ? String(curso.cargaHorariaMinutos) : "");
      setConteudoProgramatico(curso.conteudoProgramatico ?? "");
      setTipoTreinamento(curso.tipoTreinamento ?? (canonico === "NR35" ? "inicial" : "inicial"));
      setModalidade(curso.modalidade || (canonico === "NR18" || canonico === "NR35" ? "Presencial" : ""));
      setPeriodicidadeMeses(curso.periodicidadeMeses ? String(curso.periodicidadeMeses) : "");
      setOrigemValidade(curso.periodicidadeMeses ? "normativo" : "");
      setProximoTreinamentoEm(
        calcularProximoTreinamento(dataConclusao || dataRealizacao, curso.periodicidadeMeses) ?? ""
      );
    }

    setInstrutores(
      curso.instrutores && curso.instrutores.length > 0
        ? curso.instrutores
        : ehNr06
          ? [
              {
                nome: CERTIFICADO_NR_ORG_NAVARRO.responsavelNome,
                qualificacao: `CREA ${CERTIFICADO_NR_ORG_NAVARRO.crea}`,
              },
            ]
          : []
    );
    setResponsavelTecnicoNome(
      curso.responsavelTecnicoNome || CERTIFICADO_NR_ORG_NAVARRO.responsavelNome
    );
    setResponsavelTecnicoQualificacao(
      qualificacaoResponsavelNavarro(curso.responsavelTecnicoQualificacao)
    );
    setOrganizacaoMinistrante(curso.organizacaoMinistrante || CERTIFICADO_NR_ORG_NAVARRO.nome);
    setLocalRealizacao(CERTIFICADO_NR_ORG_NAVARRO.endereco);
    setSemCobranca(false);
    setMotivoSemCobranca("");
    setValorTexto(
      precoCatalogoDefinido(curso.valorCentavos)
        ? (curso.valorCentavos / 100).toFixed(2).replace(".", ",")
        : ""
    );

    // Preenchimento inteligente sem inventar escopo:
    // - NR20 genérica: NÃO seleciona "Básico" automaticamente. Só aplica se o título indicar o curso.
    if (canonico === "NR20") {
      const cursoExplicito = inferirCursoNr20Explicito(curso.tituloTreinamento || curso.nome);
      if (cursoExplicito) {
        const modId = modeloIdPorCursoNr20(cursoExplicito);
        setCursoNr20(cursoExplicito);
        setModeloNrId(modId);
        if (!curso.conteudoProgramatico?.trim()) {
          const mod = buscarModeloCertificadoNr(modId);
          if (mod) setConteudoProgramatico(formatarTopicosNumerados(mod.topicos));
        }
      }
      setDetalhesAbertos(true);
    } else if (canonico === "NR12") {
      setModeloNrId("nr12_maquinas");
      if (!curso.conteudoProgramatico?.trim()) {
        const mod = buscarModeloCertificadoNr("nr12_maquinas");
        if (mod) setConteudoProgramatico(formatarTopicosNumerados(mod.topicos));
      }
      setDetalhesAbertos(true);
    } else if (canonico === "NR18") {
      setModeloNrId("nr18_basico");
      if (!curso.conteudoProgramatico?.trim()) {
        const mod = buscarModeloCertificadoNr("nr18_basico");
        if (mod) setConteudoProgramatico(formatarTopicosNumerados(mod.topicos));
      }
      if (!curso.cargaHorariaMinutos) setCargaHorariaMinutos("240");
      if (!curso.periodicidadeMeses) {
        setPeriodicidadeMeses("24");
        setOrigemValidade("normativo");
        setProximoTreinamentoEm(calcularProximoTreinamento(dataConclusao || dataRealizacao, 24) ?? "");
      }
      setModalidade("Presencial");
    } else if (canonico === "NR35") {
      const tipo35 = curso.tipoTreinamento ?? "inicial";
      const modId =
        tipo35 === "periodico"
          ? "nr35_periodico"
          : tipo35 === "eventual"
            ? "nr35_eventual"
            : "nr35_inicial";
      setModeloNrId(modId);
      setTipoTreinamento(tipo35);
      setModalidade("Presencial");
      if (!curso.conteudoProgramatico?.trim()) {
        const mod = buscarModeloCertificadoNr(modId);
        if (mod) setConteudoProgramatico(formatarTopicosNumerados(mod.topicos));
      }
      if (tipo35 !== "eventual") {
        if (!curso.cargaHorariaMinutos) setCargaHorariaMinutos("480");
        if (!curso.periodicidadeMeses) {
          setPeriodicidadeMeses("24");
          setOrigemValidade("normativo");
          setProximoTreinamentoEm(calcularProximoTreinamento(dataConclusao || dataRealizacao, 24) ?? "");
        }
      } else {
        setPeriodicidadeMeses("");
        setOrigemValidade("");
        setProximoTreinamentoEm("");
      }
    }
  }

  async function registrar() {
    if (!cursoId) {
      setMensagem("Selecione a NR.");
      return;
    }
    if (!dataRealizacao) {
      setMensagem("Informe a data de realização.");
      return;
    }
    if (semCobranca && motivoSemCobranca.trim().length < 3) {
      setMensagem("Informe a justificativa de Sem cobrança.");
      return;
    }
    const cursoSelecionado = ativos.find((item) => item.id === cursoId);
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
          codigoNr,
          nomeTreinamento,
          conteudoProgramatico,
          dataInicio: dataRealizacao,
          dataConclusao: dataConclusao || dataRealizacao,
          cargaHorariaMinutos: cargaHorariaMinutos ? Number(cargaHorariaMinutos) : null,
          horarioInicio: horarioInicio || null,
          horarioFim: horarioFim || null,
          localRealizacao,
          tipoTreinamento: tipoTreinamento || null,
          modalidade: modalidade || null,
          instrutores: instrutores.filter((item) => item.nome.trim()),
          responsavelTecnicoNome,
          responsavelTecnicoQualificacao,
          organizacaoMinistrante,
          proximoTreinamentoEm: proximoTreinamentoEm || null,
          periodicidadeMeses: periodicidadeMeses ? Number(periodicidadeMeses) : null,
          origemValidade: origemValidade || null,
          modeloNrId: modeloNrId || null,
          maquinaEquipamento: maquinaEquipamento || null,
          atividadeDesenvolvida: atividadeDesenvolvida || null,
          classeInstalacaoNr20: classeInstalacaoNr20 || null,
          cursoNr20: cursoNr20 || null,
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
      setMensagem("Treinamento registrado. Gere o certificado quando os dados estiverem completos.");
      onRecarregar(json);
    } catch {
      // Falha de rede: a mesma tentativa pode ser repetida sem duplicar o registro.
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
          Selecione a NR, confirme a data de realização e registre o treinamento. O certificado é
          gerado depois, com os dados do modelo Navarro e do cadastro do colaborador.
        </p>

        <div className="grid gap-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)_auto] md:items-end">
          <label className={LABEL}>
            Selecionar NR
            <select
              className={`${INPUT} mt-1`}
              value={cursoId}
              onChange={(event) => aplicarCatalogo(event.target.value)}
            >
              <option value="">Selecione no catálogo</option>
              {ativos.map((curso) => (
                <option key={curso.id} value={curso.id}>
                  {rotuloCatalogoNr(curso)}
                </option>
              ))}
            </select>
          </label>
          <label className={LABEL}>
            Data de realização
            <input
              className={`${INPUT} mt-1`}
              type="date"
              value={dataRealizacao}
              onChange={(event) => {
                const novaData = event.target.value;
                setDataRealizacao(novaData);
                if (!dataConclusao || dataConclusao === dataRealizacao) {
                  setDataConclusao(novaData);
                }
                const per = periodicidadeMeses ? Number(periodicidadeMeses) : null;
                setProximoTreinamentoEm(calcularProximoTreinamento(novaData, per) ?? "");
              }}
            />
          </label>
          <button
            type="button"
            className={`${BTN} h-10`}
            disabled={enviando || salvando || !cursoId || !dataRealizacao}
            onClick={() => void registrar()}
          >
            Registrar treinamento
          </button>
        </div>

        {/* Campos técnicos obrigatórios / seletores de escopo por NR */}
        {modelosDaNr.length > 1 ? (
          <div className="grid gap-3 rounded-xl border border-[#DCE5F4] bg-slate-50/70 p-3 md:grid-cols-2">
            <label className={LABEL}>
              Modelo / variante oficial ({nrCanonica})
              <select
                className={`${INPUT} mt-1`}
                value={modeloNrId}
                onChange={(event) => aplicarModeloNr(event.target.value)}
              >
                <option value="">
                  {nrCanonica === "NR20"
                    ? "Selecione o curso oficial da NR-20"
                    : "Selecione o modelo oficial"}
                </option>
                {modelosDaNr.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.variante}
                    {m.status === "rascunho" ? " [Rascunho]" : ""}
                  </option>
                ))}
              </select>
            </label>

            {nrCanonica === "NR20" ? (
              <label className={LABEL}>
                Classe da instalação (NR-20, Anexo I)
                <select
                  className={`${INPUT} mt-1`}
                  value={classeInstalacaoNr20}
                  onChange={(event) => {
                    const novaClasse = event.target.value as "" | ClasseInstalacaoNr20;
                    setClasseInstalacaoNr20(novaClasse);
                    if (cursoNr20) {
                      const carga = cargaHorariaMinimaNr20Minutos({
                        curso: cursoNr20,
                        classe: novaClasse || null,
                        tipoTreinamento: tipoTreinamento || null,
                      });
                      if (carga) setCargaHorariaMinutos(String(carga));
                      const per = periodicidadeNormativaNr20Meses({
                        curso: cursoNr20,
                        classe: novaClasse || null,
                      });
                      setPeriodicidadeMeses(per ? String(per) : "");
                      setOrigemValidade(per ? "normativo" : "");
                      setProximoTreinamentoEm(
                        calcularProximoTreinamento(dataConclusao || dataRealizacao, per) ?? ""
                      );
                    }
                  }}
                >
                  <option value="">Selecione a classe</option>
                  {(modeloAtual?.classesInstalacaoPermitidas ?? ["I", "II", "III"]).map((cl) => (
                    <option key={cl} value={cl}>
                      Classe {cl}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            {modeloAtual ? (
              <p className="md:col-span-2 text-xs text-slate-600">
                {modeloAtual.orientacaoTecnica}{" "}
                <span className="text-[11px] text-slate-500">
                  ({modeloAtual.fonteOficial.itemAnexo})
                </span>
              </p>
            ) : nrCanonica === "NR20" ? (
              <p className="md:col-span-2 text-xs text-amber-800">
                Defina explicitamente o curso oficial da NR-20 (Iniciação, Básico, Intermediário,
                Avançado I/II ou Específico) e a classe da instalação antes da emissão.
              </p>
            ) : null}
          </div>
        ) : null}

        {nrCanonica === "NR12" ? (
          <div className="grid gap-3 rounded-xl border border-[#DCE5F4] bg-slate-50/70 p-3 md:grid-cols-2">
            <label className={LABEL}>
              Máquina / equipamento (obrigatório NR-12)
              <input
                className={`${INPUT} mt-1`}
                value={maquinaEquipamento}
                onChange={(e) => setMaquinaEquipamento(e.target.value)}
                placeholder="Ex.: Roçadeira costal / Trator agrícola MF-4275"
              />
            </label>
            <label className={LABEL}>
              Atividade desenvolvida (obrigatório NR-12)
              <input
                className={`${INPUT} mt-1`}
                value={atividadeDesenvolvida}
                onChange={(e) => setAtividadeDesenvolvida(e.target.value)}
                placeholder="Ex.: Operação, inspeção e limpeza de rotina"
              />
            </label>
          </div>
        ) : null}

        {nrCanonica === "NR18" &&
        (modeloNrId === "nr18_basico" || /\bb[aá]sic[oa]\b/i.test(nomeTreinamento)) ? (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            {NR18_AVISO_ESCOPO_BASICO}
          </p>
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
              Conteúdo programático (editável antes da emissão)
              <textarea
                className="mt-1 min-h-[120px] w-full rounded-xl border border-[#DCE5F4] bg-white px-3 py-2 text-sm text-[#101D4A]"
                value={conteudoProgramatico}
                onChange={(event) => {
                  setConteudoProgramatico(event.target.value);
                  setConteudoEditadoManualmente(true);
                }}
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
            <label className={LABEL}>
              Data de conclusão
              <input
                className={`${INPUT} mt-1`}
                type="date"
                value={dataConclusao}
                onChange={(event) => {
                  setDataConclusao(event.target.value);
                  const per = periodicidadeMeses ? Number(periodicidadeMeses) : null;
                  setProximoTreinamentoEm(
                    calcularProximoTreinamento(event.target.value, per) ?? ""
                  );
                }}
              />
            </label>
            <label className={LABEL}>
              Carga horária efetiva (minutos)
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
              Horário de início (opcional)
              <input
                className={`${INPUT} mt-1`}
                type="time"
                value={horarioInicio}
                onChange={(event) => setHorarioInicio(event.target.value)}
              />
            </label>
            <label className={LABEL}>
              Horário de término (opcional)
              <input
                className={`${INPUT} mt-1`}
                type="time"
                value={horarioFim}
                onChange={(event) => setHorarioFim(event.target.value)}
              />
            </label>
            <label className={LABEL}>
              Tipo
              <select
                className={`${INPUT} mt-1`}
                value={tipoTreinamento}
                onChange={(event) => {
                  const novoTipo = event.target.value as typeof tipoTreinamento;
                  setTipoTreinamento(novoTipo);
                  if (nrCanonica === "NR35" && novoTipo) {
                    const modId =
                      novoTipo === "periodico"
                        ? "nr35_periodico"
                        : novoTipo === "eventual"
                          ? "nr35_eventual"
                          : "nr35_inicial";
                    aplicarModeloNr(modId, { tipoOverride: novoTipo });
                  } else if (nrCanonica === "NR20" && cursoNr20) {
                    const carga = cargaHorariaMinimaNr20Minutos({
                      curso: cursoNr20,
                      classe: classeInstalacaoNr20 || null,
                      tipoTreinamento: novoTipo || null,
                    });
                    if (carga) setCargaHorariaMinutos(String(carga));
                  }
                }}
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
            <label className={LABEL}>
              Periodicidade aplicável (meses — deixe vazio se não houver prazo fixo)
              <input
                className={`${INPUT} mt-1`}
                inputMode="numeric"
                value={periodicidadeMeses}
                onChange={(event) => {
                  const limpo = event.target.value.replace(/\D/g, "");
                  setPeriodicidadeMeses(limpo);
                  const num = limpo ? Number(limpo) : null;
                  if (!num) setOrigemValidade("");
                  else if (!origemValidade) setOrigemValidade("interno");
                  setProximoTreinamentoEm(
                    calcularProximoTreinamento(dataConclusao || dataRealizacao, num) ?? ""
                  );
                }}
                placeholder="Sem prazo periódico fixo"
              />
            </label>
            <label className={LABEL}>
              Origem da validade
              <select
                className={`${INPUT} mt-1`}
                value={origemValidade}
                onChange={(event) =>
                  setOrigemValidade(event.target.value as "" | OrigemValidadeCertificado)
                }
              >
                <option value="">Sem prazo periódico fixo</option>
                <option value="normativo">Prazo normativo (exigência da NR)</option>
                <option value="interno">Prazo interno da organização</option>
              </select>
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
            <p className="md:col-span-2 text-[11px] text-slate-500">
              Dados fixos do modelo: {CERTIFICADO_NR_ORG_NAVARRO.nome} · CNPJ{" "}
              {CERTIFICADO_NR_ORG_NAVARRO.cnpj} · {CERTIFICADO_NR_ORG_NAVARRO.endereco}. Nome, CPF,
              cargo e empresa vêm do cadastro do colaborador/cliente.
            </p>
          </div>
        ) : null}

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
              {!podeEmitir && faltas.length > 0 ? (
                <p className="mt-1 text-xs text-amber-700">
                  Pendências: {faltas.slice(0, 3).join("; ")}
                  {faltas.length > 3 ? "…" : ""}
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
