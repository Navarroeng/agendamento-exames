import {
  ABRANGENCIA_REQUISITO_LABEL,
  FILTRO_SEM_PLATAFORMA,
  SITUACAO_REQUISITO_LABEL,
  alocacaoEmAndamento,
  contagemEquipeObra,
  liberacoesVigentes,
  obraCabeNoFiltroPlataforma,
  pendenciasAbertasDaObra,
  rotuloSituacaoPeriodo,
  situacaoPeriodoAlocacao,
  type AlocacaoRegistro,
  type LiberacaoRegistro,
  type ObraRegistro,
  type PlataformaRegistro,
  type RequisitoRegistro,
} from "@/lib/gestao-plataformas";
import {
  colaboradorDocumentacaoLiberada,
  contagemEquipeObraDocumental,
  exigenciasAtivasDoColaborador,
  type EstadoConfigExigenciasRh,
} from "@/lib/colaborador-exigencias-rh";
import type { DocumentoRhPendenciaFonte } from "@/lib/portal-documentos-pendentes";

/**
 * Regra documental de liberação: colaborador liberado = todas as exigências ativas dele
 * atendidas. Quando informada, substitui a liberação manual nas listas e no detalhe da obra.
 * Configuração indisponível nunca conta como liberado.
 */
export type LiberacaoDocumentalPortal = {
  estadoExigencias: EstadoConfigExigenciasRh;
  documentosPorColaborador: Map<string, DocumentoRhPendenciaFonte[]>;
};

export function indexarDocumentosRhPorColaborador(
  documentos: readonly DocumentoRhPendenciaFonte[]
): Map<string, DocumentoRhPendenciaFonte[]> {
  const mapa = new Map<string, DocumentoRhPendenciaFonte[]>();
  for (const doc of documentos) {
    const lista = mapa.get(doc.colaboradorId) ?? [];
    lista.push(doc);
    mapa.set(doc.colaboradorId, lista);
  }
  return mapa;
}

export type PlataformaListaPortal = {
  id: string;
  nome: string;
  situacao: "Ativa" | "Arquivada";
  linkAcesso: string;
  quantidadeObras: number;
  obras: { id: string; nome: string }[];
};

export type ObraListaPortal = {
  id: string;
  nome: string;
  plataformaId: string | null;
  plataforma: string;
  inicioPrevisto: string | null;
  vinculados: number;
  liberados: number;
  pendencias: number;
  emAndamento: boolean;
};

export type PeriodoObraPortal = {
  id: string;
  colaboradorId: string;
  nome: string;
  cargo: string;
  situacao: string;
  inicio: string | null;
  fim: string | null;
  liberado: boolean;
  liberadoEm: string | null;
};

export type RequisitoObraPortal = {
  id: string;
  titulo: string;
  aplicacao: string;
  situacao: string;
  prazo: string | null;
  validade: string | null;
  postadoEm: string | null;
  motivoRecusa: string | null;
};

export type DocumentoObraPortal = {
  id: string;
  nome: string;
  publicadoEm: string;
  caminho: string;
};

export type ObraDetalhePortal = {
  id: string;
  nome: string;
  plataforma: string | null;
  inicioPrevisto: string | null;
  vinculados: number;
  liberados: number;
  pendencias: number;
  equipe: PeriodoObraPortal[];
  historico: PeriodoObraPortal[];
  requisitos: RequisitoObraPortal[];
  documentos: DocumentoObraPortal[];
};

export type SituacaoListaObraPortal = "" | "com_pendencia" | "sem_pendencia" | "em_andamento";

