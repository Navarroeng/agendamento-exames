import { formatDateIsoToBR } from "@/lib/agendamento-datetime";
import { isAgendamentoCancelado } from "@/lib/contrato-agendamentos";
import { isValidCPF, normalizeCpfDigits } from "@/lib/cpf";
import { collectExamesComPreparo } from "@/lib/exame-preparo";
import { formatHorarioDisplay } from "@/lib/format-datetime";
import { labelDataPortal } from "@/lib/portal-agrovias-consulta";
import type { ExameRecord } from "@/lib/types";

export type AtendimentoFichaPortal = {
  id: string;
  tipo: "agendado" | "programado";
  tipoOcupacional: string;
  situacao: string;
  dataIso: string | null;
  dataLabel: string | null;
  horarioLabel: string | null;
  exames: { id: string; nome: string }[];
  endereco: string | null;
  enderecoLinhas: { linha1: string | null; linha2: string | null };
  mapaUrl: string | null;
  /** Configuração efetiva da clínica vinculada (tipo_atendimento). */
  ordemChegada: boolean;
  /** true quando a consulta de clínicas falhou (não confundir com cadastro vazio). */
  localErro: boolean;
  preparos: { nome: string; preparo: string }[];
  secao: "proximos" | "historico";
};

export type EnderecoClinicaPortal = {
  rua?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  estado?: string | null;
  cep?: string | null;
  /** Configuração da clínica: horario_agendado | ordem_chegada */
  tipoAtendimento?: string | null;
};

const SITUACAO: Record<string, string> = {
  agendado: "Agendado",
  aso_retido: "ASO retido",
};

/** Compara localidade ignorando maiúsculas, acentos e espaços extras. */
export function chaveLocalidadePortal(valor: string | null | undefined): string {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim()
    .replace(/\s+/g, " ");
}

/** Capitaliza palavras para exibição, sem inventar acentos. */
export function rotuloEnderecoPortal(valor: string | null | undefined): string {
  const bruto = String(valor ?? "").trim().replace(/\s+/g, " ");
  if (!bruto) return "";
  return bruto
    .toLocaleLowerCase("pt-BR")
    .replace(/(^|[\s./-])([a-zA-ZÀ-ÿ0-9])/g, (_, sep: string, ch: string) => `${sep}${ch.toLocaleUpperCase("pt-BR")}`);
}

export function isCidadeSaoPauloCapital(cidade: string | null | undefined): boolean {
  return chaveLocalidadePortal(cidade) === "sao paulo";
}

/** Cidades com grafia canônica na listagem (cadastro costuma vir sem acento). */
const CIDADE_EXIBICAO: Record<string, string> = {
  "sao paulo": "São Paulo",
  "sao roque": "São Roque",
};

export function cidadeExibicaoPortal(cidade: string | null | undefined): string {
  const bruto = String(cidade ?? "").trim();
  if (!bruto) return "";
  const canon = CIDADE_EXIBICAO[chaveLocalidadePortal(bruto)];
  return canon || rotuloEnderecoPortal(bruto);
}

export function formatCepPortal(cep: string | null | undefined): string | null {
  const digits = String(cep ?? "").replace(/\D/g, "");
  if (digits.length === 8) return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  const bruto = String(cep ?? "").trim();
  return bruto || null;
}

export function isOrdemChegadaPortal(
  endereco: Pick<EnderecoClinicaPortal, "tipoAtendimento"> | null | undefined
): boolean {
  return String(endereco?.tipoAtendimento ?? "").trim() === "ordem_chegada";
}

export function linhasEnderecoAtendimentoPortal(
  endereco: EnderecoClinicaPortal | null | undefined
): { linha1: string | null; linha2: string | null } {
  if (!endereco) return { linha1: null, linha2: null };
  const rua = rotuloEnderecoPortal(endereco.rua);
  const numero = String(endereco.numero ?? "").trim();
  const complemento = String(endereco.complemento ?? "").trim();
  const bairro = rotuloEnderecoPortal(endereco.bairro);
  const cidade = cidadeExibicaoPortal(endereco.cidade);
  const estado = String(endereco.estado ?? "").trim().toUpperCase();
  const cidadeUf =
    cidade && estado ? `${cidade}/${estado}` : cidade || estado || null;
  const cep = formatCepPortal(endereco.cep);
  const linha1 = [rua || null, numero || null, complemento || null].filter(Boolean).join(", ");
  const linha2 = [bairro || null, cidadeUf, cep ? `CEP ${cep}` : null].filter(Boolean).join(" — ");
  return { linha1: linha1 || null, linha2: linha2 || null };
}

