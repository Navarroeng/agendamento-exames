import { isAgendamentoCancelado } from "@/lib/contrato-agendamentos";
import { normalizeCpfDigits } from "@/lib/cpf";
import { formatHorarioDisplay } from "@/lib/format-datetime";
import {
  alocacaoEmAndamento,
  type AlocacaoRegistro,
  type ObraRegistro,
  type PlataformaRegistro,
  type RequisitoRegistro,
} from "@/lib/gestao-plataformas";
import type { AgendamentoFontePortal, PeriodicoPortal } from "@/lib/portal-agrovias-consulta";
import {
  contagemEquipeObraDocumental,
  type EstadoConfigExigenciasRh,
} from "@/lib/colaborador-exigencias-rh";
import {
  montarPendenciasCategoriasRh,
  type DocumentoRhPendenciaFonte,
} from "@/lib/portal-documentos-pendentes";

export type PessoaVisaoFonte = {
  id: string;
  nome: string;
  situacao: "ativo" | "demitido";
  cpfDigits: string;
  cargo?: string;
};

export type DocumentoRhVisaoFonte = DocumentoRhPendenciaFonte;

export type CertificadoVisaoFonte = {
  id: string;
  colaboradorId: string;
  validade: string | null;
  cursoNome: string;
};

export type AbaVisao = "agendamentos" | "cursos" | "rh";

export type PendenciaVisao = {
  id: string;
  titulo: string;
  contexto: string;
  situacao: string;
  colaboradorId: string | null;
  obraId: string | null;
  aba: AbaVisao | null;
  origem?: "categoria_rh" | "solicitacao_rh" | "requisito";
  origemLabel?: string;
};

export type ExameVisao = {
  id: string;
  colaborador: string;
  colaboradorId: string | null;
  tipoExame: string;
  situacao: "Programado" | "Agendado";
  /** Calendário YYYY-MM-DD (America/Sao_Paulo), sem deslocar fuso. */
  data: string;
  horario: string | null;
};

export type GrupoExamesVisao = {
  data: string;
  exames: ExameVisao[];
};

const MESES_EXTENSO = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
] as const;

const DIAS_SEMANA = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
] as const;

/** Interpreta YYYY-MM-DD como data de calendário, sem timezone do navegador. */
export function partesDataCalendarioIso(iso: string): {
  ano: number;
  mes: number;
  dia: number;
  diaSemana: number;
} | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return null;
  const ano = Number(match[1]);
  const mes = Number(match[2]);
  const dia = Number(match[3]);
  if (!ano || mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  const utc = new Date(Date.UTC(ano, mes - 1, dia, 12, 0, 0));
  if (utc.getUTCFullYear() !== ano || utc.getUTCMonth() !== mes - 1 || utc.getUTCDate() !== dia) {
    return null;
  }
  return { ano, mes, dia, diaSemana: utc.getUTCDay() };
}

export function rotuloCabecalhoGrupoExame(iso: string): {
  dia: string;
  mesAno: string;
  diaSemana: string;
} | null {
  const partes = partesDataCalendarioIso(iso);
  if (!partes) return null;
  return {
    dia: String(partes.dia),
    mesAno: `${MESES_EXTENSO[partes.mes - 1]} ${partes.ano}`,
    diaSemana: DIAS_SEMANA[partes.diaSemana] ?? "",
  };
}

export function agruparExamesVisaoPorData(exames: readonly ExameVisao[]): GrupoExamesVisao[] {
  const mapa = new Map<string, ExameVisao[]>();
  for (const exame of exames) {
    const lista = mapa.get(exame.data) ?? [];
    lista.push(exame);
    mapa.set(exame.data, lista);
  }
  return Array.from(mapa.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([data, itens]) => ({
      data,
      exames: [...itens].sort(
        (a, b) =>
          (a.horario ?? "99:99").localeCompare(b.horario ?? "99:99") ||
          a.colaborador.localeCompare(b.colaborador, "pt-BR") ||
          a.id.localeCompare(b.id)
      ),
    }));
}

/** Limita pela quantidade de itens sem cortar um dia no meio. */
export function limitarGruposExamesVisao(
  grupos: readonly GrupoExamesVisao[],
  limite: number
): { visiveis: GrupoExamesVisao[]; ocultos: number } {
  if (grupos.length === 0) return { visiveis: [], ocultos: 0 };
  if (limite <= 0) {
    return { visiveis: [], ocultos: grupos.reduce((n, grupo) => n + grupo.exames.length, 0) };
  }
  const visiveis: GrupoExamesVisao[] = [];
  let total = 0;
  for (const grupo of grupos) {
    if (visiveis.length > 0 && total + grupo.exames.length > limite) break;
    visiveis.push(grupo);
    total += grupo.exames.length;
  }
  const ocultos = grupos.slice(visiveis.length).reduce((n, grupo) => n + grupo.exames.length, 0);
  return { visiveis, ocultos };
}

