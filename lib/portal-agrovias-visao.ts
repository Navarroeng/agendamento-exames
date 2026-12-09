import { isAgendamentoCancelado } from "@/lib/contrato-agendamentos";
import { normalizeCpfDigits } from "@/lib/cpf";
import { formatHorarioDisplay } from "@/lib/format-datetime";
import {
  alocacaoEmAndamento,
  liberacoesVigentes,
  requisitoVenceNaJanela,
  type AlocacaoRegistro,
  type LiberacaoRegistro,
  type ObraRegistro,
  type PlataformaRegistro,
  type RequisitoRegistro,
  type TipoRequisito,
} from "@/lib/gestao-plataformas";
import type { AgendamentoFontePortal, PeriodicoPortal } from "@/lib/portal-agrovias-consulta";
import {
  montarPendenciasCategoriasRh,
  montarPendenciasRequisitosDocumentais,
  montarPendenciasSolicitacoesAvulsas,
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
  data: string;
  horario: string | null;
};

export type ObraEquipeVisao = {
  id: string;
  nome: string;
  plataforma: string;
  vinculados: number;
  liberados: number;
  aguardando: number;
};

export type VencimentoVisao = {
  id: string;
  titulo: string;
  contexto: string;
  validade: string;
  colaboradorId: string | null;
  obraId: string | null;
  aba: AbaVisao | null;
};

