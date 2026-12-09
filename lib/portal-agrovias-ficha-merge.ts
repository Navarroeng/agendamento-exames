/** Mescla parcial da ficha do portal: cada aba só atualiza os próprios campos. */

export type AbaFichaPortalMerge =
  | "obras"
  | "agendamentos"
  | "asos"
  | "esocial"
  | "cursos"
  | "rh";

export const CAMPOS_POR_ABA_FICHA: Record<AbaFichaPortalMerge, readonly string[]> = {
  obras: ["obras"],
  agendamentos: ["atendimentos", "exames", "proximos", "realizados"],
  asos: ["asos", "asosAssinados"],
  esocial: ["esocial"],
  cursos: ["cursos"],
  rh: ["documentos", "agendamentosAso"],
};

export function camposDaAbaFicha(aba: AbaFichaPortalMerge): readonly string[] {
  return CAMPOS_POR_ABA_FICHA[aba] ?? [];
}

export function extrairPedacoFicha<T extends Record<string, unknown>>(
  ficha: T,
  aba: AbaFichaPortalMerge
): Partial<T> & { colaborador?: T["colaborador"] } {
  const pedaco: Record<string, unknown> = {};
  if ("colaborador" in ficha) pedaco.colaborador = ficha.colaborador;
  for (const campo of camposDaAbaFicha(aba)) {
    if (Object.prototype.hasOwnProperty.call(ficha, campo)) {
      pedaco[campo] = ficha[campo];
    }
  }
  return pedaco as Partial<T> & { colaborador?: T["colaborador"] };
}

export function mesclarPedacoFicha<T extends Record<string, unknown>>(
  atual: T | null | undefined,
  pedaco: Partial<T> & { colaborador?: T["colaborador"] }
): T {
  const base = { ...(atual ?? ({} as T)) };
  for (const [chave, valor] of Object.entries(pedaco)) {
    if (valor !== undefined) {
      (base as Record<string, unknown>)[chave] = valor;
    }
  }
  return base;
}

/** Simula a sequência Abrir → Agendamentos → ASOs → Agendamentos → ASOs. */
export function simularTrocaAbasFicha(params: {
  identidade: Record<string, unknown>;
  respostas: Partial<Record<AbaFichaPortalMerge, Record<string, unknown>>>;
  sequencia: AbaFichaPortalMerge[];
}): Record<string, unknown> {
  let ficha: Record<string, unknown> = { colaborador: params.identidade };
  const carregadas = new Set<AbaFichaPortalMerge>();
  for (const aba of params.sequencia) {
    if (carregadas.has(aba)) continue;
    const resposta = params.respostas[aba];
    if (!resposta) continue;
    const pedaco = extrairPedacoFicha(
      { colaborador: params.identidade, ...resposta },
      aba
    );
    ficha = mesclarPedacoFicha(ficha, pedaco);
    carregadas.add(aba);
  }
  return ficha;
}
