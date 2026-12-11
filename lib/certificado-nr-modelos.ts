/**
 * Modelos oficiais de capacitação NR para o gerador de certificados da Navarro.
 *
 * Todos os conteúdos programáticos, cargas horárias mínimas, modalidades e
 * periodicidades normativas abaixo foram conferidos nos textos oficiais vigentes
 * publicados no portal do Ministério do Trabalho e Emprego (gov.br/trabalho-e-emprego).
 *
 * Os textos servem como base editável, sujeitos à adequação e confirmação pelo
 * responsável técnico antes da emissão: o certificado deve refletir o que foi
 * efetivamente ministrado.
 */

import {
  NR06_CARGA_HORARIA_MINUTOS,
  NR06_CONTEUDO_TOPICOS,
  NR06_NOME_TREINAMENTO,
} from "@/lib/certificado-nr-modelo-navarro";
import type { TipoTreinamentoNr } from "@/lib/gestao-plataforma-treinamentos";

export type CodigoNrSuportado = "NR06" | "NR12" | "NR18" | "NR20" | "NR35";

export type ClasseInstalacaoNr20 = "I" | "II" | "III";

export type CursoNr20Tipo =
  | "iniciacao"
  | "basico"
  | "intermediario"
  | "avancado_1"
  | "avancado_2"
  | "especifico";

export type OrigemValidadeCertificado = "normativo" | "interno";

export type FonteOficialNr = {
  orgao: string;
  norma: string;
  itemAnexo: string;
  versaoConsultada: string;
  url: string;
  consultadoEm: string;
};

export type ModeloCertificadoNr = {
  id: string;
  codigoNr: CodigoNrSuportado;
  variante: string;
  tituloCertificado: string;
  /** "rascunho" indica que ainda exige definição técnica específica no cadastro/emissão. */
  status: "pronto" | "rascunho";
  tipoTreinamentoSugerido: TipoTreinamentoNr | null;
  modalidadeSugerida: string | null;
  modalidadePresencialObrigatoria: boolean;
  /** Carga horária mínima normativa (minutos), ou null quando depende de classe/empregador. */
  cargaHorariaMinimaMinutos: number | null;
  /** Periodicidade normativa (meses), ou null quando a norma não fixa prazo periódico. */
  periodicidadeNormativaMeses: number | null;
  /** Origem padrão da validade sugerida pelo modelo (null se sem prazo fixo). */
  origemValidadePadrao: OrigemValidadeCertificado | null;
  /** Prazo operacional sugerido apenas para modelos internos (ex.: NR-06). */
  periodicidadeInternaSugeridaMeses?: number | null;
  exigeEquipamentoAtividade?: boolean;
  cursoNr20?: CursoNr20Tipo;
  classesInstalacaoPermitidas?: readonly ClasseInstalacaoNr20[];
  /** Aviso de escopo impresso/exibido quando o curso não habilita atividades específicas. */
  escopoAviso?: string | null;
  /** Orientação exibida ao operador/responsável técnico no formulário. */
  orientacaoTecnica: string;
  fonteOficial: FonteOficialNr;
  topicos: readonly string[];
};

const MTE_BASE =
  "https://www.gov.br/trabalho-e-emprego/pt-br/acesso-a-informacao/participacao-social/conselhos-e-orgaos-colegiados/comissao-tripartite-partitaria-permanente/normas-regulamentadora/normas-regulamentadoras-vigentes";

