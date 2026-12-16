/**
 * Renovação da Gestão SST mensal pela variação do quadro.
 *
 * A regra vale só para a contratação carimbada com o modelo 3.
 * O carimbo nasce no insert de orcamento_aprovacoes, no fechamento
 * definitivo (evento orcamento_aprovado). Aprovação já gravada
 * permanece no modelo 1 ou 2. A data do calendário não promove
 * contrato antigo na renovação nem na reemissão do PDF.
 */

import {
  calcPortalColaboradoresResumo,
  consolidarPortalColaboradores,
  type PortalColaboradorAgendamentoFonte,
  type PortalColaboradorMovimentacaoFonte,
  type PortalColaboradorVagaFonte,
} from "@/lib/portal-colaboradores";

/** Modelo cuja renovação soma ou desconta R$ 10,00 por colaborador. */
export const CONTRATO_MODELO_RENOVACAO_QUADRO = 3;

/**
 * Evento de auditoria do fechamento. A versão contratual é a coluna
 * contrato_modelo_versao gravada nesse insert, não a data de aprovado_em.
 */
export const EVENTO_FECHAMENTO_CONTRATACAO = "orcamento_aprovado";

export const RENOVACAO_QUADRO_POR_COLABORADOR_REAIS = 10;

export const PARAGRAFOS_CALCULO_RENOVACAO_QUADRO = [
  "Na primeira renovação, serão utilizados como referência o valor mensal contratado e o número de colaboradores abrangidos pelo plano, ambos indicados na Cláusula 4. Nas renovações seguintes, serão utilizados como referência a mensalidade e o número de colaboradores considerados no cálculo da vigência que se encerra.",
  "No início de cada nova vigência, será apurado o número de colaboradores ativos com base nas admissões e nos desligamentos. A mensalidade será acrescida de R$ 10,00 (dez reais) por colaborador acima do número de referência ou reduzida em R$ 10,00 (dez reais) por colaborador abaixo desse número. Se a quantidade permanecer igual, será mantido o valor mensal de referência, ressalvado eventual reajuste expressamente previsto neste contrato.",
  "O valor apurado será aplicado a partir do início da nova vigência. As alterações no quadro de colaboradores durante a vigência serão consideradas no cálculo da próxima renovação.",
] as const;

export type RegistroRenovacaoQuadro = {
  vigenciaInicio: string;
  valorMensal: number;
  colaboradores: number;
};

export type GravacaoRenovacaoQuadro = {
  vigenciaInicio: string;
  valorMensal: number;
  colaboradores: number;
  colaboradoresReferencia: number;
  mensalidadeReferencia: number;
};

export type FontesColaboradoresRenovacao = {
  vagas: PortalColaboradorVagaFonte[];
  agendamentos: PortalColaboradorAgendamentoFonte[];
  movimentacoes?: PortalColaboradorMovimentacaoFonte[];
};

export function usaRenovacaoPorQuadro(versao: unknown): boolean {
  return Number(versao) === CONTRATO_MODELO_RENOVACAO_QUADRO;
}

/**
 * 1 e 2 permanecem. 3 é o modelo novo.
 * Número e texto numérico ("3") valem o mesmo. Valor ausente cai no modelo 1
 * só em montagem de teste; a geração do PDF usa a leitura exigida abaixo.
 */
export function versaoModeloContratoGravada(value: unknown): 1 | 2 | 3 {
  const numero = Number(value);
  if (numero === 2 || numero === 3) return numero;
  return 1;
}

export const VERSAO_MODELO_AUSENTE_MSG =
  "A versão do modelo contratual não foi lida nesta aprovação. Recarregue a tela e gere o PDF de novo. Sem a versão gravada, o sistema não monta a Cláusula 7.";

/** 1, 2 ou 3, como número ou texto. Não converte ausência em modelo 1. */
export function versaoModeloContratoExigida(value: unknown): 1 | 2 | 3 {
  if (typeof value === "number" && (value === 1 || value === 2 || value === 3)) {
    return value;
  }
  if (typeof value === "string") {
    const texto = value.trim();
    if (texto === "1" || texto === "2" || texto === "3") {
      return Number(texto) as 1 | 2 | 3;
    }
  }
  throw new Error(VERSAO_MODELO_AUSENTE_MSG);
}

