import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { caixaFichaNoConteudo } from "../lib/portal-agrovias-ficha";

function margens(larguraJanela: number, larguraMenu: number) {
  const caixa = caixaFichaNoConteudo({ larguraJanela, larguraMenu });
  const esquerda = caixa.esquerda - larguraMenu;
  const direita = larguraJanela - (caixa.esquerda + caixa.largura);
  return { ...caixa, esquerda, direita };
}

const desktop = margens(1600, 248);
assert.equal(desktop.largura, 1320);
assert.equal(desktop.esquerda, desktop.direita);
assert.ok(desktop.largura <= 1400);

const largo = margens(2200, 248);
assert.equal(largo.largura, 1400);
assert.equal(largo.esquerda, largo.direita);
assert.equal(largo.esquerda, 276);

const celular = margens(390, 0);
assert.equal(celular.esquerda, celular.direita);
assert.equal(celular.esquerda, 16);
assert.equal(celular.largura, 358);

const menuOculto = margens(1440, 0);
assert.equal(menuOculto.largura, 1400);
assert.equal(menuOculto.esquerda, menuOculto.direita);

const recolhido = margens(1200, 72);
assert.equal(recolhido.esquerda, recolhido.direita);
assert.equal(caixaFichaNoConteudo({ larguraJanela: 1200, larguraMenu: 72 }).esquerda, 88);

const menu = readFileSync(join(process.cwd(), "components/layout/Sidebar.tsx"), "utf8");
const pagina = readFileSync(join(process.cwd(), "components/portal-agrovias/PortalAgroviasPage.tsx"), "utf8");
const identificacao = readFileSync(
  join(process.cwd(), "components/ficha-colaborador/FichaIdentificacao.tsx"),
  "utf8"
);
const obras = readFileSync(join(process.cwd(), "components/ficha-colaborador/FichaObrasPeriodos.tsx"), "utf8");
const gestao = readFileSync(join(process.cwd(), "components/gestao-plataformas/GestaoFichaColaborador.tsx"), "utf8");
const servidor = readFileSync(join(process.cwd(), "services/acesso-externo-agrovias.server.ts"), "utf8");
assert.match(menu, /data-menu-lateral/);
assert.match(pagina, /aria-label="Fechar ficha"/);
assert.match(pagina, /role="tablist"/);
assert.match(pagina, /FichaIdentificacaoCard/);
assert.match(pagina, /FichaSecaoObrasVinculadas/);
assert.match(pagina, /FichaListaPeriodosObras/);
assert.match(pagina, /PortalAgendamentosFicha/);
assert.match(pagina, /modo="portal"/);
assert.match(pagina, /h-\[90dvh\]/);
assert.match(pagina, /height: "90dvh"/);
assert.match(pagina, /min-h-0 flex-1 overflow-y-auto/);
assert.doesNotMatch(pagina, /max-h-\[90dvh\]/);
assert.doesNotMatch(pagina, /onEditarCadastro|Vincular a obras|Ajustar datas/);
assert.doesNotMatch(pagina, /PainelObraPortal/);
assert.match(identificacao, /Data de nascimento/);
assert.match(identificacao, /Não informado/);
assert.match(identificacao, /cpfExibicaoFichaAutenticada/);
assert.match(identificacao, /formatCPF/);
assert.match(identificacao, /border-t-\[#C89219\]/);
assert.doesNotMatch(identificacao, /textoOuNaoInformado\(colaborador\.cpfMascarado\)/);
assert.match(obras, /Obras vinculadas/);
assert.match(obras, /plataformaNome/);
assert.match(pagina, /Sem plataforma/);
assert.match(pagina, /cpf: pessoa\.cpf/);
assert.doesNotMatch(pagina, /mascararCpfPortal/);
assert.match(gestao, /FichaIdentificacaoCard/);
assert.match(gestao, /FichaListaPeriodosObras/);
assert.match(gestao, /Sem plataforma/);
assert.match(gestao, /caixaFichaNoConteudo/);
assert.match(gestao, /h-\[90dvh\]/);
assert.match(gestao, /height: "90dvh"/);
assert.match(gestao, /createPortal/);
assert.match(gestao, /id: "agendamentos"/);
assert.match(gestao, /id: "esocial"/);
assert.match(gestao, /PortalAgendamentosFicha/);
assert.match(gestao, /modo="interno"/);
assert.doesNotMatch(gestao, /id: "exames"/);
assert.doesNotMatch(gestao, /sidebar:w-\[62%\]/);
assert.match(servidor, /cpf: colaborador\.cpfDigits/);
assert.match(servidor, /cpfDigits: colaborador\.cpfDigits/);
assert.doesNotMatch(servidor, /cpfMascarado: colaborador\.cpfMascarado/);
assert.match(servidor, /dataNascimento: colaborador\.dataNascimento/);
assert.equal(pagina.split("modal").length - 1 >= 3, true);

console.log("portal ficha ok");
