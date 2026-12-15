import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  formatarEnderecoAtendimentoPortal,
  indexarEnderecosClinicasPortal,
  linhasEnderecoAtendimentoPortal,
  montarAtendimentosFichaPortal,
  payloadAtendimentoSemClinica,
  urlMapaEnderecoPortal,
} from "../lib/portal-agrovias-agendamentos";

const enderecoFonte = {
  rua: "Rua das Flores",
  numero: "120",
  complemento: "Sala 2",
  bairro: "Centro",
  cidade: "Vitória",
  estado: "ES",
  cep: "29000-000",
};
const linhas = linhasEnderecoAtendimentoPortal(enderecoFonte);
assert.deepEqual(linhas, {
  linha1: "Rua Das Flores, 120, Sala 2",
  linha2: "Centro — Vitória/ES — CEP 29000-000",
});
const endereco = formatarEnderecoAtendimentoPortal(enderecoFonte);
assert.equal(
  endereco,
  "Rua Das Flores, 120, Sala 2 — Centro — Vitória/ES — CEP 29000-000"
);
assert.equal(formatarEnderecoAtendimentoPortal({}), null);
assert.match(urlMapaEnderecoPortal(endereco) ?? "", /maps\/search/);

const ark = {
  rua: "Rua Exemplo",
  numero: "10",
  bairro: "Centro",
  cidade: "São Roque",
  estado: "SP",
  cep: "18130000",
  tipoAtendimento: "ordem_chegada",
};

const montados = montarAtendimentosFichaPortal({
  hoje: "2026-12-09",
  cpf: "52998224725",
  nome: "Ana",
  agendamentos: [
    {
      id: "ag-1",
      colaborador_cpf: "529.982.247-25",
      aso: "Admissional",
      status: "agendado",
      data_agendamento: "2026-12-20",
      horario: "09:30:00",
      clinica_id: "cli-norte",
      clinica_nome: "Clínica Norte",
      agendamento_exames: [
        { id: "e1", tipo_exame: "Exame clínico" },
        { id: "e2", tipo_exame: "Audiometria" },
      ],
    },
    {
      id: "ag-2",
      colaborador_cpf: "52998224725",
      aso: "Periódico",
      status: "agendado",
      data_agendamento: "2026-11-01",
      horario: "08:00",
      clinica_nome: "Clínica Norte",
      agendamento_exames: [{ id: "e3", tipo_exame: "Espiroometria" }],
    },
    {
      id: "ag-3",
      colaborador_cpf: "52998224725",
      aso: "Demissional",
      status: "aso_retido",
      data_agendamento: "2026-10-01",
      horario: "10:00",
      clinica_nome: "Clínica Sul",
      agendamento_exames: [],
    },
    // Caso concreto: só clinica_nome (sem clinica_id) — mesmo fallback da lista/modal.
    {
      id: "ag-ark",
      colaborador_cpf: "52998224725",
      aso: "Periódico",
      status: "agendado",
      data_agendamento: "2026-12-22",
      horario: "09:00",
      clinica_nome: "ARK SAUDE",
      agendamento_exames: [{ id: "e4", tipo_exame: "Exame clínico" }],
    },
    {
      id: "outro",
      colaborador_cpf: "39053344705",
      aso: "Periódico",
      status: "agendado",
      data_agendamento: "2026-12-15",
      clinica_nome: "Outra",
    },
  ],
  periodicos: [
    {
      id: "p1",
      colaborador: "Ana",
      colaboradorCpf: "52998224725",
      tipoExame: "Periódico",
      situacao: "Programado",
      previsao: "2027-01-15",
      data: null,
      horario: null,
      agendamentoId: null,
    },
    {
      id: "p2",
      colaborador: "Ana",
      colaboradorCpf: "52998224725",
      tipoExame: "Periódico",
      situacao: "Agendado",
      previsao: null,
      data: "2026-12-20",
      horario: "09:30",
      agendamentoId: "ag-1",
    },
  ],
  enderecosPorId: new Map<string, import("../lib/portal-agrovias-agendamentos").EnderecoClinicaPortal | null>([
    [
      "cli-norte",
      { rua: "Rua A", numero: "10", bairro: "Centro", cidade: "Vitória", estado: "ES", cep: "29000-000" },
    ],
  ]),
  enderecosPorNome: new Map<string, import("../lib/portal-agrovias-agendamentos").EnderecoClinicaPortal | null>([
    [
      "Clínica Norte",
      { rua: "Rua A", numero: "10", bairro: "Centro", cidade: "Vitória", estado: "ES", cep: "29000-000" },
    ],
    ["Clínica Sul", null],
    ["ARK SAUDE", ark],
  ]),
  catalogoExames: [{ id: "c1", nome: "Audiometria", preparo: "Evitar ruído" }],
});

