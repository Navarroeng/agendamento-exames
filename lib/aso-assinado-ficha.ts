import { TIPOS_ASO } from "@/lib/constants";
import { formatDateIsoToBR } from "@/lib/agendamento-datetime";
import { isAgendamentoCancelado } from "@/lib/contrato-agendamentos";

const TIPOS_OCUPACIONAIS = new Set(
  TIPOS_ASO.map((tipo) => tipo.toLocaleLowerCase("pt-BR"))
);

export type AgendamentoAsoFonte = {
  id: string;
  tipoExame: string;
  dataIso: string | null;
  situacao: string;
};

export type DocumentoAsoAssinadoFonte = {
  id: string;
  agendamentoId: string | null;
  arquivoNome: string;
  vigente: boolean;
  temArquivo: boolean;
  removidoEm: string | null;
  substituidoEm: string | null;
  enviadoEm?: string | null;
  enviadoPor?: string | null;
  origem?: "navarro" | "agrovias" | null;
};

export type AsoPublicadoFonteFicha = {
  id: string;
  agendamentoId: string;
  tipoExame: string;
  data: string;
  arquivoNome: string;
};

export type LinhaAsoAssinadoFicha = {
  chave: string;
  agendamentoId: string;
  documentoId: string | null;
  tipoExame: string;
  dataIso: string | null;
  dataLabel: string;
  situacao: "aguardando" | "anexado";
  situacaoLabel: string;
  arquivoNome: string | null;
  vigenteRh: boolean;
  enviadoEm: string | null;
  enviadoPor: string | null;
  origem: "navarro" | "agrovias" | null;
};

export type OpcaoVinculoAsoAssinado = {
  agendamentoId: string | null;
  rotulo: string;
  tipoExame: string;
  dataLabel: string;
};

export function tipoOcupacionalAso(tipo: string | null | undefined): boolean {
  const valor = String(tipo ?? "").trim().toLocaleLowerCase("pt-BR");
  if (!valor) return false;
  if (TIPOS_OCUPACIONAIS.has(valor)) return true;
  return TIPOS_ASO.some((item) => valor.includes(item.toLocaleLowerCase("pt-BR")));
}

export function agendamentoElegivelAsoAssinado(params: {
  id: string;
  tipoExame: string;
  dataIso: string | null;
  situacao: string;
}): boolean {
  if (!params.id.trim() || !params.dataIso) return false;
  if (isAgendamentoCancelado(params.situacao)) return false;
  const status = String(params.situacao ?? "")
    .trim()
    .toLocaleLowerCase("pt-BR")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (status === "cancelado") return false;
  // Fontes da ficha já trazem só agendado/aso_retido; rejeita rótulos claramente outros.
  if (
    status &&
    !status.includes("agendado") &&
    !status.includes("aso") &&
    status !== "—"
  ) {
    return false;
  }
  return tipoOcupacionalAso(params.tipoExame);
}

export function documentoAsoAssinadoAtivo(
  doc: Pick<DocumentoAsoAssinadoFonte, "temArquivo" | "removidoEm" | "substituidoEm">
): boolean {
  return Boolean(doc.temArquivo) && !doc.removidoEm && !doc.substituidoEm;
}

