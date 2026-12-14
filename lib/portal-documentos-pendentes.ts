import {
  CATEGORIAS_DOCUMENTO_RH,
  categoriaClaraDocumentoRh,
  grupoDocumentoRh,
  nomeCategoriaDocumentoRh,
  type CategoriaDocumentoRh,
} from "@/lib/documentos-rh";
import {
  chavesPendentesDoColaborador,
  exigenciasAtivasDoColaborador,
  type EstadoConfigExigenciasRh,
} from "@/lib/colaborador-exigencias-rh";
import type {
  AlocacaoRegistro,
  ObraRegistro,
  PlataformaRegistro,
  RequisitoRegistro,
  SituacaoDocumentoRh,
} from "@/lib/gestao-plataformas";
import {
  alocacaoEmAndamento,
  requisitoVencido,
  SITUACAO_DOCUMENTO_RH_LABEL,
  SITUACAO_REQUISITO_LABEL,
} from "@/lib/gestao-plataformas";

export const CATEGORIAS_PENDENCIA_RH = CATEGORIAS_DOCUMENTO_RH.map((item) => item.id);

export type DocumentoRhPendenciaFonte = {
  id: string;
  colaboradorId: string;
  identificacao: string;
  categoria: string | null;
  situacao: string;
  temArquivo: boolean;
  vigente: boolean;
  removidoEm: string | null;
  substituidoEm: string | null;
};

export type ColaboradorPendenciaFonte = {
  id: string;
  nome: string;
  cargo: string;
  situacao: "ativo" | "demitido";
  cpfDigits: string;
  cpfMascarado?: string | null;
};

export type PendenciaDocumentalItem = {
  id: string;
  origem: "categoria_rh" | "solicitacao_rh" | "requisito";
  origemLabel: string;
  colaboradorId: string;
  categoria: string | null;
  titulo: string;
  situacao: string;
  anexavel: boolean;
};

export type GrupoPendenciaDocumental = {
  colaboradorId: string;
  nome: string;
  cargo: string;
  situacao: "ativo" | "demitido";
  cpfDigits: string;
  cpfMascarado: string | null;
  obraAtual: string | null;
  plataformaAtual: string | null;
  obraId: string | null;
  plataformaId: string | null;
  quantidade: number;
  itens: PendenciaDocumentalItem[];
};

export function documentoRhAtendeCategoria(doc: DocumentoRhPendenciaFonte): boolean {
  if (doc.situacao === "nao_aplicavel" && doc.vigente !== false) return true;
  return (
    Boolean(doc.temArquivo) &&
    doc.vigente !== false &&
    !doc.removidoEm &&
    !doc.substituidoEm
  );
}

export function categoriaEfetivaDocumentoRh(doc: Pick<DocumentoRhPendenciaFonte, "categoria" | "identificacao">): string {
  return grupoDocumentoRh({
    categoria: doc.categoria,
    identificacao: doc.identificacao,
  });
}

export function cnhNaoAplicavel(documentos: readonly DocumentoRhPendenciaFonte[]): boolean {
  return documentos.some(
    (doc) =>
      categoriaEfetivaDocumentoRh(doc) === "cnh" &&
      doc.situacao === "nao_aplicavel" &&
      doc.vigente !== false
  );
}

export function categoriasPendentesDoColaborador(
  documentos: readonly DocumentoRhPendenciaFonte[],
  exigencias?: readonly { chave: string; nome: string }[] | null
): string[] {
  if (exigencias !== undefined) {
    if (exigencias === null) return [];
    return (
      chavesPendentesDoColaborador({
        exigencias: exigencias.map((item) => ({
          chave: item.chave,
          nome: item.nome,
          padrao: CATEGORIAS_PENDENCIA_RH.includes(item.chave as CategoriaDocumentoRh),
        })),
        documentos,
      }) ?? []
    );
  }

  // Legado: 8 categorias fixas (usado só se a config individual não for passada).
  const porCategoria = new Map<string, DocumentoRhPendenciaFonte[]>();
  for (const doc of documentos) {
    const grupo = categoriaEfetivaDocumentoRh(doc);
    if (grupo === "outros") continue;
    const lista = porCategoria.get(grupo) ?? [];
    lista.push(doc);
    porCategoria.set(grupo, lista);
  }

  const pendentes: string[] = [];
  for (const categoria of CATEGORIAS_PENDENCIA_RH) {
    if (categoria === "cnh" && cnhNaoAplicavel(documentos)) continue;
    const docs = porCategoria.get(categoria) ?? [];
    if (docs.some(documentoRhAtendeCategoria)) continue;
    pendentes.push(categoria);
  }
  return pendentes;
}