export type ObraEquipeVisao = {
  id: string;
  nome: string;
  plataforma: string;
  vinculados: number;
  liberados: number;
  aguardando: number;
};

export type VisaoPortalAgrovias = {
  hoje: string;
  colaboradoresAtivos: number | null;
  /** Total de obras cadastradas (não excluídas) da empresa. */
  obrasCadastradas: number | null;
  /** Alias de obrasCadastradas (compatibilidade com payload antigo). */
  obrasAndamento: number | null;
  documentosPendentes: number | null;
  pendencias: PendenciaVisao[] | null;
  exames: ExameVisao[] | null;
  obras: ObraEquipeVisao[] | null;
};

function textoComparavel(valor: string): string {
  return valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim()
    .replace(/\s+/g, " ");
}

function dataIso(valor: string | null | undefined): string | null {
  const texto = String(valor ?? "").trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(texto) ? texto : null;
}

function horarioCurto(valor: string | null | undefined): string | null {
  if (!valor) return null;
  const texto = formatHorarioDisplay(valor).slice(0, 5);
  return /^\d{2}:\d{2}$/.test(texto) ? texto : null;
}

function indicePessoas(pessoas: readonly PessoaVisaoFonte[]) {
  const porId = new Map(pessoas.map((pessoa) => [pessoa.id, pessoa.nome]));
  const porCpf = new Map<string, string>();
  const porNome = new Map<string, string[]>();
  for (const pessoa of pessoas) {
    const cpf = normalizeCpfDigits(pessoa.cpfDigits);
    if (cpf && !porCpf.has(cpf)) porCpf.set(cpf, pessoa.id);
    const nome = textoComparavel(pessoa.nome);
    if (!nome) continue;
    const ids = porNome.get(nome) ?? [];
    ids.push(pessoa.id);
    porNome.set(nome, ids);
  }
  return {
    nome(id: string | null): string {
      if (!id) return "Colaborador";
      return porId.get(id) ?? "Colaborador";
    },
    resolver(cpf: string | null | undefined, nome: string | null | undefined): string | null {
      const documento = normalizeCpfDigits(cpf);
      if (documento && porCpf.has(documento)) return porCpf.get(documento) ?? null;
      const chave = textoComparavel(nome ?? "");
      const ids = chave ? porNome.get(chave) ?? [] : [];
      return ids.length === 1 ? ids[0] : null;
    },
  };
}

function indexarDocumentosPorColaborador(
  documentos: readonly DocumentoRhVisaoFonte[]
): Map<string, DocumentoRhVisaoFonte[]> {
  const mapa = new Map<string, DocumentoRhVisaoFonte[]>();
  for (const doc of documentos) {
    const lista = mapa.get(doc.colaboradorId) ?? [];
    lista.push(doc);
    mapa.set(doc.colaboradorId, lista);
  }
  return mapa;
}

function montarPendencias(params: {
  documentosRh: readonly DocumentoRhVisaoFonte[];
  colaboradores: readonly PessoaVisaoFonte[];
  pessoas: ReturnType<typeof indicePessoas>;
  estadoExigencias: EstadoConfigExigenciasRh;
}): PendenciaVisao[] {
  // Card e lista: só exigências RH ativas sem anexo (ativos), sem SST/solicitações avulsas.
  const categorias = montarPendenciasCategoriasRh({
    colaboradores: params.colaboradores.map((pessoa) => ({
      id: pessoa.id,
      nome: pessoa.nome,
      cargo: pessoa.cargo ?? "",
      situacao: pessoa.situacao,
      cpfDigits: pessoa.cpfDigits,
    })),
    documentosRh: params.documentosRh,
    estadoExigencias: params.estadoExigencias,
  });

  return categorias
    .map((item) => ({
      id: item.id,
      titulo: item.titulo,
      contexto: params.pessoas.nome(item.colaboradorId),
      situacao: item.situacao,
      colaboradorId: item.colaboradorId,
      obraId: null,
      aba: "rh" as const,
      origem: item.origem,
      origemLabel: item.origemLabel,
    }))
    .sort(
      (a, b) =>
        a.titulo.localeCompare(b.titulo, "pt-BR") ||
        a.contexto.localeCompare(b.contexto, "pt-BR") ||
        a.id.localeCompare(b.id)
    );
}


