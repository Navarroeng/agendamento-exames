import {
  ANEXO_GESTAO_MAX_BYTES,
  type DocumentoRhRegistro,
  type SituacaoDocumentoRh,
} from "@/lib/gestao-plataformas";

export const CATEGORIAS_DOCUMENTO_RH = [
  { id: "aso_assinado", nome: "ASO Assinado" },
  { id: "comprovante_registro", nome: "Comprovante de Registro" },
  { id: "ficha_epis", nome: "Ficha de EPIs assinada" },
  { id: "foto_3x4", nome: "Foto 3x4" },
  { id: "os", nome: "O.S." },
  { id: "rg", nome: "RG" },
  { id: "cpf", nome: "CPF" },
  { id: "cnh", nome: "CNH" },
] as const;

export type CategoriaDocumentoRh = (typeof CATEGORIAS_DOCUMENTO_RH)[number]["id"];
export type OrigemDocumentoRh = "navarro" | "agrovias";

export const LIMITE_ANEXO_RH_TEXTO = "PDF, JPG ou PNG, até 10 MB.";
export const ACCEPT_ANEXO_RH = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";

const ALIAS_CATEGORIA: Record<string, CategoriaDocumentoRh> = {
  "aso assinado": "aso_assinado",
  "comprovante de registro": "comprovante_registro",
  "ficha de epis assinada": "ficha_epis",
  "ficha de epi assinada": "ficha_epis",
  "foto 3x4": "foto_3x4",
  "foto 3 x 4": "foto_3x4",
  "foto 3×4": "foto_3x4",
  "foto 3 × 4": "foto_3x4",
  os: "os",
  rg: "rg",
  cpf: "cpf",
  cnh: "cnh",
};

export type DocumentoRhVisao = {
  id: string;
  colaboradorId: string;
  identificacao: string;
  categoria: string | null;
  incluidoEm: string;
  arquivoNome: string;
  temArquivo: boolean;
  situacao: SituacaoDocumentoRh;
  observacao: string | null;
  enviadoEm: string | null;
  enviadoPor: string | null;
  origem: OrigemDocumentoRh | null;
  vigente: boolean;
  agendamentoId: string | null;
  substituidoEm: string | null;
  removidoEm: string | null;
  removidoPor: string | null;
};

export type EnvioDocumentoRh = {
  arquivo: File;
  /** Categoria padrão ou exigência personalizada (personalizado_*). */
  categoria: CategoriaDocumentoRh | string | null;
  identificacao: string;
  substituirId: string | null;
  documentoId: string | null;
  agendamentoId?: string | null;
  semAgendamento?: boolean;
};

export type GrupoDocumentosRh = {
  arquivos: DocumentoRhVisao[];
  historico: DocumentoRhVisao[];
};

export type SlotDocumentoRh = {
  id: string;
  nome: string;
  padrao: boolean;
} & GrupoDocumentosRh;

export type ListaDocumentosRh = {
  categorias: SlotDocumentoRh[];
  outros: GrupoDocumentosRh;
  solicitacoes: DocumentoRhVisao[];
};

export type ExigenciaRhParaLista = {
  chave: string;
  nome: string;
};

