/**
 * Padrão do certificado a partir do catálogo.
 * O que já está preenchido no curso prevalece. O que falta vem do modelo oficial
 * daquela NR (conteúdo, carga e modalidade definidos no código) ou dos dados fixos
 * da Navarro já impressos no certificado. Não escolhe curso da NR-20 nem carga
 * que dependa de classe quando o catálogo não diz qual é.
 */

import { calcularProximoTreinamento } from "@/lib/gestao-plataforma-treinamentos";
import {
  CERTIFICADO_NR_ORG_NAVARRO,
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
  modeloIdPorCursoNr20,
  type ClasseInstalacaoNr20,
  type CodigoNrSuportado,
  type CursoNr20Tipo,
  type ModeloCertificadoNr,
} from "@/lib/certificado-nr-modelos";
import type { TipoTreinamentoNr } from "@/lib/gestao-plataforma-treinamentos";

export type InstrutorModelo = { nome: string; qualificacao: string };

export type EntradaCursoModelo = {
  codigo?: string | null;
  nome?: string | null;
  tituloTreinamento?: string | null;
  conteudoProgramatico?: string | null;
  cargaHorariaMinutos?: number | null;
  tipoTreinamento?: TipoTreinamentoNr | null;
  modalidade?: string | null;
  instrutores?: InstrutorModelo[];
  responsavelTecnicoNome?: string | null;
  responsavelTecnicoQualificacao?: string | null;
  organizacaoMinistrante?: string | null;
};

export type PadraoCursoNr = {
  codigoNr: CodigoNrSuportado;
  modeloNrId: string;
  nomeTreinamento: string;
  conteudoProgramatico: string;
  cargaHorariaMinutos: number;
  modalidade: string;
  tipoTreinamento: TipoTreinamentoNr;
  instrutores: InstrutorModelo[];
  responsavelTecnicoNome: string;
  responsavelTecnicoQualificacao: string;
  organizacaoMinistrante: string;
  localRealizacao: string;
  periodicidadeMeses: number;
  origemValidade: "interno";
  cursoNr20: CursoNr20Tipo | null;
  classeInstalacaoNr20: ClasseInstalacaoNr20 | null;
  horarioInicio: string | null;
  horarioFim: string | null;
  escopoAviso: string | null;
};

export type ResolucaoPadraoCurso =
  | { ok: true; padrao: PadraoCursoNr }
  | { ok: false; lacunas: string[] };

const INSTRUTOR_ORGANIZACAO: InstrutorModelo = {
  nome: CERTIFICADO_NR_ORG_NAVARRO.responsavelNome,
  qualificacao: `CREA ${CERTIFICADO_NR_ORG_NAVARRO.crea}`,
};

function texto(valor: string | null | undefined): string {
  return String(valor ?? "").trim();
}

