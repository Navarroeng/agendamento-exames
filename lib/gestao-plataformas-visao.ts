/**
 * Indicadores da Visão geral interna da Gestão de Plataformas.
 * Usa a mesma regra documental do portal (exigências ativas + anexos).
 */

import {
  alocacaoEmAndamento,
  contarPlataformasAtivas,
  obrasMobilizacaoProxima,
  type AlocacaoRegistro,
  type ObraRegistro,
  type PlataformaRegistro,
} from "@/lib/gestao-plataformas";
import {
  colaboradorDocumentacaoLiberada,
  contagemEquipeObraDocumental,
  exigenciasAtivasDoColaborador,
  indexarExigenciasPorColaborador,
  type EstadoConfigExigenciasRh,
  type ExigenciaRhRegistro,
} from "@/lib/colaborador-exigencias-rh";
import {
  montarPendenciasCategoriasRh,
  type DocumentoRhPendenciaFonte,
} from "@/lib/portal-documentos-pendentes";

export type DocumentoRhVisaoGestao = {
  id: string;
  colaboradorId: string;
  identificacao: string;
  categoria: string | null;
  situacao: string;
  arquivoPath: string;
  vigente: boolean;
  removidoEm?: string | null;
  substituidoEm?: string | null;
};

export type ColaboradorVisaoGestao = {
  id: string;
  nome: string;
  situacao: "ativo" | "demitido" | string;
  cpf?: string | null;
  cargo?: string | null;
};

export type IndicadorNumerico = number | null;

export type ObraAtencaoVisao = {
  id: string;
  nome: string;
  plataformaNome: string;
  motivo: string;
  colaboradoresComPendencia: number | null;
};

export type ResumoVisaoGestao = {
  plataformasAtivas: number;
  /** null = limite do contrato ainda não resolvido (não exibir como 10 fixo). */
  limitePlataformas: IndicadorNumerico;
  colaboradoresAtivos: IndicadorNumerico;
  obrasCadastradas: IndicadorNumerico;
  /** Exigências ativas sem anexo; null se a fonte documental falhou. */
  documentosPendentes: IndicadorNumerico;
  /** Colaboradores liberados uma única vez (não por obra). */
  colaboradoresLiberados: IndicadorNumerico;
  obrasAtencao: ObraAtencaoVisao[];
};

export function estadoExigenciasDaLista(
  linhas: readonly ExigenciaRhRegistro[] | null | undefined
): EstadoConfigExigenciasRh {
  if (linhas == null) return { status: "indisponivel" };
  return { status: "ok", porColaborador: indexarExigenciasPorColaborador(linhas) };
}

export function mapDocumentoRhParaPendencia(
  doc: DocumentoRhVisaoGestao
): DocumentoRhPendenciaFonte {
  return {
    id: doc.id,
    colaboradorId: doc.colaboradorId,
    identificacao: doc.identificacao,
    categoria: doc.categoria,
    situacao: doc.situacao,
    temArquivo: Boolean(doc.arquivoPath?.trim()),
    vigente: doc.vigente !== false,
    removidoEm: doc.removidoEm ?? null,
    substituidoEm: doc.substituidoEm ?? null,
  };
}

function nomePlataforma(
  plataformas: readonly PlataformaRegistro[],
  plataformaId: string | null
): string {
  if (!plataformaId) return "Sem plataforma";
  return plataformas.find((item) => item.id === plataformaId)?.nome ?? "Plataforma";
}