function montarExames(params: {
  hoje: string;
  periodicos: readonly PeriodicoPortal[];
  agendamentos: readonly AgendamentoFontePortal[];
  pessoas: ReturnType<typeof indicePessoas>;
}): ExameVisao[] {
  const ocupados = new Set(
    params.periodicos.flatMap((linha) => (linha.agendamentoId ? [linha.agendamentoId] : []))
  );
  const linhas: ExameVisao[] = [];
  for (const periodico of params.periodicos) {
    const data = dataIso(periodico.situacao === "Agendado" ? periodico.data : periodico.previsao);
    if (!data || data < params.hoje) continue;
    linhas.push({
      id: `pf:${periodico.id}`,
      colaborador: periodico.colaborador.trim() || "Colaborador",
      colaboradorId: params.pessoas.resolver(periodico.colaboradorCpf, periodico.colaborador),
      tipoExame: periodico.tipoExame.trim() || "Exame",
      situacao: periodico.situacao,
      data,
      horario: periodico.situacao === "Agendado" ? horarioCurto(periodico.horario) : null,
    });
  }
  for (const agendamento of params.agendamentos) {
    if (ocupados.has(agendamento.id) || isAgendamentoCancelado(agendamento.status)) continue;
    const data = dataIso(agendamento.data);
    if (!data || data < params.hoje) continue;
    linhas.push({
      id: `ag:${agendamento.id}`,
      colaborador: agendamento.colaborador?.trim() || "Colaborador",
      colaboradorId: params.pessoas.resolver(agendamento.colaboradorCpf, agendamento.colaborador),
      tipoExame: agendamento.aso?.trim() || "Exame",
      situacao: "Agendado",
      data,
      horario: horarioCurto(agendamento.horario),
    });
  }
  return linhas.sort(
    (a, b) =>
      a.data.localeCompare(b.data) ||
      (a.horario ?? "99:99").localeCompare(b.horario ?? "99:99") ||
      a.colaborador.localeCompare(b.colaborador, "pt-BR") ||
      a.id.localeCompare(b.id)
  );
}

function nomePlataforma(
  obra: ObraRegistro,
  plataformas: readonly PlataformaRegistro[] | null
): string {
  if (!obra.plataformaId) return "Sem plataforma";
  return plataformas?.find((plataforma) => plataforma.id === obra.plataformaId)?.nome ?? "Plataforma";
}

export function montarVisaoPortal(params: {
  hoje: string;
  colaboradores: readonly PessoaVisaoFonte[] | null;
  obras: readonly ObraRegistro[] | null;
  plataformas: readonly PlataformaRegistro[] | null;
  alocacoes: readonly AlocacaoRegistro[] | null;
  requisitos: readonly RequisitoRegistro[] | null;
  documentosRh: readonly DocumentoRhVisaoFonte[] | null;
  estadoExigencias: EstadoConfigExigenciasRh;
  periodicos: readonly PeriodicoPortal[] | null;
  agendamentos: readonly AgendamentoFontePortal[] | null;
}): VisaoPortalAgrovias {
  const pessoas = indicePessoas(params.colaboradores ?? []);
  const alocacoes = params.alocacoes;
  const obrasFonte = params.obras;
  const docsPorColaborador = indexarDocumentosPorColaborador(params.documentosRh ?? []);
  const obras =
    obrasFonte !== null && alocacoes !== null && params.documentosRh !== null
      ? obrasFonte
          .flatMap((obra) => {
            if (!alocacoes.some((alocacao) => alocacao.obraId === obra.id && alocacaoEmAndamento(alocacao, params.hoje))) {
              return [];
            }
            const equipe = contagemEquipeObraDocumental({
              obraId: obra.id,
              alocacoes,
              hoje: params.hoje,
              estadoExigencias: params.estadoExigencias,
              documentosPorColaborador: docsPorColaborador,
            });
            return [{
              id: obra.id,
              nome: obra.nome,
              plataforma: nomePlataforma(obra, params.plataformas),
              vinculados: equipe.vinculados,
              liberados: equipe.liberados,
              aguardando: equipe.aguardando,
            }];
          })
          .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR") || a.id.localeCompare(b.id))
      : null;
  const configOk = params.estadoExigencias.status === "ok";
  const pendencias =
    params.documentosRh !== null && params.colaboradores !== null && configOk
      ? montarPendencias({
          documentosRh: params.documentosRh,
          colaboradores: params.colaboradores,
          pessoas,
          estadoExigencias: params.estadoExigencias,
        })
      : null;
  const exames =
    params.periodicos !== null && params.agendamentos !== null
      ? montarExames({
          hoje: params.hoje,
          periodicos: params.periodicos,
          agendamentos: params.agendamentos,
          pessoas,
        })
      : null;
  const obrasCadastradas = obrasFonte ? obrasFonte.length : null;
  return {
    hoje: params.hoje,
    colaboradoresAtivos: params.colaboradores
      ? new Set(params.colaboradores.filter((pessoa) => pessoa.situacao === "ativo").map((pessoa) => pessoa.id)).size
      : null,
    obrasCadastradas,
    obrasAndamento: obrasCadastradas,
    documentosPendentes: pendencias ? pendencias.length : null,
    pendencias,
    exames,
    obras,
  };
}
