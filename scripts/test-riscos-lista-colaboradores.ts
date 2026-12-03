/**
 * Fluxo da lista de colaboradores da pesquisa:
 * carga inicial, exclusão, correção de CPF/nascimento, atualização,
 * ausência de ativos, criação, reconfirmação e congelamento.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isValidCPF } from "../lib/cpf";
import {
  isListaPresencaEtapaConcluida,
  mapListaPresencaFromTracking,
} from "../lib/riscos-lista-presenca";
import {
  buildRiscosPsicossociaisProcesso,
  RISCOS_PSICOSSOCIAIS_ETAPA_LABELS,
} from "../lib/riscos-psicossociais";
import { buildLaudosSstProcesso } from "../lib/laudos-sst";
import type { ImplantacaoProcesso } from "../lib/implantacao-clientes";
import {
  confirmacaoFicouObsoleta,
  exibirDadosColaboradorPesquisa,
  hashListaSelecionada,
  listaPesquisaCongelada,
  mesclarConferenciaPreservandoOrdem,
  montarLinhasConferencia,
  MSG_SEM_COLABORADORES_ATIVOS,
  planejarSincronizacaoParticipantes,
  selecaoAposAtualizacao,
  validarConfirmacaoLista,
  type FichaColaboradorCadastro,
  type PessoaListaPesquisa,
  type SelecaoColaboradorPesquisa,
} from "../lib/riscos-lista-colaboradores";

const CPF_ANA = "52998224725";
const CPF_BRUNO = "15350946056";
assert.equal(isValidCPF(CPF_ANA), true);
assert.equal(isValidCPF(CPF_BRUNO), true);

const ANA = "colab-ana";
const BRUNO = "colab-bruno";
const CARLA = "colab-carla";

function pessoa(
  parcial: Partial<PessoaListaPesquisa> & Pick<PessoaListaPesquisa, "colaboradorId">
): PessoaListaPesquisa {
  return {
    nome: "Ana Souza",
    cpf: CPF_ANA,
    dataNascimento: "1990-05-15",
    cargo: "Analista",
    ...parcial,
  };
}

function ficha(
  parcial: Partial<FichaColaboradorCadastro> & Pick<FichaColaboradorCadastro, "id">
): FichaColaboradorCadastro {
  return {
    cpfVinculo: CPF_ANA,
    nome: null,
    cargo: null,
    cpfCadastro: null,
    dataNascimento: null,
    cadastroEditadoEm: null,
    ...parcial,
  };
}

const implantacao = {
  orcamento: {
    id: "o1",
    numero: "ORC-2026-0001",
    cliente_nome: "ACME",
    cliente_cnpj: "12.345.678/0001-90",
    responsavel: "BRUNA",
    status: "aprovado",
  },
  etapaAtual: "concluido",
  dataAprovacao: "2026-06-01T12:00:00Z",
  numeroContrato: "CT-1",
  possuiPacoteCompletoSst: true,
} as ImplantacaoProcesso;

const laudosConcluido = buildLaudosSstProcesso(implantacao, {
  orcamento_id: "o1",
  etapa_atual: "envio_cliente",
  etapas_concluidas: 6,
  status: "concluido",
  entrada_em: "2026-08-12T15:00:00Z",
});

console.log("1. primeira conferência seleciona todos os ativos");
{
  const linhas = montarLinhasConferencia({
    pessoas: [
      pessoa({ colaboradorId: ANA, nome: "Ana Souza" }),
      pessoa({
        colaboradorId: BRUNO,
        nome: "Bruno Lima",
        cpf: CPF_BRUNO,
        cargo: "Auxiliar",
      }),
    ],
    selecao: [],
  });
  assert.equal(linhas.length, 2);
  assert.ok(linhas.every((linha) => linha.selecionado));
  assert.deepEqual(
    linhas.map((linha) => linha.nome),
    ["Ana Souza", "Bruno Lima"]
  );
}

console.log("2. exclusão e reinclusão preservam o colaborador ativo");
{
  const pessoas = [
    pessoa({ colaboradorId: ANA }),
    pessoa({
      colaboradorId: BRUNO,
      nome: "Bruno Lima",
      cpf: CPF_BRUNO,
      dataNascimento: null,
      cargo: "",
    }),
  ];
  const excluidos: SelecaoColaboradorPesquisa[] = [
    { colaboradorId: BRUNO, selecionado: false, exclusaoManual: true },
  ];
  const semBruno = montarLinhasConferencia({ pessoas, selecao: excluidos });
  const bruno = semBruno.find((linha) => linha.colaboradorId === BRUNO);
  assert.equal(bruno?.selecionado, false);
  assert.equal(bruno?.exclusaoManual, true);
  assert.equal(
    semBruno.find((linha) => linha.colaboradorId === ANA)?.selecionado,
    true
  );

  const reinclusos = montarLinhasConferencia({
    pessoas,
    selecao: [
      { colaboradorId: BRUNO, selecionado: true, exclusaoManual: false },
    ],
  });
  assert.equal(
    reinclusos.find((linha) => linha.colaboradorId === BRUNO)?.selecionado,
    true
  );
}

console.log("3. correção de CPF e nascimento mantém a seleção pelo id");
{
  const antes = exibirDadosColaboradorPesquisa({
    nomeConsolidado: "Ana Souza",
    cpfVinculo: CPF_ANA,
    cargoConsolidado: "Analista",
    ficha: ficha({ id: ANA, dataNascimento: null }),
  });
  const linhasAntes = montarLinhasConferencia({
    pessoas: [{ colaboradorId: ANA, ...antes }],
    selecao: [{ colaboradorId: ANA, selecionado: true, exclusaoManual: false }],
  });
  const hashAntes = hashListaSelecionada(linhasAntes);

  const corrigido = exibirDadosColaboradorPesquisa({
    nomeConsolidado: "Ana Souza",
    cpfVinculo: CPF_ANA,
    cargoConsolidado: "Analista",
    ficha: ficha({
      id: ANA,
      cpfCadastro: CPF_BRUNO,
      dataNascimento: "1992-01-20",
      nome: "Ana Souza",
      cargo: "Analista",
      cadastroEditadoEm: "2026-12-03T12:00:00Z",
    }),
  });
  assert.equal(corrigido.cpf, CPF_BRUNO);
  assert.equal(corrigido.dataNascimento, "1992-01-20");
  const linhasDepois = montarLinhasConferencia({
    pessoas: [{ colaboradorId: ANA, ...corrigido }],
    selecao: [{ colaboradorId: ANA, selecionado: true, exclusaoManual: false }],
  });
  assert.equal(linhasDepois[0]?.selecionado, true);
  assert.equal(linhasDepois[0]?.cpf, CPF_BRUNO);
  assert.notEqual(hashListaSelecionada(linhasDepois), hashAntes);

  const exclusao = montarLinhasConferencia({
    pessoas: [{ colaboradorId: ANA, ...corrigido }],
    selecao: [{ colaboradorId: ANA, selecionado: false, exclusaoManual: true }],
  });
  assert.equal(exclusao[0]?.selecionado, false);
  assert.equal(exclusao[0]?.cpf, CPF_BRUNO);
}

console.log("4. atualização inclui admissão, retira desligado e preserva exclusão");
{
  const selecao: SelecaoColaboradorPesquisa[] = [
    { colaboradorId: ANA, selecionado: true, exclusaoManual: false },
    { colaboradorId: BRUNO, selecionado: false, exclusaoManual: true },
    { colaboradorId: "desligado", selecionado: true, exclusaoManual: false },
  ];
  const restantes = selecaoAposAtualizacao({
    ativosIds: [ANA, BRUNO, CARLA],
    selecao,
  });
  assert.deepEqual(
    restantes.map((item) => item.colaboradorId).sort(),
    [ANA, BRUNO]
  );
  const linhas = montarLinhasConferencia({
    pessoas: [
      pessoa({ colaboradorId: ANA }),
      pessoa({
        colaboradorId: BRUNO,
        nome: "Bruno Lima",
        cpf: CPF_BRUNO,
      }),
      pessoa({
        colaboradorId: CARLA,
        nome: "Carla Dias",
        cpf: CPF_ANA,
        cargo: "Técnica",
      }),
    ],
    selecao: restantes,
  });
  assert.equal(linhas.find((l) => l.colaboradorId === CARLA)?.selecionado, true);
  assert.equal(linhas.find((l) => l.colaboradorId === BRUNO)?.selecionado, false);
  assert.equal(
    linhas.some((l) => l.colaboradorId === "desligado"),
    false
  );
  const hashNovo = hashListaSelecionada(linhas);
  assert.equal(
    confirmacaoFicouObsoleta({
      confirmada: true,
      hashConfirmado: "hash-antigo",
      hashAtual: hashNovo,
    }),
    true
  );
  assert.equal(
    confirmacaoFicouObsoleta({
      confirmada: true,
      hashConfirmado: hashNovo,
      hashAtual: hashNovo,
    }),
    false
  );
}

console.log("5. sem ativos a etapa permanece pendente");
{
  const vazio = validarConfirmacaoLista([]);
  assert.equal(vazio.ok, false);
  if (!vazio.ok) {
    assert.equal(vazio.codigo, "sem_ativos");
    assert.equal(vazio.mensagem, MSG_SEM_COLABORADORES_ATIVOS);
  }
  const processo = buildRiscosPsicossociaisProcesso(laudosConcluido, {
    orcamento_id: "o1",
    etapa_atual: "lista_presenca",
    etapas_concluidas: 0,
    entrada_em: "2026-08-12T15:00:00Z",
  });
  assert.equal(processo.listaPresencaConcluida, false);
  assert.equal(processo.etapaAtual, "conferir_colaboradores");
  assert.equal(
    RISCOS_PSICOSSOCIAIS_ETAPA_LABELS[processo.etapaAtual],
    "Conferir colaboradores"
  );
}

console.log("6. confirmação exige selecionado completo e ignora excluído incompleto");
{
  const linhas = montarLinhasConferencia({
    pessoas: [
      pessoa({ colaboradorId: ANA }),
      pessoa({
        colaboradorId: BRUNO,
        nome: "Bruno Lima",
        cpf: "",
        dataNascimento: null,
        cargo: "",
      }),
    ],
    selecao: [
      { colaboradorId: BRUNO, selecionado: false, exclusaoManual: true },
    ],
  });
  const ok = validarConfirmacaoLista(linhas);
  assert.equal(ok.ok, true);

  const incompleto = montarLinhasConferencia({
    pessoas: [
      pessoa({ colaboradorId: ANA, dataNascimento: null, cargo: "—" }),
      pessoa({ colaboradorId: BRUNO, nome: "Bruno Lima", cpf: CPF_BRUNO }),
    ],
    selecao: [],
  });
  const erro = validarConfirmacaoLista(incompleto);
  assert.equal(erro.ok, false);
  if (!erro.ok) {
    assert.equal(erro.codigo, "incompletos");
    assert.equal(erro.erros.length, 1);
    assert.equal(erro.erros[0]?.linha, 1);
    assert.deepEqual(erro.erros[0]?.campos, ["data_nascimento", "cargo"]);
    assert.match(erro.mensagem, /Linha 1/);
    assert.match(erro.mensagem, /Data de nascimento/);
    assert.match(erro.mensagem, /Cargo/);
  }

  const nenhum = validarConfirmacaoLista(
    montarLinhasConferencia({
      pessoas: [pessoa({ colaboradorId: ANA })],
      selecao: [
        { colaboradorId: ANA, selecionado: false, exclusaoManual: true },
      ],
    })
  );
  assert.equal(nenhum.ok, false);
  if (!nenhum.ok) assert.equal(nenhum.codigo, "sem_selecionados");
}

console.log("7. criação e reconfirmação atualizam sem duplicar; CPF corrigido casa pelo id");
{
  const desejados = [
    pessoa({ colaboradorId: ANA, cpf: CPF_BRUNO, dataNascimento: "1992-01-20" }),
  ];
  const criacao = planejarSincronizacaoParticipantes({
    desejados,
    existentes: [],
  });
  assert.equal(criacao.inserir.length, 1);
  assert.equal(criacao.atualizar.length, 0);

  const deNovo = planejarSincronizacaoParticipantes({
    desejados,
    existentes: [
      {
        id: "part-1",
        colaboradorId: ANA,
        nome: "Ana Souza",
        cpf: CPF_BRUNO,
        dataNascimento: "1992-01-20",
        cargo: "Analista",
        status: "pendente",
        removidoEm: null,
      },
    ],
  });
  assert.equal(deNovo.inserir.length, 0);
  assert.equal(deNovo.atualizar.length, 0);
  assert.equal(deNovo.remover.length, 0);

  const cpfCorrigido = planejarSincronizacaoParticipantes({
    desejados,
    existentes: [
      {
        id: "part-1",
        colaboradorId: ANA,
        nome: "Ana Souza",
        cpf: CPF_ANA,
        dataNascimento: "1990-05-15",
        cargo: "Analista",
        status: "pendente",
        removidoEm: null,
      },
    ],
  });
  assert.equal(cpfCorrigido.inserir.length, 0);
  assert.equal(cpfCorrigido.atualizar.length, 1);
  assert.equal(cpfCorrigido.atualizar[0]?.participanteId, "part-1");
  assert.equal(cpfCorrigido.atualizar[0]?.desejado.cpf, CPF_BRUNO);
}

console.log("8. depois do início a lista fica congelada");
{
  assert.equal(listaPesquisaCongelada({ campanhaStatus: "aberta" }), true);
  assert.equal(listaPesquisaCongelada({ campanhaStatus: "encerrada" }), true);
  assert.equal(
    listaPesquisaCongelada({ campanhaStatus: "em_preparacao" }),
    false
  );
  assert.equal(
    listaPesquisaCongelada({
      campanhaStatus: "em_preparacao",
      participantes: [
        { status: "iniciado", removidoEm: null },
      ],
    }),
    true
  );
}

console.log("9. processo antigo com anexo continua acessível e concluído");
{
  const antigo = buildRiscosPsicossociaisProcesso(laudosConcluido, {
    orcamento_id: "o1",
    etapa_atual: "lista_presenca",
    etapas_concluidas: 0,
    entrada_em: "2026-08-12T15:00:00Z",
    lista_solicitada: true,
    lista_solicitada_em: "2026-08-10",
    lista_recebida: true,
    lista_anexo_path: "o1/lista-antiga.pdf",
    lista_anexo_nome: "lista-antiga.pdf",
  });
  assert.equal(isListaPresencaEtapaConcluida(antigo.listaPresenca), true);
  assert.equal(antigo.listaPresenca.lista_anexo_path, "o1/lista-antiga.pdf");
  assert.equal(antigo.listaPresenca.lista_anexo_nome, "lista-antiga.pdf");
  assert.equal(antigo.etapaAtual, "abrir_pesquisa");

  const novo = mapListaPresencaFromTracking({
    lista_confirmada: true,
    lista_confirmada_em: "2026-12-03T12:00:00Z",
  });
  assert.equal(isListaPresencaEtapaConcluida(novo), true);
  assert.equal(novo.lista_anexo_path, null);
  assert.equal(novo.lista_solicitada, false);
}

console.log("10. a tela usa o novo fluxo e mantém o anexo histórico");
{
  const card = readFileSync(
    join(process.cwd(), "components/riscos-psicossociais/RiscosPainelPreRequisitos.tsx"),
    "utf8"
  );
  const modal = readFileSync(
    join(
      process.cwd(),
      "components/riscos-psicossociais/RiscosConferirColaboradoresModal.tsx"
    ),
    "utf8"
  );
  const form = readFileSync(
    join(process.cwd(), "components/clientes/ClienteColaboradoresSection.tsx"),
    "utf8"
  );
  assert.match(card, /Colaboradores da pesquisa/);
  assert.match(card, /Conferir lista/);
  assert.match(card, /Anexo histórico/);
  assert.match(card, /Ver anexo/);
  assert.match(modal, /Atualizar lista/);
  assert.match(modal, /Confirmar lista/);
  assert.match(modal, /Editar em Clientes/);
  assert.match(modal, /EditarColaboradorDialog/);
  assert.doesNotMatch(modal, /\/clientes\?cliente=/);
  assert.match(modal, /closeOnEscape=\{!editor\}/);
  assert.match(modal, /mesclarConferenciaPreservandoOrdem/);
  assert.match(modal, /\[open, orcamentoId, campanhaId, consultar\]/);
  assert.doesNotMatch(modal, /\[open, pedir\]/);
  assert.match(modal, /erro && !dados/);
  assert.doesNotMatch(modal, /\[alvo, aplicar, onAlterada\]/);
  assert.match(form, /Data de nascimento/);
  assert.match(form, /Pode ficar em branco/);
  assert.match(form, /createPortal/);
  assert.match(form, /event.key !== "Escape"/);
  assert.match(form, /aria-label="Fechar"/);
  assert.match(form, /toast.error\(json.error/);
}

console.log("11. edição preserva ordem, exclusão e o nascimento salvo");
{
  const antes = montarLinhasConferencia({
    pessoas: [
      pessoa({
        colaboradorId: BRUNO,
        nome: "Bruno Lima",
        cpf: CPF_BRUNO,
        dataNascimento: null,
        cargo: "Auxiliar",
      }),
      pessoa({ colaboradorId: ANA, nome: "Ana Souza", dataNascimento: null }),
    ],
    selecao: [{ colaboradorId: BRUNO, selecionado: false, exclusaoManual: true }],
  });
  const atualizada = montarLinhasConferencia({
    pessoas: [
      pessoa({
        colaboradorId: BRUNO,
        nome: "Bruno Lima",
        cpf: CPF_BRUNO,
        dataNascimento: "1988-01-02",
        cargo: "Auxiliar",
      }),
      pessoa({
        colaboradorId: ANA,
        nome: "Ana Souza",
        dataNascimento: "1991-03-04",
      }),
    ],
    selecao: [{ colaboradorId: BRUNO, selecionado: false, exclusaoManual: true }],
  });
  const mesclada = mesclarConferenciaPreservandoOrdem(antes, [...atualizada].reverse());
  assert.deepEqual(
    mesclada.map((linha) => linha.colaboradorId),
    antes.map((linha) => linha.colaboradorId)
  );
  const ana = mesclada.find((linha) => linha.colaboradorId === ANA);
  const bruno = mesclada.find((linha) => linha.colaboradorId === BRUNO);
  assert.ok(ana);
  assert.ok(bruno);
  assert.equal(ana.dataNascimento, "1991-03-04");
  assert.equal(ana.camposFaltantes.includes("data_nascimento"), false);
  assert.equal(ana.selecionado, true);
  assert.equal(bruno.selecionado, false);
  assert.equal(bruno.exclusaoManual, true);
  assert.equal(
    confirmacaoFicouObsoleta({
      confirmada: true,
      hashConfirmado: hashListaSelecionada(antes),
      hashAtual: hashListaSelecionada(mesclada),
    }),
    true
  );
}

console.log("test-riscos-lista-colaboradores: OK");
