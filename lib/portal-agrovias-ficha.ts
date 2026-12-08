export const FICHA_LARGURA_MAXIMA = 1400;
export const FICHA_MARGEM = 16;

export function caixaFichaNoConteudo(params: {
  larguraJanela: number;
  larguraMenu: number;
  margem?: number;
  larguraMaxima?: number;
}): { esquerda: number; largura: number } {
  const margem = params.margem ?? FICHA_MARGEM;
  const larguraMaxima = params.larguraMaxima ?? FICHA_LARGURA_MAXIMA;
  const menu = Math.max(0, params.larguraMenu);
  const area = Math.max(0, params.larguraJanela - menu);
  const largura = Math.max(0, Math.min(larguraMaxima, area - margem * 2));
  const sobra = Math.max(0, area - largura);
  return { esquerda: menu + sobra / 2, largura };
}