export function montarLinhasAsoAssinadoFicha(params: {
  agendamentos: readonly AgendamentoAsoFonte[];
  documentos: readonly DocumentoAsoAssinadoFonte[];
}): LinhaAsoAssinadoFicha[] {
  const ativos = params.documentos.filter(documentoAsoAssinadoAtivo);
  const porAgendamento = new Map<string, DocumentoAsoAssinadoFonte>();
  for (const doc of ativos) {
    if (!doc.agendamentoId) continue;
    const atual = porAgendamento.get(doc.agendamentoId);
    if (!atual || doc.vigente) porAgendamento.set(doc.agendamentoId, doc);
  }

  const linhas = params.agendamentos
    .filter((item) =>
      agendamentoElegivelAsoAssinado({
        id: item.id,
        tipoExame: item.tipoExame,
        dataIso: item.dataIso,
        situacao: item.situacao,
      })
    )
    .map((item) => {
      const doc = porAgendamento.get(item.id) ?? null;
      const anexado = Boolean(doc);
      return {
        chave: item.id,
        agendamentoId: item.id,
        documentoId: doc?.id ?? null,
        tipoExame: item.tipoExame.trim() || "ASO",
        dataIso: item.dataIso,
        dataLabel: item.dataIso ? formatDateIsoToBR(item.dataIso) : "Não informada",
        situacao: anexado ? ("anexado" as const) : ("aguardando" as const),
        situacaoLabel: anexado ? "ASO assinado anexado" : "Aguardando ASO assinado",
        arquivoNome: doc?.arquivoNome ?? null,
        vigenteRh: Boolean(doc?.vigente),
        enviadoEm: doc?.enviadoEm ?? null,
        enviadoPor: doc?.enviadoPor ?? null,
        origem: doc?.origem ?? null,
      };
    })
    .sort((a, b) => {
      const data = String(b.dataIso ?? "").localeCompare(String(a.dataIso ?? ""));
      if (data) return data;
      return a.tipoExame.localeCompare(b.tipoExame, "pt-BR");
    });

  return linhas;
}

export function opcoesVinculoAsoAssinado(params: {
  agendamentos: readonly AgendamentoAsoFonte[];
  documentos: readonly DocumentoAsoAssinadoFonte[];
}): OpcaoVinculoAsoAssinado[] {
  const linhas = montarLinhasAsoAssinadoFicha(params);
  const aguardando = linhas
    .filter((linha) => linha.situacao === "aguardando")
    .map((linha) => ({
      agendamentoId: linha.agendamentoId,
      rotulo: `${linha.tipoExame} · ${linha.dataLabel}`,
      tipoExame: linha.tipoExame,
      dataLabel: linha.dataLabel,
    }));
  return [
    ...aguardando,
    {
      agendamentoId: null,
      rotulo: "Sem agendamento vinculado",
      tipoExame: "",
      dataLabel: "",
    },
  ];
}

export function resolverVinculoEnvioAsoAssinado(params: {
  agendamentos: readonly AgendamentoAsoFonte[];
  documentos: readonly DocumentoAsoAssinadoFonte[];
  informado: string | null | undefined;
  semAgendamento: boolean;
}): { ok: true; agendamentoId: string | null } | { ok: false; erro: string } {
  const aguardando = montarLinhasAsoAssinadoFicha(params).filter(
    (linha) => linha.situacao === "aguardando"
  );
  if (params.semAgendamento) {
    return { ok: true, agendamentoId: null };
  }
  const informado = String(params.informado ?? "").trim();
  if (informado) {
    if (!aguardando.some((linha) => linha.agendamentoId === informado)) {
      return { ok: false, erro: "Selecione o atendimento correspondente ao ASO assinado." };
    }
    return { ok: true, agendamentoId: informado };
  }
  if (aguardando.length === 1) {
    return { ok: true, agendamentoId: aguardando[0].agendamentoId };
  }
  if (aguardando.length > 1) {
    return { ok: false, erro: "Selecione o atendimento correspondente ao ASO assinado." };
  }
  return { ok: true, agendamentoId: null };
}

export function vigenteEntreDocumentosAso(params: {
  documentos: readonly DocumentoAsoAssinadoFonte[];
  agendamentos: readonly AgendamentoAsoFonte[];
}): string | null {
  const datas = new Map(params.agendamentos.map((item) => [item.id, item.dataIso ?? ""]));
  const ativos = params.documentos.filter(documentoAsoAssinadoAtivo);
  let melhor: { id: string; data: string } | null = null;
  for (const doc of ativos) {
    const data = doc.agendamentoId ? datas.get(doc.agendamentoId) ?? "" : "";
    if (!melhor || data > melhor.data || (data === melhor.data && doc.vigente)) {
      melhor = { id: doc.id, data };
    }
  }
  return melhor?.id ?? null;
}
