import { isAgendamentoCancelado } from "@/lib/contrato-agendamentos";
import { isValidCPF, normalizeCpfDigits } from "@/lib/cpf";
import { formatHorarioDisplay } from "@/lib/format-datetime";
import {
  isOrdemChegadaPortal,
  rotuloLocalPortal,
  type EnderecoClinicaPortal,
} from "@/lib/portal-agrovias-agendamentos";
import type { AgendamentoFontePortal } from "@/lib/portal-agrovias-consulta";
import type { ExameVisao } from "@/lib/portal-agrovias-visao";

export type AbaAgendamentosPortal = "proximos" | "historico";

export type AgendamentoListaPortal = {
  id: string;
  colaborador: string;
  colaboradorId: string | null;
  colaboradorCpf: string;
  tipoExame: string;
  data: string;
  horario: string | null;
  /** Bairro · São Paulo ou Cidade · UF. Nunca o nome da clínica. */
  local: string;
  /** true quando a consulta de clínicas falhou (não confundir com cadastro vazio). */
  localErro: boolean;
  /** Configuração efetiva da clínica vinculada (tipo_atendimento). */
  ordemChegada: boolean;
};

export type FiltroAgendamentosPortal = {
  dataInicio: string;
  dataFim: string;
  colaboradorId: string;
  buscaColaborador: string;
  tipoExame: string;
};

export type OpcaoColaboradorAgendamento = {
  id: string;
  nome: string;
  cpfDigits: string;
};

export const TIPOS_EXAME_OCUPACIONAL_PORTAL = [
  "Admissional",
  "Periódico",
  "Demissional",
  "Retorno ao trabalho",
  "Mudança de riscos ocupacionais",
] as const;

function isoData(valor: string | null | undefined): string | null {
  const texto = String(valor ?? "").trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(texto) ? texto : null;
}

function horarioCurto(valor: string | null | undefined): string | null {
  const bruto = String(valor ?? "").trim();
  if (!bruto) return null;
  const curto = formatHorarioDisplay(bruto).slice(0, 5);
  return /^\d{2}:\d{2}$/.test(curto) ? curto : null;
}