export function montarPendenciasCategoriasRh(params: {
  colaboradores: readonly ColaboradorPendenciaFonte[];
  documentosRh: readonly DocumentoRhPendenciaFonte[];
  estadoExigencias?: EstadoConfigExigenciasRh;
  incluirDemitidos?: boolean;
}): PendenciaDocumentalItem[] {
  const porColaborador = new Map<string, DocumentoRhPendenciaFonte[]>();
  for (const doc of params.documentosRh) {
    const lista = porColaborador.get(doc.colaboradorId) ?? [];
    lista.push(doc);
    porColaborador.set(doc.colaboradorId, lista);
  }

  const itens: PendenciaDocumentalItem[] = [];
  for (const pessoa of params.colaboradores) {
    if (pessoa.situacao !== "ativo" && !params.incluirDemitidos) continue;
    if (pessoa.situacao !== "ativo" && pessoa.situacao !== "demitido") continue;
    const docs = porColaborador.get(pessoa.id) ?? [];
    const exigencias = params.estadoExigencias
      ? exigenciasAtivasDoColaborador(params.estadoExigencias, pessoa.id)
      : undefined;
    // Sem configuração resolvida: não inventa "completo", mas também não lista
    // exigências fantasmas; o indicador de liberação trata null como aguardando.
    if (params.estadoExigencias && exigencias === null) continue;
    const nomes = new Map((exigencias ?? []).map((item) => [item.chave, item.nome]));
    for (const categoria of categoriasPendentesDoColaborador(docs, exigencias)) {
      const solicitacao = docs.find(
        (doc) =>
          categoriaEfetivaDocumentoRh(doc) === categoria &&
          !doc.temArquivo &&
          (doc.situacao === "aguardando_envio" || doc.situacao === "reenvio_solicitado")
      );
      itens.push({
        id: `cat:${pessoa.id}:${categoria}`,
        origem: "categoria_rh",
        origemLabel: "Documentos de RH",
        colaboradorId: pessoa.id,
        categoria,
        titulo: nomes.get(categoria) ?? nomeCategoriaDocumentoRh(categoria) ?? categoria,
        situacao: solicitacao
          ? solicitacao.situacao === "reenvio_solicitado"
            ? "Reenvio solicitado"
            : "Aguardando envio"
          : "Não anexado",
        anexavel: true,
      });
    }
  }
  return itens;
}

export function obraAtualDoColaborador(params: {
  colaboradorId: string;
  alocacoes: readonly AlocacaoRegistro[];
  obras: readonly ObraRegistro[];
  plataformas: readonly PlataformaRegistro[];
  hoje: string;
}): { obraId: string | null; obraNome: string | null; plataformaId: string | null; plataformaNome: string | null } {
  const atuais = params.alocacoes.filter(
    (item) => item.colaboradorId === params.colaboradorId && alocacaoEmAndamento(item, params.hoje)
  );
  if (atuais.length === 0) {
    return { obraId: null, obraNome: null, plataformaId: null, plataformaNome: null };
  }
  atuais.sort((a, b) => String(b.inicioAtividades ?? "").localeCompare(String(a.inicioAtividades ?? "")) || b.id.localeCompare(a.id));
  const alocacao = atuais[0];
  const obra = params.obras.find((item) => item.id === alocacao.obraId);
  const plataforma = obra?.plataformaId
    ? params.plataformas.find((item) => item.id === obra.plataformaId)
    : null;
  return {
    obraId: obra?.id ?? null,
    obraNome: obra?.nome ?? null,
    plataformaId: plataforma?.id ?? null,
    plataformaNome: plataforma?.nome ?? (obra && !obra.plataformaId ? "Sem plataforma" : null),
  };
}

