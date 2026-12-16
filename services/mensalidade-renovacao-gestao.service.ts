import { createClient } from "@/lib/supabase/client";
import { todayIsoSaoPaulo } from "@/lib/agendamento-datetime";
import { orcamentoUsaContratoGestaoSstPlataformas } from "@/lib/contrato-gestao-sst-plataformas";
import { valorMensalContratado } from "@/lib/mensalidade-parcelas";
import {
  contarColaboradoresAtivosNaData,
  deveApurarRenovacaoQuadro,
  resolverRenovacaoQuadro,
  usaRenovacaoPorQuadro,
  type FontesColaboradoresRenovacao,
  type GravacaoRenovacaoQuadro,
  type RegistroRenovacaoQuadro,
} from "@/lib/renovacao-gestao-sst";
import type { SupabaseClient } from "@supabase/supabase-js";

export type EntradaRenovacaoGestao = {
  aprovacaoId: string;
  numeroOrcamento: string;
  vigencias: string[];
  valorMensal: number | null;
  valorFinal: number | null;
  parcelas: { vigenciaInicio: string; valor: number }[];
};

type ItemRef = { servico_id?: string | null; servico_nome?: string | null };

type DadosAprovacao = {
  versao: number | null;
  renovacaoAutomatica: boolean | null;
  quantidade: number | null;
  valorMensal: number | null;
  clienteId: string | null;
  numero: string | null;
  modalidade: string | null;
  itens: ItemRef[];
  iniciosContrato: string[];
};

type ErroLeitura = { code?: string; message?: string } | null;

function iso(value: string | null | undefined): string | null {
  const texto = String(value ?? "").trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(texto) ? texto : null;
}

