"use client";

import { useState } from "react";
import {
  rotuloCatalogoNr,
  TIPOS_TREINAMENTO_NR,
  TIPO_TREINAMENTO_NR_LABEL,
  type InstrutorTreinamentoNr,
} from "@/lib/gestao-plataforma-treinamentos";
import {
  cursoAtivo,
  type AcaoGestaoPlataformas,
  type CursoCatalogo,
} from "@/lib/gestao-plataformas";
import { formatCurrency, maskMoneyInput, parseMoney } from "@/lib/money";

const INPUT =
  "h-10 w-full rounded-xl border border-[#e8edf5] bg-white px-3 text-sm text-[#0b1f4d] outline-none focus:border-[#c9972b]";
const LABEL = "block text-xs font-medium text-slate-600";

export function GestaoCursosAba({
  cursos,
  salvando,
  onEnviar,
}: {
  cursos: CursoCatalogo[];
  salvando: boolean;
  onEnviar: (acao: AcaoGestaoPlataformas) => void;
}) {
  const [id, setId] = useState<string | undefined>();
  const [nome, setNome] = useState("");
  const [valor, setValor] = useState("");
  const [codigo, setCodigo] = useState("");
  const [tituloTreinamento, setTituloTreinamento] = useState("");
  const [conteudoProgramatico, setConteudoProgramatico] = useState("");
  const [cargaHorariaMinutos, setCargaHorariaMinutos] = useState("");
  const [cargaHorariaTeoriaMinutos, setCargaHorariaTeoriaMinutos] = useState("");
  const [cargaHorariaPraticaMinutos, setCargaHorariaPraticaMinutos] = useState("");
  const [tipoTreinamento, setTipoTreinamento] = useState<"" | "inicial" | "periodico" | "eventual">("");
  const [modalidade, setModalidade] = useState("");
  const [periodicidadeMeses, setPeriodicidadeMeses] = useState("");
  const [instrutores, setInstrutores] = useState<InstrutorTreinamentoNr[]>([
    { nome: "", qualificacao: "" },
  ]);
  const [responsavelTecnicoNome, setResponsavelTecnicoNome] = useState("");
  const [responsavelTecnicoQualificacao, setResponsavelTecnicoQualificacao] = useState("");
  const [organizacaoMinistrante, setOrganizacaoMinistrante] = useState("NAVARRO ENGENHARIA");
  const [mostrarInativos, setMostrarInativos] = useState(false);
  const visiveis = cursos.filter((curso) => mostrarInativos || cursoAtivo(curso));

  function limpar() {
    setId(undefined);
    setNome("");
    setValor("");
    setCodigo("");
    setTituloTreinamento("");
    setConteudoProgramatico("");
    setCargaHorariaMinutos("");
    setCargaHorariaTeoriaMinutos("");
    setCargaHorariaPraticaMinutos("");
    setTipoTreinamento("");
    setModalidade("");
    setPeriodicidadeMeses("");
    setInstrutores([{ nome: "", qualificacao: "" }]);
    setResponsavelTecnicoNome("");
    setResponsavelTecnicoQualificacao("");
    setOrganizacaoMinistrante("NAVARRO ENGENHARIA");
  }

  function editar(curso: CursoCatalogo) {
    setId(curso.id);
    setNome(curso.nome);
    setValor(formatCurrency(curso.valorCentavos / 100));
    setCodigo(curso.codigo ?? "");
    setTituloTreinamento(curso.tituloTreinamento ?? "");
    setConteudoProgramatico(curso.conteudoProgramatico ?? "");
    setCargaHorariaMinutos(curso.cargaHorariaMinutos ? String(curso.cargaHorariaMinutos) : "");
    setCargaHorariaTeoriaMinutos(
      curso.cargaHorariaTeoriaMinutos ? String(curso.cargaHorariaTeoriaMinutos) : ""
    );
    setCargaHorariaPraticaMinutos(
      curso.cargaHorariaPraticaMinutos ? String(curso.cargaHorariaPraticaMinutos) : ""
    );
    setTipoTreinamento(curso.tipoTreinamento ?? "");
    setModalidade(curso.modalidade ?? "");
    setPeriodicidadeMeses(curso.periodicidadeMeses ? String(curso.periodicidadeMeses) : "");
    setInstrutores(
      curso.instrutores && curso.instrutores.length > 0
        ? curso.instrutores
        : [{ nome: "", qualificacao: "" }]
    );
    setResponsavelTecnicoNome(curso.responsavelTecnicoNome ?? "");
    setResponsavelTecnicoQualificacao(curso.responsavelTecnicoQualificacao ?? "");
    setOrganizacaoMinistrante(curso.organizacaoMinistrante || "NAVARRO ENGENHARIA");
  }

  return (
    <div className="space-y-3">
      <form
        className="space-y-3 rounded-2xl border border-[#e8edf5] border-t-2 border-t-[#c9972b] bg-white p-4"
        onSubmit={(event) => {
          event.preventDefault();
          const centavos = Math.round(parseMoney(valor) * 100);
          onEnviar({
            acao: "salvar_curso",
            id,
            nome,
            valorCentavos: centavos,
            codigo: codigo || null,
            tituloTreinamento: tituloTreinamento || null,
            conteudoProgramatico: conteudoProgramatico || null,
            cargaHorariaMinutos: cargaHorariaMinutos ? Number(cargaHorariaMinutos) : null,
            cargaHorariaTeoriaMinutos: cargaHorariaTeoriaMinutos
              ? Number(cargaHorariaTeoriaMinutos)
              : null,
            cargaHorariaPraticaMinutos: cargaHorariaPraticaMinutos
              ? Number(cargaHorariaPraticaMinutos)
              : null,
            tipoTreinamento: tipoTreinamento || null,
            modalidade: modalidade || null,
            periodicidadeMeses: periodicidadeMeses ? Number(periodicidadeMeses) : null,
            instrutores: instrutores.filter((item) => item.nome.trim()),
            responsavelTecnicoNome: responsavelTecnicoNome || null,
            responsavelTecnicoQualificacao: responsavelTecnicoQualificacao || null,
            organizacaoMinistrante: organizacaoMinistrante || null,
          });
          if (!id) limpar();
        }}
      >
        <p className="text-sm text-slate-600">
          Cadastre cada treinamento com código, escopo e carga horária próprios. O conteúdo deve
          seguir a NR oficial aplicável — este formulário não inventa cargas nem programas.
        </p>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          <label className={LABEL}>
            Nome da NR / catálogo
            <input className={`${INPUT} mt-1`} value={nome} onChange={(e) => setNome(e.target.value)} required />
          </label>
          <label className={LABEL}>
            Código da NR
            <input className={`${INPUT} mt-1`} value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="Ex.: NR-35" />
          </label>
          <label className={LABEL}>
            Nome do treinamento
            <input
              className={`${INPUT} mt-1`}
              value={tituloTreinamento}
              onChange={(e) => setTituloTreinamento(e.target.value)}
              placeholder="Escopo específico"
            />
          </label>
          <label className={LABEL}>
            Valor
            <input
              className={`${INPUT} mt-1`}
              inputMode="numeric"
              value={valor}
              onChange={(e) => setValor(maskMoneyInput(e.target.value))}
              required
            />
          </label>
          <label className={LABEL}>
            Carga horária total (min)
            <input
              className={`${INPUT} mt-1`}
              inputMode="numeric"
              value={cargaHorariaMinutos}
              onChange={(e) => setCargaHorariaMinutos(e.target.value.replace(/\D/g, ""))}
            />
          </label>
          <label className={LABEL}>
            Teoria (min)
            <input
              className={`${INPUT} mt-1`}
              inputMode="numeric"
              value={cargaHorariaTeoriaMinutos}
              onChange={(e) => setCargaHorariaTeoriaMinutos(e.target.value.replace(/\D/g, ""))}
            />
          </label>
          <label className={LABEL}>
            Prática (min)
            <input
              className={`${INPUT} mt-1`}
              inputMode="numeric"
              value={cargaHorariaPraticaMinutos}
              onChange={(e) => setCargaHorariaPraticaMinutos(e.target.value.replace(/\D/g, ""))}
            />
          </label>
          <label className={LABEL}>
            Tipo
            <select
              className={`${INPUT} mt-1`}
              value={tipoTreinamento}
              onChange={(e) => setTipoTreinamento(e.target.value as typeof tipoTreinamento)}
            >
              <option value="">Selecione</option>
              {TIPOS_TREINAMENTO_NR.map((tipo) => (
                <option key={tipo} value={tipo}>
                  {TIPO_TREINAMENTO_NR_LABEL[tipo]}
                </option>
              ))}
            </select>
          </label>
          <label className={LABEL}>
            Modalidade
            <input className={`${INPUT} mt-1`} value={modalidade} onChange={(e) => setModalidade(e.target.value)} />
          </label>
          <label className={LABEL}>
            Periodicidade (meses)
            <input
              className={`${INPUT} mt-1`}
              inputMode="numeric"
              value={periodicidadeMeses}
              onChange={(e) => setPeriodicidadeMeses(e.target.value.replace(/\D/g, ""))}
            />
          </label>
          <label className={`${LABEL} sm:col-span-2 xl:col-span-3`}>
            Conteúdo programático
            <textarea
              className="mt-1 min-h-[90px] w-full rounded-xl border border-[#e8edf5] bg-white px-3 py-2 text-sm"
              value={conteudoProgramatico}
              onChange={(e) => setConteudoProgramatico(e.target.value)}
            />
          </label>
          <label className={LABEL}>
            Responsável técnico
            <input
              className={`${INPUT} mt-1`}
              value={responsavelTecnicoNome}
              onChange={(e) => setResponsavelTecnicoNome(e.target.value)}
            />
          </label>
          <label className={LABEL}>
            Qualificação do responsável
            <input
              className={`${INPUT} mt-1`}
              value={responsavelTecnicoQualificacao}
              onChange={(e) => setResponsavelTecnicoQualificacao(e.target.value)}
            />
          </label>
          <label className={LABEL}>
            Organização ministrante
            <input
              className={`${INPUT} mt-1`}
              value={organizacaoMinistrante}
              onChange={(e) => setOrganizacaoMinistrante(e.target.value)}
            />
          </label>
        </div>
        <div className="space-y-2">
          <p className={LABEL}>Instrutores e qualificações</p>
          {instrutores.map((item, indice) => (
            <div key={indice} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <input
                className={INPUT}
                placeholder="Nome"
                value={item.nome}
                onChange={(e) =>
                  setInstrutores((atual) =>
                    atual.map((linha, i) => (i === indice ? { ...linha, nome: e.target.value } : linha))
                  )
                }
              />
              <input
                className={INPUT}
                placeholder="Qualificação"
                value={item.qualificacao}
                onChange={(e) =>
                  setInstrutores((atual) =>
                    atual.map((linha, i) =>
                      i === indice ? { ...linha, qualificacao: e.target.value } : linha
                    )
                  )
                }
              />
              <button
                type="button"
                className="btn"
                onClick={() => setInstrutores((atual) => atual.filter((_, i) => i !== indice))}
              >
                Remover
              </button>
            </div>
          ))}
          <button
            type="button"
            className="btn"
            onClick={() => setInstrutores((atual) => [...atual, { nome: "", qualificacao: "" }])}
          >
            Incluir instrutor
          </button>
        </div>
        <div className="flex gap-2">
          <button type="submit" className="btn btn-primary" disabled={salvando}>
            {id ? "Salvar NR" : "Cadastrar NR"}
          </button>
          {id ? (
            <button type="button" className="btn" onClick={limpar}>
              Cancelar
            </button>
          ) : null}
        </div>
      </form>
      <label className="flex items-center gap-2 text-sm text-[#0b1f4d]">
        <input
          type="checkbox"
          checked={mostrarInativos}
          onChange={(event) => setMostrarInativos(event.target.checked)}
        />
        Mostrar NRs inativas
      </label>
      <section className="overflow-hidden rounded-2xl border border-[#e8edf5] bg-white">
        <ul className="divide-y divide-[#e8edf5]">
          {visiveis.map((curso) => (
            <li
              key={curso.id}
              className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <p className="font-medium text-[#0b1f4d]">{rotuloCatalogoNr(curso)}</p>
                <p className="text-xs text-slate-500">
                  {formatCurrency(curso.valorCentavos / 100)}
                  {curso.tipoTreinamento
                    ? ` · ${TIPO_TREINAMENTO_NR_LABEL[curso.tipoTreinamento]}`
                    : ""}
                  {curso.inativadoEm ? " · inativa" : ""}
                </p>
              </div>
              <div className="flex gap-2">
                <button type="button" className="btn" onClick={() => editar(curso)}>
                  Editar
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={salvando}
                  onClick={() =>
                    onEnviar(
                      curso.inativadoEm
                        ? { acao: "reativar_curso", id: curso.id }
                        : { acao: "inativar_curso", id: curso.id }
                    )
                  }
                >
                  {curso.inativadoEm ? "Reativar" : "Inativar"}
                </button>
              </div>
            </li>
          ))}
          {visiveis.length === 0 ? (
            <li className="px-4 py-6 text-sm text-slate-500">
              {cursos.length === 0
                ? "Nenhuma NR cadastrada."
                : "Nenhuma NR ativa neste filtro."}
            </li>
          ) : null}
        </ul>
      </section>
    </div>
  );
}
