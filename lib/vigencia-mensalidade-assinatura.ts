import { addMonthsToIsoDate } from "@/lib/cliente-contrato-dates";
import {
  addCalendarMonths,
  montarDatasMensalidadesPlano,
  montarDatasMensalidadesQuintoDiaUtil,
} from "@/lib/contrato-pagamento";
import {
  diaVencimentoMensalidadeValido,
  vencimentoMensalidadeQuintoDiaUtil,
} from "@/lib/contrato-navarro";

function iso(value: string | null | undefined): string | null {
  const texto = (value ?? "").trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(texto) ? texto : null;
}

export function diaAnteriorIso(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) throw new Error("Data ISO inválida.");
  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]) - 1
  );
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export type RealinhamentoVigencia = {
  inicio: string;
  fim: string;
  inicioDeslocado: string;
  fimDeslocado: string;
};

/**
 * Vigência gravada um mês depois da assinatura, com término 12 meses depois
 * desse início deslocado. Um contrato anterior que termina na véspera desse
 * início é renovação com início futuro e não entra aqui.
 */
export function realinhamentoVigenciaUmMesAposAssinatura(params: {
  assinaturaIso: string | null | undefined;
  dataInicio: string | null | undefined;
  dataFim: string | null | undefined;
  temAntecessorImediato: boolean;
}): RealinhamentoVigencia | null {
  if (params.temAntecessorImediato) return null;
  const assinatura = iso(params.assinaturaIso);
  const inicio = iso(params.dataInicio);
  const fim = iso(params.dataFim);
  if (!assinatura || !inicio || !fim) return null;
  const inicioDeslocado = addCalendarMonths(assinatura, 1);
  if (inicio !== inicioDeslocado) return null;
  const fimDeslocado = addMonthsToIsoDate(inicioDeslocado, 12);
  if (fim !== fimDeslocado) return null;
  return {
    inicio: assinatura,
    fim: addMonthsToIsoDate(assinatura, 12),
    inicioDeslocado,
    fimDeslocado,
  };
}

export function parcelaMantemVencimento(parcela: {
  pagoEmIso?: string | null;
  valorRecebido?: number | null;
  comprovantePath?: string | null;
}): boolean {
  if (iso(parcela.pagoEmIso)) return true;
  const recebido = Number(parcela.valorRecebido);
  if (Number.isFinite(recebido) && recebido > 0) return true;
  if ((parcela.comprovantePath ?? "").trim()) return true;
  return false;
}

export function vencimentosRealinhados(params: {
  inicioCorreto: string;
  dia: number | null;
  vencimentoRegra: string | null;
  quantidade: number;
}): string[] | null {
  const quantidade = Math.floor(params.quantidade);
  if (!Number.isInteger(quantidade) || quantidade < 1) return null;
  if (vencimentoMensalidadeQuintoDiaUtil(params.vencimentoRegra)) {
    return montarDatasMensalidadesQuintoDiaUtil({
      inicioVigenciaIso: params.inicioCorreto,
      quantidade,
    });
  }
  const dia = diaVencimentoMensalidadeValido(params.dia);
  if (!dia) return null;
  return montarDatasMensalidadesPlano({
    inicioVigenciaIso: params.inicioCorreto,
    dia,
    quantidade,
  });
}
