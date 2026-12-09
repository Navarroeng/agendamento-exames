"use client";

import { useEffect, useState } from "react";
import {
  contatosDoCadastroCliente,
  type ContatosClienteOrcamentoEstado,
} from "@/lib/contato-cliente-orcamento";
import { buscarClientePorId } from "@/services/cliente.service";

export function useContatosClienteOrcamento(
  clienteId: string | null | undefined
) {
  const id = String(clienteId ?? "").trim();
  const [estado, setEstado] = useState<ContatosClienteOrcamentoEstado>({
    status: "sem-vinculo",
  });

  useEffect(() => {
    if (!id) {
      setEstado({ status: "sem-vinculo" });
      return;
    }
    let cancelado = false;
    setEstado({ status: "carregando", clienteId: id });
    void buscarClientePorId(id)
      .then((cliente) => {
        if (cancelado) return;
        if (!cliente) {
          setEstado({ status: "indisponivel", clienteId: id });
          return;
        }
        setEstado({
          status: "pronto",
          clienteId: id,
          contatos: contatosDoCadastroCliente(cliente),
        });
      })
      .catch((err) => {
        console.error(err);
        if (!cancelado) setEstado({ status: "indisponivel", clienteId: id });
      });
    return () => {
      cancelado = true;
    };
  }, [id]);

  function registrarCadastroSalvo(cliente: {
    id: string;
    email?: string | null;
    telefone?: string | null;
  }) {
    if (!id || cliente.id !== id) return;
    setEstado({
      status: "pronto",
      clienteId: id,
      contatos: contatosDoCadastroCliente(cliente),
    });
  }

  const estadoVisivel: ContatosClienteOrcamentoEstado = !id
    ? { status: "sem-vinculo" }
    : estado.status !== "sem-vinculo" && estado.clienteId === id
      ? estado
      : { status: "carregando", clienteId: id };

  return { estado: estadoVisivel, registrarCadastroSalvo };
}