export const FONTES_OFICIAIS_NR: Record<CodigoNrSuportado, FonteOficialNr> = {
  NR06: {
    orgao: "Ministério do Trabalho e Emprego (MTE)",
    norma: "NR-06 – Equipamentos de Proteção Individual (EPI)",
    itemAnexo: "Item 6.7 (Treinamentos e informações em segurança e saúde no trabalho)",
    versaoConsultada: "Portaria MTP nº 2.175, de 28/07/2022 (modelo operacional Navarro)",
    url: `${MTE_BASE}/norma-regulamentadora-no-6-nr-6`,
    consultadoEm: "2026-12-11",
  },
  NR12: {
    orgao: "Ministério do Trabalho e Emprego (MTE)",
    norma: "NR-12 – Segurança no Trabalho em Máquinas e Equipamentos",
    itemAnexo: "Item 12.16 (Capacitação) e Anexo II (Conteúdo Programático da Capacitação, itens 1 e 1.1)",
    versaoConsultada:
      "Portaria SEPRT nº 916, de 30/07/2019; última modificação Portaria MTE nº 344, de 21/03/2024 (nr-12-atualizada-2025.pdf)",
    url: `${MTE_BASE}/nr-12-atualizada-2025.pdf`,
    consultadoEm: "2026-12-11",
  },
  NR18: {
    orgao: "Ministério do Trabalho e Emprego (MTE)",
    norma: "NR-18 – Segurança e Saúde no Trabalho na Indústria da Construção",
    itemAnexo: "Item 18.14 (Capacitação) e Anexo I (Quadro 1 e item 2.1, alínea 'a')",
    versaoConsultada:
      "Portaria SEPRT nº 3.733, de 10/02/2020; última modificação Portaria MTE nº 836, de 13/05/2026 (NR18atualizada2026I.pdf)",
    url: `${MTE_BASE}/NR18atualizada2026I.pdf`,
    consultadoEm: "2026-12-11",
  },
  NR20: {
    orgao: "Ministério do Trabalho e Emprego (MTE)",
    norma: "NR-20 – Segurança e Saúde no Trabalho com Inflamáveis e Combustíveis",
    itemAnexo: "Item 20.12 (Capacitação dos trabalhadores) e Anexo I (Tabelas 1 e 2 e Conteúdo Programático, alíneas 'a' a 'f')",
    versaoConsultada:
      "Portaria SEPRT nº 1.360, de 09/12/2019; última modificação Portaria MTE nº 60, de 21/01/2025 (nr-20-atualizada-2025.pdf)",
    url: `${MTE_BASE}/nr-20-atualizada-2025.pdf`,
    consultadoEm: "2026-12-11",
  },
  NR35: {
    orgao: "Ministério do Trabalho e Emprego (MTE)",
    norma: "NR-35 – Trabalho em Altura",
    itemAnexo: "Item 35.4 (Autorização, Capacitação e Aptidão: subitens 35.4.2, 35.4.2.1, 35.4.2.2, 35.4.3 e 35.4.5)",
    versaoConsultada:
      "Portaria MTP nº 4.218, de 20/12/2022; última modificação Portaria MTE nº 1.259, de 15/07/2026 (nr-35-atualizada-2025-1.pdf)",
    url: `${MTE_BASE}/nr-35-atualizada-2025-1.pdf`,
    consultadoEm: "2026-12-11",
  },
};

export const NR12_TOPICOS_BASE = [
  "Identificação dos equipamentos, perigos e medidas de proteção",
  "Funcionamento e uso dos dispositivos de segurança",
  "Condições e responsáveis autorizados a retirar proteções",
  "Providências diante de proteções danificadas ou inoperantes",
  "Princípios de operação segura",
  "Prevenção dos riscos mecânicos, elétricos e demais riscos pertinentes",
  "Procedimentos de trabalho seguro",
  "Permissões de trabalho aplicáveis",
  "Bloqueio de energias em inspeção, limpeza, lubrificação e manutenção",
  "Parte prática correspondente ao equipamento",
] as const;

export const NR12_TOPICOS_AUTOPROPELIDAS_COMPLEMENTO = [
  "Noções sobre legislação de trânsito e de legislação de segurança e saúde no trabalho",
  "Noções sobre acidentes e doenças decorrentes da exposição aos riscos existentes na máquina, equipamentos e implementos",
  "Medidas de controle dos riscos: Equipamentos de Proteção Coletiva (EPC) e Equipamentos de Proteção Individual (EPI)",
  "Operação com segurança da máquina ou equipamento",
  "Inspeção, regulagem e manutenção com segurança",
  "Sinalização de segurança",
  "Procedimentos em situação de emergência",
  "Noções sobre prestação de primeiros socorros",
] as const;

