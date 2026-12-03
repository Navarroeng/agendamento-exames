-- Data de nascimento informada no exame do colaborador.
-- A lista de Clientes usa este valor somente quando o cadastro
-- da pessoa, neste cliente, ainda não tem a data preenchida.

alter table public.agendamentos
  add column if not exists data_nascimento date null;

comment on column public.agendamentos.data_nascimento is
  'Data de nascimento do colaborador no exame. Não substitui a data salva no cadastro do cliente.';