export function montarListasPortal(params: {
  plataformas: readonly PlataformaRegistro[];
  obras: readonly ObraRegistro[];
  alocacoes: readonly AlocacaoRegistro[];
  liberacoes: readonly LiberacaoRegistro[];
  requisitos: readonly RequisitoRegistro[];
  hoje: string;
  documental?: LiberacaoDocumentalPortal;
}): { plataformas: PlataformaListaPortal[]; obras: ObraListaPortal[] } {
  const plataformas = params.plataformas.map((plataforma) => {
    const vinculadas = params.obras.filter((obra) => obra.plataformaId === plataforma.id);
    return {
      id: plataforma.id,
      nome: plataforma.nome,
      situacao: plataforma.arquivadaEm ? ("Arquivada" as const) : ("Ativa" as const),
      linkAcesso: plataforma.linkAcesso,
      quantidadeObras: vinculadas.length,
      obras: vinculadas.map((obra) => ({ id: obra.id, nome: obra.nome })),
    };
  });
  const nomes = new Map(params.plataformas.map((plataforma) => [plataforma.id, plataforma.nome]));
  const obras = params.obras.map((obra) => {
    const equipe = params.documental
      ? contagemEquipeObraDocumental({
          obraId: obra.id,
          alocacoes: params.alocacoes,
          hoje: params.hoje,
          estadoExigencias: params.documental.estadoExigencias,
          documentosPorColaborador: params.documental.documentosPorColaborador,
        })
      : contagemEquipeObra(params.alocacoes, params.liberacoes, obra.id);
    return {
      id: obra.id,
      nome: obra.nome,
      plataformaId: obra.plataformaId,
      plataforma: obra.plataformaId ? nomes.get(obra.plataformaId) ?? "Plataforma" : "Sem plataforma",
      inicioPrevisto: obra.inicioPrevisto,
      vinculados: equipe.vinculados,
      liberados: equipe.liberados,
      pendencias: pendenciasAbertasDaObra(params.requisitos, obra.id, params.hoje),
      emAndamento: params.alocacoes.some(
        (alocacao) => alocacao.obraId === obra.id && alocacaoEmAndamento(alocacao, params.hoje)
      ),
    };
  });
  return { plataformas, obras };
}

export function filtrarObrasPortal(params: {
  obras: readonly ObraListaPortal[];
  busca: string;
  plataformaId: string;
  situacao: SituacaoListaObraPortal;
}): ObraListaPortal[] {
  const busca = params.busca.trim().toLocaleLowerCase();
  return params.obras.filter((obra) => {
    if (!obraCabeNoFiltroPlataforma(obra.plataformaId, params.plataformaId)) return false;
    if (params.situacao === "com_pendencia" && obra.pendencias === 0) return false;
    if (params.situacao === "sem_pendencia" && obra.pendencias > 0) return false;
    if (params.situacao === "em_andamento" && !obra.emAndamento) return false;
    if (!busca) return true;
    return obra.nome.toLocaleLowerCase().includes(busca);
  });
}

function aplicacaoRequisito(
  requisito: RequisitoRegistro,
  nomeColaborador: (id: string) => string
): string {
  if (requisito.abrangencia === "colaborador") {
    const nome = requisito.colaboradorId ? nomeColaborador(requisito.colaboradorId) : "";
    return nome || ABRANGENCIA_REQUISITO_LABEL.colaborador;
  }
  if (requisito.abrangencia === "funcao") {
    return requisito.cargo
      ? `${ABRANGENCIA_REQUISITO_LABEL.funcao} · ${requisito.cargo}`
      : ABRANGENCIA_REQUISITO_LABEL.funcao;
  }
  return ABRANGENCIA_REQUISITO_LABEL[requisito.abrangencia];
}

function liberacaoRegistrada(
  liberacoes: readonly LiberacaoRegistro[],
  obraId: string,
  colaboradorId: string
): string | null {
  const datas = liberacoes
    .filter((item) => item.obraId === obraId && item.colaboradorId === colaboradorId)
    .map((item) => item.liberadoEm)
    .sort();
  return datas.at(-1) ?? null;
}

