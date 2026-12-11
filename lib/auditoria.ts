export const AUDITORIA_PAGE_SIZE = 50;

export const AUDITORIA_MODULOS = {
  agendamentos: "agendamentos",
  clientes: "clientes",
  clinicas: "clinicas",
  exames: "exames",
  cargos: "cargos",
  faturas_clientes: "faturas_clientes",
  custos_clinicas: "custos_clinicas",
  esocial: "esocial",
  periodicos_futuros: "periodicos_futuros",
  usuarios: "usuarios",
  orcamentos: "orcamentos",
  riscos_psicossociais: "riscos_psicossociais",
  laudos_sst: "laudos_sst",
  implantacao_clientes: "implantacao_clientes",
  treinamentos: "treinamentos",
} as const;

export type AuditoriaModulo =
  (typeof AUDITORIA_MODULOS)[keyof typeof AUDITORIA_MODULOS];

export const AUDITORIA_ACOES = {
  criacao: "criacao",
  edicao: "edicao",
  exclusao: "exclusao",
  cancelamento: "cancelamento",
  ativacao: "ativacao",
  desativacao: "desativacao",
  alteracao_preco: "alteracao_preco",
  envio: "envio",
  reagendamento: "reagendamento",
  tentativa_bloqueada_duplicidade: "tentativa_bloqueada_duplicidade",
  confirmacao_duplicidade_aso_diferente:
    "confirmacao_duplicidade_aso_diferente",
  tentativa_recibo_esocial_duplicado: "tentativa_recibo_esocial_duplicado",
  tentativa_edicao_bloqueada_fatura: "tentativa_edicao_bloqueada_fatura",
  tentativa_encerrar_contrato_sem_permissao:
    "tentativa_encerrar_contrato_sem_permissao",
  alteracao_responsavel_processo: "alteracao_responsavel_processo",
  agendamento_bloqueado_inadimplencia: "agendamento_bloqueado_inadimplencia",
  fatura_marcada_vencida: "fatura_marcada_vencida",
  exames_carregados_cargo: "exames_carregados_cargo",
  exame_removido_agendamento: "exame_removido_agendamento",
  cargo_alterado_exames_recalculados: "cargo_alterado_exames_recalculados",
  exames_complementares_removidos_retorno_trabalho:
    "exames_complementares_removidos_retorno_trabalho",
  procuracao_alterada: "procuracao_alterada",
  agendamento_cliente_liberado: "agendamento_cliente_liberado",
  agendamento_cliente_bloqueado: "agendamento_cliente_bloqueado",
  agendamento_cliente_bloqueio_restaurado:
    "agendamento_cliente_bloqueio_restaurado",
  agendamento_sem_procuracao_confirmado: "agendamento_sem_procuracao_confirmado",
  clinico_zero_demissional: "clinico_zero_demissional",
  fatura_reemitida: "fatura_reemitida",
  fatura_substituida: "fatura_substituida",
  fatura_marcada_reemitida: "fatura_marcada_reemitida",
  fatura_necessita_reemissao: "fatura_necessita_reemissao",
  cancelamento_excepcional_fatura_emitida:
    "cancelamento_excepcional_fatura_emitida",
  custo_clinica_marcado_conferido: "custo_clinica_marcado_conferido",
  custo_clinica_conferencia_reaberta: "custo_clinica_conferencia_reaberta",
  custo_clinica_periodo_ajustado: "custo_clinica_periodo_ajustado",
  fatura_emissao_reaberta: "fatura_emissao_reaberta",
  fatura_envio_email_enviado: "fatura_envio_email_enviado",
  fatura_envio_email_reenviado: "fatura_envio_email_reenviado",
  fatura_envio_email_falhou: "fatura_envio_email_falhou",
  fatura_lembrete_enviado: "fatura_lembrete_enviado",
  fatura_lembrete_falhou: "fatura_lembrete_falhou",
  vinculo_contrato_implantacao: "vinculo_contrato_implantacao",
  sem_vinculo_contrato_implantacao: "sem_vinculo_contrato_implantacao",
  dispensa_agendamentos_iniciais: "dispensa_agendamentos_iniciais",
  reabertura_agendamentos_iniciais: "reabertura_agendamentos_iniciais",
  treinamento_agendado: "treinamento_agendado",
  treinamento_confirmado: "treinamento_confirmado",
  treinamento_reagendado: "treinamento_reagendado",
  treinamento_realizado: "treinamento_realizado",
  treinamento_cancelado: "treinamento_cancelado",
  credito_aso_registrado: "credito_aso_registrado",
  credito_aso_utilizado: "credito_aso_utilizado",
  credito_aso_devolvido: "credito_aso_devolvido",
  credito_aso_expirado: "credito_aso_expirado",
  credito_aso_removido: "credito_aso_removido",
  credito_aso_observacao_editada: "credito_aso_observacao_editada",
  contrato_vagas_salvas: "contrato_vagas_salvas",
  contrato_vaga_vinculada: "contrato_vaga_vinculada",
  contrato_vaga_funcionario_removido: "contrato_vaga_funcionario_removido",
  periodico_cpf_regularizado: "periodico_cpf_regularizado",
  periodico_futuro_cancelado: "periodico_futuro_cancelado",
  riscos_lista_solicitada: "riscos_lista_solicitada",
  riscos_lista_recebida: "riscos_lista_recebida",
  riscos_lista_anexo_removido: "riscos_lista_anexo_removido",
  riscos_lista_anexo_substituido: "riscos_lista_anexo_substituido",
  riscos_lista_colaboradores_confirmada: "riscos_lista_colaboradores_confirmada",
  riscos_campanha_criada: "riscos_campanha_criada",
  riscos_campanha_aberta: "riscos_campanha_aberta",
  riscos_campanha_encerrada: "riscos_campanha_encerrada",
  riscos_campanha_prazo_prorrogado: "riscos_campanha_prazo_prorrogado",
  riscos_campanha_periodo_editado: "riscos_campanha_periodo_editado",
  riscos_campanha_reaberta: "riscos_campanha_reaberta",
  riscos_processo_cancelado: "riscos_processo_cancelado",
  riscos_processo_sem_retorno: "riscos_processo_sem_retorno",
  riscos_processo_adiado_cliente: "riscos_processo_adiado_cliente",
  riscos_processo_retomado: "riscos_processo_retomado",
  riscos_campanha_excluida: "riscos_campanha_excluida",
  riscos_processo_removido: "riscos_processo_removido",
  riscos_participante_criado: "riscos_participante_criado",
  riscos_participante_editado: "riscos_participante_editado",
  riscos_participante_removido: "riscos_participante_removido",
  riscos_participacao_invalidada: "riscos_participacao_invalidada",
  riscos_relatorio_gerado: "riscos_relatorio_gerado",
  riscos_relatorio_regenerado: "riscos_relatorio_regenerado",
  riscos_relatorio_envio_confirmado: "riscos_relatorio_envio_confirmado",
  riscos_relatorio_envio_corrigido: "riscos_relatorio_envio_corrigido",
  riscos_relatorio_envio_resend: "riscos_relatorio_envio_resend",
  riscos_relatorio_envio_reenviado: "riscos_relatorio_envio_reenviado",
  riscos_campanha_logo_atualizado: "riscos_campanha_logo_atualizado",
  riscos_campanha_logo_removido: "riscos_campanha_logo_removido",
  laudos_processo_iniciado: "laudos_processo_iniciado",
  laudos_epis_salvos: "laudos_epis_salvos",
  laudos_cadastro_concluido: "laudos_cadastro_concluido",
  laudos_cronograma_concluido: "laudos_cronograma_concluido",
  laudos_pgr_concluido: "laudos_pgr_concluido",
  laudos_pcmso_concluido: "laudos_pcmso_concluido",
  laudos_ltcat_concluido: "laudos_ltcat_concluido",
  laudos_enviado_aprovacao: "laudos_enviado_aprovacao",
  laudos_aprovado_tecnico: "laudos_aprovado_tecnico",
  laudos_reprovado_tecnico: "laudos_reprovado_tecnico",
  laudos_enviado_cliente: "laudos_enviado_cliente",
  laudos_processo_concluido: "laudos_processo_concluido",
  implantacao_iniciada: "implantacao_iniciada",
  implantacao_etapa_concluida: "implantacao_etapa_concluida",
  implantacao_etapa_reaberta: "implantacao_etapa_reaberta",
  implantacao_vagas_salvas: "implantacao_vagas_salvas",
  implantacao_agendamento_vinculado: "implantacao_agendamento_vinculado",
  implantacao_agendamentos_iniciais_dispensados:
    "implantacao_agendamentos_iniciais_dispensados",
  implantacao_agendamentos_iniciais_reabertos:
    "implantacao_agendamentos_iniciais_reabertos",
  implantacao_treinamento_agendado: "implantacao_treinamento_agendado",
  implantacao_treinamento_confirmado: "implantacao_treinamento_confirmado",
  implantacao_treinamento_reagendado: "implantacao_treinamento_reagendado",
  implantacao_treinamento_realizado: "implantacao_treinamento_realizado",
  implantacao_treinamento_cancelado: "implantacao_treinamento_cancelado",
  implantacao_aet_documento_anexado: "implantacao_aet_documento_anexado",
  implantacao_aet_documento_removido: "implantacao_aet_documento_removido",
  implantacao_aet_visita_agendada: "implantacao_aet_visita_agendada",
  implantacao_aet_visita_realizada: "implantacao_aet_visita_realizada",
  implantacao_aet_elaboracao_iniciada: "implantacao_aet_elaboracao_iniciada",
  implantacao_aet_elaboracao_concluida: "implantacao_aet_elaboracao_concluida",
  implantacao_aet_laudo_anexado: "implantacao_aet_laudo_anexado",
  implantacao_aet_envio_confirmado: "implantacao_aet_envio_confirmado",
  implantacao_concluida: "implantacao_concluida",
  fatura_criada: "fatura_criada",
  fatura_emitida: "fatura_emitida",
  fatura_pagamento_registrado: "fatura_pagamento_registrado",
  fatura_pagamento_atualizado: "fatura_pagamento_atualizado",
  fatura_pagamento_revertido: "fatura_pagamento_revertido",
  fatura_recalculada: "fatura_recalculada",
  esocial_marcado_enviado: "esocial_marcado_enviado",
  esocial_marcado_pendente: "esocial_marcado_pendente",
  esocial_envio_cancelado: "esocial_envio_cancelado",
  esocial_procuracao_pendente: "esocial_procuracao_pendente",
  esocial_procuracao_retomada: "esocial_procuracao_retomada",
  esocial_recibo_alterado: "esocial_recibo_alterado",
  orcamento_criado: "orcamento_criado",
  orcamento_editado: "orcamento_editado",
  orcamento_aprovado: "orcamento_aprovado",
  orcamento_aprovacao_revertida: "orcamento_aprovacao_revertida",
  orcamento_cancelado: "orcamento_cancelado",
  orcamento_valor_alterado: "orcamento_valor_alterado",
  orcamento_responsavel_alterado: "orcamento_responsavel_alterado",
  contrato_gerado: "contrato_gerado",
  contrato_regenerado: "contrato_regenerado",
  agendamento_periodico_vinculado: "agendamento_periodico_vinculado",
  agendamento_valores_alterados: "agendamento_valores_alterados",
  colaborador_desligamento_admin: "colaborador_desligamento_admin",
  colaborador_desligamento_admin_desfeito:
    "colaborador_desligamento_admin_desfeito",
  colaborador_admissao_registrada: "colaborador_admissao_registrada",
  alteracao_contratacao_mensalidade: "alteracao_contratacao_mensalidade",
  nova_versao_contrato_contratacao: "nova_versao_contrato_contratacao",
} as const;