function indexarDocs(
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

export function montarResumoVisaoGestao(params: {
  hoje: string;
  plataformas: readonly PlataformaRegistro[];
  obras: readonly ObraRegistro[] | null;
  alocacoes: readonly AlocacaoRegistro[] | null;
  colaboradores: readonly ColaboradorVisaoGestao[] | null;
  documentosRh: readonly DocumentoRhVisaoGestao[] | null;
  exigenciasRh: readonly ExigenciaRhRegistro[] | null;
  limitePlataformas: number | null;
}): ResumoVisaoGestao {
  const estado = estadoExigenciasDaLista(params.exigenciasRh);
  const configOk = estado.status === "ok";
  const docsFonte =
    params.documentosRh == null
      ? null
      : params.documentosRh.map(mapDocumentoRhParaPendencia);
  const docsPorColaborador = docsFonte ? indexarDocs(docsFonte) : null;

  const colaboradoresAtivos =
    params.colaboradores == null
      ? null
      : params.colaboradores.filter((pessoa) => pessoa.situacao === "ativo").length;

  const documentosPendentes =
    params.colaboradores != null && docsFonte != null && configOk
      ? montarPendenciasCategoriasRh({
          colaboradores: params.colaboradores.map((pessoa) => ({
            id: pessoa.id,
            nome: pessoa.nome,
            cargo: pessoa.cargo ?? "",
            situacao: pessoa.situacao === "demitido" ? "demitido" : "ativo",
            cpfDigits: String(pessoa.cpf ?? "").replace(/\D/g, ""),
          })),
          documentosRh: docsFonte,
          estadoExigencias: estado,
        }).length
      : null;

  let colaboradoresLiberados: IndicadorNumerico = null;
  if (
    params.colaboradores != null &&
    params.alocacoes != null &&
    docsPorColaborador != null &&
    configOk
  ) {
    const comAlocacao = new Set(
      params.alocacoes
        .filter((alocacao) => alocacaoEmAndamento(alocacao, params.hoje))
        .map((alocacao) => alocacao.colaboradorId)
    );
    let liberados = 0;
    for (const pessoa of params.colaboradores) {
      if (pessoa.situacao !== "ativo") continue;
      if (!comAlocacao.has(pessoa.id)) continue;
      const ok = colaboradorDocumentacaoLiberada({
        exigencias: exigenciasAtivasDoColaborador(estado, pessoa.id),
        documentos: docsPorColaborador.get(pessoa.id) ?? [],
      });
      if (ok === true) liberados += 1;
    }
    colaboradoresLiberados = liberados;
  }

  const obrasAtencao: ObraAtencaoVisao[] = [];
  if (params.obras != null && params.alocacoes != null && docsPorColaborador != null) {
    const mobilizacao = new Set(
      obrasMobilizacaoProxima(params.obras, params.hoje).map((obra) => obra.id)
    );
    for (const obra of params.obras) {
      const equipe = contagemEquipeObraDocumental({
        obraId: obra.id,
        alocacoes: params.alocacoes,
        hoje: params.hoje,
        estadoExigencias: estado,
        documentosPorColaborador: docsPorColaborador,
      });
      const motivos: string[] = [];
      if (mobilizacao.has(obra.id)) motivos.push("Mobilização próxima");
      if (equipe.aguardando > 0) {
        motivos.push(
          equipe.aguardando === 1
            ? "1 colaborador com pendência documental"
            : `${equipe.aguardando} colaboradores com pendência documental`
        );
      }
      if (motivos.length === 0) continue;
      obrasAtencao.push({
        id: obra.id,
        nome: obra.nome,
        plataformaNome: nomePlataforma(params.plataformas, obra.plataformaId),
        motivo: motivos.join(" · "),
        colaboradoresComPendencia: configOk ? equipe.aguardando : null,
      });
    }
    obrasAtencao.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR") || a.id.localeCompare(b.id));
  }

  return {
    plataformasAtivas: contarPlataformasAtivas(params.plataformas),
    limitePlataformas:
      params.limitePlataformas != null && params.limitePlataformas > 0
        ? params.limitePlataformas
        : null,
    colaboradoresAtivos,
    obrasCadastradas: params.obras == null ? null : params.obras.length,
    documentosPendentes,
    colaboradoresLiberados,
    obrasAtencao,
  };
}
