import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CAMPOS_POR_ABA_FICHA,
  extrairPedacoFicha,
  mesclarPedacoFicha,
  simularTrocaAbasFicha,
} from "../lib/portal-agrovias-ficha-merge";
import {
  limparCachePortal,
  mesclarFichaCachePortal,
  lerFichaCachePortal,
  chaveCachePortal,
} from "../lib/portal-agrovias-cache-cliente";

const identidade = { id: "c1", nome: "Marina Souza", cargo: "Jardineira" };

const respostaAgendamentos = {
  atendimentos: {
    proximos: [{ id: "p1", tipoExame: "Admissional" }],
    historico: [{ id: "h1", tipoExame: "Periódico" }],
  },
  exames: [{ id: "e1", tipoExame: "Admissional", situacao: "Agendado", quando: "10/12/2026" }],
  proximos: [{ id: "p1" }],
  realizados: [{ id: "h1" }],
};

const respostaAsos = {
  asos: [{ id: "aso1", tipoExame: "Admissional", data: "2026-12-01", arquivoNome: "aso.pdf" }],
  asosAssinados: [
    {
      chave: "ag1",
      agendamentoId: "ag1",
      tipoExame: "Admissional",
      situacao: "aguardando",
      situacaoLabel: "Aguardando ASO assinado",
    },
  ],
  // Simula payload antigo/parcial que trazia listas vazias de outras abas.
  atendimentos: { proximos: [], historico: [] },
  exames: [],
  proximos: [],
  realizados: [],
};

const respostaAsosVaziaLegitima = {
  asos: [],
  asosAssinados: [],
};

const fichaFinal = simularTrocaAbasFicha({
  identidade,
  respostas: {
    agendamentos: respostaAgendamentos,
    asos: respostaAsos,
  },
  sequencia: ["agendamentos", "asos", "agendamentos", "asos"],
});

assert.equal((fichaFinal.atendimentos as { proximos: unknown[] }).proximos.length, 1);
assert.equal((fichaFinal.atendimentos as { historico: unknown[] }).historico.length, 1);
assert.equal((fichaFinal.asos as unknown[]).length, 1);
assert.equal((fichaFinal.asosAssinados as unknown[]).length, 1);

const pedacoAsos = extrairPedacoFicha(
  { colaborador: identidade, ...respostaAsos } as Record<string, unknown>,
  "asos"
);
assert.equal(Object.prototype.hasOwnProperty.call(pedacoAsos, "atendimentos"), false);
assert.equal(Object.prototype.hasOwnProperty.call(pedacoAsos, "exames"), false);
assert.equal(Object.prototype.hasOwnProperty.call(pedacoAsos, "asos"), true);

const mesclado = mesclarPedacoFicha(
  {
    colaborador: identidade,
    atendimentos: respostaAgendamentos.atendimentos,
  } as Record<string, unknown>,
  pedacoAsos
);
assert.equal((mesclado.atendimentos as { proximos: unknown[] }).proximos.length, 1);
assert.equal((mesclado.asos as unknown[]).length, 1);

limparCachePortal();
const chave = chaveCachePortal("user-1", "cliente-1");
mesclarFichaCachePortal(chave, "c1", {
  ...extrairPedacoFicha({ colaborador: identidade, ...respostaAgendamentos } as Record<string, unknown>, "agendamentos"),
  _aba_agendamentos: true,
});
mesclarFichaCachePortal(chave, "c1", {
  ...extrairPedacoFicha({ colaborador: identidade, ...respostaAsos } as Record<string, unknown>, "asos"),
  _aba_asos: true,
});
const cache = lerFichaCachePortal(chave, "c1");
assert.ok(cache);
assert.equal((cache!.atendimentos as { proximos: unknown[] }).proximos.length, 1);
assert.equal((cache!.asos as unknown[]).length, 1);

const vazioPreservado = mesclarPedacoFicha(
  {
    colaborador: identidade,
    atendimentos: respostaAgendamentos.atendimentos,
    asos: respostaAsos.asos,
  } as Record<string, unknown>,
  extrairPedacoFicha({ colaborador: identidade, ...respostaAsosVaziaLegitima } as Record<string, unknown>, "asos")
);
assert.equal((vazioPreservado.atendimentos as { proximos: unknown[] }).proximos.length, 1);
assert.equal((vazioPreservado.asos as unknown[]).length, 0);

assert.deepEqual([...CAMPOS_POR_ABA_FICHA.agendamentos], ["atendimentos", "exames", "proximos", "realizados"]);
assert.deepEqual([...CAMPOS_POR_ABA_FICHA.asos], ["asos", "asosAssinados"]);

const raiz = process.cwd();
const pagina = readFileSync(join(raiz, "components/portal-agrovias/PortalAgroviasPage.tsx"), "utf8");
const painel = readFileSync(join(raiz, "components/documentos-rh/PainelAsosAssinados.tsx"), "utf8");
const servidor = readFileSync(join(raiz, "services/acesso-externo-agrovias.server.ts"), "utf8");
const auth = readFileSync(join(raiz, "services/portal-agrovias-publicacao-auth.server.ts"), "utf8");

assert.match(pagina, /extrairPedacoFicha/);
assert.match(pagina, /mesclarPedacoFicha/);
assert.match(pagina, /errosAba/);
assert.match(pagina, /Tentar novamente/);
assert.match(pagina, /modo="portal"/);
assert.match(pagina, /pronta=\{abaPronta\}/);
assert.doesNotMatch(pagina, /\.\.\.json\.ficha!/);

assert.match(painel, /modo === "portal"/);
assert.match(painel, /Anexar ASO assinado/);
assert.match(painel, /somenteConsulta \? null : \(/);
assert.match(painel, /linha\.situacaoLabel/);
assert.match(painel, /Visualizar/);
assert.match(painel, /Baixar/);
assert.match(painel, /Substituir/);
assert.match(painel, /Remover/);
assert.match(painel, /LIMITE_ANEXO_RH_TEXTO/);
assert.match(painel, /somenteConsulta \? null : <p className="text-xs text-slate-500">\{LIMITE_ANEXO_RH_TEXTO\}<\/p>/);

assert.match(servidor, /if \(aba === "agendamentos"\)/);
assert.match(servidor, /if \(aba === "asos"\) base\.ficha\.asos/);
assert.doesNotMatch(
  servidor,
  /atendimentos: \{ proximos: \[\] as never\[\], historico: \[\] as never\[\] \}/
);

assert.match(auth, /isPerfilAdmin/);
assert.match(auth, /Somente um administrador pode publicar/);

console.log("portal agrovias ficha abas ok");