assert.equal(montados.proximos.some((item) => item.id === "ag-1"), true);
assert.equal(montados.proximos.some((item) => item.id === "periodico:p1"), true);
assert.equal(montados.proximos.some((item) => item.id === "periodico:p2"), false);
assert.deepEqual(
  montados.proximos.find((item) => item.id === "ag-1")?.exames.map((exame) => exame.nome),
  ["Exame clínico", "Audiometria"]
);
assert.equal(
  montados.proximos.find((item) => item.id === "ag-1")?.endereco,
  "Rua A, 10 — Centro — Vitória/ES — CEP 29000-000"
);
assert.deepEqual(montados.proximos.find((item) => item.id === "ag-1")?.enderecoLinhas, {
  linha1: "Rua A, 10",
  linha2: "Centro — Vitória/ES — CEP 29000-000",
});
assert.equal(montados.proximos.find((item) => item.id === "ag-1")?.ordemChegada, false);
assert.deepEqual(montados.proximos.find((item) => item.id === "periodico:p1")?.enderecoLinhas, {
  linha1: null,
  linha2: null,
});
assert.equal(montados.proximos.find((item) => item.id === "periodico:p1")?.situacao, "Aguardando agendamento");
assert.equal(montados.proximos.find((item) => item.id === "periodico:p1")?.horarioLabel, null);
assert.equal(montados.historico.find((item) => item.id === "ag-2")?.situacao, "Agendado");
assert.equal(
  montados.historico.find((item) => item.id === "ag-2")?.endereco,
  "Rua A, 10 — Centro — Vitória/ES — CEP 29000-000"
);
assert.equal(montados.historico.find((item) => item.id === "ag-3")?.situacao, "ASO retido");
assert.equal(montados.historico.find((item) => item.id === "ag-3")?.endereco, null);
assert.equal(montados.proximos.find((item) => item.id === "ag-ark")?.ordemChegada, true);
assert.equal(
  montados.proximos.find((item) => item.id === "ag-ark")?.endereco,
  "Rua Exemplo, 10 — Centro — São Roque/SP — CEP 18130-000"
);
assert.equal(montados.proximos.find((item) => item.id === "ag-1")?.preparos[0]?.preparo, "Evitar ruído");
assert.equal(
  JSON.stringify(payloadAtendimentoSemClinica(montados.proximos.find((item) => item.id === "ag-1")!)).includes(
    "Clínica"
  ),
  false
);
assert.equal(payloadAtendimentoSemClinica(montados.proximos.find((item) => item.id === "ag-ark")!).ordemChegada, true);

{
  const ambiguo = indexarEnderecosClinicasPortal(
    [
      {
        nome_fantasia: "ARK SAUDE",
        rua: "Av. A",
        numero: "1",
        bairro: "Centro",
        cidade: "São Roque",
        estado: "SP",
        cep: "18130-470",
      },
      {
        nome_fantasia: "ARK SAUDE",
        rua: "Av. B",
        numero: "2",
        bairro: "Centro",
        cidade: "São Roque",
        estado: "SP",
        cep: "18130-000",
      },
    ],
    ["ARK SAUDE"]
  );
  assert.equal(ambiguo.get("ARK SAUDE"), null);
  const unico = indexarEnderecosClinicasPortal(
    [
      {
        nome_fantasia: "ARK SAUDE",
        rua: "Av. Tiradentes",
        numero: "527",
        complemento: "sala B",
        bairro: "Centro",
        cidade: "São Roque",
        estado: "SP",
        cep: "18130-470",
        tipo_atendimento: "ordem_chegada",
      },
    ],
    ["ARK SAUDE"]
  );
  assert.equal(
    formatarEnderecoAtendimentoPortal(unico.get("ARK SAUDE") ?? null),
    "Av. Tiradentes, 527, sala B — Centro — São Roque/SP — CEP 18130-470"
  );
}

const pagina = readFileSync(join(process.cwd(), "components/portal-agrovias/PortalAgroviasPage.tsx"), "utf8");
const card = readFileSync(join(process.cwd(), "components/portal-agrovias/PortalAgendamentosFicha.tsx"), "utf8");
const servidor = readFileSync(join(process.cwd(), "services/acesso-externo-agrovias.server.ts"), "utf8");
const publicacoes = readFileSync(join(process.cwd(), "services/portal-agrovias-publicacoes.server.ts"), "utf8");
const clinicas = readFileSync(
  join(process.cwd(), "services/portal-agrovias-clinicas-endereco.server.ts"),
  "utf8"
);
const gestao = readFileSync(join(process.cwd(), "services/gestao-plataformas-anexos.server.ts"), "utf8");
assert.match(pagina, /PortalAgendamentosFicha/);
assert.match(card, /Exames a realizar/);
assert.match(card, /md:grid-cols-2/);
assert.match(card, /Ver orientações de preparo/);
assert.match(card, /<details/);
assert.match(card, /IconMapPin/);
assert.match(card, /enderecoLinhas\.linha1/);
assert.match(card, /enderecoLinhas\.linha2/);
assert.match(card, /Copiar endereço/);
assert.match(card, /Ver no mapa/);
assert.match(card, /Ordem de chegada/);
assert.match(card, /Local de atendimento ainda não informado/);
assert.match(card, /Não foi possível carregar o local de atendimento/);
assert.match(card, /Exames ainda não informados/);
assert.match(card, /target="_blank"/);
assert.doesNotMatch(card, /Ver mais|clinica_nome|nome_fantasia|Clínica/);
assert.match(servidor, /agendamento_exames\(id, tipo_exame\)/);
assert.match(servidor, /clinica_id/);
assert.match(publicacoes, /montarAtendimentosFichaPortal/);
assert.match(publicacoes, /carregarEnderecosClinicasPortal/);
assert.match(publicacoes, /enderecosPorNome/);
assert.match(publicacoes, /payloadAtendimentoSemClinica/);
assert.match(clinicas, /precisaNome|chaveClinicaPortal/);
assert.match(gestao, /clinica_id, clinica_nome/);
assert.doesNotMatch(publicacoes, /nome_fantasia|razao_social/);

console.log("portal agrovias agendamentos ok");