/**
 * A versão que entra no PDF é a da linha gravada, não a cópia que a tela
 * ainda tem em memória. A consulta não altera o cadastro.
 */
export function mesclarVersaoModeloGravada<T extends object>(
  memoria: T,
  gravada: { contrato_modelo_versao?: unknown } | null | undefined
): T & { contrato_modelo_versao: 1 | 2 | 3 } {
  return {
    ...memoria,
    contrato_modelo_versao: versaoModeloContratoExigida(
      gravada?.contrato_modelo_versao
    ),
  };
}

function iso(value: string | null | undefined): string | null {
  const texto = String(value ?? "").trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(texto) ? texto : null;
}

function reais(valor: number): number {
  return Math.round(valor * 100) / 100;
}

function inteiroNaoNegativo(valor: number): number | null {
  const numero = Math.round(Number(valor));
  if (!Number.isInteger(numero) || numero < 0) return null;
  return numero;
}

export function vigenciaInicialConhecida(
  inicios: readonly (string | null | undefined)[]
): string | null {
  const validos = inicios
    .map((inicio) => iso(inicio))
    .filter((inicio): inicio is string => Boolean(inicio))
    .sort();
  return validos[0] ?? null;
}

export function vigenciaEhRenovacaoQuadro(
  vigenciaInicio: string | null | undefined,
  iniciosConhecidos: readonly (string | null | undefined)[]
): boolean {
  const inicio = iso(vigenciaInicio);
  const inicial = vigenciaInicialConhecida(iniciosConhecidos);
  if (!inicio || !inicial) return false;
  return inicio > inicial;
}

/**
 * Mensalidade da nova vigência: referência ± R$ 10,00 por colaborador.
 * A referência da primeira renovação é a Cláusula 4. Nas seguintes, é a
 * vigência que está terminando. Não usa a tabela de R$ 130,00.
 */
export function valorMensalidadeRenovacaoPorQuadro(params: {
  mensalidadeReferencia: number;
  colaboradoresReferencia: number;
  colaboradoresAtivos: number;
}): number | null {
  const mensal = Number(params.mensalidadeReferencia);
  const referencia = inteiroNaoNegativo(params.colaboradoresReferencia);
  const ativos = inteiroNaoNegativo(params.colaboradoresAtivos);
  if (!Number.isFinite(mensal) || mensal <= 0 || referencia == null || ativos == null) {
    return null;
  }
  const centavos =
    Math.round(mensal * 100) +
    (ativos - referencia) * Math.round(RENOVACAO_QUADRO_POR_COLABORADOR_REAIS * 100);
  if (centavos <= 0) return null;
  return centavos / 100;
}

function registroDaVigencia(
  registros: readonly RegistroRenovacaoQuadro[],
  vigenciaInicio: string
): RegistroRenovacaoQuadro | null {
  return (
    registros.find((registro) => iso(registro.vigenciaInicio) === vigenciaInicio) ??
    null
  );
}

function referenciaDaVigenciaAnterior(params: {
  vigenciaInicio: string;
  iniciosConhecidos: readonly (string | null | undefined)[];
  mensalidadeContratada: number;
  colaboradoresContratados: number;
  registros: readonly RegistroRenovacaoQuadro[];
}): { mensalidade: number; colaboradores: number } | null {
  const mensal = Number(params.mensalidadeContratada);
  const contratados = inteiroNaoNegativo(params.colaboradoresContratados);
  if (!Number.isFinite(mensal) || mensal <= 0 || contratados == null) return null;
  const anteriores = params.iniciosConhecidos
    .map((inicio) => iso(inicio))
    .filter((inicio): inicio is string => Boolean(inicio))
    .filter((inicio) => inicio < params.vigenciaInicio)
    .sort();
  const anterior = anteriores[anteriores.length - 1] ?? null;
  if (!anterior) return null;
  const registro = registroDaVigencia(params.registros, anterior);
  if (
    registro &&
    Number(registro.valorMensal) > 0 &&
    inteiroNaoNegativo(registro.colaboradores) != null
  ) {
    return {
      mensalidade: reais(Number(registro.valorMensal)),
      colaboradores: inteiroNaoNegativo(registro.colaboradores) as number,
    };
  }
  const inicial = vigenciaInicialConhecida(params.iniciosConhecidos);
  if (anterior === inicial) {
    return { mensalidade: reais(mensal), colaboradores: contratados };
  }
  return null;
}

