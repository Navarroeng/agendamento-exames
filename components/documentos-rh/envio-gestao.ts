import { resultadoUrlRh, type EnvioDocumentoRh, type ResultadoUrlRh } from "@/lib/documentos-rh";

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
  if (envio.semAgendamento) dados.set("semAgendamento", "1");
  else if (envio.agendamentoId) dados.set("agendamentoId", envio.agendamentoId);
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

export async function removerDocumentoRhGestao(
  id: string
): Promise<{ erro: string | null; json: { escopo?: { clienteId: string } } | null }> {
  const resposta = await fetch(
    `/api/gestao-plataformas/anexos?tipo=rh&id=${encodeURIComponent(id)}`,
    { method: "DELETE" }
  );
  const json = (await resposta.json().catch(() => ({}))) as {
    error?: string;
    escopo?: { clienteId: string };
  };
  if (!resposta.ok) {
    return { erro: json.error || "Não foi possível remover o arquivo.", json: null };
  }
  return { erro: null, json };
}

export async function abrirDocumentoRhGestao(id: string, baixar: boolean): Promise<ResultadoUrlRh> {
  const resposta = await fetch(
    `/api/gestao-plataformas/anexos?tipo=rh&id=${encodeURIComponent(id)}&baixar=${baixar ? "1" : "0"}`
  );
  const json = (await resposta.json().catch(() => ({}))) as { url?: string; error?: string };
  return resultadoUrlRh({ ok: resposta.ok, url: json.url, erro: json.error });
}