export const NR18_BASICO_TOPICOS = [
  "Características e condições do ambiente de trabalho",
  "Riscos das atividades executadas",
  "Proteções coletivas presentes no canteiro",
  "Seleção e utilização adequada dos EPIs",
  "Orientações sobre o PGR do canteiro",
] as const;

export const NR20_INICIACAO_TOPICOS = [
  "Inflamáveis: características, propriedades, perigos e riscos",
  "Controles coletivo e individual para trabalhos com inflamáveis",
  "Fontes de ignição e seu controle",
  "Procedimentos básicos em situações de emergência com inflamáveis",
] as const;

export const NR20_BASICO_TOPICOS = [
  "Características dos inflamáveis, perigos e riscos",
  "Medidas de proteção coletiva e individual",
  "Identificação e controle das fontes de ignição",
  "Proteção contra incêndios envolvendo inflamáveis",
  "Procedimentos de emergência",
  "Parte prática de utilização dos sistemas de segurança contra incêndio",
] as const;

export const NR20_INTERMEDIARIO_TOPICOS = [
  "Inflamáveis: características, propriedades, perigos e riscos",
  "Controles coletivo e individual para trabalhos com inflamáveis",
  "Fontes de ignição e seu controle",
  "Proteção contra incêndio com inflamáveis",
  "Procedimentos em situações de emergência com inflamáveis",
  "Estudo da Norma Regulamentadora nº 20",
  "Análise Preliminar de Perigos/Riscos: conceitos e exercícios práticos",
  "Permissão para Trabalho com Inflamáveis",
  "Parte prática: conhecimentos e utilização dos sistemas de segurança contra incêndio com inflamáveis",
] as const;

export const NR20_AVANCADO_1_TOPICOS = [
  "Inflamáveis: características, propriedades, perigos e riscos",
  "Controles coletivo e individual para trabalhos com inflamáveis",
  "Fontes de ignição e seu controle",
  "Proteção contra incêndio com inflamáveis",
  "Procedimentos em situações de emergência com inflamáveis",
  "Estudo da Norma Regulamentadora nº 20",
  "Metodologias de Análise de Riscos: conceitos e exercícios práticos",
  "Permissão para Trabalho com Inflamáveis",
  "Acidentes com inflamáveis: análise de causas e medidas preventivas",
  "Planejamento de resposta a emergências com inflamáveis",
  "Parte prática: conhecimentos e utilização dos sistemas de segurança contra incêndio com inflamáveis",
] as const;

export const NR20_AVANCADO_2_TOPICOS = [
  ...NR20_AVANCADO_1_TOPICOS.slice(0, 10),
  "Noções básicas de segurança de processo da instalação",
  "Noções básicas de gestão de mudanças",
  "Parte prática: conhecimentos e utilização dos sistemas de segurança contra incêndio com inflamáveis",
] as const;

export const NR20_ESPECIFICO_TOPICOS = [
  "Estudo da Norma Regulamentadora nº 20",
  "Metodologias de Análise de Riscos: conceitos e exercícios práticos",
  "Permissão para Trabalho com Inflamáveis",
  "Acidentes com inflamáveis: análise de causas e medidas preventivas",
  "Planejamento de resposta a emergências com inflamáveis",
] as const;

export const NR35_INICIAL_TOPICOS = [
  "Requisitos normativos aplicáveis",
  "Análise de risco e situações que impedem a execução",
  "Riscos da atividade e medidas preventivas",
  "Proteções coletivas e procedimentos de utilização",
  "Seleção, inspeção, conservação e limitações dos EPIs",
  "Acidentes característicos do trabalho em altura",
  "Resposta a emergências, fundamentos de resgate e primeiros socorros",
  "Atividades práticas pertinentes ao trabalho realizado",
] as const;

