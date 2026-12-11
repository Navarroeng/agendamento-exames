import type { InstrutorTreinamentoNr, TipoTreinamentoNr } from "@/lib/gestao-plataforma-treinamentos";
import {
  cursoAtivo,
  type AcaoGestaoPlataformas,
  type CursoCatalogo,
} from "@/lib/gestao-plataformas";
import { formatCurrency, parseMoney } from "@/lib/money";

export type FormularioCursoNrEstado = {
  id: string | undefined;
  nome: string;
  valor: string;
  codigo: string;
  tituloTreinamento: string;
  conteudoProgramatico: string;
  cargaHorariaMinutos: string;
  cargaHorariaTeoriaMinutos: string;
  cargaHorariaPraticaMinutos: string;
  tipoTreinamento: "" | TipoTreinamentoNr;
  modalidade: string;
  periodicidadeMeses: string;
  instrutores: InstrutorTreinamentoNr[];
  responsavelTecnicoNome: string;
  responsavelTecnicoQualificacao: string;
  organizacaoMinistrante: string;
};

export const ORGANIZACAO_MINISTRANTE_PADRAO = "NAVARRO ENGENHARIA";

export function estadoInicialFormularioCursoNr(): FormularioCursoNrEstado {
  return {
    id: undefined,
    nome: "",
    valor: "",
    codigo: "",
    tituloTreinamento: "",
    conteudoProgramatico: "",
    cargaHorariaMinutos: "",
    cargaHorariaTeoriaMinutos: "",
    cargaHorariaPraticaMinutos: "",
    tipoTreinamento: "",
    modalidade: "",
    periodicidadeMeses: "",
    instrutores: [{ nome: "", qualificacao: "" }],
    responsavelTecnicoNome: "",
    responsavelTecnicoQualificacao: "",
    organizacaoMinistrante: ORGANIZACAO_MINISTRANTE_PADRAO,
  };
}

export function estadoFormularioCursoNrParaEdicao(
  curso: CursoCatalogo
): FormularioCursoNrEstado {
  return {
    id: curso.id,
    nome: curso.nome,
    valor: formatCurrency(curso.valorCentavos / 100),
    codigo: curso.codigo ?? "",
    tituloTreinamento: curso.tituloTreinamento ?? "",
    conteudoProgramatico: curso.conteudoProgramatico ?? "",
    cargaHorariaMinutos: curso.cargaHorariaMinutos ? String(curso.cargaHorariaMinutos) : "",
    cargaHorariaTeoriaMinutos: curso.cargaHorariaTeoriaMinutos
      ? String(curso.cargaHorariaTeoriaMinutos)
      : "",
    cargaHorariaPraticaMinutos: curso.cargaHorariaPraticaMinutos
      ? String(curso.cargaHorariaPraticaMinutos)
      : "",
    tipoTreinamento: curso.tipoTreinamento ?? "",
    modalidade: curso.modalidade ?? "",
    periodicidadeMeses: curso.periodicidadeMeses ? String(curso.periodicidadeMeses) : "",
    instrutores:
      curso.instrutores && curso.instrutores.length > 0
        ? curso.instrutores.map((item) => ({
            nome: item.nome,
            qualificacao: item.qualificacao,
          }))
        : [{ nome: "", qualificacao: "" }],
    responsavelTecnicoNome: curso.responsavelTecnicoNome ?? "",
    responsavelTecnicoQualificacao: curso.responsavelTecnicoQualificacao ?? "",
    organizacaoMinistrante: curso.organizacaoMinistrante || ORGANIZACAO_MINISTRANTE_PADRAO,
  };
}

export function montarAcaoSalvarCursoNr(
  form: FormularioCursoNrEstado
): Extract<AcaoGestaoPlataformas, { acao: "salvar_curso" }> {
  const centavos = Math.round(parseMoney(form.valor) * 100);
  return {
    acao: "salvar_curso",
    id: form.id,
    nome: form.nome,
    valorCentavos: centavos,
    codigo: form.codigo || null,
    tituloTreinamento: form.tituloTreinamento || null,
    conteudoProgramatico: form.conteudoProgramatico || null,
    cargaHorariaMinutos: form.cargaHorariaMinutos ? Number(form.cargaHorariaMinutos) : null,
    cargaHorariaTeoriaMinutos: form.cargaHorariaTeoriaMinutos
      ? Number(form.cargaHorariaTeoriaMinutos)
      : null,
    cargaHorariaPraticaMinutos: form.cargaHorariaPraticaMinutos
      ? Number(form.cargaHorariaPraticaMinutos)
      : null,
    tipoTreinamento: form.tipoTreinamento || null,
    modalidade: form.modalidade || null,
    periodicidadeMeses: form.periodicidadeMeses ? Number(form.periodicidadeMeses) : null,
    instrutores: form.instrutores.filter((item) => item.nome.trim()),
    responsavelTecnicoNome: form.responsavelTecnicoNome || null,
    responsavelTecnicoQualificacao: form.responsavelTecnicoQualificacao || null,
    organizacaoMinistrante: form.organizacaoMinistrante || null,
  };
}

export function filtrarCursosCatalogoNr(
  cursos: readonly CursoCatalogo[],
  mostrarInativos: boolean
): CursoCatalogo[] {
  return cursos.filter((curso) => mostrarInativos || cursoAtivo(curso));
}
