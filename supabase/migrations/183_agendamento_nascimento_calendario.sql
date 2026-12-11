-- Data de nascimento do exame, compartilhada com o cadastro do colaborador.
-- A coluna já pode existir (migration 169). Não preenche datas antigas.
-- Data futura e data inexistente são recusadas na tela e no servidor:
-- CHECK do Postgres não aceita current_date.

alter table public.agendamentos
  add column if not exists data_nascimento date null;

comment on column public.agendamentos.data_nascimento is
  'Data de nascimento do colaborador no exame, em calendário, sem horário. A fonte é o cadastro da pessoa nesta empresa.';

alter table public.agendamentos
  drop constraint if exists agendamentos_data_nascimento_calendario_check;

alter table public.agendamentos
  add constraint agendamentos_data_nascimento_calendario_check
  check (
    data_nascimento is null
    or data_nascimento >= date '1900-01-01'
  );

alter table public.cliente_colaboradores
  drop constraint if exists cliente_colaboradores_data_nascimento_calendario_check;

alter table public.cliente_colaboradores
  add constraint cliente_colaboradores_data_nascimento_calendario_check
  check (
    data_nascimento is null
    or data_nascimento >= date '1900-01-01'
  );