export const NR35_PERIODICO_TOPICOS = [
  "Revisão dos requisitos normativos aplicáveis ao trabalho em altura",
  "Análise de risco e condições impeditivas na atividade",
  "Riscos potenciais, medidas preventivas e sistemas de proteção coletiva",
  "Inspeção, uso, conservação e limitações dos EPIs para trabalho em altura",
  "Condutas em situações de emergência, resgate e primeiros socorros",
  "Atividades práticas pertinentes ao trabalho realizado (conteúdo sujeito à definição do empregador)",
] as const;

export const NR18_AVISO_ESCOPO_BASICO =
  "Capacitação básica em segurança do trabalho na indústria da construção (NR-18, Anexo I). Não habilita operação de máquinas, gruas, guindastes, elevadores ou outras atividades específicas.";

export const MODELOS_CERTIFICADO_NR: readonly ModeloCertificadoNr[] = [
  {
    id: "nr06_epi",
    codigoNr: "NR06",
    variante: "Equipamento de Proteção Individual (EPI)",
    tituloCertificado: NR06_NOME_TREINAMENTO,
    status: "pronto",
    tipoTreinamentoSugerido: "inicial",
    modalidadeSugerida: "Presencial",
    modalidadePresencialObrigatoria: false,
    cargaHorariaMinimaMinutos: NR06_CARGA_HORARIA_MINUTOS,
    periodicidadeNormativaMeses: null,
    origemValidadePadrao: "interno",
    periodicidadeInternaSugeridaMeses: 12,
    orientacaoTecnica:
      "Modelo operacional Navarro para NR-06 (4 h). A NR-06 não fixa periodicidade anual obrigatória; o prazo de 12 meses é critério operacional interno.",
    fonteOficial: FONTES_OFICIAIS_NR.NR06,
    topicos: NR06_CONTEUDO_TOPICOS,
  },
  {
    id: "nr12_maquinas",
    codigoNr: "NR12",
    variante: "Segurança em Máquinas e Equipamentos (Anexo II)",
    tituloCertificado: "Segurança no Trabalho em Máquinas e Equipamentos",
    status: "pronto",
    tipoTreinamentoSugerido: "inicial",
    modalidadeSugerida: "Presencial",
    modalidadePresencialObrigatoria: false,
    cargaHorariaMinimaMinutos: 480,
    periodicidadeNormativaMeses: null,
    origemValidadePadrao: "interno",
    periodicidadeInternaSugeridaMeses: 12,
    exigeEquipamentoAtividade: true,
    orientacaoTecnica:
      "Informe a máquina/equipamento e a atividade. Padrão operacional Navarro de 8 h (480 min), ajustável conforme o programa efetivamente ministrado (etapas teórica e prática).",
    fonteOficial: FONTES_OFICIAIS_NR.NR12,
    topicos: NR12_TOPICOS_BASE,
  },
  {
    id: "nr12_autopropelidas",
    codigoNr: "NR12",
    variante: "Máquinas Automotrizes ou Autopropelidas (Anexo II, item 1.1)",
    tituloCertificado:
      "Segurança no Trabalho em Máquinas Automotrizes e Autopropelidas",
    status: "pronto",
    tipoTreinamentoSugerido: "inicial",
    modalidadeSugerida: "Presencial",
    modalidadePresencialObrigatoria: false,
    cargaHorariaMinimaMinutos: 480,
    periodicidadeNormativaMeses: null,
    origemValidadePadrao: "interno",
    periodicidadeInternaSugeridaMeses: 12,
    exigeEquipamentoAtividade: true,
    orientacaoTecnica:
      "Modelo complementar do Anexo II, item 1.1 da NR-12 para operadores de máquinas automotrizes/autopropelidas. Padrão operacional Navarro de 8 h (480 min), com etapa prática supervisionada, identificação da máquina/equipamento e atividade.",
    fonteOficial: FONTES_OFICIAIS_NR.NR12,
    topicos: [...NR12_TOPICOS_BASE, ...NR12_TOPICOS_AUTOPROPELIDAS_COMPLEMENTO],
  },
  {
    id: "nr18_basico",
    codigoNr: "NR18",
    variante: "Básico em Segurança do Trabalho na Construção (Anexo I)",
    tituloCertificado:
      "Básico em Segurança do Trabalho na Indústria da Construção",
    status: "pronto",
    tipoTreinamentoSugerido: "inicial",
    modalidadeSugerida: "Presencial",
    modalidadePresencialObrigatoria: true,
    cargaHorariaMinimaMinutos: 240,
    periodicidadeNormativaMeses: 24,
    origemValidadePadrao: "normativo",
    escopoAviso: NR18_AVISO_ESCOPO_BASICO,
    orientacaoTecnica:
      "NR-18, item 18.14.3 e Anexo I (Quadro 1): capacitação básica presencial, 4 h inicial e 4 h periódico a cada 2 anos. Não habilita operação de máquinas, gruas, guindastes ou atividades específicas.",
    fonteOficial: FONTES_OFICIAIS_NR.NR18,
    topicos: NR18_BASICO_TOPICOS,
  },
  {
    id: "nr20_iniciacao",
    codigoNr: "NR20",
    variante: "Curso de Iniciação sobre Inflamáveis e Combustíveis",
    tituloCertificado:
      "Inflamáveis e Combustíveis – Curso de Iniciação",
    status: "pronto",
    tipoTreinamentoSugerido: "inicial",
    modalidadeSugerida: "Presencial",
    modalidadePresencialObrigatoria: false,
    cargaHorariaMinimaMinutos: 180,
    periodicidadeNormativaMeses: null,
    origemValidadePadrao: null,
    cursoNr20: "iniciacao",
    classesInstalacaoPermitidas: ["I", "II", "III"],
    orientacaoTecnica:
      "NR-20, item 20.12.5 e Anexo I: 3 h para trabalhadores em instalações Classes I, II ou III que adentram a área sem contato direto com o processo. Tabela 2 não fixa periodicidade de atualização.",
    fonteOficial: FONTES_OFICIAIS_NR.NR20,
    topicos: NR20_INICIACAO_TOPICOS,
  },
  {
    id: "nr20_basico",
    codigoNr: "NR20",
    variante: "Curso Básico (Inflamáveis e Combustíveis)",
    tituloCertificado:
      "Inflamáveis e Combustíveis – Curso Básico",
    status: "pronto",
    tipoTreinamentoSugerido: "inicial",
    modalidadeSugerida: "Presencial",
    modalidadePresencialObrigatoria: false,
    cargaHorariaMinimaMinutos: null,
    periodicidadeNormativaMeses: 36,
    origemValidadePadrao: "normativo",
    cursoNr20: "basico",
    classesInstalacaoPermitidas: ["I", "II", "III"],
    orientacaoTecnica:
      "NR-20, Anexo I (Tabelas 1 e 2): atividade específica, pontual e de curta duração — Classe I: 4 h, Classe II: 6 h, Classe III: 8 h. Atualização trienal (36 meses, 4 h). Inclui parte prática contra incêndio.",
    fonteOficial: FONTES_OFICIAIS_NR.NR20,
    topicos: NR20_BASICO_TOPICOS,
  },
  {
    id: "nr20_intermediario",
    codigoNr: "NR20",
    variante: "Curso Intermediário (Inflamáveis e Combustíveis)",
    tituloCertificado:
      "Inflamáveis e Combustíveis – Curso Intermediário",
    status: "pronto",
    tipoTreinamentoSugerido: "inicial",
    modalidadeSugerida: "Presencial",
    modalidadePresencialObrigatoria: false,
    cargaHorariaMinimaMinutos: null,
    periodicidadeNormativaMeses: null,
    origemValidadePadrao: "normativo",
    cursoNr20: "intermediario",
    classesInstalacaoPermitidas: ["I", "II", "III"],
    orientacaoTecnica:
      "NR-20, Anexo I (Tabelas 1 e 2): Classe I: 12 h (atualização trienal, 4 h); Classe II: 14 h (atualização bienal, 4 h); Classe III: 16 h (atualização bienal, 4 h). Inclui parte prática contra incêndio.",
    fonteOficial: FONTES_OFICIAIS_NR.NR20,
    topicos: NR20_INTERMEDIARIO_TOPICOS,
  },
  {
    id: "nr20_avancado_1",
    codigoNr: "NR20",
    variante: "Curso Avançado I (Instalação Classe II)",
    tituloCertificado:
      "Inflamáveis e Combustíveis – Curso Avançado I",
    status: "pronto",
    tipoTreinamentoSugerido: "inicial",
    modalidadeSugerida: "Presencial",
    modalidadePresencialObrigatoria: false,
    cargaHorariaMinimaMinutos: 1200,
    periodicidadeNormativaMeses: 24,
    origemValidadePadrao: "normativo",
    cursoNr20: "avancado_1",
    classesInstalacaoPermitidas: ["II"],
    orientacaoTecnica:
      "NR-20, Anexo I (Tabelas 1 e 2): operação e atendimento a emergências em Instalação Classe II — 20 h. Atualização bienal (24 meses, 4 h). Exige profissional habilitado como responsável técnico (item 20.12.12).",
    fonteOficial: FONTES_OFICIAIS_NR.NR20,
    topicos: NR20_AVANCADO_1_TOPICOS,
  },
  {
    id: "nr20_avancado_2",
    codigoNr: "NR20",
    variante: "Curso Avançado II (Instalação Classe III)",
    tituloCertificado:
      "Inflamáveis e Combustíveis – Curso Avançado II",
    status: "pronto",
    tipoTreinamentoSugerido: "inicial",
    modalidadeSugerida: "Presencial",
    modalidadePresencialObrigatoria: false,
    cargaHorariaMinimaMinutos: 1920,
    periodicidadeNormativaMeses: 12,
    origemValidadePadrao: "normativo",
    cursoNr20: "avancado_2",
    classesInstalacaoPermitidas: ["III"],
    orientacaoTecnica:
      "NR-20, Anexo I (Tabelas 1 e 2): operação e atendimento a emergências em Instalação Classe III — 32 h. Atualização anual (12 meses, 4 h). Exige profissional habilitado como responsável técnico (item 20.12.12).",
    fonteOficial: FONTES_OFICIAIS_NR.NR20,
    topicos: NR20_AVANCADO_2_TOPICOS,
  },
  {
    id: "nr20_especifico",
    codigoNr: "NR20",
    variante: "Curso Específico (Segurança e Saúde no Trabalho)",
    tituloCertificado:
      "Inflamáveis e Combustíveis – Curso Específico",
    status: "pronto",
    tipoTreinamentoSugerido: "inicial",
    modalidadeSugerida: "Presencial",
    modalidadePresencialObrigatoria: false,
    cargaHorariaMinimaMinutos: null,
    periodicidadeNormativaMeses: null,
    origemValidadePadrao: null,
    cursoNr20: "especifico",
    classesInstalacaoPermitidas: ["II", "III"],
    orientacaoTecnica:
      "NR-20, Anexo I (Tabela 1): profissionais de SST — Classe II: 14 h; Classe III: 16 h. Tabela 2 não fixa periodicidade de atualização. Exige profissional habilitado como responsável técnico (item 20.12.12).",
    fonteOficial: FONTES_OFICIAIS_NR.NR20,
    topicos: NR20_ESPECIFICO_TOPICOS,
  },
  {
    id: "nr35_inicial",
    codigoNr: "NR35",
    variante: "Trabalho em Altura – Treinamento Inicial",
    tituloCertificado: "Trabalho em Altura – Treinamento Inicial",
    status: "pronto",
    tipoTreinamentoSugerido: "inicial",
    modalidadeSugerida: "Presencial",
    modalidadePresencialObrigatoria: true,
    cargaHorariaMinimaMinutos: 480,
    periodicidadeNormativaMeses: 24,
    origemValidadePadrao: "normativo",
    orientacaoTecnica:
      "NR-35, itens 35.4.2.1 e 35.4.5 (Portaria MTE nº 1.259/2026): carga horária mínima de 8 h, teórico e prático, modalidade presencial obrigatória. Treinamento periódico a cada 2 anos (24 meses).",
    fonteOficial: FONTES_OFICIAIS_NR.NR35,
    topicos: NR35_INICIAL_TOPICOS,
  },
  {
    id: "nr35_periodico",
    codigoNr: "NR35",
    variante: "Trabalho em Altura – Treinamento Periódico",
    tituloCertificado: "Trabalho em Altura – Treinamento Periódico",
    status: "pronto",
    tipoTreinamentoSugerido: "periodico",
    modalidadeSugerida: "Presencial",
    modalidadePresencialObrigatoria: true,
    cargaHorariaMinimaMinutos: 480,
    periodicidadeNormativaMeses: 24,
    origemValidadePadrao: "normativo",
    orientacaoTecnica:
      "NR-35, itens 35.4.2.2 e 35.4.5 (Portaria MTE nº 1.259/2026): periódico a cada 2 anos, carga horária mínima de 8 h, modalidade presencial obrigatória, com conteúdo definido pelo empregador.",
    fonteOficial: FONTES_OFICIAIS_NR.NR35,
    topicos: NR35_PERIODICO_TOPICOS,
  },
  {
    id: "nr35_eventual",
    codigoNr: "NR35",
    variante: "Trabalho em Altura – Treinamento Eventual",
    tituloCertificado: "Trabalho em Altura – Treinamento Eventual",
    status: "rascunho",
    tipoTreinamentoSugerido: "eventual",
    modalidadeSugerida: "Presencial",
    modalidadePresencialObrigatoria: true,
    cargaHorariaMinimaMinutos: null,
    periodicidadeNormativaMeses: null,
    origemValidadePadrao: null,
    orientacaoTecnica:
      "NR-35, itens 35.4.2 e 35.4.5 (Portaria MTE nº 1.259/2026): carga horária e conteúdo definidos conforme a situação que motivou o treinamento eventual (NR-01), na modalidade presencial. Sem periodicidade fixa.",
    fonteOficial: FONTES_OFICIAIS_NR.NR35,
    topicos: [
      "Análise da situação ou mudança que motivou o treinamento eventual",
      "Riscos específicos identificados e medidas de prevenção e controle",
      "Procedimentos seguros, EPCs, EPIs e condutas de emergência aplicáveis",
      "Atividades práticas pertinentes à situação que motivou a capacitação",
    ],
  },
];

