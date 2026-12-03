import type { OrcamentoDadosCadastraisFonte } from "@/lib/cliente-dados-cadastrais";
import { createClient } from "@/lib/supabase/client";

type OrcamentoCadastralRow = {
  id: string;
  numero: string | null;
  status: string | null;
  cliente_nome: string | null;
  cliente_cnpj: string | null;
  cliente_setor: string | null;
  contato: string | null;
  cliente_endereco: string | null;
  email: string | null;
  telefone: string | null;
  created_at: string | null;
  updated_at: string | null;
  data_proposta: string | null;
};

/**
 * Lê os orçamentos aprovados vinculados ao cliente.
 * Não grava no orçamento nem em documentos já emitidos.
 */
export async function listarFontesCadastraisDeOrcamentosAprovados(
  clienteId: string
): Promise<OrcamentoDadosCadastraisFonte[]> {
  const id = clienteId.trim();
  if (!id) return [];

  const supabase = createClient();
  const { data, error } = await supabase
    .from("orcamentos")
    .select(
      "id, numero, status, cliente_nome, cliente_cnpj, cliente_setor, contato, cliente_endereco, email, telefone, created_at, updated_at, data_proposta"
    )
    .eq("cliente_id", id)
    .eq("status", "aprovado");

  if (error) throw error;

  const orcamentos = (data ?? []) as OrcamentoCadastralRow[];
  if (orcamentos.length === 0) return [];

  const { data: aprovacoes, error: aprovacoesError } = await supabase
    .from("orcamento_aprovacoes")
    .select("orcamento_id, aprovado_em")
    .in(
      "orcamento_id",
      orcamentos.map((orcamento) => orcamento.id)
    );

  if (aprovacoesError) throw aprovacoesError;

  const aprovadoEm = new Map<string, string | null>();
  for (const aprovacao of aprovacoes ?? []) {
    aprovadoEm.set(
      String(aprovacao.orcamento_id),
      aprovacao.aprovado_em == null ? null : String(aprovacao.aprovado_em)
    );
  }

  return orcamentos.map((orcamento) => ({
    id: orcamento.id,
    numero: orcamento.numero,
    status: orcamento.status,
    cliente_nome: orcamento.cliente_nome,
    cliente_cnpj: orcamento.cliente_cnpj,
    cliente_setor: orcamento.cliente_setor,
    contato: orcamento.contato,
    cliente_endereco: orcamento.cliente_endereco,
    email: orcamento.email,
    telefone: orcamento.telefone,
    created_at: orcamento.created_at,
    updated_at: orcamento.updated_at,
    data_proposta: orcamento.data_proposta,
    aprovado_em: aprovadoEm.get(orcamento.id) ?? null,
  }));
}
