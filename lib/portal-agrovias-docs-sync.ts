/** Regras de sincronização entre modal de pendências e ficha (Documentos de RH / ASOs). */

export function deveAplicarRespostaAbaFicha(params: {
  pedidoAtual: number;
  pedidoResposta: number;
  geracaoAtual: number;
  geracaoResposta: number;
}): boolean {
  return (
    params.pedidoResposta === params.pedidoAtual &&
    params.geracaoResposta === params.geracaoAtual
  );
}

export function deveUsarCacheAbaFicha(params: {
  cache: Record<string, unknown> | null;
  aba: string;
}): boolean {
  if (!params.cache) return false;
  return Boolean(params.cache[`_aba_${params.aba}`]);
}

/** Sequência: abrir ficha RH → fechar → anexar no modal → abrir ficha de novo. */
export function decidirFonteRhAposUploadModal(params: {
  cacheAntesDoUpload: Record<string, unknown> | null;
  cacheAposInvalidacao: Record<string, unknown> | null;
}): "rede" | "cache" {
  if (deveUsarCacheAbaFicha({ cache: params.cacheAntesDoUpload, aba: "rh" })) {
    // Sem invalidação, a ficha reabriria com RH antigo.
    if (deveUsarCacheAbaFicha({ cache: params.cacheAposInvalidacao, aba: "rh" })) {
      return "cache";
    }
  }
  return "rede";
}

export function abasParaAtualizarAposDocumentoRh(params: {
  categoria: string | null | undefined;
  abaAtual: string | null | undefined;
  fichaAbertaParaColaborador: boolean;
}): Array<"rh" | "asos"> {
  if (!params.fichaAbertaParaColaborador) return [];
  const abas: Array<"rh" | "asos"> = ["rh"];
  const aso =
    params.categoria === "aso_assinado" ||
    params.abaAtual === "asos" ||
    params.abaAtual === "rh";
  if (aso) abas.push("asos");
  return abas;
}
