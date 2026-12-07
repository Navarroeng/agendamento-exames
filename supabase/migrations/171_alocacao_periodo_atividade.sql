-- Período de atividade do colaborador em cada obra.
-- Datas antigas permanecem vazias: criado_em e encerrada_em não são o início nem o fim das atividades.

alter table public.gestao_plataforma_alocacoes
  add column if not exists inicio_atividades date null,
  add column if not exists fim_atividades date null;

alter table public.gestao_plataforma_alocacoes
  drop constraint if exists gestao_plataforma_alocacoes_periodo_check;

alter table public.gestao_plataforma_alocacoes
  add constraint gestao_plataforma_alocacoes_periodo_check
  check (
    fim_atividades is null
    or inicio_atividades is null
    or fim_atividades >= inicio_atividades
  );