export const CURSO_NR20_LABEL: Record<CursoNr20Tipo, string> = {
  iniciacao: "Curso de Iniciação",
  basico: "Curso Básico",
  intermediario: "Curso Intermediário",
  avancado_1: "Curso Avançado I",
  avancado_2: "Curso Avançado II",
  especifico: "Curso Específico",
};

export function normalizarCodigoNr(codigo: string | null | undefined): string {
  return String(codigo ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s._-]+/g, "");
}

export function codigoNrCanonico(codigo: string | null | undefined): CodigoNrSuportado | null {
  const n = normalizarCodigoNr(codigo);
  if (n === "NR06" || n === "NR6") return "NR06";
  if (n === "NR12") return "NR12";
  if (n === "NR18") return "NR18";
  if (n === "NR20") return "NR20";
  if (n === "NR35") return "NR35";
  return null;
}

export function formatarTopicosNumerados(topicos: readonly string[]): string {
  return topicos.map((topico, indice) => `${indice + 1}. ${topico};`).join("\n");
}

export function buscarModeloCertificadoNr(id: string | null | undefined): ModeloCertificadoNr | null {
  if (!id) return null;
  return MODELOS_CERTIFICADO_NR.find((item) => item.id === id) ?? null;
}

export function listarModelosPorCodigoNr(codigo: string | null | undefined): ModeloCertificadoNr[] {
  const canonico = codigoNrCanonico(codigo);
  if (!canonico) return [];
  return MODELOS_CERTIFICADO_NR.filter((item) => item.codigoNr === canonico);
}