export function detalheObraPortal(params: {
  obra: ObraRegistro;
  plataformaNome: string | null;
  alocacoes: readonly AlocacaoRegistro[];
  liberacoes: readonly LiberacaoRegistro[];
  requisitos: readonly RequisitoRegistro[];
  colaboradores: readonly { id: string; nome: string; cargo: string }[];
  hoje: string;
  documentos: readonly DocumentoObraPortal[];
  documental?: LiberacaoDocumentalPortal;
}): ObraDetalhePortal {
  const pessoas = new Map(params.colaboradores.map((pessoa) => [pessoa.id, pessoa]));
  const documental = params.documental;
  const vigentes = new Set(
    documental
      ? params.alocacoes
          .filter(
            (alocacao) =>
              alocacao.obraId === params.obra.id && alocacaoEmAndamento(alocacao, params.hoje)
          )
          .map((alocacao) => alocacao.colaboradorId)
          .filter(
            (colaboradorId) =>
              colaboradorDocumentacaoLiberada({
                exigencias: exigenciasAtivasDoColaborador(
                  documental.estadoExigencias,
                  colaboradorId
                ),
                documentos: documental.documentosPorColaborador.get(colaboradorId) ?? [],
              }) === true
          )
      : liberacoesVigentes({ liberacoes: params.liberacoes, alocacoes: params.alocacoes })
          .filter((item) => item.obraId === params.obra.id)
          .map((item) => item.colaboradorId)
  );
  const periodos = params.alocacoes
    .filter((alocacao) => alocacao.obraId === params.obra.id)
    .map((alocacao) => {
      const pessoa = pessoas.get(alocacao.colaboradorId);
      const atual = alocacaoEmAndamento(alocacao, params.hoje);
      // Na regra documental a data de liberação manual não se aplica.
      const liberadoEm = documental
        ? null
        : liberacaoRegistrada(params.liberacoes, params.obra.id, alocacao.colaboradorId);
      const periodo: PeriodoObraPortal = {
        id: alocacao.id,
        colaboradorId: alocacao.colaboradorId,
        nome: pessoa?.nome || "Colaborador",
        cargo: pessoa?.cargo || "",
        situacao: rotuloSituacaoPeriodo(situacaoPeriodoAlocacao(alocacao, params.hoje)),
        inicio: alocacao.inicioAtividades,
        fim: alocacao.fimAtividades,
        liberado: atual && vigentes.has(alocacao.colaboradorId),
        liberadoEm,
      };
      return { atual, periodo };
    });
  const equipe = periodos.filter((item) => item.atual).map((item) => item.periodo);
  const historico = periodos.filter((item) => !item.atual).map((item) => item.periodo);
  const contagem = documental
    ? contagemEquipeObraDocumental({
        obraId: params.obra.id,
        alocacoes: params.alocacoes,
        hoje: params.hoje,
        estadoExigencias: documental.estadoExigencias,
        documentosPorColaborador: documental.documentosPorColaborador,
      })
    : contagemEquipeObra(params.alocacoes, params.liberacoes, params.obra.id);
  return {
    id: params.obra.id,
    nome: params.obra.nome,
    plataforma: params.plataformaNome,
    inicioPrevisto: params.obra.inicioPrevisto,
    vinculados: contagem.vinculados,
    liberados: contagem.liberados,
    pendencias: pendenciasAbertasDaObra(params.requisitos, params.obra.id, params.hoje),
    equipe,
    historico,
    requisitos: params.requisitos
      .filter((requisito) => requisito.obraId === params.obra.id)
      .map((requisito) => ({
        id: requisito.id,
        titulo: requisito.titulo,
        aplicacao: aplicacaoRequisito(requisito, (id) => pessoas.get(id)?.nome ?? ""),
        situacao: SITUACAO_REQUISITO_LABEL[requisito.situacao],
        prazo: requisito.prazo,
        validade: requisito.validade,
        postadoEm: requisito.postadoEm,
        motivoRecusa: requisito.motivoRecusa,
      })),
    documentos: [...params.documentos],
  };
}

export { FILTRO_SEM_PLATAFORMA };
