-- Índices para consultas do Portal AgroVias (lista e ficha por colaborador).
-- Não altera regras de negócio; só acelera filtros já usados no código.

create index if not exists idx_agendamentos_cliente_data
  on public.agendamentos (cliente_id, data_agendamento desc);

create index if not exists idx_agendamentos_cliente_cpf_digits
  on public.agendamentos (cliente_id, colaborador_cpf_digits)
  where char_length(colaborador_cpf_digits) = 11;
