import "server-only";

/** Memo de processo: evita writes/leituras pesadas repetidas na mesma sessão curta. */

const FECHAR_TTL_MS = 5 * 60_000;
const ROSTER_TTL_MS = 45_000;

const fecharEm = new Map<string, number>();
const roster = new Map<string, { em: number; valor: unknown }>();

export function podeFecharPeriodosPortal(clienteId: string): boolean {
  const id = clienteId.trim();
  const agora = Date.now();
  const ultimo = fecharEm.get(id) ?? 0;
  if (agora - ultimo < FECHAR_TTL_MS) return false;
  fecharEm.set(id, agora);
  return true;
}

export function lerRosterPortalCache<T>(clienteId: string): T | null {
  const item = roster.get(clienteId.trim());
  if (!item) return null;
  if (Date.now() - item.em > ROSTER_TTL_MS) {
    roster.delete(clienteId.trim());
    return null;
  }
  return item.valor as T;
}

export function gravarRosterPortalCache<T>(clienteId: string, valor: T) {
  roster.set(clienteId.trim(), { em: Date.now(), valor });
}

export function limparRosterPortalCache(clienteId?: string) {
  if (!clienteId) {
    roster.clear();
    return;
  }
  roster.delete(clienteId.trim());
}