/**
 * Carga horária mínima oficial da NR-20 (Anexo I, Tabelas 1 e 2) em minutos,
 * conforme curso, classe da instalação e tipo de treinamento (atualização = 4 h).
 */
export function cargaHorariaMinimaNr20Minutos(params: {
  curso: CursoNr20Tipo | null | undefined;
  classe: ClasseInstalacaoNr20 | null | undefined;
  tipoTreinamento?: TipoTreinamentoNr | null;
}): number | null {
  const { curso, classe, tipoTreinamento } = params;
  if (!curso) return null;
  if (tipoTreinamento === "periodico") {
    if (
      curso === "basico" ||
      curso === "intermediario" ||
      curso === "avancado_1" ||
      curso === "avancado_2"
    ) {
      return 240; // Tabela 2: Atualização = 4 horas
    }
    return null;
  }
  switch (curso) {
    case "iniciacao":
      return 180; // 3 h
    case "basico":
      if (classe === "I") return 240; // 4 h
      if (classe === "II") return 360; // 6 h
      if (classe === "III") return 480; // 8 h
      return null;
    case "intermediario":
      if (classe === "I") return 720; // 12 h
      if (classe === "II") return 840; // 14 h
      if (classe === "III") return 960; // 16 h
      return null;
    case "avancado_1":
      return 1200; // 20 h (Classe II)
    case "avancado_2":
      return 1920; // 32 h (Classe III)
    case "especifico":
      if (classe === "II") return 840; // 14 h
      if (classe === "III") return 960; // 16 h
      return null;
  }
}