function um(value: unknown): Record<string, unknown> | null {
  if (value == null) return null;
  if (Array.isArray(value)) {
    const primeiro = value[0];
    return primeiro && typeof primeiro === "object"
      ? (primeiro as Record<string, unknown>)
      : null;
  }
  return typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function lista(value: unknown): Record<string, unknown>[] {
  if (value == null) return [];
  const itens = Array.isArray(value) ? value : [value];
  return itens.filter(
    (item): item is Record<string, unknown> =>
      Boolean(item) && typeof item === "object"
  );
}

function numeroPositivo(value: unknown): number | null {
  const numero = Number(value);
  if (!Number.isFinite(numero) || numero <= 0) return null;
  return numero;
}

async function lerPaginas<T>(
  buscar: (
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: ErroLeitura }>
): Promise<T[] | null> {
  const pagina = 1000;
  const todos: T[] = [];
  for (let from = 0; ; from += pagina) {
    const { data, error } = await buscar(from, from + pagina - 1);
    if (error) return null;
    const lote = data ?? [];
    todos.push(...lote);
    if (lote.length < pagina) return todos;
  }
}

async function lerDadosAprovacao(
  aprovacaoIds: string[],
  supabase: SupabaseClient
): Promise<Map<string, DadosAprovacao> | null> {
  const { data, error } = await supabase
    .from("orcamento_aprovacoes")
    .select(
      `
      id,
      contrato_modelo_versao,
      quantidade_colaboradores,
      mensalidade_valor_mensal,
      valor_final,
      mensalidade_renovacao_automatica,
      orcamentos!inner (
        numero,
        cliente_id,
        modalidade,
        orcamento_itens ( servico_id, servico_nome ),
        cliente_contratos ( data_inicio, status )
      )
    `
    )
    .in("id", aprovacaoIds);
  if (error) return null;
  const mapa = new Map<string, DadosAprovacao>();
  for (const row of (data ?? []) as Record<string, unknown>[]) {
    const orcamento = um(row.orcamentos);
    const versao = Number(row.contrato_modelo_versao);
    mapa.set(String(row.id), {
      versao: Number.isInteger(versao) ? versao : null,
      renovacaoAutomatica:
        row.mensalidade_renovacao_automatica === true
          ? true
          : row.mensalidade_renovacao_automatica === false
            ? false
            : null,
      quantidade:
        row.quantidade_colaboradores == null
          ? null
          : Math.round(Number(row.quantidade_colaboradores)),
      valorMensal: valorMensalContratado({
        mensalidadeValorMensal: numeroPositivo(row.mensalidade_valor_mensal),
        valorFinal: numeroPositivo(row.valor_final),
      }),
      clienteId:
        orcamento?.cliente_id == null ? null : String(orcamento.cliente_id),
      numero: orcamento?.numero == null ? null : String(orcamento.numero),
      modalidade:
        orcamento?.modalidade == null ? null : String(orcamento.modalidade),
      itens: lista(orcamento?.orcamento_itens).map((item) => ({
        servico_id: item.servico_id == null ? null : String(item.servico_id),
        servico_nome:
          item.servico_nome == null ? null : String(item.servico_nome),
      })),
      iniciosContrato: lista(orcamento?.cliente_contratos)
        .filter((contrato) => String(contrato.status ?? "") !== "cancelado")
        .map((contrato) => iso(String(contrato.data_inicio ?? "")))
        .filter((inicio): inicio is string => Boolean(inicio)),
    });
  }
  return mapa;
}

async function lerRegistros(
  aprovacaoIds: string[],
  supabase: SupabaseClient
): Promise<Map<string, RegistroRenovacaoQuadro[]> | null> {
  const { data, error } = await supabase
    .from("mensalidade_renovacao_vigencias")
    .select("aprovacao_id, vigencia_inicio, valor_centavos, colaboradores")
    .in("aprovacao_id", aprovacaoIds);
  if (error) return null;
  const mapa = new Map<string, RegistroRenovacaoQuadro[]>();
  for (const row of (data ?? []) as Record<string, unknown>[]) {
    const aprovacaoId = String(row.aprovacao_id ?? "");
    const vigencia = iso(
      row.vigencia_inicio == null ? null : String(row.vigencia_inicio)
    );
    const centavos = Number(row.valor_centavos);
    const colaboradores = Math.round(Number(row.colaboradores));
    if (!aprovacaoId || !vigencia || !Number.isFinite(centavos) || centavos <= 0) {
      continue;
    }
    const lista = mapa.get(aprovacaoId) ?? [];
    lista.push({
      vigenciaInicio: vigencia,
      valorMensal: centavos / 100,
      colaboradores: Number.isInteger(colaboradores) ? colaboradores : 0,
    });
    mapa.set(aprovacaoId, lista);
  }
  return mapa;
}

async function carregarFontes(
  clienteId: string,
  supabase: SupabaseClient
): Promise<FontesColaboradoresRenovacao | null> {
  const contratos = await lerPaginas<{ id: string }>((from, to) =>
    supabase
      .from("cliente_contratos")
      .select("id")
      .eq("cliente_id", clienteId)
      .order("id", { ascending: true })
      .range(from, to)
  );
  if (!contratos) return null;
  const ids = contratos.map((contrato) => contrato.id);
  let vagas: FontesColaboradoresRenovacao["vagas"] = [];
  if (ids.length > 0) {
    const comOrigem = await lerPaginas<FontesColaboradoresRenovacao["vagas"][number]>(
      (from, to) =>
        supabase
          .from("contrato_vagas")
          .select(
            "id, colaborador, colaborador_cpf, cargo_nome, agendamento_id, colaborador_origem"
          )
          .in("contrato_id", ids)
          .order("id", { ascending: true })
          .range(from, to)
    );
    if (comOrigem) {
      vagas = comOrigem;
    } else {
      const semOrigem = await lerPaginas<
        FontesColaboradoresRenovacao["vagas"][number]
      >((from, to) =>
        supabase
          .from("contrato_vagas")
          .select("id, colaborador, colaborador_cpf, cargo_nome, agendamento_id")
          .in("contrato_id", ids)
          .order("id", { ascending: true })
          .range(from, to)
      );
      if (!semOrigem) return null;
      vagas = semOrigem;
    }
  }
  const agendamentos = await lerPaginas<
    FontesColaboradoresRenovacao["agendamentos"][number]
  >((from, to) =>
    supabase
      .from("agendamentos")
      .select(
        "id, colaborador, colaborador_cpf, cargo_nome, aso, status, data_agendamento, aso_retido_em"
      )
      .eq("cliente_id", clienteId)
      .in("status", ["agendado", "aso_retido"])
      .order("id", { ascending: true })
      .range(from, to)
  );
  if (!agendamentos) return null;
  const movimentacoes = await lerPaginas<
    NonNullable<FontesColaboradoresRenovacao["movimentacoes"]>[number]
  >((from, to) =>
    supabase
      .from("colaborador_movimentacoes")
      .select(
        "id, cpf_digits, tipo, data_evento, cancelado_em, colaborador_nome, cargo_nome, criado_em, vinculo_agendamento_id, vinculo_vaga_id, vinculo_cadastro_id"
      )
      .eq("cliente_id", clienteId)
      .in("tipo", ["desligamento_admin", "admissao", "cadastro"])
      .is("cancelado_em", null)
      .order("id", { ascending: true })
      .range(from, to)
  );
  if (!movimentacoes) {
    const simples = await lerPaginas<
      NonNullable<FontesColaboradoresRenovacao["movimentacoes"]>[number]
    >((from, to) =>
      supabase
        .from("colaborador_movimentacoes")
        .select(
          "id, cpf_digits, tipo, data_evento, cancelado_em, colaborador_nome, cargo_nome, criado_em"
        )
        .eq("cliente_id", clienteId)
        .in("tipo", ["desligamento_admin", "admissao", "cadastro"])
        .is("cancelado_em", null)
        .order("id", { ascending: true })
        .range(from, to)
    );
    if (!simples) return null;
    return { vagas, agendamentos, movimentacoes: simples };
  }
  return { vagas, agendamentos, movimentacoes };
}

async function ajustarParcelasDaNovaVigencia(
  params: { aprovacaoId: string; vigenciaInicio: string; valor: number },
  supabase: SupabaseClient
): Promise<boolean> {
  const completo =
    "id, valor, pago_em, valor_recebido, comprovante_path, sem_vigencia_em";
  const primeira = await supabase
    .from("orcamento_mensalidade_parcelas")
    .select(completo)
    .eq("aprovacao_id", params.aprovacaoId)
    .eq("vigencia_inicio", params.vigenciaInicio);
  const leitura =
    primeira.error &&
    /sem_vigencia_em|valor_recebido|comprovante_path|42703|schema cache|PGRST204/i.test(
      primeira.error.message ?? ""
    )
      ? await supabase
          .from("orcamento_mensalidade_parcelas")
          .select("id, valor, pago_em")
          .eq("aprovacao_id", params.aprovacaoId)
          .eq("vigencia_inicio", params.vigenciaInicio)
      : primeira;
  if (leitura.error) {
    return /42P01|PGRST205|does not exist|schema cache/i.test(
      leitura.error.message ?? ""
    );
  }
  const centavosNovos = Math.round(params.valor * 100);
  for (const row of (leitura.data ?? []) as Record<string, unknown>[]) {
    if (row.sem_vigencia_em) continue;
    if (row.pago_em) continue;
    if (row.valor_recebido != null && row.valor_recebido !== "") continue;
    if (String(row.comprovante_path ?? "").trim()) continue;
    const atual = Math.round(Number(row.valor) * 100);
    if (!Number.isFinite(atual) || atual === centavosNovos) continue;
    const { error } = await supabase
      .from("orcamento_mensalidade_parcelas")
      .update({
        valor: params.valor,
        updated_at: new Date().toISOString(),
      })
      .eq("id", String(row.id))
      .eq("vigencia_inicio", params.vigenciaInicio)
      .is("pago_em", null);
    if (error) return false;
  }
  return true;
}

async function gravarSeAusente(
  params: { aprovacaoId: string; gravacao: GravacaoRenovacaoQuadro },
  supabase: SupabaseClient
): Promise<number | null> {
  const centavos = Math.round(params.gravacao.valorMensal * 100);
  const referencia = Math.round(params.gravacao.mensalidadeReferencia * 100);
  const { error } = await supabase.from("mensalidade_renovacao_vigencias").insert({
    aprovacao_id: params.aprovacaoId,
    vigencia_inicio: params.gravacao.vigenciaInicio,
    valor_centavos: centavos,
    colaboradores: params.gravacao.colaboradores,
    colaboradores_referencia: params.gravacao.colaboradoresReferencia,
    mensalidade_referencia_centavos: referencia,
  });
  if (!error) return params.gravacao.valorMensal;
  if (error.code !== "23505") return null;
  const { data, error: leitura } = await supabase
    .from("mensalidade_renovacao_vigencias")
    .select("valor_centavos")
    .eq("aprovacao_id", params.aprovacaoId)
    .eq("vigencia_inicio", params.gravacao.vigenciaInicio)
    .maybeSingle();
  if (leitura || !data) return null;
  const gravado = Number(data.valor_centavos);
  if (!Number.isFinite(gravado) || gravado <= 0) return null;
  return gravado / 100;
}

/**
 * Mensalidade renovada da Gestão SST comum no modelo 3, por vigência.
 * A vigência inicial não entra. Contrato antigo e plataforma não entram.
 * A apuração não pede confirmação. A mesma vigência é gravada uma vez
 * e só altera a mensalidade dessa vigência.
 */
export async function mapaValorRenovacaoGestaoQuadro(
  entradas: EntradaRenovacaoGestao[],
  supabase: SupabaseClient = createClient()
): Promise<Map<string, Record<string, number | null>>> {
  const resultado = new Map<string, Record<string, number | null>>();
  const candidatos = entradas.filter(
    (entrada) => entrada.aprovacaoId.trim() && entrada.vigencias.length > 0
  );
  if (candidatos.length === 0) return resultado;
  const ids = candidatos.map((entrada) => entrada.aprovacaoId);
  const dados = await lerDadosAprovacao(ids, supabase);
  if (!dados) return resultado;
  const elegiveis = candidatos.filter((entrada) => {
    const info = dados.get(entrada.aprovacaoId);
    if (!info || !usaRenovacaoPorQuadro(info.versao)) return false;
    if (info.renovacaoAutomatica === false) return false;
    if (info.modalidade && info.modalidade !== "mensalidade") return false;
    return !orcamentoUsaContratoGestaoSstPlataformas({
      numero: info.numero ?? entrada.numeroOrcamento,
      itens: info.itens,
    });
  });
  if (elegiveis.length === 0) return resultado;
  const registros = await lerRegistros(
    elegiveis.map((entrada) => entrada.aprovacaoId),
    supabase
  );
  if (!registros) return resultado;
  const hoje = todayIsoSaoPaulo();
  const fontesPorCliente = new Map<string, Promise<FontesColaboradoresRenovacao | null>>();

  for (const entrada of elegiveis) {
    const info = dados.get(entrada.aprovacaoId);
    if (!info || info.valorMensal == null || info.quantidade == null) continue;
    const inicios = [
      ...entrada.vigencias,
      ...info.iniciosContrato,
      ...entrada.parcelas.map((parcela) => parcela.vigenciaInicio),
    ];
    const pedidas = new Set(
      entrada.vigencias
        .map((vigencia) => iso(vigencia))
        .filter((vigencia): vigencia is string => Boolean(vigencia))
    );
    const vistos = new Set<string>();
    const aApurar = inicios
      .map((vigencia) => iso(vigencia))
      .filter((vigencia): vigencia is string => {
        if (!vigencia || vigencia > hoje || vistos.has(vigencia)) return false;
        vistos.add(vigencia);
        return true;
      })
      .sort();
    const jaRegistradas = registros.get(entrada.aprovacaoId) ?? [];
    const porVigencia: Record<string, number | null> = {};
    for (const inicio of aApurar) {
      const base = {
        vigenciaInicio: inicio,
        iniciosConhecidos: inicios,
        mensalidadeContratada: info.valorMensal,
        colaboradoresContratados: info.quantidade,
        registros: jaRegistradas,
      };
      let ativos: number | null = null;
      if (deveApurarRenovacaoQuadro(base) && info.clienteId) {
        const clienteId = info.clienteId;
        if (!fontesPorCliente.has(clienteId)) {
          fontesPorCliente.set(clienteId, carregarFontes(clienteId, supabase));
        }
        const fontes = await fontesPorCliente.get(clienteId)!;
        ativos = fontes ? contarColaboradoresAtivosNaData(fontes, inicio) : null;
      }
      const resolvido = resolverRenovacaoQuadro({
        ...base,
        colaboradoresAtivos: ativos,
      });
      if (!resolvido) continue;
      let valor = resolvido.valorMensal;
      if (resolvido.gravar) {
        const parcelasAjustadas = await ajustarParcelasDaNovaVigencia(
          {
            aprovacaoId: entrada.aprovacaoId,
            vigenciaInicio: inicio,
            valor: resolvido.valorMensal,
          },
          supabase
        );
        if (!parcelasAjustadas) continue;
        const gravado = await gravarSeAusente(
          { aprovacaoId: entrada.aprovacaoId, gravacao: resolvido.gravar },
          supabase
        );
        if (gravado == null) continue;
        valor = gravado;
        jaRegistradas.push({
          vigenciaInicio: resolvido.gravar.vigenciaInicio,
          valorMensal: gravado,
          colaboradores: resolvido.gravar.colaboradores,
        });
      }
      if (pedidas.has(inicio)) porVigencia[inicio] = valor;
    }
    if (Object.keys(porVigencia).length > 0) {
      resultado.set(entrada.aprovacaoId, porVigencia);
    }
  }
  return resultado;
}
