import { normalizePerfilUsuario } from "@/lib/contrato-permissoes";
import { isPerfilAdmin, type PerfilUsuarioTipo } from "@/lib/permissions";

/**
 * Mesma autorização da Gestão Comercial (`isPerfilAdmin` depois de normalizar
 * ADM / Admin / Administrador) e a checagem de perfil ativo das rotas de servidor.
 * Perfil inativo não consulta a visão gerencial.
 */
export function usuarioPodeVerDashboardGerencial(
  perfil: PerfilUsuarioTipo | null | undefined,
  ativo?: boolean | null
): boolean {
  if (ativo === false) return false;
  return isPerfilAdmin(normalizePerfilUsuario(perfil));
}