export type AuditoriaAcao =
  (typeof AUDITORIA_ACOES)[keyof typeof AUDITORIA_ACOES];

export const AUDITORIA_MODULO_LABELS: Record<AuditoriaModulo, string> = {
  agendamentos: "Agendamentos",
  clientes: "Clientes",
  clinicas: "Clínicas",
  exames: "Exames",
  cargos: "Cargos",
  faturas_clientes: "Faturas Clientes",
  custos_clinicas: "Custos Clínicas",
  esocial: "e-Social",
  periodicos_futuros: "Periódicos Futuros",
  usuarios: "Usuários",
  orcamentos: "Orçamentos",
  riscos_psicossociais: "Riscos Psicossociais",
  laudos_sst: "Laudos SST",
  implantacao_clientes: "Implantação de Clientes",
  treinamentos: "Treinamentos",
};

export const AUDITORIA_ACAO_LABELS: Record<AuditoriaAcao, string> = {
  criacao: "Criação",
  edicao: "Edição",
  exclusao: "Exclusão",
  cancelamento: "Cancelamento",
  ativacao: "Ativação",
  desativacao: "Desativação",
  alteracao_preco: "Alteração de preço",
  envio: "Envio",
  reagendamento: "Reagendamento",
  tentativa_bloqueada_duplicidade: "Tentativa bloqueada (duplicidade)",
  confirmacao_duplicidade_aso_diferente:
    "Confirmação de ASO diferente em 90 dias",
  tentativa_recibo_esocial_duplicado:
    "Tentativa de recibo e-Social duplicado",
  tentativa_edicao_bloqueada_fatura: "Tentativa de edição bloqueada (fatura)",
  tentativa_encerrar_contrato_sem_permissao:
    "Tentativa de encerrar contrato sem permissão",
  alteracao_responsavel_processo: "Alteração de responsável do processo",
  agendamento_bloqueado_inadimplencia:
    "Novo agendamento bloqueado (inadimplência)",
  fatura_marcada_vencida: "Fatura marcada como vencida",
  exames_carregados_cargo: "Exames carregados pelo cargo",
  exame_removido_agendamento: "Exame removido do agendamento",
  cargo_alterado_exames_recalculados: "Cargo alterado — exames recalculados",
  exames_complementares_removidos_retorno_trabalho:
    "Complementares removidos (Retorno ao Trabalho)",
  procuracao_alterada: "Procuração alterada",
  agendamento_cliente_liberado: "Cliente liberado para agendamentos",
  agendamento_cliente_bloqueado: "Cliente bloqueado para novos agendamentos",
  agendamento_cliente_bloqueio_restaurado:
    "Bloqueio manual restaurado (correção)",
  agendamento_sem_procuracao_confirmado:
    "Agendamento confirmado sem procuração ativa",
  clinico_zero_demissional: "Clínico R$ 0,00 — ASO Demissional",
  fatura_reemitida: "Fatura reemitida",
  fatura_substituida: "Fatura substituída",
  fatura_marcada_reemitida: "Fatura marcada como reemitida",
  fatura_necessita_reemissao: "Fatura necessita reemissão",
  cancelamento_excepcional_fatura_emitida:
    "Cancelamento excepcional (fatura emitida)",
  custo_clinica_marcado_conferido: "Custo marcado como conferido",
  custo_clinica_conferencia_reaberta: "Conferência reaberta",
  custo_clinica_periodo_ajustado: "Período de custos da clínica ajustado",
  fatura_emissao_reaberta: "Emissão de fatura reaberta",
  fatura_envio_email_enviado: "Fatura enviada por e-mail",
  fatura_envio_email_reenviado: "Fatura reenviada por e-mail",
  fatura_envio_email_falhou: "Falha no envio de fatura por e-mail",
  fatura_lembrete_enviado: "Lembrete de fatura aceito pelo Resend",
  fatura_lembrete_falhou: "Falha no lembrete de fatura",
  vinculo_contrato_implantacao: "Vínculo ao contrato (implantação)",
  sem_vinculo_contrato_implantacao: "Sem vínculo ao contrato (implantação)",
  dispensa_agendamentos_iniciais: "Dispensa de agendamentos iniciais",
  reabertura_agendamentos_iniciais: "Reabertura de agendamentos iniciais",
  treinamento_agendado: "Treinamento agendado",
  treinamento_confirmado: "Treinamento confirmado",
  treinamento_reagendado: "Treinamento reagendado",
  treinamento_realizado: "Treinamento realizado",
  treinamento_cancelado: "Treinamento cancelado",
  credito_aso_registrado: "ASO contratual em aberto registrado",
  credito_aso_utilizado: "ASO contratual utilizado em agendamento",
  credito_aso_devolvido: "ASO contratual devolvido ao saldo",
  credito_aso_expirado: "ASO contratual expirado",
  credito_aso_removido: "ASO contratual em aberto removido",
  credito_aso_observacao_editada: "Observação do ASO em aberto editada",
  contrato_vagas_salvas: "Lista de vagas/funcionários do contrato salva",
  contrato_vaga_vinculada: "Agendamento vinculado à vaga contratual",
  contrato_vaga_funcionario_removido:
    "Funcionário desvinculado da vaga contratual",
  periodico_cpf_regularizado: "CPF regularizado em periódicos futuros",
  periodico_futuro_cancelado: "Periódico futuro cancelado",
  riscos_lista_solicitada: "Lista de presença solicitada",
  riscos_lista_recebida: "Lista de presença recebida",
  riscos_lista_anexo_removido: "Anexo da lista de presença removido",
  riscos_lista_anexo_substituido: "Anexo da lista de presença substituído",
  riscos_lista_colaboradores_confirmada: "Lista de colaboradores da pesquisa confirmada",
  riscos_campanha_criada: "Campanha de avaliação criada",
  riscos_campanha_aberta: "Campanha de avaliação aberta",
  riscos_campanha_encerrada: "Campanha de avaliação encerrada",
  riscos_campanha_prazo_prorrogado: "Prazo da campanha de avaliação prorrogado",
  riscos_campanha_periodo_editado: "Período da campanha de avaliação editado",
  riscos_campanha_reaberta: "Campanha de avaliação reaberta",
  riscos_processo_cancelado: "Processo de Riscos Psicossociais cancelado",
  riscos_processo_sem_retorno: "Processo de Riscos marcado como sem retorno",
  riscos_processo_adiado_cliente: "Processo de Riscos adiado a pedido do cliente",
  riscos_processo_retomado: "Processo de Riscos Psicossociais retomado",
  riscos_campanha_excluida: "Campanha de avaliação excluída definitivamente",
  riscos_processo_removido: "Processo de Riscos Psicossociais removido definitivamente",
  riscos_participante_criado: "Participante da pesquisa cadastrado",
  riscos_participante_editado: "Participante da pesquisa editado",
  riscos_participante_removido: "Participante da pesquisa removido",
  riscos_participacao_invalidada: "Participação da pesquisa invalidada",
  riscos_relatorio_gerado: "Relatório final de Riscos gerado",
  riscos_relatorio_regenerado: "Relatório final de Riscos regenerado",
  riscos_relatorio_envio_confirmado:
    "Envio do relatório de Riscos confirmado",
  riscos_relatorio_envio_corrigido:
    "Registro de envio do relatório de Riscos corrigido",
  riscos_relatorio_envio_resend:
    "Relatório de Riscos enviado por e-mail (Resend)",
  riscos_relatorio_envio_reenviado:
    "Relatório de Riscos reenviado por e-mail (Resend)",
  riscos_campanha_logo_atualizado: "Logo da campanha de Riscos atualizado",
  riscos_campanha_logo_removido: "Logo da campanha de Riscos removido",
  laudos_processo_iniciado: "Processo de Laudos SST iniciado",
  laudos_epis_salvos: "Questionário de EPIs salvo",
  laudos_cadastro_concluido: "Etapa de cadastro de laudos concluída",
  laudos_cronograma_concluido: "Cronograma de ações de laudos elaborado",
  laudos_pgr_concluido: "Elaboração do PGR concluída",
  laudos_pcmso_concluido: "Elaboração do PCMSO concluída",
  laudos_ltcat_concluido: "Elaboração do LTCAT concluída",
  laudos_enviado_aprovacao: "Laudos enviados para aprovação técnica",
  laudos_aprovado_tecnico: "Laudos aprovados tecnicamente",
  laudos_reprovado_tecnico: "Laudos devolvidos na aprovação técnica",
  laudos_enviado_cliente: "Laudos enviados ao cliente",
  laudos_processo_concluido: "Processo de Laudos SST concluído",
  implantacao_iniciada: "Implantação de cliente iniciada",
  implantacao_etapa_concluida: "Etapa da implantação concluída",
  implantacao_etapa_reaberta: "Etapa da implantação reaberta",
  implantacao_vagas_salvas: "Relação de vagas/funcionários salva",
  implantacao_agendamento_vinculado: "Agendamento vinculado à vaga contratual",
  implantacao_agendamentos_iniciais_dispensados:
    "Agendamentos iniciais dispensados",
  implantacao_agendamentos_iniciais_reabertos:
    "Agendamentos iniciais reabertos",
  implantacao_treinamento_agendado: "Treinamento do portal agendado",
  implantacao_treinamento_confirmado: "Treinamento do portal confirmado",
  implantacao_treinamento_reagendado: "Treinamento do portal reagendado",
  implantacao_treinamento_realizado: "Treinamento do portal realizado",
  implantacao_treinamento_cancelado: "Treinamento do portal cancelado",
  implantacao_aet_documento_anexado: "Documento da empresa anexado no AET",
  implantacao_aet_documento_removido: "Documento da empresa removido do AET",
  implantacao_aet_visita_agendada: "Visita do AET agendada",
  implantacao_aet_visita_realizada: "Visita do AET realizada",
  implantacao_aet_elaboracao_iniciada: "Elaboração do AET iniciada",
  implantacao_aet_elaboracao_concluida: "Elaboração do AET concluída",
  implantacao_aet_laudo_anexado: "Laudo AET final anexado",
  implantacao_aet_envio_confirmado: "Envio do AET ao cliente confirmado",
  implantacao_concluida: "Processo de implantação concluído",
  fatura_criada: "Fatura criada",
  fatura_emitida: "Fatura emitida",
  fatura_pagamento_registrado: "Pagamento de fatura registrado",
  fatura_pagamento_atualizado: "Pagamento de fatura atualizado",
  fatura_pagamento_revertido: "Pagamento de fatura revertido para pendente",
  fatura_recalculada: "Itens da fatura recalculados dos agendamentos",
  esocial_marcado_enviado: "Marcado como enviado ao e-Social",
  esocial_marcado_pendente: "Retornado para pendente de e-Social",
  esocial_envio_cancelado: "Envio ao e-Social cancelado",
  esocial_procuracao_pendente: "ASO marcado como procuração pendente no e-Social",
  esocial_procuracao_retomada: "Envio ao e-Social retomado após procuração pendente",
  esocial_recibo_alterado: "Recibo do e-Social alterado",
  orcamento_criado: "Orçamento criado",
  orcamento_editado: "Orçamento editado",
  orcamento_aprovado: "Orçamento aprovado",
  orcamento_aprovacao_revertida: "Aprovação revertida",
  orcamento_cancelado: "Orçamento cancelado",
  orcamento_valor_alterado: "Valor do orçamento alterado",
  orcamento_responsavel_alterado: "Responsável do processo alterado",
  contrato_gerado: "Contrato gerado",
  contrato_regenerado: "Contrato regenerado",
  agendamento_periodico_vinculado: "Agendamento vinculado a periódico futuro",
  agendamento_valores_alterados: "Exames e valores do agendamento alterados",
  colaborador_desligamento_admin:
    "Desligamento administrativo de colaborador",
  colaborador_desligamento_admin_desfeito:
    "Desligamento administrativo desfeito",
  colaborador_admissao_registrada: "Data de admissão do colaborador registrada",
  alteracao_contratacao_mensalidade: "Alteração da contratação mensal",
  nova_versao_contrato_contratacao: "Nova versão do contrato preparada",
};