export function formatarEnderecoAtendimentoPortal(endereco: EnderecoClinicaPortal | null | undefined): string | null {
  const linhas = linhasEnderecoAtendimentoPortal(endereco);
  const texto = [linhas.linha1, linhas.linha2].filter(Boolean).join(" — ");
  return texto || null;
}

/**
 * Local da listagem — nunca usa nome da clínica.
 * São Paulo (capital): Bairro · São Paulo
 * Demais cidades: Cidade · UF
 */
export function localAtendimentoPortal(endereco: EnderecoClinicaPortal | null | undefined): string {
  const bairro = rotuloEnderecoPortal(endereco?.bairro);
  const cidadeBruta = String(endereco?.cidade ?? "").trim();
  const estado = String(endereco?.estado ?? "").trim().toUpperCase();
  if (isCidadeSaoPauloCapital(cidadeBruta)) {
    if (bairro) return `${bairro} · São Paulo`;
    return "São Paulo";
  }
  const cidade = cidadeExibicaoPortal(cidadeBruta);
  if (cidade && estado) return `${cidade} · ${estado}`;
  if (cidade) return cidade;
  if (bairro) return bairro;
  return "Local não informado";
}

/** Distingue falha de consulta de cadastro sem endereço. */
export function rotuloLocalPortal(params: {
  endereco: EnderecoClinicaPortal | null | undefined;
  erroConsulta?: boolean;
}): string {
  if (params.erroConsulta) return "Não foi possível carregar o local";
  return localAtendimentoPortal(params.endereco);
}

export function chaveClinicaPortal(valor: string | null | undefined): string {
  return chaveLocalidadePortal(valor);
}

/** Resolve endereço por clinica_id e, se faltar, por clinica_nome normalizado. */
export function resolverEnderecoAgendamentoPortal(
  clinicaId: string | null | undefined,
  clinicaNome: string | null | undefined,
  enderecosPorId: ReadonlyMap<string, EnderecoClinicaPortal | null>,
  enderecosPorNome: ReadonlyMap<string, EnderecoClinicaPortal | null>
): EnderecoClinicaPortal | null {
  const id = String(clinicaId ?? "").trim();
  if (id) {
    const porId = enderecosPorId.get(id);
    if (porId) return porId;
  }
  const nome = String(clinicaNome ?? "").trim();
  if (nome && enderecosPorNome.has(nome)) return enderecosPorNome.get(nome) ?? null;
  return null;
}

export function mapearEnderecoClinicaPortal(row: Record<string, unknown> | null | undefined): EnderecoClinicaPortal | null {
  if (!row) return null;
  const temAlgumCampo = ["rua", "numero", "bairro", "cidade", "estado", "cep"].some((campo) =>
    String(row[campo] ?? "").trim()
  );
  if (!temAlgumCampo && !row.tipo_atendimento) return null;
  return {
    rua: row.rua ? String(row.rua) : null,
    numero: row.numero ? String(row.numero) : null,
    complemento: row.complemento ? String(row.complemento) : null,
    bairro: row.bairro ? String(row.bairro) : null,
    cidade: row.cidade ? String(row.cidade) : null,
    estado: row.estado ? String(row.estado) : null,
    cep: row.cep ? String(row.cep) : null,
    tipoAtendimento: row.tipo_atendimento ? String(row.tipo_atendimento) : null,
  };
}

export function indexarEnderecosClinicasPortal(
  clinicas: readonly Record<string, unknown>[],
  chaves: readonly string[]
): Map<string, EnderecoClinicaPortal | null> {
  const porChave = new Map<string, EnderecoClinicaPortal | null>();
  const porNome = clinicas.map((row) => ({
    fantasia: chaveClinicaPortal(row.nome_fantasia ? String(row.nome_fantasia) : ""),
    razao: chaveClinicaPortal(row.razao_social ? String(row.razao_social) : ""),
    endereco: mapearEnderecoClinicaPortal(row),
  }));
  for (const chave of chaves) {
    const alvo = chaveClinicaPortal(chave);
    if (!alvo) {
      porChave.set(chave, null);
      continue;
    }
    const achadas = porNome.filter((item) => item.fantasia === alvo || item.razao === alvo);
    // Só resolve por nome quando a correspondência é única; ambíguo → null.
    porChave.set(chave, achadas.length === 1 ? achadas[0]?.endereco ?? null : null);
  }
  return porChave;
}