/**
 * Periodicidade normativa oficial da NR-20 (Anexo I, Tabela 2) em meses.
 * Retorna null quando a norma não fixa periodicidade de atualização (Iniciação / Específico).
 */
export function periodicidadeNormativaNr20Meses(params: {
  curso: CursoNr20Tipo | null | undefined;
  classe: ClasseInstalacaoNr20 | null | undefined;
}): number | null {
  const { curso, classe } = params;
  if (!curso) return null;
  switch (curso) {
    case "basico":
      return 36; // Trienal
    case "intermediario":
      if (classe === "I") return 36; // Trienal
      if (classe === "II" || classe === "III") return 24; // Bienal
      return null;
    case "avancado_1":
      return 24; // Bienal
    case "avancado_2":
      return 12; // Anual
    case "iniciacao":
    case "especifico":
      return null;
  }
}

/**
 * Infere curso NR-20 apenas quando explicitamente identificado no título/nome do catálogo.
 * Nunca seleciona "Básico" automaticamente para um cadastro genérico "NR20".
 */
export function inferirCursoNr20Explicito(texto: string | null | undefined): CursoNr20Tipo | null {
  const norm = String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (!norm) return null;
  if (/\bavancado\s*(ii|2)\b/.test(norm)) return "avancado_2";
  if (/\bavancado\s*(i|1)\b/.test(norm)) return "avancado_1";
  if (/\bintermediario\b/.test(norm)) return "intermediario";
  if (/\biniciacao\b/.test(norm)) return "iniciacao";
  if (/\bespecifico\b/.test(norm)) return "especifico";
  if (/\bcurso\s+basico\b|\bbasico\b/.test(norm)) return "basico";
  return null;
}

export function modeloIdPorCursoNr20(curso: CursoNr20Tipo): string {
  return `nr20_${curso}`;
}

export function modalidadeEhPresencial(modalidade: string | null | undefined): boolean {
  const norm = String(modalidade ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
  return norm === "presencial";
}

export function resumoFonteOficialNr(codigo: string | null | undefined): string | null {
  const canonico = codigoNrCanonico(codigo);
  if (!canonico) return null;
  const f = FONTES_OFICIAIS_NR[canonico];
  return `${f.norma} — ${f.itemAnexo} (${f.versaoConsultada}).`;
}