export interface AuditoriaUsuarioContext {
  usuarioId: string | null;
  usuarioNome: string;
  usuarioEmail: string;
}

/**
 * Monta o ator da auditoria a partir do contexto autenticado no servidor.
 * Não aceita campos do body/query/headers — qualquer claim do cliente deve
 * ser ignorada pelo chamador antes de passar aqui.
 */
export function auditoriaActorFromAuth(auth: {
  user: { id: string };
  usuarioNome: string;
  usuarioEmail: string;
}): AuditoriaUsuarioContext {
  return {
    usuarioId: auth.user.id,
    usuarioNome: auth.usuarioNome.trim() || "Sistema",
    usuarioEmail: auth.usuarioEmail.trim() || "",
  };
}

/**
 * Variante para rotas que carregam `perfis_usuarios` + `auth.getUser()`
 * localmente. Ignora qualquer identidade enviada pelo frontend.
 */
export function auditoriaActorFromSessionPerfil(params: {
  user: { id: string; email?: string | null };
  perfil: { nome?: string | null; email?: string | null } | null | undefined;
}): AuditoriaUsuarioContext {
  const usuarioNome =
    (typeof params.perfil?.nome === "string" && params.perfil.nome.trim()) ||
    params.user.email ||
    "Usuário";
  const usuarioEmail =
    (typeof params.perfil?.email === "string" && params.perfil.email.trim()) ||
    params.user.email ||
    "";
  return auditoriaActorFromAuth({
    user: params.user,
    usuarioNome,
    usuarioEmail,
  });
}

