-- Renovação da Gestão SST mensal pela variação do quadro.
-- O carimbo é o insert da aprovação (evento orcamento_aprovado).
-- Aprovação já gravada permanece no modelo 1 ou 2.
-- Não há update de contrato_modelo_versao nas linhas existentes.
-- A data de aprovado_em não promove contrato antigo.

alter table public.orcamento_aprovacoes
  drop constraint if exists orcamento_aprovacoes_contrato_modelo_versao_check;

alter table public.orcamento_aprovacoes
  add constraint orcamento_aprovacoes_contrato_modelo_versao_check
  check (contrato_modelo_versao in (1, 2, 3));

comment on column public.orcamento_aprovacoes.contrato_modelo_versao is
  '1 = condições anteriores. 2 = condições novas com renovação pela tabela de R$ 130. 3 = renovação pela variação do quadro, carimbada no insert da aprovação (evento orcamento_aprovado). Não promove aprovação já gravada e não usa a data corrente.';

create or replace function public.trg_aprovacao_modelo_gestao_sst()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  modalidade text;
begin
  if tg_op is distinct from 'INSERT' then
    return new;
  end if;

  select o.modalidade
    into modalidade
  from public.orcamentos o
  where o.id = new.orcamento_id;

  if modalidade = 'mensalidade' then
    new.contrato_modelo_versao := 3;
  end if;
  return new;
exception
  when undefined_column then
    return new;
end;
$$;

drop trigger if exists trg_aprovacao_modelo_gestao_sst
  on public.orcamento_aprovacoes;

create trigger trg_aprovacao_modelo_gestao_sst
  before insert on public.orcamento_aprovacoes
  for each row
  execute function public.trg_aprovacao_modelo_gestao_sst();

comment on function public.trg_aprovacao_modelo_gestao_sst() is
  'No fechamento (insert da aprovação de mensalidade) grava o modelo 3. Update e aprovação já existente não mudam de regra.';

revoke all on function public.trg_aprovacao_modelo_gestao_sst() from public;
revoke all on function public.trg_aprovacao_modelo_gestao_sst() from anon;
grant execute on function public.trg_aprovacao_modelo_gestao_sst() to authenticated;
grant execute on function public.trg_aprovacao_modelo_gestao_sst() to service_role;

create table if not exists public.mensalidade_renovacao_vigencias (
  id uuid primary key default gen_random_uuid(),
  aprovacao_id uuid not null references public.orcamento_aprovacoes (id) on delete restrict,
  vigencia_inicio date not null,
  valor_centavos integer not null,
  colaboradores integer not null,
  colaboradores_referencia integer not null,
  mensalidade_referencia_centavos integer not null,
  criado_em timestamptz not null default now(),
  constraint mensalidade_renovacao_vigencias_unica unique (aprovacao_id, vigencia_inicio),
  constraint mensalidade_renovacao_vigencias_valor_check check (valor_centavos > 0),
  constraint mensalidade_renovacao_vigencias_colaboradores_check check (colaboradores >= 0),
  constraint mensalidade_renovacao_vigencias_referencia_check check (
    colaboradores_referencia >= 0
    and mensalidade_referencia_centavos > 0
  )
);

comment on table public.mensalidade_renovacao_vigencias is
  'Valor e quantidade usados em cada vigência renovada da Gestão SST mensal no modelo 3. A renovação seguinte lê a vigência anterior. A mesma vigência não é gravada de novo.';

create index if not exists idx_mensalidade_renovacao_vigencias_aprovacao
  on public.mensalidade_renovacao_vigencias (aprovacao_id, vigencia_inicio);

alter table public.mensalidade_renovacao_vigencias enable row level security;

drop policy if exists "staff_select_mensalidade_renovacao_vigencias"
  on public.mensalidade_renovacao_vigencias;
create policy "staff_select_mensalidade_renovacao_vigencias"
  on public.mensalidade_renovacao_vigencias
  for select
  to authenticated
  using (public.is_staff_user());

drop policy if exists "staff_insert_mensalidade_renovacao_vigencias"
  on public.mensalidade_renovacao_vigencias;
create policy "staff_insert_mensalidade_renovacao_vigencias"
  on public.mensalidade_renovacao_vigencias
  for insert
  to authenticated
  with check (public.is_staff_user());

create or replace function public.bloquear_mutacao_mensalidade_renovacao_vigencias()
returns trigger
language plpgsql
as $$
begin
  raise exception 'A vigência renovada já foi apurada. O valor e a quantidade não são recalculados.';
end;
$$;

drop trigger if exists trg_bloquear_update_mensalidade_renovacao_vigencias
  on public.mensalidade_renovacao_vigencias;
create trigger trg_bloquear_update_mensalidade_renovacao_vigencias
  before update on public.mensalidade_renovacao_vigencias
  for each row
  execute function public.bloquear_mutacao_mensalidade_renovacao_vigencias();

drop trigger if exists trg_bloquear_delete_mensalidade_renovacao_vigencias
  on public.mensalidade_renovacao_vigencias;
create trigger trg_bloquear_delete_mensalidade_renovacao_vigencias
  before delete on public.mensalidade_renovacao_vigencias
  for each row
  execute function public.bloquear_mutacao_mensalidade_renovacao_vigencias();

revoke all on function public.bloquear_mutacao_mensalidade_renovacao_vigencias() from public;
revoke all on function public.bloquear_mutacao_mensalidade_renovacao_vigencias() from anon;
grant execute on function public.bloquear_mutacao_mensalidade_renovacao_vigencias() to authenticated;
grant execute on function public.bloquear_mutacao_mensalidade_renovacao_vigencias() to service_role;

grant select, insert on table public.mensalidade_renovacao_vigencias to authenticated;
grant select, insert on table public.mensalidade_renovacao_vigencias to service_role;
