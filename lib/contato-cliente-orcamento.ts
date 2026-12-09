export type ContatosClienteCadastro = {
  email: string | null;
  telefone: string | null;
};

export type ContatosClienteOrcamentoEstado =
  | { status: "sem-vinculo" }
  | { status: "carregando"; clienteId: string }
  | { status: "pronto"; clienteId: string; contatos: ContatosClienteCadastro }
  | { status: "indisponivel"; clienteId: string };

export function textoContatoCliente(
  value: string | null | undefined
): string | null {
  const texto = value?.trim() ?? "";
  return texto ? texto : null;
}

/** Cadastro atual. Vazio permanece vazio e não reaproveita outro contato. */
export function contatosDoCadastroCliente(cliente: {
  email?: string | null;
  telefone?: string | null;
}): ContatosClienteCadastro {
  return {
    email: textoContatoCliente(cliente.email),
    telefone: textoContatoCliente(cliente.telefone),
  };
}

export function aplicarContatosClienteNoOrcamento<
  T extends { email: string | null; telefone: string | null },
>(orcamento: T, contatos: ContatosClienteCadastro): T {
  return {
    ...orcamento,
    email: contatos.email,
    telefone: contatos.telefone,
  };
}

/**
 * Com cliente vinculado, só o cadastro entra na leitura.
 * Enquanto ele não chegou, ou se a leitura falhou, o contato antigo do
 * orçamento não volta. Sem vínculo, permanece o contato do próprio orçamento.
 */
export function contatosExibidosNoOrcamento(params: {
  clienteId: string | null | undefined;
  estado: ContatosClienteOrcamentoEstado;
  orcamentoEmail: string | null | undefined;
  orcamentoTelefone: string | null | undefined;
}): ContatosClienteCadastro {
  const id = String(params.clienteId ?? "").trim();
  if (!id) {
    return {
      email: textoContatoCliente(params.orcamentoEmail),
      telefone: textoContatoCliente(params.orcamentoTelefone),
    };
  }
  if (params.estado.status === "pronto" && params.estado.clienteId === id) {
    return params.estado.contatos;
  }
  return { email: null, telefone: null };
}

export function orcamentoComContatosParaExibicao<
  T extends { email: string | null; telefone: string | null },
>(
  orcamento: T,
  clienteId: string | null | undefined,
  estado: ContatosClienteOrcamentoEstado
): T {
  return aplicarContatosClienteNoOrcamento(
    orcamento,
    contatosExibidosNoOrcamento({
      clienteId,
      estado,
      orcamentoEmail: orcamento.email,
      orcamentoTelefone: orcamento.telefone,
    })
  );
}

/**
 * Na geração do PDF: com cliente vinculado, usa só o cadastro atual.
 * Sem vínculo, mantém o que está no orçamento.
 */
export function orcamentoComContatosParaGeracao<
  T extends { email: string | null; telefone: string | null },
>(
  orcamento: T,
  clienteId: string | null | undefined,
  cadastro: ContatosClienteCadastro | null
): T {
  const id = String(clienteId ?? "").trim();
  if (!id) return orcamento;
  if (!cadastro) {
    return aplicarContatosClienteNoOrcamento(orcamento, {
      email: null,
      telefone: null,
    });
  }
  return aplicarContatosClienteNoOrcamento(orcamento, cadastro);
}
