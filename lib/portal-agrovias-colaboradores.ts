import { normalizeCpfDigits } from "@/lib/cpf";
import {
  FILTRO_SEM_PLATAFORMA,
  liberacoesVigentes,
  obraCabeNoFiltroPlataforma,
  obrasAnterioresDoColaborador,
  situacaoPeriodoAlocacao,
  type AlocacaoRegistro,
  type LiberacaoRegistro,
  type ObraRegistro,
  type PlataformaRegistro,
  type SituacaoPeriodoAlocacao,
} from "@/lib/gestao-plataformas";

export const FILTRO_SEM_OBRA_ATUAL = "sem-obra-atual";
export const TAMANHO_PAGINA_COLABORADORES = 30;

export type SituacaoColaboradorPortal = "ativo" | "demitido";
export type SituacaoAlocacaoPortal =
  | ""
  | "em_andamento"
  | "termino_previsto"
  | "encerrada"
  | "sem_obra"
  | "liberado";

export const SITUACAO_COLABORADOR_OPCOES: { id: SituacaoColaboradorPortal; label: string }[] = [
  { id: "ativo", label: "Ativo" },
  { id: "demitido", label: "Demitido" },
];

export const SITUACAO_ALOCACAO_OPCOES: { id: Exclude<SituacaoAlocacaoPortal, "">; label: string }[] = [
  { id: "em_andamento", label: "Em andamento" },
  { id: "termino_previsto", label: "Término previsto" },
  { id: "encerrada", label: "Encerrada" },
  { id: "sem_obra", label: "Sem obra vinculada" },
  { id: "liberado", label: "Liberados" },
];

export type VinculoColaboradorPortal = {
  id: string;
  obraId: string;
  obra: string;
  plataformaId: string | null;
  plataforma: string | null;
  situacao: SituacaoPeriodoAlocacao;
};

export type ColaboradorListaPortal = {
  id: string;
  nome: string;
  cargo: string;
  situacao: SituacaoColaboradorPortal;
  situacaoLabel: string;
  cpf: string;
  liberado: boolean;
  atuais: VinculoColaboradorPortal[];
  historico: VinculoColaboradorPortal[];
  anteriores: number;
};

export type OpcoesFiltroColaboradorPortal = {
  plataformas: { id: string; nome: string }[];
  obras: { id: string; nome: string; plataformaId: string | null }[];
};

export type FiltroColaboradorPortal = {
  busca: string;
  plataformaId: string;
  obraId: string;
  situacaoColaborador: "" | SituacaoColaboradorPortal;
  situacaoAlocacao: SituacaoAlocacaoPortal;
  incluirHistorico: boolean;
};

export const FILTRO_COLABORADOR_VAZIO: FiltroColaboradorPortal = {
  busca: "",
  plataformaId: "",
  obraId: "",
  situacaoColaborador: "",
  situacaoAlocacao: "",
  incluirHistorico: false,
};

export type ColaboradorFiltradoPortal = ColaboradorListaPortal & {
  historicoEncontrado: VinculoColaboradorPortal[];
};