export function agruparPendenciasDocumentais(params: {
  itens: readonly PendenciaDocumentalItem[];
  colaboradores: readonly ColaboradorPendenciaFonte[];
  alocacoes: readonly AlocacaoRegistro[];
  obras: readonly ObraRegistro[];
  plataformas: readonly PlataformaRegistro[];
  hoje: string;
}): GrupoPendenciaDocumental[] {
  const porPessoa = new Map(params.colaboradores.map((item) => [item.id, item]));
  const grupos = new Map<string, GrupoPendenciaDocumental>();

  for (const item of params.itens) {
    let grupo = grupos.get(item.colaboradorId);
    if (!grupo) {
      if (ehGrupoObra(item.colaboradorId)) {
        const obraId = item.colaboradorId.slice("obra:".length);
        const obra = params.obras.find((linha) => linha.id === obraId);
        const plataforma = obra?.plataformaId
          ? params.plataformas.find((linha) => linha.id === obra.plataformaId)
          : null;
        grupo = {
          colaboradorId: item.colaboradorId,
          nome: obra?.nome ?? "Obra",
          cargo: "Exigência da obra",
          situacao: "ativo",
          cpfDigits: "",
          cpfMascarado: null,
          obraAtual: obra?.nome ?? null,
          plataformaAtual: plataforma?.nome ?? (obra && !obra.plataformaId ? "Sem plataforma" : null),
          obraId: obra?.id ?? null,
          plataformaId: plataforma?.id ?? null,
          quantidade: 0,
          itens: [],
        };
      } else {
        const pessoa = porPessoa.get(item.colaboradorId);
        if (!pessoa) continue;
        const obra = obraAtualDoColaborador({
          colaboradorId: pessoa.id,
          alocacoes: params.alocacoes,
          obras: params.obras,
          plataformas: params.plataformas,
          hoje: params.hoje,
        });
        grupo = {
          colaboradorId: pessoa.id,
          nome: pessoa.nome,
          cargo: pessoa.cargo,
          situacao: pessoa.situacao,
          cpfDigits: pessoa.cpfDigits,
          cpfMascarado: pessoa.cpfMascarado ?? null,
          obraAtual: obra.obraNome,
          plataformaAtual: obra.plataformaNome,
          obraId: obra.obraId,
          plataformaId: obra.plataformaId,
          quantidade: 0,
          itens: [],
        };
      }
      grupos.set(item.colaboradorId, grupo);
    }
    grupo.itens.push(item);
    grupo.quantidade = grupo.itens.length;
  }

  return Array.from(grupos.values()).sort(
    (a, b) => a.nome.localeCompare(b.nome, "pt-BR") || a.colaboradorId.localeCompare(b.colaboradorId)
  );
}

export function filtrarGruposPendencias(params: {
  grupos: readonly GrupoPendenciaDocumental[];
  busca: string;
  categorias: readonly string[];
  obraIds: readonly string[];
  plataformaIds: readonly string[];
  incluirDemitidos: boolean;
}): GrupoPendenciaDocumental[] {
  const busca = params.busca
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
  const categorias = new Set(params.categorias);
  const obras = new Set(params.obraIds);
  const plataformas = new Set(params.plataformaIds);

  return params.grupos.flatMap((grupo) => {
    if (!params.incluirDemitidos && grupo.situacao !== "ativo") return [];
    if (obras.size > 0 && (!grupo.obraId || !obras.has(grupo.obraId))) return [];
    if (plataformas.size > 0 && (!grupo.plataformaId || !plataformas.has(grupo.plataformaId))) return [];

    const itens = grupo.itens.filter((item) => {
      if (categorias.size > 0) {
        if (item.categoria) return categorias.has(item.categoria);
        return categorias.has("outros") || categorias.has("requisito");
      }
      return true;
    });
    if (itens.length === 0) return [];

    if (busca) {
      const hay = [
        grupo.nome,
        grupo.cargo,
        grupo.cpfDigits,
        grupo.cpfMascarado ?? "",
        grupo.obraAtual ?? "",
        grupo.plataformaAtual ?? "",
        ...itens.map((item) => item.titulo),
      ]
        .join(" ")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLocaleLowerCase("pt-BR");
      if (!hay.includes(busca)) return [];
    }

    return [{ ...grupo, itens, quantidade: itens.length }];
  });
}