export function deveApurarRenovacaoQuadro(params: {
  vigenciaInicio: string | null | undefined;
  iniciosConhecidos: readonly (string | null | undefined)[];
  registros: readonly RegistroRenovacaoQuadro[];
}): boolean {
  const inicio = iso(params.vigenciaInicio);
  if (!inicio || !vigenciaEhRenovacaoQuadro(inicio, params.iniciosConhecidos)) {
    return false;
  }
  return !registroDaVigencia(params.registros, inicio);
}

/**
 * Valor da vigência renovada.
 * Registro já gravado não recalcula, mesmo que o quadro tenha mudado.
 * Sem registro, apura uma vez e devolve o que deve ser gravado.
 * Vigência inicial devolve null: a mensalidade contratada permanece.
 * Parcela já lançada não trava a primeira apuração: o ajuste ainda
 * não foi aplicado. A reexecução encontra o registro e não soma de novo.
 */
export function resolverRenovacaoQuadro(params: {
  vigenciaInicio: string | null | undefined;
  iniciosConhecidos: readonly (string | null | undefined)[];
  mensalidadeContratada: number;
  colaboradoresContratados: number;
  registros: readonly RegistroRenovacaoQuadro[];
  colaboradoresAtivos: number | null;
}): { valorMensal: number; gravar: GravacaoRenovacaoQuadro | null } | null {
  const inicio = iso(params.vigenciaInicio);
  if (!inicio || !vigenciaEhRenovacaoQuadro(inicio, params.iniciosConhecidos)) {
    return null;
  }
  const existente = registroDaVigencia(params.registros, inicio);
  if (existente && Number(existente.valorMensal) > 0) {
    return { valorMensal: reais(Number(existente.valorMensal)), gravar: null };
  }
  if (params.colaboradoresAtivos == null) return null;
  const referencia = referenciaDaVigenciaAnterior({
    vigenciaInicio: inicio,
    iniciosConhecidos: params.iniciosConhecidos,
    mensalidadeContratada: params.mensalidadeContratada,
    colaboradoresContratados: params.colaboradoresContratados,
    registros: params.registros,
  });
  if (!referencia) return null;
  const ativos = inteiroNaoNegativo(params.colaboradoresAtivos);
  if (ativos == null) return null;
  const valor = valorMensalidadeRenovacaoPorQuadro({
    mensalidadeReferencia: referencia.mensalidade,
    colaboradoresReferencia: referencia.colaboradores,
    colaboradoresAtivos: ativos,
  });
  if (valor == null) return null;
  return {
    valorMensal: valor,
    gravar: {
      vigenciaInicio: inicio,
      valorMensal: valor,
      colaboradores: ativos,
      colaboradoresReferencia: referencia.colaboradores,
      mensalidadeReferencia: referencia.mensalidade,
    },
  };
}

/**
 * Ativos no início da vigência, pela mesma relação do sistema.
 * Exame, admissão, cadastro e desligamento posteriores à data ficam de fora.
 * A vaga sem data própria continua como identidade já registrada.
 */
export function contarColaboradoresAtivosNaData(
  fontes: FontesColaboradoresRenovacao,
  dataLimite: string | null | undefined
): number | null {
  const limite = iso(dataLimite);
  if (!limite) return null;
  const dentro = (data: string | null | undefined) => {
    const dia = iso(data);
    return !dia || dia <= limite;
  };
  const linhas = consolidarPortalColaboradores({
    vagas: fontes.vagas,
    agendamentos: fontes.agendamentos.filter((item) =>
      dentro(item.data_agendamento)
    ),
    movimentacoes: (fontes.movimentacoes ?? []).filter((item) =>
      dentro(item.data_evento)
    ),
  });
  return calcPortalColaboradoresResumo(linhas).totalAtivos;
}