function normalizarBusca(valor: string): string {
  return valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function contemBusca(texto: string, busca: string): boolean {
  if (!busca.trim()) return true;
  return normalizarBusca(texto).includes(normalizarBusca(busca));
}

function cpfConfere(cpf: string, busca: string): boolean {
  const digits = normalizeCpfDigits(busca);
  if (!digits || !cpf) return false;
  return cpf.includes(digits);
}

export function etiquetaObraPortal(obra: string, plataforma: string | null): string {
  return plataforma ? `${obra} · ${plataforma}` : obra;
}

export function textoSemObraAtual(anteriores: number): string {
  if (anteriores > 0) {
    return `Sem obra atual · ${anteriores} ${anteriores === 1 ? "obra anterior" : "obras anteriores"}`;
  }
  return "Sem obra vinculada";
}

/** Texto curto para a coluna Obra atual (sem juntar endereço/plataforma na mesma etiqueta). */
export function rotuloSemObraAtualPortal(): string {
  return "Sem obra atual";
}

export function textoHistoricoObrasPortal(anteriores: number): string | null {
  if (anteriores <= 0) return null;
  return anteriores === 1 ? "1 obra anterior" : `${anteriores} obras anteriores`;
}

export function resumoObrasAtuaisPortal(atuais: readonly VinculoColaboradorPortal[]): {
  principal: VinculoColaboradorPortal | null;
  extras: VinculoColaboradorPortal[];
  extrasLabel: string | null;
} {
  if (atuais.length === 0) {
    return { principal: null, extras: [], extrasLabel: null };
  }
  const [principal, ...extras] = atuais;
  return {
    principal,
    extras,
    extrasLabel: extras.length > 0 ? `+${extras.length} ${extras.length === 1 ? "obra" : "obras"}` : null,
  };
}

/** Situação do colaborador só quando a lista mistura ativos e desligados. */
export function exibirSituacaoColaboradorPortal(
  filtroSituacao: "" | SituacaoColaboradorPortal
): boolean {
  return filtroSituacao === "";
}

export function montarColaboradoresPortal(params: {
  colaboradores: readonly {
    id: string;
    nome: string;
    cargo: string;
    situacao: SituacaoColaboradorPortal;
    situacaoLabel: string;
    cpfDigits: string;
  }[];
  alocacoes: readonly AlocacaoRegistro[];
  obras: readonly ObraRegistro[];
  plataformas: readonly PlataformaRegistro[];
  liberacoes: readonly LiberacaoRegistro[];
  hoje: string;
}): { colaboradores: ColaboradorListaPortal[]; opcoes: OpcoesFiltroColaboradorPortal } {
  const obrasPorId = new Map(params.obras.map((obra) => [obra.id, obra]));
  const plataformasPorId = new Map(params.plataformas.map((plataforma) => [plataforma.id, plataforma.nome]));
  const liberados = new Set(
    liberacoesVigentes({ liberacoes: params.liberacoes, alocacoes: params.alocacoes }).map(
      (item) => `${item.obraId}:${item.colaboradorId}`
    )
  );
  const colaboradores = params.colaboradores.map((pessoa) => {
    const vinculos = params.alocacoes
      .filter((alocacao) => alocacao.colaboradorId === pessoa.id)
      .map((alocacao) => vinculoDe(alocacao, obrasPorId, plataformasPorId, params.hoje));
    const atuais = vinculos.filter((vinculo) => vinculo.situacao !== "encerrada");
    return {
      id: pessoa.id,
      nome: pessoa.nome,
      cargo: pessoa.cargo,
      situacao: pessoa.situacao,
      situacaoLabel: pessoa.situacaoLabel,
      cpf: normalizeCpfDigits(pessoa.cpfDigits),
      liberado: atuais.some((vinculo) => liberados.has(`${vinculo.obraId}:${pessoa.id}`)),
      atuais,
      historico: vinculos.filter((vinculo) => vinculo.situacao === "encerrada"),
      anteriores: obrasAnterioresDoColaborador({
        colaboradorId: pessoa.id,
        alocacoes: params.alocacoes,
        hoje: params.hoje,
      }),
    };
  });
  return {
    colaboradores,
    opcoes: {
      plataformas: params.plataformas.map((plataforma) => ({ id: plataforma.id, nome: plataforma.nome })),
      obras: params.obras.map((obra) => ({
        id: obra.id,
        nome: obra.nome,
        plataformaId: obra.plataformaId,
      })),
    },
  };
}

function vinculoDe(
  alocacao: AlocacaoRegistro,
  obras: ReadonlyMap<string, ObraRegistro>,
  plataformas: ReadonlyMap<string, string>,
  hoje: string
): VinculoColaboradorPortal {
  const obra = obras.get(alocacao.obraId);
  const plataformaId = obra?.plataformaId ?? null;
  return {
    id: alocacao.id,
    obraId: alocacao.obraId,
    obra: obra?.nome ?? "Obra",
    plataformaId,
    plataforma: plataformaId ? plataformas.get(plataformaId) ?? "Plataforma" : null,
    situacao: situacaoPeriodoAlocacao(alocacao, hoje),
  };
}

export function obrasDoFiltroPortal(
  obras: readonly { id: string; nome: string; plataformaId: string | null }[],
  plataformaId: string
) {
  return obras.filter((obra) => obraCabeNoFiltroPlataforma(obra.plataformaId, plataformaId));
}

export function contarFiltrosColaboradorPortal(filtro: FiltroColaboradorPortal): number {
  return (
    Number(Boolean(filtro.busca.trim())) +
    Number(Boolean(filtro.plataformaId)) +
    Number(Boolean(filtro.obraId)) +
    Number(Boolean(filtro.situacaoColaborador)) +
    Number(Boolean(filtro.situacaoAlocacao)) +
    Number(filtro.incluirHistorico)
  );
}

function identidadeConfere(pessoa: ColaboradorListaPortal, busca: string): boolean {
  if (!busca.trim()) return true;
  return contemBusca(`${pessoa.nome} ${pessoa.cargo}`, busca) || cpfConfere(pessoa.cpf, busca);
}

function vinculoConfere(
  vinculo: VinculoColaboradorPortal,
  filtro: FiltroColaboradorPortal,
  buscaIdentidade: boolean
): boolean {
  if (
    filtro.obraId &&
    filtro.obraId !== FILTRO_SEM_OBRA_ATUAL &&
    vinculo.obraId !== filtro.obraId
  ) {
    return false;
  }
  if (
    filtro.plataformaId &&
    !obraCabeNoFiltroPlataforma(vinculo.plataformaId, filtro.plataformaId)
  ) {
    return false;
  }
  if (buscaIdentidade || !filtro.busca.trim()) return true;
  return contemBusca(`${vinculo.obra} ${vinculo.plataforma ?? ""}`, filtro.busca);
}

function passaSituacao(pessoa: ColaboradorListaPortal, filtro: FiltroColaboradorPortal): boolean {
  if (filtro.situacaoColaborador && pessoa.situacao !== filtro.situacaoColaborador) return false;
  if (filtro.situacaoAlocacao === "sem_obra") return pessoa.atuais.length === 0;
  if (filtro.situacaoAlocacao === "liberado") return pessoa.liberado;
  if (filtro.situacaoAlocacao === "em_andamento" || filtro.situacaoAlocacao === "termino_previsto") {
    return pessoa.atuais.some((vinculo) => vinculo.situacao === filtro.situacaoAlocacao);
  }
  if (filtro.situacaoAlocacao === "encerrada") return pessoa.historico.length > 0;
  return true;
}

function passaVinculo(pessoa: ColaboradorListaPortal, filtro: FiltroColaboradorPortal): boolean {
  const buscaIdentidade = identidadeConfere(pessoa, filtro.busca);
  const conjunto = filtro.incluirHistorico ? [...pessoa.atuais, ...pessoa.historico] : pessoa.atuais;
  if (filtro.obraId === FILTRO_SEM_OBRA_ATUAL) {
    if (pessoa.atuais.length > 0) return false;
    if (!filtro.plataformaId) return buscaIdentidade || !filtro.busca.trim();
    if (!filtro.incluirHistorico) return false;
    return pessoa.historico.some((vinculo) => vinculoConfere(vinculo, filtro, buscaIdentidade));
  }
  const restringeVinculo = Boolean(filtro.plataformaId || filtro.obraId);
  if (!restringeVinculo) {
    if (!filtro.busca.trim()) return true;
    if (buscaIdentidade) return true;
    return conjunto.some((vinculo) => vinculoConfere(vinculo, filtro, false));
  }
  return conjunto.some((vinculo) => vinculoConfere(vinculo, filtro, buscaIdentidade));
}

function historicoEncontrado(
  pessoa: ColaboradorListaPortal,
  filtro: FiltroColaboradorPortal
): VinculoColaboradorPortal[] {
  const consultaHistorico = filtro.incluirHistorico || filtro.situacaoAlocacao === "encerrada";
  if (!consultaHistorico) return [];
  const buscaIdentidade = identidadeConfere(pessoa, filtro.busca);
  const restringeObra = Boolean(filtro.plataformaId || (filtro.obraId && filtro.obraId !== FILTRO_SEM_OBRA_ATUAL));
  const buscaDependeDoVinculo = Boolean(filtro.busca.trim()) && !buscaIdentidade;
  if (
    filtro.situacaoAlocacao !== "encerrada" &&
    !restringeObra &&
    !buscaDependeDoVinculo
  ) {
    return [];
  }
  const atuaisExplicam = pessoa.atuais.some((vinculo) =>
    vinculoConfere(vinculo, filtro, buscaIdentidade || !buscaDependeDoVinculo)
  );
  if (filtro.situacaoAlocacao !== "encerrada" && atuaisExplicam) return [];
  const vistos = new Set<string>();
  return pessoa.historico.filter((vinculo) => {
    const explica = vinculoConfere(
      vinculo,
      filtro,
      filtro.situacaoAlocacao === "encerrada" ? !buscaDependeDoVinculo : buscaIdentidade || !buscaDependeDoVinculo
    );
    if (!explica || vistos.has(vinculo.obraId)) return false;
    vistos.add(vinculo.obraId);
    return true;
  });
}

export function filtrarColaboradoresPortal(
  colaboradores: readonly ColaboradorListaPortal[],
  filtro: FiltroColaboradorPortal
): ColaboradorFiltradoPortal[] {
  return colaboradores.flatMap((pessoa) => {
    if (!passaSituacao(pessoa, filtro) || !passaVinculo(pessoa, filtro)) return [];
    return [{ ...pessoa, historicoEncontrado: historicoEncontrado(pessoa, filtro) }];
  });
}

export function paginarColaboradoresPortal<T>(itens: readonly T[], pagina: number, tamanho: number): T[] {
  const indice = Math.max(0, Math.trunc(pagina) - 1) * tamanho;
  return itens.slice(indice, indice + tamanho);
}

export { FILTRO_SEM_PLATAFORMA };

export type DocumentacaoListaPortal = "liberado" | "pendente";

/**
 * Converte a regra canônica `colaboradorDocumentacaoLiberada` para o selo da lista.
 * `null` = configuração/dados indisponíveis — a UI não deve mostrar Liberado.
 */
export function statusDocumentacaoListaPortal(
  liberado: boolean | null
): DocumentacaoListaPortal | null {
  if (liberado === null) return null;
  return liberado ? "liberado" : "pendente";
}
