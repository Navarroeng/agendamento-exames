"use client";

/** Cache de sessão no cliente, isolado por usuário+cliente. Não usar para dados públicos. */

export type SecaoPortalAgrovias =
  | "visao"
  | "colaboradores"
  | "documentos"
  | "periodicos"
  | "agendamentos"
  | "plataformas"
  | "obras";

export type AbaFichaPortal =
  | "obras"
  | "agendamentos"
  | "asos"
  | "esocial"
  | "cursos"
  | "rh";

type EntradaSecao<T> = {
  obtidoEm: number;
  dados: T;
};

type CachePortal = {
  chave: string;
  secoes: Partial<Record<SecaoPortalAgrovias, EntradaSecao<unknown>>>;
  fichas: Map<string, EntradaSecao<Record<string, unknown>>>;
};

const TTL_MS = 60_000;
let cache: CachePortal | null = null;

function agora() {
  return Date.now();
}

function vigente<T>(entrada: EntradaSecao<T> | undefined): T | null {
  if (!entrada) return null;
  if (agora() - entrada.obtidoEm > TTL_MS) return null;
  return entrada.dados;
}

export function chaveCachePortal(userId: string, clienteId: string): string {
  // v4: Ficha Agendamentos reusa o mesmo lote id+nome (evita cache com endereço vazio).
  return `v4::${userId.trim()}::${clienteId.trim()}`;
}

export function garantirCachePortal(chave: string) {
  if (!cache || cache.chave !== chave) {
    cache = { chave, secoes: {}, fichas: new Map() };
  }
  return cache;
}

export function limparCachePortal() {
  cache = null;
}

export function lerSecaoCachePortal<T>(chave: string, secao: SecaoPortalAgrovias): T | null {
  const atual = garantirCachePortal(chave);
  return vigente(atual.secoes[secao] as EntradaSecao<T> | undefined);
}

export function gravarSecaoCachePortal<T>(chave: string, secao: SecaoPortalAgrovias, dados: T) {
  const atual = garantirCachePortal(chave);
  atual.secoes[secao] = { obtidoEm: agora(), dados };
}

export function invalidarSecoesCachePortal(chave: string, secoes: SecaoPortalAgrovias[]) {
  const atual = garantirCachePortal(chave);
  for (const secao of secoes) delete atual.secoes[secao];
}

export function lerFichaCachePortal(
  chave: string,
  colaboradorId: string
): Record<string, unknown> | null {
  const atual = garantirCachePortal(chave);
  return vigente(atual.fichas.get(colaboradorId.trim()));
}

export function mesclarFichaCachePortal(
  chave: string,
  colaboradorId: string,
  pedaco: Record<string, unknown>
) {
  const atual = garantirCachePortal(chave);
  const id = colaboradorId.trim();
  const anterior = atual.fichas.get(id)?.dados ?? {};
  const dados = { ...anterior, ...pedaco };
  atual.fichas.set(id, { obtidoEm: agora(), dados });
  return dados;
}

export function invalidarFichaCachePortal(chave: string, colaboradorId: string) {
  const atual = garantirCachePortal(chave);
  atual.fichas.delete(colaboradorId.trim());
}
