-- Total manual de contratos antigos a receber, um registro por mês e ano.
-- Compartilhado entre administradores ativos. Não copia Cobranças nem as
-- outras linhas de entradas do Dashboard.

create table if not exists public.dashboard_contratos_antigos (
  ano smallint not null check (ano between 2000 and 2100),
  mes smallint not null check (mes between 1 and 12),
  valor_centavos bigint not null check (
    valor_centavos >= 0 and valor_centavos <= 9999999999
  ),
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  primary key (ano, mes)
);

comment on table public.dashboard_contratos_antigos is
  'Total manual, por mês e ano, de contratos antigos a receber que ainda não estão no sistema. Não inclui valor já lançado em Cobranças ou nas outras entradas.';

alter table public.dashboard_contratos_antigos enable row level security;

drop policy if exists dashboard_contratos_antigos_admin_select
  on public.dashboard_contratos_antigos;
create policy dashboard_contratos_antigos_admin_select
  on public.dashboard_contratos_antigos
  for select
  to authenticated
  using (public.is_admin_user());

drop policy if exists dashboard_contratos_antigos_admin_insert
  on public.dashboard_contratos_antigos;
create policy dashboard_contratos_antigos_admin_insert
  on public.dashboard_contratos_antigos
  for insert
  to authenticated
  with check (public.is_admin_user());

drop policy if exists dashboard_contratos_antigos_admin_update
  on public.dashboard_contratos_antigos;
create policy dashboard_contratos_antigos_admin_update
  on public.dashboard_contratos_antigos
  for update
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

drop policy if exists dashboard_contratos_antigos_admin_delete
  on public.dashboard_contratos_antigos;
create policy dashboard_contratos_antigos_admin_delete
  on public.dashboard_contratos_antigos
  for delete
  to authenticated
  using (public.is_admin_user());

revoke all on table public.dashboard_contratos_antigos from public;
revoke all on table public.dashboard_contratos_antigos from anon;
grant select, insert, update, delete
  on table public.dashboard_contratos_antigos to authenticated;
grant all on table public.dashboard_contratos_antigos to service_role;