/**
 * Prova que claims do body nunca entram na identidade gravada.
 * Usado por testes e como contrato explícito das rotas API.
 */
export function resolveAuditoriaActorIgnoringClientClaims(params: {
  auth: {
    user: { id: string };
    usuarioNome: string;
    usuarioEmail: string;
  };
  body?: {
    usuarioNome?: string;
    usuarioEmail?: string;
    usuario_id?: string;
    usuarioId?: string;
  } | null;
}): AuditoriaUsuarioContext {
  void params.body;
  return auditoriaActorFromAuth(params.auth);
}

export interface RegistrarAuditoriaInput {
  usuarioId?: string | null;
  usuarioNome: string;
  usuarioEmail: string;
  modulo: AuditoriaModulo;
  acao: AuditoriaAcao;
  registroId?: string | null;
  registroNome?: string | null;
  descricao: string;
  dadosAntes?: Record<string, unknown> | null;
  dadosDepois?: Record<string, unknown> | null;
}

export interface AuditoriaFilters {
  dataInicio: string;
  dataFim: string;
  usuarioEmail: string;
  modulo: "" | AuditoriaModulo;
  acao: "" | AuditoriaAcao;
  busca: string;
}

export const EMPTY_AUDITORIA_FILTERS: AuditoriaFilters = {
  dataInicio: "",
  dataFim: "",
  usuarioEmail: "",
  modulo: "",
  acao: "",
  busca: "",
};

