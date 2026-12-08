import type { EnvioDocumentoRh } from "@/lib/documentos-rh";

export async function postarDocumentoRhGestao(
  colaboradorId: string,
  envio: EnvioDocumentoRh
): Promise<{ erro: string | null; json: { escopo?: { clienteId: string } } | null }> {
  const dados = new FormData();
  dados.set("tipo", "rh");
  dados.set("colaboradorId", colaboradorId);
  dados.set("arquivo", envio.arquivo);
  if (envio.categoria) dados.set("categoria", envio.categoria);
  if (envio.identificacao) dados.set("identificacao", envio.identificacao);
  if (envio.substituirId) dados.set("substituirId", envio.substituirId);
  if (envio.documentoId) dados.set("documentoId", envio.documentoId);
  const resposta = await fetch("/api/gestao-plataformas/anexos", { method: "POST", body: dados });
  const json = (await resposta.json().catch(() => ({}))) as {
    error?: string;
    escopo?: { clienteId: string };
  };
  if (!resposta.ok) {
    return { erro: json.error || "Não foi possível guardar o arquivo.", json: null };
  }
  return { erro: null, json };
}

export async function abrirDocumentoRhGestao(id: string, baixar: boolean): Promise<string | null> {
  const resposta = await fetch(
    `/api/gestao-plataformas/anexos?tipo=rh&id=${encodeURIComponent(id)}&baixar=${baixar ? "1" : "0"}`
  );
  const json = (await resposta.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!resposta.ok || !json.url) return json.error || "Não foi possível abrir o arquivo.";
  const janela = window.open(json.url, "_blank", "noopener,noreferrer");
  if (!janela) return "Não foi possível abrir o arquivo.";
  return null;
}