export type VisaoPortalAgrovias = {
  hoje: string;
  colaboradoresAtivos: number | null;
  obrasAndamento: number | null;
  documentosPendentes: number | null;
  vencimentos30: number | null;
  pendencias: PendenciaVisao[] | null;
  exames: ExameVisao[] | null;
  obras: ObraEquipeVisao[] | null;
  vencimentos: VencimentoVisao[] | null;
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

function abaDoTipo(tipo: TipoRequisito, colaboradorId: string | null): AbaVisao | null {
  if (!colaboradorId) return null;
  if (tipo === "exame") return "agendamentos";
  if (tipo === "curso") return "cursos";
  return "rh";
}

function chavePrazo(prazo: string | null, validade: string | null, hoje: string): [number, string] {
  const datas = [prazo, validade].filter((data): data is string => Boolean(data));
  const passadas = datas.filter((data) => data < hoje).sort();
  if (passadas.length > 0) return [0, passadas[0]];
  const futuras = datas.filter((data) => data >= hoje).sort();
  if (futuras.length > 0) return [1, futuras[0]];
  return [2, ""];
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

function equipeAtual(
  obraId: string,
  alocacoes: readonly AlocacaoRegistro[],
  liberacoes: readonly LiberacaoRegistro[],
  hoje: string
): { vinculados: number; liberados: number; aguardando: number } {
  const atuais = alocacoes.filter(
    (alocacao) => alocacao.obraId === obraId && alocacaoEmAndamento(alocacao, hoje)
  );
  const pessoas = new Set(atuais.map((alocacao) => alocacao.colaboradorId));
  const liberados = liberacoesVigentes({ liberacoes, alocacoes: atuais }).filter(
    (liberacao) => liberacao.obraId === obraId && pessoas.has(liberacao.colaboradorId)
  ).length;
  return {
    vinculados: pessoas.size,
    liberados,
    aguardando: Math.max(0, pessoas.size - liberados),
  };
}

function montarPendencias(params: {
  hoje: string;
  requisitos: readonly RequisitoRegistro[];
  documentosRh: readonly DocumentoRhVisaoFonte[];
  colaboradores: readonly PessoaVisaoFonte[];
  obras: readonly ObraRegistro[] | null;
  pessoas: ReturnType<typeof indicePessoas>;
}): PendenciaVisao[] {
  const obras = new Map((params.obras ?? []).map((obra) => [obra.id, obra.nome]));
  const linhas: { item: PendenciaVisao; grupo: number; data: string }[] = [];

  const categorias = montarPendenciasCategoriasRh({
    colaboradores: params.colaboradores.map((pessoa) => ({
      id: pessoa.id,
      nome: pessoa.nome,
      cargo: pessoa.cargo ?? "",
      situacao: pessoa.situacao,
      cpfDigits: pessoa.cpfDigits,
    })),
    documentosRh: params.documentosRh,
  });
  const cobertas = new Set(categorias.map((item) => `${item.colaboradorId}:${item.categoria}`));
  const solicitacoes = montarPendenciasSolicitacoesAvulsas(params.documentosRh, cobertas);
  const requisitos = montarPendenciasRequisitosDocumentais({
    requisitos: params.requisitos,
    hoje: params.hoje,
  });

  for (const item of requisitos) {
    const obraId = item.colaboradorId.startsWith("obra:")
      ? item.colaboradorId.slice("obra:".length)
      : params.requisitos.find((req) => `req:${req.id}` === item.id)?.obraId ?? null;
    const colaboradorId = item.colaboradorId.startsWith("obra:") ? null : item.colaboradorId;
    const requisito = params.requisitos.find((req) => `req:${req.id}` === item.id);
    const [grupo, data] = chavePrazo(requisito?.prazo ?? null, requisito?.validade ?? null, params.hoje);
    linhas.push({
      grupo,
      data,
      item: {
        id: item.id,
        titulo: item.titulo,
        contexto: colaboradorId ? params.pessoas.nome(colaboradorId) : obras.get(obraId ?? "") ?? "Obra",
        situacao: item.situacao,
        colaboradorId,
        obraId,
        aba: requisito ? abaDoTipo(requisito.tipo, colaboradorId) : null,
        origem: item.origem,
        origemLabel: item.origemLabel,
      },
    });
  }

  for (const item of [...categorias, ...solicitacoes]) {
    linhas.push({
      grupo: 2,
      data: "",
      item: {
        id: item.id,
        titulo: item.titulo,
        contexto: params.pessoas.nome(item.colaboradorId),
        situacao: item.situacao,
        colaboradorId: item.colaboradorId,
        obraId: null,
        aba: "rh",
        origem: item.origem,
        origemLabel: item.origemLabel,
      },
    });
  }

  return linhas
    .sort(
      (a, b) =>
        a.grupo - b.grupo ||
        a.data.localeCompare(b.data) ||
        a.item.titulo.localeCompare(b.item.titulo, "pt-BR") ||
        a.item.id.localeCompare(b.item.id)
    )
    .map((linha) => linha.item);
}


function montarVencimentos(params: {
  hoje: string;
  requisitos: readonly RequisitoRegistro[];
  certificados: readonly CertificadoVisaoFonte[];
  obras: readonly ObraRegistro[] | null;
  pessoas: ReturnType<typeof indicePessoas>;
}): VencimentoVisao[] {
  const obras = new Map((params.obras ?? []).map((obra) => [obra.id, obra.nome]));
  const certificadosJaContados = new Set(
    params.requisitos.flatMap((requisito) =>
      requisito.certificadoId && requisitoVenceNaJanela(requisito, params.hoje) ? [requisito.certificadoId] : []
    )
  );
  const linhas: VencimentoVisao[] = [];
  for (const requisito of params.requisitos) {
    if (!requisitoVenceNaJanela(requisito, params.hoje) || !requisito.validade) continue;
    linhas.push({
      id: `req:${requisito.id}`,
      titulo: requisito.titulo,
      contexto: requisito.colaboradorId
        ? params.pessoas.nome(requisito.colaboradorId)
        : obras.get(requisito.obraId) ?? "Obra",
      validade: requisito.validade,
      colaboradorId: requisito.colaboradorId,
      obraId: requisito.obraId,
      aba: abaDoTipo(requisito.tipo, requisito.colaboradorId),
    });
  }
  for (const certificado of params.certificados) {
    if (certificadosJaContados.has(certificado.id)) continue;
    const validade = dataIso(certificado.validade);
    if (!validade || !requisitoVenceNaJanela({ validade }, params.hoje)) continue;
    linhas.push({
      id: `cert:${certificado.id}`,
      titulo: certificado.cursoNome.trim() || "Curso",
      contexto: params.pessoas.nome(certificado.colaboradorId),
      validade,
      colaboradorId: certificado.colaboradorId,
      obraId: null,
      aba: "cursos",
    });
  }
  return linhas.sort(
    (a, b) => a.validade.localeCompare(b.validade) || a.titulo.localeCompare(b.titulo, "pt-BR") || a.id.localeCompare(b.id)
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
    (a, b) => a.data.localeCompare(b.data) || a.colaborador.localeCompare(b.colaborador, "pt-BR") || a.id.localeCompare(b.id)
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
  liberacoes: readonly LiberacaoRegistro[] | null;
  requisitos: readonly RequisitoRegistro[] | null;
  documentosRh: readonly DocumentoRhVisaoFonte[] | null;
  certificados: readonly CertificadoVisaoFonte[] | null;
  periodicos: readonly PeriodicoPortal[] | null;
  agendamentos: readonly AgendamentoFontePortal[] | null;
}): VisaoPortalAgrovias {
  const pessoas = indicePessoas(params.colaboradores ?? []);
  const alocacoes = params.alocacoes;
  const liberacoes = params.liberacoes;
  const obrasFonte = params.obras;
  const obras =
    obrasFonte !== null && alocacoes !== null && liberacoes !== null
      ? obrasFonte
          .flatMap((obra) => {
            if (!alocacoes.some((alocacao) => alocacao.obraId === obra.id && alocacaoEmAndamento(alocacao, params.hoje))) {
              return [];
            }
            const equipe = equipeAtual(obra.id, alocacoes, liberacoes, params.hoje);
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
  const pendencias =
    params.requisitos !== null && params.documentosRh !== null && params.colaboradores !== null
      ? montarPendencias({
          hoje: params.hoje,
          requisitos: params.requisitos,
          documentosRh: params.documentosRh,
          colaboradores: params.colaboradores,
          obras: params.obras,
          pessoas,
        })
      : null;
  const vencimentos =
    params.requisitos !== null && params.certificados !== null
      ? montarVencimentos({
          hoje: params.hoje,
          requisitos: params.requisitos,
          certificados: params.certificados,
          obras: params.obras,
          pessoas,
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
  return {
    hoje: params.hoje,
    colaboradoresAtivos: params.colaboradores
      ? new Set(params.colaboradores.filter((pessoa) => pessoa.situacao === "ativo").map((pessoa) => pessoa.id)).size
      : null,
    obrasAndamento: obras ? obras.length : null,
    documentosPendentes: pendencias ? pendencias.length : null,
    vencimentos30: vencimentos ? vencimentos.length : null,
    pendencias,
    exames,
    obras,
    vencimentos,
  };
}