export function mapHistoricoAcaoToAuditoria(acao: string): AuditoriaAcao {
  const value = acao.trim().toLowerCase();

  if (value.includes("criação") || value.includes("criacao")) return "criacao";
  if (value.includes("cancel")) return "cancelamento";
  if (value.includes("desativ")) return "desativacao";
  if (value.includes("ativ")) return "ativacao";
  if (
    value.includes("exame") &&
    (value.includes("adicion") || value.includes("remov") || value.includes("alter") || value.includes("recalcul"))
  ) {
    return "agendamento_valores_alterados";
  }
  if (value.includes("valor") || value.includes("preço") || value.includes("preco")) {
    return "alteracao_preco";
  }
  if (value.includes("envio") || value.includes("enviado")) return "envio";
  if (value.includes("reagend")) return "reagendamento";
  if (value.includes("exclu") || value.includes("remov")) return "exclusao";
  if (value.includes("vínculo") || value.includes("vinculo") || value.includes("periódico") || value.includes("periodico")) {
    return "agendamento_periodico_vinculado";
  }

  return "edicao";
}

export function formatAuditoriaModulo(modulo: string): string {
  return (
    AUDITORIA_MODULO_LABELS[modulo as AuditoriaModulo] ??
    modulo.replaceAll("_", " ")
  );
}

export function formatAuditoriaAcao(acao: string): string {
  return AUDITORIA_ACAO_LABELS[acao as AuditoriaAcao] ?? acao;
}