export function urlMapaEnderecoPortal(endereco: string | null | undefined): string | null {
  const texto = String(endereco ?? "").trim();
  if (!texto) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(texto)}`;
}

export function textoSemClinicaPortal(valor: string | null | undefined, nomesClinica: readonly string[]): string {
  let texto = String(valor ?? "");
  for (const nome of nomesClinica) {
    const alvo = nome.trim();
    if (!alvo) continue;
    texto = texto.split(alvo).join("").replace(/\s{2,}/g, " ").trim();
  }
  return texto.replace(/^[,·\-\s]+|[,·\-\s]+$/g, "").trim();
}

function cpfValido(valor: string | null | undefined): string {
  const digits = normalizeCpfDigits(valor);
  return isValidCPF(digits) ? digits : "";
}

function dataIso(valor: string | null | undefined): string | null {
  const iso = String(valor ?? "").trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : null;
}

function horarioLabel(valor: string | null | undefined): string | null {
  const bruto = String(valor ?? "").trim();
  if (!bruto) return null;
  return formatHorarioDisplay(bruto).slice(0, 5) || bruto;
}

export function montarAtendimentosFichaPortal(params: {
  hoje: string;
  cpf?: string | null;
  nome?: string | null;
  agendamentoId?: string | null;
  agendamentos: readonly {
    id?: string | null;
    colaborador?: string | null;
    colaborador_cpf?: string | null;
    aso?: string | null;
    status?: string | null;
    data_agendamento?: string | null;
    horario?: string | null;
    clinica_id?: string | null;
    clinica_nome?: string | null;
    agendamento_exames?: readonly { id?: string | null; tipo_exame?: string | null }[] | null;
  }[];
  periodicos: readonly {
    id: string;
    colaborador: string;
    colaboradorCpf: string;
    tipoExame: string;
    situacao: string;
    previsao: string | null;
    data: string | null;
    horario: string | null;
    agendamentoId: string | null;
  }[];
  enderecosPorId?: ReadonlyMap<string, EnderecoClinicaPortal | null>;
  enderecosPorNome?: ReadonlyMap<string, EnderecoClinicaPortal | null>;
  erroConsultaEnderecos?: boolean;
  catalogoExames?: readonly Pick<ExameRecord, "id" | "nome" | "preparo">[];
}): { proximos: AtendimentoFichaPortal[]; historico: AtendimentoFichaPortal[] } {
  const cpf = cpfValido(params.cpf);
  const nome = String(params.nome ?? "").trim().toLocaleLowerCase("pt-BR");
  const agendamentoId = String(params.agendamentoId ?? "").trim();
  const catalogo = (params.catalogoExames ?? []) as ExameRecord[];
  const enderecosPorId = params.enderecosPorId ?? new Map();
  const enderecosPorNome = params.enderecosPorNome ?? new Map();
  const erroConsulta = Boolean(params.erroConsultaEnderecos);
  const cards: AtendimentoFichaPortal[] = [];
  const ocupados = new Set<string>();

  for (const periodico of params.periodicos) {
    const mesmo =
      (cpf && periodico.colaboradorCpf === cpf) ||
      (!cpf && periodico.colaborador.trim().toLocaleLowerCase("pt-BR") === nome);
    if (!mesmo) continue;
    if (periodico.situacao === "Agendado" && periodico.agendamentoId) {
      ocupados.add(periodico.agendamentoId);
      continue;
    }
    if (periodico.situacao !== "Programado") continue;
    cards.push({
      id: `periodico:${periodico.id}`,
      tipo: "programado",
      tipoOcupacional: periodico.tipoExame.trim() || "Periódico",
      situacao: "Aguardando agendamento",
      dataIso: periodico.previsao,
      dataLabel: periodico.previsao ? `Previsão ${labelDataPortal(periodico.previsao)}` : null,
      horarioLabel: null,
      exames: [],
      endereco: null,
      enderecoLinhas: { linha1: null, linha2: null },
      mapaUrl: null,
      ordemChegada: false,
      localErro: false,
      preparos: [],
      secao: "proximos",
    });
  }

  for (const agendamento of params.agendamentos) {
    if (isAgendamentoCancelado(agendamento.status)) continue;
    const status = String(agendamento.status ?? "").trim().toLowerCase();
    if (status !== "agendado" && status !== "aso_retido") continue;
    const id = String(agendamento.id ?? "").trim();
    if (!id) continue;
    const mesmo = cpf
      ? cpfValido(agendamento.colaborador_cpf) === cpf
      : agendamentoId
        ? id === agendamentoId
        : String(agendamento.colaborador ?? "").trim().toLocaleLowerCase("pt-BR") === nome;
    if (!mesmo) continue;
    const data = dataIso(agendamento.data_agendamento);
    if (!data) continue;

    const clinicaId = String(agendamento.clinica_id ?? "").trim();
    const clinicaNome = String(agendamento.clinica_nome ?? "").trim();
    const enderecoFonte = resolverEnderecoAgendamentoPortal(
      clinicaId,
      clinicaNome,
      enderecosPorId,
      enderecosPorNome
    );
    const tinhaClinica = Boolean(clinicaId || clinicaNome);
    const localErro = Boolean(erroConsulta && !enderecoFonte && tinhaClinica);
    const enderecoLinhas = linhasEnderecoAtendimentoPortal(enderecoFonte);
    const endereco = formatarEnderecoAtendimentoPortal(enderecoFonte);
    const exames = (agendamento.agendamento_exames ?? [])
      .map((exame, indice) => ({
        id: String(exame.id ?? `${id}-exame-${indice}`),
        nome: String(exame.tipo_exame ?? "").trim(),
      }))
      .filter((exame) => exame.nome);
    const preparos = collectExamesComPreparo(
      exames.map((exame) => ({ exame_id: "", tipo_exame: exame.nome })),
      catalogo
    );

    cards.push({
      id,
      tipo: "agendado",
      tipoOcupacional: String(agendamento.aso ?? "").trim() || "Exame",
      situacao: SITUACAO[status] ?? "Não informado",
      dataIso: data,
      dataLabel: formatDateIsoToBR(data),
      horarioLabel: horarioLabel(agendamento.horario),
      exames,
      endereco: localErro ? null : endereco,
      enderecoLinhas,
      mapaUrl: urlMapaEnderecoPortal(endereco),
      ordemChegada: isOrdemChegadaPortal(enderecoFonte),
      localErro,
      preparos,
      secao: status === "aso_retido" || data < params.hoje ? "historico" : "proximos",
    });
    ocupados.add(id);
  }

  const proximos = cards
    .filter((item) => item.secao === "proximos")
    .sort((a, b) => String(a.dataIso ?? "").localeCompare(String(b.dataIso ?? "")) || a.tipoOcupacional.localeCompare(b.tipoOcupacional));
  const historico = cards
    .filter((item) => item.secao === "historico")
    .sort((a, b) => String(b.dataIso ?? "").localeCompare(String(a.dataIso ?? "")) || a.tipoOcupacional.localeCompare(b.tipoOcupacional));

  return { proximos, historico };
}

export function payloadAtendimentoSemClinica(atendimento: AtendimentoFichaPortal): AtendimentoFichaPortal {
  return {
    id: atendimento.id,
    tipo: atendimento.tipo,
    tipoOcupacional: atendimento.tipoOcupacional,
    situacao: atendimento.situacao,
    dataIso: atendimento.dataIso,
    dataLabel: atendimento.dataLabel,
    horarioLabel: atendimento.horarioLabel,
    exames: atendimento.exames.map((exame) => ({ id: exame.id, nome: exame.nome })),
    endereco: atendimento.endereco,
    enderecoLinhas: {
      linha1: atendimento.enderecoLinhas.linha1,
      linha2: atendimento.enderecoLinhas.linha2,
    },
    mapaUrl: atendimento.mapaUrl,
    ordemChegada: Boolean(atendimento.ordemChegada),
    localErro: Boolean(atendimento.localErro),
    preparos: atendimento.preparos.map((item) => ({ nome: item.nome, preparo: item.preparo })),
    secao: atendimento.secao,
  };
}
