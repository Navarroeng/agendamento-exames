"use client";

import { useCallback, useEffect, useState } from "react";
import {
  camposCadastraisParaCliente,
  validarFormularioDadosCliente,
  type ClienteDadosCadastrais,
  type ClienteDadosCadastraisErros,
} from "@/lib/cliente-dados-cadastrais";
import { CLIENTE_CNPJ_DUPLICADO_MSG } from "@/lib/cliente-cnpj";
import { getEmptyClienteForm } from "@/lib/cliente-defaults";
import { normalizeClienteProcuracao } from "@/lib/cliente-procuracao";
import {
  boolToDisponivelAgendamentoForm,
  formToDisponivelAgendamento,
} from "@/lib/cliente-disponivel-agendamento";
import { maskCNPJInput } from "@/lib/cnpj";
import {
  formatUppercaseInput,
  isUppercaseField,
} from "@/lib/text-normalize";
import type { ClienteFormValues, ClienteRecord, ClienteUpdate } from "@/lib/types";

export type ClienteEditFormValues = ClienteFormValues & ClienteDadosCadastrais;

export type ClienteEditField = keyof ClienteEditFormValues;

function dadosDoCliente(cliente: ClienteRecord): ClienteDadosCadastrais {
  return {
    nome: cliente.nome ?? "",
    cnpj: maskCNPJInput(cliente.cnpj ?? ""),
    setor: cliente.setor ?? "",
    contato: cliente.contato ?? "",
    endereco: cliente.endereco ?? "",
    email: cliente.email ?? "",
    telefone: cliente.telefone ?? "",
  };
}

function formularioDoCliente(
  cliente: ClienteRecord,
  dados?: ClienteDadosCadastrais
): ClienteEditFormValues {
  const cadastrais = dados ?? dadosDoCliente(cliente);
  return {
    nome: cadastrais.nome,
    cnpj: maskCNPJInput(cadastrais.cnpj),
    procuracao: normalizeClienteProcuracao(cliente.procuracao),
    disponivel_agendamento: boolToDisponivelAgendamentoForm(
      cliente.disponivel_agendamento
    ),
    setor: cadastrais.setor,
    contato: cadastrais.contato,
    endereco: cadastrais.endereco,
    email: cadastrais.email,
    telefone: cadastrais.telefone,
  };
}

function formularioVazio(): ClienteEditFormValues {
  return {
    ...getEmptyClienteForm(),
    nome: "",
    cnpj: "",
    setor: "",
    contato: "",
    endereco: "",
    email: "",
    telefone: "",
  };
}

export function useClienteEdit(cliente: ClienteRecord | null) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<ClienteEditFormValues>(formularioVazio());
  const [saving, setSaving] = useState(false);
  const [erros, setErros] = useState<ClienteDadosCadastraisErros>({});

  useEffect(() => {
    if (!cliente) {
      setEditing(false);
      setForm(formularioVazio());
      setErros({});
      return;
    }

    setEditing(false);
    setErros({});
    setForm(formularioDoCliente(cliente));
  }, [
    cliente?.id,
    cliente?.nome,
    cliente?.cnpj,
    cliente?.procuracao,
    cliente?.disponivel_agendamento,
    cliente?.setor,
    cliente?.contato,
    cliente?.endereco,
    cliente?.email,
    cliente?.telefone,
  ]);

  const setField = useCallback((field: ClienteEditField, value: string) => {
    const nextValue = isUppercaseField("cliente", field)
      ? formatUppercaseInput(value)
      : value;
    setForm((prev) => ({ ...prev, [field]: nextValue }));
    setErros((prev) => {
      if (!prev[field as keyof ClienteDadosCadastraisErros] && !prev.form) {
        return prev;
      }
      const next = { ...prev };
      delete next[field as keyof ClienteDadosCadastraisErros];
      delete next.form;
      return next;
    });
  }, []);

  const startEditing = useCallback(
    (dados?: ClienteDadosCadastrais) => {
      if (!cliente) return;
      setForm(formularioDoCliente(cliente, dados));
      setErros({});
      setEditing(true);
    },
    [cliente]
  );

  const cancelEditing = useCallback(() => {
    if (!cliente) {
      setForm(formularioVazio());
      setEditing(false);
      setErros({});
      return;
    }

    setForm(formularioDoCliente(cliente));
    setErros({});
    setEditing(false);
  }, [cliente]);

  const buildPayload = useCallback((): ClienteUpdate => {
    const cadastrais = camposCadastraisParaCliente(form);
    return {
      ...cadastrais,
      cnpj: maskCNPJInput(form.cnpj.trim()),
      procuracao: form.procuracao,
      disponivel_agendamento: formToDisponivelAgendamento(
        form.disponivel_agendamento
      ),
    };
  }, [form]);

  const validate = useCallback((): boolean => {
    const encontrados = validarFormularioDadosCliente(form);
    setErros(encontrados);
    return Object.keys(encontrados).length === 0;
  }, [form]);

  const reportarErroSalvar = useCallback((message: string) => {
    setErros((prev) => ({
      ...prev,
      form: message,
      ...(message === CLIENTE_CNPJ_DUPLICADO_MSG ? { cnpj: message } : {}),
    }));
  }, []);

  return {
    editing,
    form,
    erros,
    setField,
    startEditing,
    cancelEditing,
    buildPayload,
    validate,
    reportarErroSalvar,
    saving,
    setSaving,
  };
}