function textoComparavel(valor: string): string {
  return valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

function somarDiasIso(iso: string, dias: number): string {
  const [ano, mes, dia] = iso.split("-").map(Number);
  const utc = new Date(Date.UTC(ano, mes - 1, dia + dias, 12, 0, 0));
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utc.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function periodoPadraoAgendamentosPortal(
  aba: AbaAgendamentosPortal,
  hoje: string
): { dataInicio: string; dataFim: string } {
  if (aba === "proximos" || !isoData(hoje)) {
    return { dataInicio: "", dataFim: "" };
  }
  return { dataInicio: somarDiasIso(hoje, -90), dataFim: somarDiasIso(hoje, -1) };
}

function enderecoDoAgendamento(
  item: AgendamentoFontePortal,
  enderecosPorId: ReadonlyMap<string, EnderecoClinicaPortal | null>,
  enderecosPorNome: ReadonlyMap<string, EnderecoClinicaPortal | null>
): EnderecoClinicaPortal | null {
  const id = String(item.clinicaId ?? "").trim();
  if (id) {
    const porId = enderecosPorId.get(id);
    if (porId) return porId;
  }
  const nome = String(item.clinicaNome ?? "").trim();
  if (nome && enderecosPorNome.has(nome)) return enderecosPorNome.get(nome) ?? null;
  return null;
}

export function montarAgendamentosListaPortal(params: {
  agendamentos: readonly AgendamentoFontePortal[];
  pessoas: readonly OpcaoColaboradorAgendamento[];
  enderecosPorId?: ReadonlyMap<string, EnderecoClinicaPortal | null>;
  enderecosPorNome?: ReadonlyMap<string, EnderecoClinicaPortal | null>;
  erroConsultaEnderecos?: boolean;
}): AgendamentoListaPortal[] {
  const porCpf = new Map<string, string>();
  const porNome = new Map<string, string[]>();
  const enderecosPorId = params.enderecosPorId ?? new Map();
  const enderecosPorNome = params.enderecosPorNome ?? new Map();
  const erroConsulta = Boolean(params.erroConsultaEnderecos);
  for (const pessoa of params.pessoas) {
    const cpf = normalizeCpfDigits(pessoa.cpfDigits);
    if (cpf && isValidCPF(cpf) && !porCpf.has(cpf)) porCpf.set(cpf, pessoa.id);
    const nome = textoComparavel(pessoa.nome);
    if (!nome) continue;
    const ids = porNome.get(nome) ?? [];
    ids.push(pessoa.id);
    porNome.set(nome, ids);
  }

  function resolverId(cpfBruto: string | null | undefined, nomeBruto: string | null | undefined): string | null {
    const cpf = normalizeCpfDigits(cpfBruto);
    if (cpf && isValidCPF(cpf) && porCpf.has(cpf)) return porCpf.get(cpf) ?? null;
    const ids = porNome.get(textoComparavel(String(nomeBruto ?? ""))) ?? [];
    return ids.length === 1 ? ids[0] : null;
  }

  const vistos = new Set<string>();
  const linhas: AgendamentoListaPortal[] = [];
  for (const item of params.agendamentos) {
    if (!item.id || vistos.has(item.id)) continue;
    if (isAgendamentoCancelado(item.status)) continue;
    const data = isoData(item.data);
    if (!data) continue;
    vistos.add(item.id);
    const endereco = enderecoDoAgendamento(item, enderecosPorId, enderecosPorNome);
    const tinhaClinica =
      Boolean(String(item.clinicaId ?? "").trim()) || Boolean(String(item.clinicaNome ?? "").trim());
    const localErro = Boolean(erroConsulta && !endereco && tinhaClinica);
    linhas.push({
      id: item.id,
      colaborador: String(item.colaborador ?? "").trim() || "Colaborador",
      colaboradorId: resolverId(item.colaboradorCpf, item.colaborador),
      colaboradorCpf: normalizeCpfDigits(item.colaboradorCpf),
      tipoExame: String(item.aso ?? "").trim() || "Exame",
      data,
      horario: horarioCurto(item.horario),
      local: rotuloLocalPortal({ endereco, erroConsulta: localErro }),
      localErro,
      ordemChegada: isOrdemChegadaPortal(endereco),
    });
  }
  return linhas;
}

export function filtrarAgendamentosListaPortal(params: {
  linhas: readonly AgendamentoListaPortal[];
  aba: AbaAgendamentosPortal;
  hoje: string;
  filtro: FiltroAgendamentosPortal;
}): AgendamentoListaPortal[] {
  const inicio = isoData(params.filtro.dataInicio);
  const fim = isoData(params.filtro.dataFim);
  const busca = textoComparavel(params.filtro.buscaColaborador);
  const tipo = textoComparavel(params.filtro.tipoExame);
  const filtradas = params.linhas.filter((linha) => {
    if (params.aba === "proximos" && linha.data < params.hoje) return false;
    if (params.aba === "historico" && linha.data >= params.hoje) return false;
    if (inicio && linha.data < inicio) return false;
    if (fim && linha.data > fim) return false;
    if (params.filtro.colaboradorId && linha.colaboradorId !== params.filtro.colaboradorId) return false;
    if (busca && !textoComparavel(linha.colaborador).includes(busca)) return false;
    if (tipo && textoComparavel(linha.tipoExame) !== tipo) return false;
    return true;
  });
  const ordem = params.aba === "historico" ? -1 : 1;
  return [...filtradas].sort(
    (a, b) =>
      ordem * a.data.localeCompare(b.data) ||
      (a.horario ?? "99:99").localeCompare(b.horario ?? "99:99") ||
      a.colaborador.localeCompare(b.colaborador, "pt-BR") ||
      a.id.localeCompare(b.id)
  );
}

export type GrupoAgendamentosLista = {
  data: string;
  itens: AgendamentoListaPortal[];
};

export function paraExameVisao(linha: AgendamentoListaPortal): ExameVisao {
  return {
    id: `ag:${linha.id}`,
    colaborador: linha.colaborador,
    colaboradorId: linha.colaboradorId,
    tipoExame: linha.tipoExame,
    situacao: "Agendado",
    data: linha.data,
    horario: linha.horario,
  };
}

export function agruparAgendamentosListaPorData(
  linhas: readonly AgendamentoListaPortal[],
  aba: AbaAgendamentosPortal = "proximos"
): GrupoAgendamentosLista[] {
  const mapa = new Map<string, AgendamentoListaPortal[]>();
  for (const linha of linhas) {
    const lista = mapa.get(linha.data) ?? [];
    lista.push(linha);
    mapa.set(linha.data, lista);
  }
  const grupos = Array.from(mapa.entries())
    .sort(([a], [b]) => (aba === "historico" ? b.localeCompare(a) : a.localeCompare(b)))
    .map(([data, itens]) => ({
      data,
      itens: [...itens].sort(
        (a, b) =>
          (a.horario ?? "99:99").localeCompare(b.horario ?? "99:99") ||
          a.colaborador.localeCompare(b.colaborador, "pt-BR") ||
          a.id.localeCompare(b.id)
      ),
    }));
  return grupos;
}

/** Carrega mais dias sem cortar um grupo no meio. */
export function carregarMaisGruposAgendamentos(
  grupos: readonly GrupoAgendamentosLista[],
  diasVisiveis: number,
  passo = 5
): {
  grupos: GrupoAgendamentosLista[];
  diasVisiveis: number;
  temMais: boolean;
  totalItens: number;
  totalGeral: number;
} {
  const incremento = Math.max(1, passo);
  const alvo =
    diasVisiveis <= 0
      ? Math.min(grupos.length, incremento)
      : Math.min(grupos.length, diasVisiveis + incremento);
  const visiveis = grupos.slice(0, alvo);
  return {
    grupos: visiveis,
    diasVisiveis: alvo,
    temMais: alvo < grupos.length,
    totalItens: visiveis.reduce((n, g) => n + g.itens.length, 0),
    totalGeral: grupos.reduce((n, g) => n + g.itens.length, 0),
  };
}

export function horarioExibicaoAgendamento(horario: string | null | undefined): string {
  if (!horario) return "Não informado";
  return horario.replace(":", "h");
}

export function localExibicaoAgendamento(
  local: string | null | undefined,
  localErro?: boolean
): string {
  if (localErro) return "Não foi possível carregar o local";
  const texto = String(local ?? "").trim();
  return texto || "Local não informado";
}
