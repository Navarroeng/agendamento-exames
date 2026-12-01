"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/ui/Modal";
import { isEmailValido } from "@/lib/email-validacao";
import { competenciaLabelBRUpperFromFatura } from "@/lib/fatura-reemissao";
import { isFaturaEnvioExplicitamenteConfirmado } from "@/lib/fatura-envio";
import {
  FATURA_ENVIO_MAX_DESTINATARIOS,
  FaturaEnvioDestinatariosError,
  normalizarDestinatariosFaturaEnvio,
} from "@/lib/fatura-envio-destinatarios";
import { aplicarEmailSugeridoSemSobrescrever } from "@/lib/fatura-envio-sugestao";
import { formatCurrency } from "@/lib/money";
import type { FaturaRecord } from "@/lib/types";
import type { AuditoriaUsuarioContext } from "@/lib/auditoria";
import {
  buscarUltimoEmailEnvioCliente,
  enviarFaturaClientePorEmail,
  prepararReenvioFaturaCliente,
  reenviarFaturaClientePorEmail,
} from "@/services/fatura-envio.service";

export type FaturaEnvioEmailModalOrigem = "pos-emissao" | "menu";

type CampoEmail = { key: string; value: string };

function criarCampoEmail(value = ""): CampoEmail {
  const key =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `email-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return { key, value };
}

interface FaturaEnvioEmailModalProps {
  open: boolean;
  fatura: FaturaRecord | null;
  emailSugerido: string | null;
  origem: FaturaEnvioEmailModalOrigem;
  saving?: boolean;
  auditOptions?: { auditContext?: AuditoriaUsuarioContext };
  onClose: () => void;
  onEnviado: (fatura: FaturaRecord) => void;
}

export function FaturaEnvioEmailModal({
  open,
  fatura,
  emailSugerido,
  origem,
  saving = false,
  auditOptions,
  onClose,
  onEnviado,
}: FaturaEnvioEmailModalProps) {
  const [campos, setCampos] = useState<CampoEmail[]>(() => [criarCampoEmail()]);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);
  const [historicoEncontrado, setHistoricoEncontrado] = useState(false);
  const emailEditadoRef = useRef(false);
  const emailSugeridoRef = useRef(emailSugerido);
  emailSugeridoRef.current = emailSugerido;

  const envioConfirmado = fatura
    ? isFaturaEnvioExplicitamenteConfirmado(fatura)
    : false;

  const temHistorico =
    historicoEncontrado ||
    Boolean(emailSugerido?.trim()) ||
    envioConfirmado;

  useEffect(() => {
    if (!open || !fatura) return;

    emailEditadoRef.current = false;
    setEnviando(false);
    setErros({});

    const proprio = fatura.fatura_enviada_email?.trim() || "";
    const sugeridoInicial = emailSugeridoRef.current?.trim() || "";
    const inicial = isEmailValido(proprio)
      ? proprio
      : isEmailValido(sugeridoInicial)
        ? sugeridoInicial
        : "";
    setCampos([criarCampoEmail(inicial)]);
    setHistoricoEncontrado(
      isEmailValido(sugeridoInicial) || isEmailValido(proprio)
    );

    const refId = fatura.referencia_id?.trim() || "";
    if (!refId || isEmailValido(proprio)) return;

    let ativo = true;
    void buscarUltimoEmailEnvioCliente(refId, fatura.id)
      .then((sugerido) => {
        if (!ativo || !sugerido) return;
        setHistoricoEncontrado(true);
        setCampos((atual) => {
          const primeiro = atual[0] ?? criarCampoEmail();
          const novo = aplicarEmailSugeridoSemSobrescrever({
            emailAtual: primeiro.value,
            usuarioEditou: emailEditadoRef.current,
            emailSugerido: sugerido,
          });
          if (novo === primeiro.value) return atual.length > 0 ? atual : [primeiro];
          return [{ ...primeiro, value: novo }, ...atual.slice(1)];
        });
      })
      .catch((err) => {
        console.error("Erro ao recuperar e-mail de faturamento:", err);
      });

    return () => {
      ativo = false;
    };
    // A sugestão que chega depois entra pelo fetch. Reexecutar ao mudar
    // `emailSugerido` apagaria um endereço que a usuária já começou a digitar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, fatura]);

  const titulo = useMemo(() => {
    if (origem === "pos-emissao") return "Fatura emitida com sucesso";
    return envioConfirmado
      ? "Reenviar fatura por e-mail"
      : "Enviar fatura por e-mail";
  }, [origem, envioConfirmado]);

  const subtitulo = useMemo(() => {
    if (origem === "pos-emissao") {
      return "A fatura está pronta. Deseja enviá-la por e-mail ao cliente?";
    }
    return envioConfirmado
      ? "Confirme ou altere o e-mail de destino para reenviar a fatura."
      : "Informe o e-mail de destino para enviar a fatura ao cliente.";
  }, [origem, envioConfirmado]);

  if (!open || !fatura) return null;

  const competencia =
    competenciaLabelBRUpperFromFatura(fatura) ?? fatura.periodo_inicio ?? "—";
  const bloqueado = saving || enviando;

  function marcarErros(
    lista: { index: number; message: string }[],
    camposAtuais: CampoEmail[]
  ) {
    const mapa: Record<string, string> = {};
    for (const erro of lista) {
      const key = camposAtuais[erro.index]?.key;
      if (key) mapa[key] = erro.message;
    }
    setErros(mapa);
    const primeiro = lista[0];
    if (!primeiro) return;
    const campo = camposAtuais[primeiro.index];
    const id =
      primeiro.index === 0
        ? "fatura-envio-email"
        : campo
          ? `fatura-envio-email-${campo.key}`
          : null;
    if (!id) return;
    requestAnimationFrame(() => {
      document.getElementById(id)?.focus();
    });
  }

  function atualizarCampo(key: string, value: string, index: number) {
    if (index === 0) emailEditadoRef.current = true;
    setCampos((atual) =>
      atual.map((campo) => (campo.key === key ? { ...campo, value } : campo))
    );
    setErros((atual) => {
      if (!atual[key]) return atual;
      const next = { ...atual };
      delete next[key];
      return next;
    });
  }

  function adicionarEmail() {
    setCampos((atual) =>
      atual.length >= FATURA_ENVIO_MAX_DESTINATARIOS
        ? atual
        : [...atual, criarCampoEmail()]
    );
  }

  function removerEmail(key: string) {
    setCampos((atual) => {
      if (atual.length <= 1 || atual[0]?.key === key) return atual;
      return atual.filter((campo) => campo.key !== key);
    });
    setErros((atual) => {
      if (!atual[key]) return atual;
      const next = { ...atual };
      delete next[key];
      return next;
    });
  }

  async function handleEnviar() {
    if (!fatura) return;
    const resolvido = normalizarDestinatariosFaturaEnvio(
      campos.map((campo) => campo.value),
      { acao: envioConfirmado ? "reenvio" : "envio" }
    );
    if (!resolvido.ok) {
      marcarErros(resolvido.erros, campos);
      toast.error(resolvido.error);
      return;
    }

    setErros({});
    setEnviando(true);
    try {
      const atualizada = envioConfirmado
        ? await (async () => {
            const { reenvioIntentToken } = await prepararReenvioFaturaCliente(
              fatura.id
            );
            return reenviarFaturaClientePorEmail(
              fatura.id,
              campos.map((campo) => campo.value),
              reenvioIntentToken,
              auditOptions
            );
          })()
        : await enviarFaturaClientePorEmail(
            fatura.id,
            campos.map((campo) => campo.value),
            auditOptions
          );

      onEnviado(atualizada);
      toast.success(
        envioConfirmado
          ? "Fatura reenviada por e-mail com sucesso."
          : "Fatura enviada por e-mail com sucesso."
      );
      onClose();
    } catch (err) {
      console.error(err);
      if (err instanceof FaturaEnvioDestinatariosError) {
        marcarErros(err.campos, campos);
      }
      toast.error(
        err instanceof Error
          ? err.message
          : "Não foi possível enviar a fatura. Tente novamente."
      );
    } finally {
      setEnviando(false);
    }
  }

  const footer = (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <button
        type="button"
        className="btn btn-muted"
        disabled={bloqueado}
        onClick={onClose}
      >
        Agora não
      </button>
      <button
        type="button"
        className="btn btn-primary"
        disabled={bloqueado}
        onClick={() => void handleEnviar()}
      >
        {enviando ? "Enviando fatura…" : "Enviar fatura por e-mail"}
      </button>
    </div>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={titulo}
      subtitle={subtitulo}
      footer={footer}
      closeOnOverlayClick={!bloqueado}
    >
      <div className="space-y-5">
        <div className="space-y-3">
          {campos.map((campo, index) => {
            const id =
              index === 0
                ? "fatura-envio-email"
                : `fatura-envio-email-${campo.key}`;
            const erro = erros[campo.key];
            return (
              <div key={campo.key}>
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <label className="field-label" htmlFor={id}>
                      {index === 0
                        ? "E-mail para envio da fatura"
                        : `E-mail ${index + 1}`}
                    </label>
                    <input
                      id={id}
                      type="email"
                      className={`field-input mt-1.5 h-11 w-full text-sm ${
                        erro
                          ? "!border-brand-red focus:!border-brand-red focus:!ring-brand-red/15"
                          : ""
                      }`}
                      value={campo.value}
                      onChange={(e) =>
                        atualizarCampo(campo.key, e.target.value, index)
                      }
                      placeholder="cliente@empresa.com.br"
                      disabled={bloqueado}
                      autoComplete="email"
                      aria-invalid={Boolean(erro)}
                      aria-describedby={erro ? `${id}-erro` : undefined}
                    />
                  </div>
                  {index > 0 ? (
                    <button
                      type="button"
                      className="btn btn-muted h-11 shrink-0 px-3 text-xs"
                      disabled={bloqueado}
                      onClick={() => removerEmail(campo.key)}
                      aria-label={`Remover e-mail ${index + 1}`}
                    >
                      Remover
                    </button>
                  ) : null}
                </div>
                {erro ? (
                  <p
                    id={`${id}-erro`}
                    className="mt-1.5 text-[11px] font-medium text-brand-red"
                  >
                    {erro}
                  </p>
                ) : null}
                {index === 0 ? (
                  <p className="mt-1.5 text-[11px] leading-relaxed text-app-muted">
                    {temHistorico
                      ? "Último e-mail utilizado para faturamento deste cliente."
                      : "Informe o e-mail responsável pelo recebimento das faturas deste cliente."}
                  </p>
                ) : null}
              </div>
            );
          })}
          <button
            type="button"
            className="text-sm font-semibold text-brand-blue transition hover:text-navy disabled:cursor-not-allowed disabled:opacity-40"
            disabled={bloqueado || campos.length >= FATURA_ENVIO_MAX_DESTINATARIOS}
            onClick={adicionarEmail}
          >
            + Adicionar e-mail
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-app-line bg-[#f8fafc] px-3.5 py-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-[#94a3b8]">
              Fatura
            </p>
            <p className="mt-1 break-words text-sm font-semibold text-navy">
              {fatura.numero ?? "—"}
            </p>
          </div>
          <div className="rounded-xl border border-app-line bg-[#f8fafc] px-3.5 py-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-[#94a3b8]">
              Competência
            </p>
            <p className="mt-1 text-sm font-semibold text-navy">{competencia}</p>
          </div>
          <div className="col-span-2 rounded-xl border border-app-line bg-[#f8fafc] px-3.5 py-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-[#94a3b8]">
              Valor
            </p>
            <p className="mt-1 text-lg font-extrabold tabular-nums text-navy">
              {formatCurrency(fatura.valor_total)}
            </p>
          </div>
        </div>
      </div>
    </Modal>
  );
}