export function normalizarIdentificacaoRh(valor: string): string {
  return valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/[-_/]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function categoriaDocumentoRhValida(id: string): id is CategoriaDocumentoRh {
  return CATEGORIAS_DOCUMENTO_RH.some((item) => item.id === id);
}

const CATEGORIA_PERSONALIZADA_RE = /^personalizado_[0-9a-f]{32}$/;

export function categoriaDocumentoRhPersonalizada(id: string): boolean {
  return CATEGORIA_PERSONALIZADA_RE.test(id);
}

export function categoriaDocumentoRhAceita(id: string): boolean {
  return categoriaDocumentoRhValida(id) || categoriaDocumentoRhPersonalizada(id);
}

const EXTENSAO_IMAGEM_FOTO_3X4 = /\.(jpe?g|png|webp)$/i;

/**
 * Indica se o anexo de RH é uma imagem exibível no avatar do cabeçalho da ficha.
 * PDFs e outros documentos permanecem disponíveis em Documentos de RH, mas usam o avatar padrão.
 */
export function arquivoEhImagemFoto3x4(
  arquivoNome: string | null | undefined,
  arquivoTipo?: string | null
): boolean {
  const tipo = String(arquivoTipo ?? "").trim().toLowerCase();
  if (tipo.startsWith("image/")) return true;
  if (tipo && !tipo.startsWith("image/")) return false;
  return EXTENSAO_IMAGEM_FOTO_3X4.test(String(arquivoNome ?? "").trim());
}

export type DocumentoRhFotoCandidato = {
  id: string;
  colaboradorId: string;
  categoria?: string | null;
  identificacao?: string | null;
  vigente?: boolean;
  temArquivo?: boolean;
  arquivoPath?: string | null;
  arquivoNome?: string | null;
  arquivoTipo?: string | null;
  enviadoEm?: string | null;
  incluidoEm?: string | null;
};

/**
 * Encontra o anexo vigente de imagem da categoria "Foto 3×4" de um colaborador,
 * independentemente do nome do arquivo. Retorna null se não houver foto ou se o anexo não for imagem.
 */
export function encontrarFoto3x4Vigente<T extends DocumentoRhFotoCandidato>(
  documentos: T[],
  colaboradorId: string
): T | null {
  const candidatos = documentos.filter((doc) => {
    if (doc.colaboradorId !== colaboradorId) return false;
    if (doc.vigente === false) return false;
    const cat =
      doc.categoria && categoriaDocumentoRhValida(doc.categoria)
        ? doc.categoria
        : ALIAS_CATEGORIA[normalizarIdentificacaoRh(doc.identificacao ?? "")] ?? null;
    if (cat !== "foto_3x4") return false;
    const temArquivo =
      typeof doc.temArquivo === "boolean" ? doc.temArquivo : Boolean(doc.arquivoPath);
    if (!temArquivo) return false;
    return arquivoEhImagemFoto3x4(doc.arquivoNome, doc.arquivoTipo);
  });
  if (candidatos.length === 0) return null;
  candidatos.sort((a, b) =>
    String(b.enviadoEm || b.incluidoEm || "").localeCompare(
      String(a.enviadoEm || a.incluidoEm || "")
    )
  );
  return candidatos[0];
}

export function nomeCategoriaDocumentoRh(id: string | null | undefined): string | null {
  return CATEGORIAS_DOCUMENTO_RH.find((item) => item.id === id)?.nome ?? null;
}

export function categoriaClaraDocumentoRh(identificacao: string): CategoriaDocumentoRh | null {
  return ALIAS_CATEGORIA[normalizarIdentificacaoRh(identificacao)] ?? null;
}

export function origemDocumentoRh(valor: unknown): OrigemDocumentoRh | null {
  return valor === "navarro" || valor === "agrovias" ? valor : null;
}

export function rotuloOrigemDocumentoRh(origem: OrigemDocumentoRh | null): string | null {
  if (origem === "navarro") return "Navarro";
  if (origem === "agrovias") return "AgroVias";
  return null;
}

export function rotuloSituacaoArquivoRh(situacao: SituacaoDocumentoRh): string {
  if (situacao === "conferido") return "Conferido";
  if (situacao === "reenvio_solicitado") return "Reenvio solicitado";
  if (situacao === "aguardando_envio") return "Aguardando envio";
  return "Anexado";
}

export function formatarDataHoraRh(iso: string | null | undefined): string {
  if (!iso) return "Não informado";
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return "Não informado";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(data);
}

export function descricaoEnvioRh(
  doc: Pick<DocumentoRhVisao, "enviadoPor" | "enviadoEm" | "incluidoEm" | "origem">
): string {
  const quem = doc.enviadoPor?.trim() || "Não informado";
  const origem = rotuloOrigemDocumentoRh(doc.origem);
  const quando = formatarDataHoraRh(doc.enviadoEm || doc.incluidoEm);
  return [quem, origem, quando].filter(Boolean).join(" · ");
}

export function lerRemocaoDocumentoRh(row: {
  removido_em?: unknown;
  removido_por?: unknown;
  observacao?: unknown;
  substituido_em?: unknown;
  vigente?: unknown;
}): { removidoEm: string | null; removidoPor: string | null } {
  if (row.removido_em || row.removido_por) {
    return {
      removidoEm: row.removido_em ? String(row.removido_em) : null,
      removidoPor: row.removido_por ? String(row.removido_por).trim() || null : null,
    };
  }
  const texto = String(row.observacao ?? "");
  const autor = /^Removido por (.+)\.$/.exec(texto);
  if (autor && row.vigente === false && row.substituido_em) {
    return { removidoEm: String(row.substituido_em), removidoPor: autor[1] };
  }
  return { removidoEm: null, removidoPor: null };
}

export function descricaoRemocaoRh(
  doc: Pick<DocumentoRhVisao, "removidoEm" | "removidoPor">
): string | null {
  if (!doc.removidoEm && !doc.removidoPor) return null;
  return `Removido por ${doc.removidoPor?.trim() || "Não informado"} · ${formatarDataHoraRh(doc.removidoEm)}`;
}

export function observacaoVisivelRh(
  doc: Pick<DocumentoRhVisao, "observacao" | "removidoPor">
): string | null {
  if (!doc.observacao) return null;
  if (doc.removidoPor && doc.observacao === `Removido por ${doc.removidoPor}.`) return null;
  return doc.observacao;
}

export function aplicarRemocaoDocumentoRh<T extends { id: string; vigente: boolean }>(
  documentos: readonly T[],
  id: string,
  remocao: { em: string; por: string }
): T[] {
  return documentos.map((doc) =>
    doc.id === id ? { ...doc, vigente: false, removidoEm: remocao.em, removidoPor: remocao.por } : doc
  );
}

export function documentosAposConfirmacaoRemocao<T extends { id: string; vigente: boolean }>(
  documentos: readonly T[],
  id: string,
  confirmado: boolean,
  remocao: { em: string; por: string }
): T[] {
  if (!confirmado) return documentos.map((doc) => ({ ...doc }));
  return aplicarRemocaoDocumentoRh(documentos, id, remocao);
}

export function acoesCategoriaDocumentoRh(quantidadeVigente: number): {
  anexar: boolean;
  visualizar: boolean;
  baixar: boolean;
  substituir: boolean;
  remover: boolean;
} {
  if (quantidadeVigente < 1) {
    return { anexar: true, visualizar: false, baixar: false, substituir: false, remover: false };
  }
  return { anexar: false, visualizar: true, baixar: true, substituir: true, remover: true };
}

export function acoesArquivoDocumentoRh(historico: boolean): {
  visualizar: boolean;
  baixar: boolean;
  substituir: boolean;
  remover: boolean;
} {
  return { visualizar: true, baixar: true, substituir: !historico, remover: !historico };
}

export function avaliarAcessoRemocaoRh(params: {
  encontrado: boolean;
  colaboradorConfere: boolean;
  arquivoPath: string | null;
  vigente: boolean;
  caminhoLiberado: boolean;
  /** ASO assinado ativo do atendimento (pode não ser o vigente da categoria). */
  asoAssinadoAtivo?: boolean;
}): { ok: true } | { ok: false; status: number; error: string } {
  if (!params.encontrado || !params.colaboradorConfere) {
    return { ok: false, status: 404, error: "Documento não encontrado." };
  }
  if (!params.arquivoPath || (!params.vigente && !params.asoAssinadoAtivo)) {
    return { ok: false, status: 409, error: "Este arquivo não está vigente." };
  }
  if (!params.caminhoLiberado) {
    return { ok: false, status: 403, error: "Arquivo fora do envio de RH." };
  }
  return { ok: true };
}

export function grupoDocumentoRh(doc: {
  categoria: string | null;
  identificacao: string;
}): CategoriaDocumentoRh | string | "outros" {
  if (doc.categoria && categoriaDocumentoRhAceita(doc.categoria)) return doc.categoria;
  return categoriaClaraDocumentoRh(doc.identificacao) ?? "outros";
}

export function validarAnexoDocumentoRh(params: {
  nome: string;
  tipo: string;
  tamanho: number;
}): string | null {
  if (!params.nome.trim() || params.tamanho <= 0) return "Selecione o arquivo.";
  if (params.tamanho > ANEXO_GESTAO_MAX_BYTES) return "O arquivo precisa ter até 10 MB.";
  const nome = params.nome.trim().toLowerCase();
  const extensao = nome.split(".").pop() ?? "";
  if (!["pdf", "jpg", "jpeg", "png"].includes(extensao)) {
    return "Envie um arquivo PDF, JPG ou PNG.";
  }
  const tipo = params.tipo.trim().toLowerCase();
  if (tipo && tipo !== "application/octet-stream") {
    const esperado =
      extensao === "pdf" ? "application/pdf" : extensao === "png" ? "image/png" : "image/jpeg";
    if (tipo !== esperado) return "Envie um arquivo PDF, JPG ou PNG.";
  }
  return null;
}

export type ResultadoUrlRh = { url: string; erro: null } | { url: null; erro: string };

export function resultadoUrlRh(params: { ok: boolean; url?: string | null; erro?: string | null }): ResultadoUrlRh {
  if (params.ok && params.url) return { url: params.url, erro: null };
  return { url: null, erro: params.erro?.trim() || "Não foi possível abrir o arquivo." };
}

export function midiaDocumentoRh(nome: string): "pdf" | "imagem" {
  return tipoConteudoDocumentoRh(nome, "") === "application/pdf" ? "pdf" : "imagem";
}

const PASSOS_ZOOM_RH = [1, 1.5, 2, 3] as const;

export function zoomPreviaRh(atual: number, direcao: "mais" | "menos" | "ajustar"): number {
  if (direcao === "ajustar") return 1;
  const indice = PASSOS_ZOOM_RH.indexOf(atual as (typeof PASSOS_ZOOM_RH)[number]);
  const posicao = indice === -1 ? 0 : indice;
  if (direcao === "mais") return PASSOS_ZOOM_RH[Math.min(PASSOS_ZOOM_RH.length - 1, posicao + 1)];
  return PASSOS_ZOOM_RH[Math.max(0, posicao - 1)];
}

export function tipoConteudoDocumentoRh(nome: string, tipo: string): string {
  const informado = tipo.trim().toLowerCase();
  if (informado === "application/pdf" || informado === "image/jpeg" || informado === "image/png") {
    return informado;
  }
  const extensao = nome.trim().toLowerCase().split(".").pop();
  if (extensao === "pdf") return "application/pdf";
  if (extensao === "png") return "image/png";
  return "image/jpeg";
}

function instanteDocumento(doc: DocumentoRhVisao): number {
  const valor = Date.parse(doc.enviadoEm || doc.incluidoEm);
  return Number.isNaN(valor) ? 0 : valor;
}

function ordenarDocumentos(lista: DocumentoRhVisao[]): DocumentoRhVisao[] {
  return [...lista].sort((a, b) => instanteDocumento(b) - instanteDocumento(a));
}

export function visaoDocumentoRh(doc: DocumentoRhRegistro): DocumentoRhVisao {
  return {
    id: doc.id,
    colaboradorId: doc.colaboradorId,
    identificacao: doc.identificacao,
    categoria: doc.categoria,
    incluidoEm: doc.incluidoEm,
    arquivoNome: doc.arquivoNome,
    temArquivo: Boolean(doc.arquivoPath),
    situacao: doc.situacao,
    observacao: doc.observacao,
    enviadoEm: doc.enviadoEm,
    enviadoPor: doc.enviadoPor,
    origem: doc.origem,
    vigente: doc.vigente,
    agendamentoId: doc.agendamentoId ?? null,
    substituidoEm: doc.substituidoEm ?? null,
    removidoEm: doc.removidoEm ?? null,
    removidoPor: doc.removidoPor ?? null,
  };
}

export function mensagemOrganizacaoCategoriaRh(nomes: readonly string[]): string | null {
  const lista = nomes.map((nome) => nome.trim()).filter(Boolean);
  if (lista.length < 2) return null;
  return `Há mais de um arquivo vigente nesta categoria. Estes registros precisam ser organizados: ${lista.join(", ")}.`;
}

export function erroArquivoVigenteRh(params: {
  vigentes: readonly { id: string; nome: string }[];
  substituirId: string | null;
}): string | null {
  if (params.substituirId) {
    return params.vigentes.some((item) => item.id === params.substituirId)
      ? null
      : "Este arquivo não pode ser substituído.";
  }
  if (params.vigentes.length > 1) {
    return mensagemOrganizacaoCategoriaRh(params.vigentes.map((item) => item.nome));
  }
  if (params.vigentes.length === 1) return "Esta categoria já tem um arquivo vigente.";
  return null;
}

/**
 * Monta a lista de Documentos de RH.
 * Quando `exigencias` é informada, só exibe esses campos (configuração individual).
 * Sem `exigencias`, preserva o comportamento legado das 8 categorias fixas.
 * Arquivos de exigências removidas não entram na lista obrigatória (ficam no histórico
 * do storage); "Outros documentos" permanece complementar.
 */
export function montarDocumentosRh(
  documentos: readonly DocumentoRhVisao[],
  exigencias?: readonly ExigenciaRhParaLista[] | null
): ListaDocumentosRh {
  const slotsFonte: ExigenciaRhParaLista[] =
    exigencias === undefined || exigencias === null
      ? CATEGORIAS_DOCUMENTO_RH.map((item) => ({ chave: item.id, nome: item.nome }))
      : [...exigencias];

  const categorias: SlotDocumentoRh[] = slotsFonte.map((item) => ({
    id: item.chave,
    nome: item.nome,
    padrao: categoriaDocumentoRhValida(item.chave),
    arquivos: [] as DocumentoRhVisao[],
    historico: [] as DocumentoRhVisao[],
  }));
  const porId = new Map(categorias.map((item) => [item.id, item]));
  const outros: GrupoDocumentosRh = { arquivos: [], historico: [] };
  const solicitacoes: DocumentoRhVisao[] = [];

  for (const doc of documentos) {
    const destino = grupoDocumentoRh(doc);
    if (!doc.temArquivo) {
      if (doc.situacao === "nao_aplicavel" && destino !== "outros" && doc.vigente !== false) {
        const slot = porId.get(destino);
        if (slot) slot.arquivos.push(doc);
        continue;
      }
      solicitacoes.push(doc);
      continue;
    }
    const slot = destino === "outros" ? null : porId.get(destino);
    if (!slot) {
      // Exigência removida ou documento fora da configuração: não lista como pendente.
      // Mantém em "Outros" apenas o que não tem categoria reconhecida.
      if (destino === "outros") {
        if (doc.vigente === false) outros.historico.push(doc);
        else outros.arquivos.push(doc);
      }
      continue;
    }
    // ASO Assinado: só o vigente na categoria de RH; demais atendimentos ficam na aba ASOs.
    if (destino === "aso_assinado") {
      if (doc.vigente !== false && !doc.removidoEm && !doc.substituidoEm) {
        slot.arquivos.push(doc);
      }
      continue;
    }
    if (doc.vigente === false) slot.historico.push(doc);
    else slot.arquivos.push(doc);
  }

  for (const categoria of categorias) {
    categoria.arquivos = ordenarDocumentos(categoria.arquivos);
    categoria.historico = ordenarDocumentos(categoria.historico);
  }
  outros.arquivos = ordenarDocumentos(outros.arquivos);
  outros.historico = ordenarDocumentos(outros.historico);
  solicitacoes.sort((a, b) => instanteDocumento(a) - instanteDocumento(b));
  return { categorias, outros, solicitacoes };
}
