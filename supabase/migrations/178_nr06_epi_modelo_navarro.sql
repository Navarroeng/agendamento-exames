-- 178: Atualiza somente a NR06 já cadastrada no catálogo AgroVias e acrescenta
-- horários editáveis no registro de treinamento. Não cria outra NR06 nem altera
-- demais NRs. Certificados já emitidos permanecem intactos (snapshot imutável).

alter table public.gestao_plataforma_treinamentos
  add column if not exists horario_inicio text null,
  add column if not exists horario_fim text null;

comment on column public.gestao_plataforma_treinamentos.horario_inicio is
  'Horário de início sugerido/editável do treinamento (HH:MM). Distinto da data de emissão.';
comment on column public.gestao_plataforma_treinamentos.horario_fim is
  'Horário de término sugerido/editável do treinamento (HH:MM).';

-- Atualiza a NR06 existente do cliente da gestão de plataformas.
update public.gestao_plataforma_cursos
set
  codigo = 'NR06',
  nome = 'NR06',
  titulo_treinamento = 'Equipamento de Proteção Individual (EPI)',
  carga_horaria_minutos = 240,
  conteudo_programatico = trim(both E'\n' from
    '1. Apresentação da NR-06 – Equipamento de Proteção Individual (EPI);' || E'\n' ||
    '2. Conceitos e importância da utilização dos EPIs;' || E'\n' ||
    '3. Responsabilidades da organização e dos trabalhadores;' || E'\n' ||
    '4. Identificação dos riscos ocupacionais e EPIs aplicáveis;' || E'\n' ||
    '5. Tipos de EPI e suas respectivas finalidades;' || E'\n' ||
    '6. Certificado de Aprovação – CA;' || E'\n' ||
    '7. Descrição dos equipamentos e seus componentes;' || E'\n' ||
    '8. Riscos ocupacionais contra os quais os EPIs oferecem proteção;' || E'\n' ||
    '9. Restrições e limitações de proteção dos EPIs;' || E'\n' ||
    '10. Forma correta de utilização, colocação e ajuste;' || E'\n' ||
    '11. Inspeção e identificação de EPI danificado ou impróprio para uso;' || E'\n' ||
    '12. Limpeza, higienização, guarda e conservação;' || E'\n' ||
    '13. Manutenção, substituição e descarte dos EPIs;' || E'\n' ||
    '14. Orientações e demonstrações práticas de utilização;' || E'\n' ||
    '15. Procedimentos para comunicação de perda, dano ou alteração do EPI;' || E'\n' ||
    '16. Avaliação de aprendizagem e conclusão;'
  ),
  organizacao_ministrante = coalesce(nullif(btrim(organizacao_ministrante), ''), 'NAVARRO ENGENHARIA'),
  responsavel_tecnico_nome = coalesce(nullif(btrim(responsavel_tecnico_nome), ''), 'PEDRO NAVARRO'),
  responsavel_tecnico_qualificacao = coalesce(
    nullif(btrim(responsavel_tecnico_qualificacao), ''),
    'CREA 5069206790'
  ),
  modalidade = coalesce(nullif(btrim(modalidade), ''), 'Presencial'),
  tipo_treinamento = coalesce(tipo_treinamento, 'inicial'),
  periodicidade_meses = coalesce(periodicidade_meses, 12),
  atualizado_em = now()
where cliente_id = public.cliente_gestao_plataformas_id()
  and inativado_em is null
  and (
    regexp_replace(upper(coalesce(codigo, '')), '[\s._-]+', '', 'g') = 'NR06'
    or regexp_replace(upper(coalesce(nome, '')), '[\s._-]+', '', 'g') = 'NR06'
  );
