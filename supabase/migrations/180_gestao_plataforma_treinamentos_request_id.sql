-- 180: idempotência do registro de treinamento NR.
-- O formulário envia um identificador por tentativa de registro. Se a resposta se perder
-- e o usuário tentar de novo, o servidor devolve o treinamento já criado em vez de duplicar.
-- Não altera registros existentes (coluna nula).

alter table public.gestao_plataforma_treinamentos
  add column if not exists registro_request_id uuid null;

comment on column public.gestao_plataforma_treinamentos.registro_request_id is
  'Identificador da tentativa de registro enviada pelo formulário (idempotência).';

create unique index if not exists uq_gestao_plataforma_treinamentos_registro_request
  on public.gestao_plataforma_treinamentos (cliente_id, registro_request_id)
  where registro_request_id is not null;