function semAcento(valor: string): string {
  return valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/** Acha NR06, NR12, NR18, NR20 ou NR35 dentro de um nome de catálogo, não só no código exato. */
export function codigoNrEmTexto(valor: string | null | undefined): CodigoNrSuportado | null {
  const bruto = String(valor ?? "");
  const exato = codigoNrCanonico(bruto);
  if (exato) return exato;
  const match = bruto.toUpperCase().match(/NR[\s._-]*0*(6|12|18|20|35)\b/);
  if (!match) return null;
  return match[1] === "6" ? "NR06" : (`NR${match[1]}` as CodigoNrSuportado);
}

function classeNoTexto(valor: string): ClasseInstalacaoNr20 | null {
  const match = semAcento(valor).match(/\bclasse\s*(iii|ii|i|3|2|1)\b/);
  if (!match) return null;
  if (match[1] === "iii" || match[1] === "3") return "III";
  if (match[1] === "ii" || match[1] === "2") return "II";
  return "I";
}

function minutosPositivos(valor: number | null | undefined): number | null {
  if (valor == null || !Number.isInteger(valor) || valor <= 0) return null;
  return valor;
}

function tituloCertificado(curso: EntradaCursoModelo, modelo: ModeloCertificadoNr): string {
  const titulo = texto(curso.tituloTreinamento);
  if (titulo && !/^NR[\s._-]*0?(6|12|18|20|35)$/i.test(titulo)) return titulo;
  return modelo.tituloCertificado;
}

function escolherModelo(
  codigo: CodigoNrSuportado,
  busca: string
): { modelo: ModeloCertificadoNr } | { lacuna: string } {
  let id: string | null = null;
  if (codigo === "NR06") id = "nr06_epi";
  else if (codigo === "NR12") {
    id = /autopropel|automotriz/.test(semAcento(busca))
      ? "nr12_autopropelidas"
      : "nr12_maquinas";
  } else if (codigo === "NR18") id = "nr18_basico";
  else if (codigo === "NR35") {
    const norm = semAcento(busca);
    id = /\beventual\b/.test(norm)
      ? "nr35_eventual"
      : /\bperiodico\b/.test(norm)
        ? "nr35_periodico"
        : "nr35_inicial";
  } else {
    const cursoNr20 = inferirCursoNr20Explicito(busca);
    if (!cursoNr20) {
      return {
        lacuna:
          "curso oficial da NR-20 (Iniciação, Básico, Intermediário, Avançado I, Avançado II ou Específico)",
      };
    }
    id = modeloIdPorCursoNr20(cursoNr20);
  }
  const modelo = buscarModeloCertificadoNr(id);
  if (!modelo) return { lacuna: `modelo oficial de ${codigo}` };
  return { modelo };
}

export function mensagemLacunasCatalogo(lacunas: string[]): string {
  return `Falta configurar no catálogo: ${lacunas.join("; ")}.`;
}

export function resolverPadraoCursoNr(curso: EntradaCursoModelo): ResolucaoPadraoCurso {
  const busca = [curso.codigo, curso.tituloTreinamento, curso.nome].map(texto).filter(Boolean).join(" ");
  const codigo =
    codigoNrEmTexto(curso.codigo) ??
    codigoNrEmTexto(curso.tituloTreinamento) ??
    codigoNrEmTexto(curso.nome);
  if (!codigo) {
    return { ok: false, lacunas: ["código da NR no nome ou no código do curso"] };
  }

  const escolha = escolherModelo(codigo, busca);
  if ("lacuna" in escolha) return { ok: false, lacunas: [escolha.lacuna] };
  const modelo = escolha.modelo;

  const lacunas: string[] = [];
  const tipo = curso.tipoTreinamento ?? modelo.tipoTreinamentoSugerido ?? "inicial";
  let classe =
    classeNoTexto(busca) ??
    (modelo.classesInstalacaoPermitidas?.length === 1
      ? modelo.classesInstalacaoPermitidas[0]
      : null);

  let carga = minutosPositivos(curso.cargaHorariaMinutos);
  if (carga == null && modelo.cursoNr20) {
    carga = cargaHorariaMinimaNr20Minutos({
      curso: modelo.cursoNr20,
      classe,
      tipoTreinamento: tipo,
    });
  }
  if (carga == null) carga = modelo.cargaHorariaMinimaMinutos;
  if (carga == null) {
    if (modelo.cursoNr20 && !classe) {
      lacunas.push(
        `classe da instalação (I, II ou III) para a carga horária do ${CURSO_NR20_LABEL[modelo.cursoNr20]}`
      );
    } else {
      lacunas.push("carga horária");
    }
  }

  const conteudo =
    texto(curso.conteudoProgramatico) ||
    (modelo.topicos.length > 0 ? formatarTopicosNumerados(modelo.topicos) : "");
  if (!conteudo) lacunas.push("conteúdo programático");

  const modalidade = texto(curso.modalidade) || modelo.modalidadeSugerida || "";
  if (!modalidade) lacunas.push("modalidade");

  const informados = (curso.instrutores ?? []).filter((item) => texto(item.nome));
  let instrutores: InstrutorModelo[];
  if (informados.length > 0) {
    const semQualificacao = informados.filter((item) => !texto(item.qualificacao));
    if (semQualificacao.length > 0) {
      lacunas.push(
        `qualificação do instrutor ${semQualificacao.map((item) => texto(item.nome)).join(", ")}`
      );
    }
    instrutores = informados.map((item) => ({
      nome: texto(item.nome),
      qualificacao: texto(item.qualificacao),
    }));
  } else {
    instrutores = [INSTRUTOR_ORGANIZACAO];
  }

  if (lacunas.length > 0) return { ok: false, lacunas };

  return {
    ok: true,
    padrao: {
      codigoNr: codigo,
      modeloNrId: modelo.id,
      nomeTreinamento: tituloCertificado(curso, modelo),
      conteudoProgramatico: conteudo,
      cargaHorariaMinutos: carga as number,
      modalidade,
      tipoTreinamento: tipo,
      instrutores,
      responsavelTecnicoNome:
        texto(curso.responsavelTecnicoNome) || CERTIFICADO_NR_ORG_NAVARRO.responsavelNome,
      responsavelTecnicoQualificacao: qualificacaoResponsavelNavarro(
        curso.responsavelTecnicoQualificacao
      ),
      organizacaoMinistrante:
        texto(curso.organizacaoMinistrante) || CERTIFICADO_NR_ORG_NAVARRO.nome,
      localRealizacao: CERTIFICADO_NR_ORG_NAVARRO.endereco,
      periodicidadeMeses: 12,
      origemValidade: "interno",
      cursoNr20: modelo.cursoNr20 ?? null,
      classeInstalacaoNr20: classe,
      horarioInicio: modelo.id === "nr06_epi" ? NR06_HORARIO_INICIO_SUGERIDO : null,
      horarioFim: modelo.id === "nr06_epi" ? NR06_HORARIO_FIM_SUGERIDO : null,
      escopoAviso: modelo.escopoAviso ?? null,
    },
  };
}

export type RegistroModeloAusente = {
  nomeTreinamento?: string | null;
  codigoNr?: string | null;
  conteudoProgramatico?: string | null;
  dataConclusao?: string | null;
  dataInicio?: string | null;
  cargaHorariaMinutos?: number | null;
  localRealizacao?: string | null;
  horarioInicio?: string | null;
  horarioFim?: string | null;
  tipoTreinamento?: TipoTreinamentoNr | null;
  modalidade?: string | null;
  instrutores?: InstrutorModelo[];
  responsavelTecnicoNome?: string | null;
  responsavelTecnicoQualificacao?: string | null;
  organizacaoMinistrante?: string | null;
  proximoTreinamentoEm?: string | null;
  periodicidadeMeses?: number | null;
  origemValidade?: string | null;
  modeloNrId?: string | null;
  cursoNr20?: string | null;
  classeInstalacaoNr20?: string | null;
};

/**
 * Só preenche colunas vazias. Não devolve data, valor, cobrança, fatura, PDF nem snapshot.
 */
export function patchRegistroAusente(
  registro: RegistroModeloAusente,
  padrao: PadraoCursoNr
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  if (!texto(registro.nomeTreinamento)) patch.nome_treinamento = padrao.nomeTreinamento;
  if (!texto(registro.codigoNr)) patch.codigo_nr = padrao.codigoNr;
  if (!texto(registro.conteudoProgramatico)) {
    patch.conteudo_programatico = padrao.conteudoProgramatico;
  }
  if (!minutosPositivos(registro.cargaHorariaMinutos)) {
    patch.carga_horaria_minutos = padrao.cargaHorariaMinutos;
  }
  if (!texto(registro.localRealizacao)) patch.local_realizacao = padrao.localRealizacao;
  if (!texto(registro.horarioInicio) && padrao.horarioInicio) {
    patch.horario_inicio = padrao.horarioInicio;
  }
  if (!texto(registro.horarioFim) && padrao.horarioFim) patch.horario_fim = padrao.horarioFim;
  if (!registro.tipoTreinamento) patch.tipo_treinamento = padrao.tipoTreinamento;
  if (!texto(registro.modalidade)) patch.modalidade = padrao.modalidade;
  const instrutoresAtuais = (registro.instrutores ?? []).filter((item) => texto(item.nome));
  if (instrutoresAtuais.length === 0) patch.instrutores = padrao.instrutores;
  if (!texto(registro.responsavelTecnicoNome)) {
    patch.responsavel_tecnico_nome = padrao.responsavelTecnicoNome;
  }
  if (!texto(registro.responsavelTecnicoQualificacao)) {
    patch.responsavel_tecnico_qualificacao = padrao.responsavelTecnicoQualificacao;
  }
  if (!texto(registro.organizacaoMinistrante)) {
    patch.organizacao_ministrante = padrao.organizacaoMinistrante;
  }
  if (registro.periodicidadeMeses == null || registro.periodicidadeMeses <= 0) {
    patch.periodicidade_meses = padrao.periodicidadeMeses;
  }
  if (!texto(registro.origemValidade)) patch.origem_validade = padrao.origemValidade;
  if (!texto(registro.modeloNrId)) patch.modelo_nr_id = padrao.modeloNrId;
  if (!texto(registro.cursoNr20) && padrao.cursoNr20) patch.curso_nr20 = padrao.cursoNr20;
  if (!texto(registro.classeInstalacaoNr20) && padrao.classeInstalacaoNr20) {
    patch.classe_instalacao_nr20 = padrao.classeInstalacaoNr20;
  }
  if (!texto(registro.proximoTreinamentoEm)) {
    const base = texto(registro.dataConclusao) || texto(registro.dataInicio);
    const proximo = calcularProximoTreinamento(base, padrao.periodicidadeMeses);
    if (proximo) patch.proximo_treinamento_em = proximo;
  }
  return patch;
}

export function patchCatalogoAusente(
  curso: EntradaCursoModelo,
  padrao: PadraoCursoNr
): Record<string, unknown> | null {
  const patch: Record<string, unknown> = {};
  if (!codigoNrEmTexto(curso.codigo)) patch.codigo = padrao.codigoNr;
  if (!texto(curso.tituloTreinamento)) patch.titulo_treinamento = padrao.nomeTreinamento;
  if (!texto(curso.conteudoProgramatico)) patch.conteudo_programatico = padrao.conteudoProgramatico;
  if (!minutosPositivos(curso.cargaHorariaMinutos)) {
    patch.carga_horaria_minutos = padrao.cargaHorariaMinutos;
  }
  if (!texto(curso.modalidade)) patch.modalidade = padrao.modalidade;
  if (!curso.tipoTreinamento) patch.tipo_treinamento = padrao.tipoTreinamento;
  const instrutores = (curso.instrutores ?? []).filter((item) => texto(item.nome) && texto(item.qualificacao));
  if (instrutores.length === 0) patch.instrutores = padrao.instrutores;
  if (!texto(curso.responsavelTecnicoNome)) {
    patch.responsavel_tecnico_nome = padrao.responsavelTecnicoNome;
  }
  if (!texto(curso.responsavelTecnicoQualificacao)) {
    patch.responsavel_tecnico_qualificacao = padrao.responsavelTecnicoQualificacao;
  }
  if (!texto(curso.organizacaoMinistrante)) {
    patch.organizacao_ministrante = padrao.organizacaoMinistrante;
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

export const CAMPOS_PRESERVADOS_NO_REGISTRO = [
  "data_inicio",
  "data_conclusao",
  "valor_cobrado_centavos",
  "valor_catalogo_centavos",
  "situacao_financeira",
  "fatura_ativa_id",
  "snapshot",
  "arquivo_gerado_path",
  "arquivo_assinado_path",
  "arquivo_externo_path",
  "numero_certificado",
  "emitido_em",
  "vencimento_em",
] as const;