export function totaisPendenciasDocumentais(grupos: readonly GrupoPendenciaDocumental[]): {
  documentos: number;
  colaboradores: number;
} {
  return {
    documentos: grupos.reduce((acc, grupo) => acc + grupo.quantidade, 0),
    colaboradores: grupos.length,
  };
}

const SITUACOES_RH_PENDENTES = new Set(["aguardando_envio", "reenvio_solicitado"]);
const CATEGORIAS_FIXAS = new Set<string>(CATEGORIAS_PENDENCIA_RH);

function requisitoDocumentalEmAberto(requisito: RequisitoRegistro, hoje: string): boolean {
  if (requisito.tipo !== "documento_sst" && requisito.tipo !== "exame" && requisito.tipo !== "curso") {
    return false;
  }
  return (
    requisito.situacao === "pendente" ||
    requisito.situacao === "pronto_para_postar" ||
    requisito.situacao === "recusado" ||
    requisitoVencido(requisito, hoje)
  );
}

function rotuloSituacaoRh(situacao: string): string {
  if (situacao in SITUACAO_DOCUMENTO_RH_LABEL) {
    return SITUACAO_DOCUMENTO_RH_LABEL[situacao as SituacaoDocumentoRh];
  }
  return situacao;
}

/** Solicitações avulsas fora das categorias fixas de RH. */
export function montarPendenciasSolicitacoesAvulsas(
  documentosRh: readonly DocumentoRhPendenciaFonte[],
  cobertas: ReadonlySet<string>
): PendenciaDocumentalItem[] {
  const itens: PendenciaDocumentalItem[] = [];
  for (const documento of documentosRh) {
    if (!SITUACOES_RH_PENDENTES.has(documento.situacao)) continue;
    if (documento.temArquivo && documento.vigente !== false && !documento.removidoEm) continue;
    const grupo = documento.categoria
      ? documento.categoria
      : categoriaClaraDocumentoRh(documento.identificacao);
    if (grupo && cobertas.has(`${documento.colaboradorId}:${grupo}`)) continue;
    if (grupo && CATEGORIAS_FIXAS.has(grupo)) continue;
    itens.push({
      id: `rh:${documento.id}`,
      origem: "solicitacao_rh",
      origemLabel: "Solicitação de RH",
      colaboradorId: documento.colaboradorId,
      categoria: null,
      titulo: documento.identificacao,
      situacao: rotuloSituacaoRh(documento.situacao),
      anexavel: false,
    });
  }
  return itens;
}

/** Requisitos documentais da obra (SST, exame, curso) — sem liberação. */
export function montarPendenciasRequisitosDocumentais(params: {
  requisitos: readonly RequisitoRegistro[];
  hoje: string;
}): PendenciaDocumentalItem[] {
  const itens: PendenciaDocumentalItem[] = [];
  for (const requisito of params.requisitos) {
    if (!requisitoDocumentalEmAberto(requisito, params.hoje)) continue;
    const origemLabel =
      requisito.tipo === "exame"
        ? "Exame da obra"
        : requisito.tipo === "curso"
          ? "Curso da obra"
          : "Documento SST da obra";
    const colaboradorId = requisito.colaboradorId ?? `obra:${requisito.obraId}`;
    itens.push({
      id: `req:${requisito.id}`,
      origem: "requisito",
      origemLabel,
      colaboradorId,
      categoria: null,
      titulo: requisito.titulo,
      situacao: requisitoVencido(requisito, params.hoje)
        ? "Vencido"
        : SITUACAO_REQUISITO_LABEL[requisito.situacao],
      anexavel: false,
    });
  }
  return itens;
}

export function ehGrupoObra(colaboradorId: string): boolean {
  return colaboradorId.startsWith("obra:");
}

/** Compatibilidade: identifica categoria clara a partir só da identificação. */
export function categoriaPorIdentificacaoRh(identificacao: string): CategoriaDocumentoRh | null {
  return categoriaClaraDocumentoRh(identificacao);
}
