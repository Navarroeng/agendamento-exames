-- Inbox interno: documentos enviados pelo Portal AgroVias aguardando conferência Navarro.
-- Não altera liberação documental; não faz backfill de anexos históricos.

create table if not exists public.gestao_plataforma_docs_cliente_recebidos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes (id),
  documento_id uuid not null references public.gestao_plataforma_documentos_rh (id),
  colaborador_id text not null,
  identificacao text not null,
  categoria text null,
  arquivo_path text not null,
  arquivo_versao text not null,
  recebido_em timestamptz not null,
  enviado_por_user_id uuid null,
  enviado_por_nome text not null,
  situacao text not null default 'pendente',
  conferido_em timestamptz null,
  conferido_por_user_id uuid null,
  conferido_por_nome text null,
  invalidado_em timestamptz null,
  invalidado_motivo text null,
  criado_em timestamptz not null default now(),
  constraint gestao_plataforma_docs_cliente_recebidos_colaborador_check
    check (char_length(btrim(colaborador_id)) >= 1),
  constraint gestao_plataforma_docs_cliente_recebidos_identificacao_check
    check (char_length(btrim(identificacao)) >= 2),
  constraint gestao_plataforma_docs_cliente_recebidos_arquivo_check
    check (char_length(btrim(arquivo_path)) >= 1),
  constraint gestao_plataforma_docs_cliente_recebidos_versao_check
    check (char_length(btrim(arquivo_versao)) >= 1),
  constraint gestao_plataforma_docs_cliente_recebidos_enviado_por_check
    check (char_length(btrim(enviado_por_nome)) >= 1),
  constraint gestao_plataforma_docs_cliente_recebidos_situacao_check
    check (situacao in ('pendente', 'conferido', 'invalidado')),
  constraint gestao_plataforma_docs_cliente_recebidos_motivo_check
    check (
      invalidado_motivo is null
      or invalidado_motivo in ('substituido', 'removido')
    )
);

-- Uma ocorrência por versão do documento (retentativas não duplicam).
create unique index if not exists uq_gestao_plataforma_docs_cliente_recebidos_doc
  on public.gestao_plataforma_docs_cliente_recebidos (documento_id);

create index if not exists idx_gestao_plataforma_docs_cliente_recebidos_pendentes
  on public.gestao_plataforma_docs_cliente_recebidos (cliente_id, recebido_em desc)
  where situacao = 'pendente';

create index if not exists idx_gestao_plataforma_docs_cliente_recebidos_conferidos
  on public.gestao_plataforma_docs_cliente_recebidos (cliente_id, conferido_em desc)
  where situacao = 'conferido';

create index if not exists idx_gestao_plataforma_docs_cliente_recebidos_colab
  on public.gestao_plataforma_docs_cliente_recebidos (cliente_id, colaborador_id, recebido_em desc);

alter table public.gestao_plataforma_docs_cliente_recebidos enable row level security;

drop policy if exists staff_select_docs_cliente_recebidos
  on public.gestao_plataforma_docs_cliente_recebidos;
create policy staff_select_docs_cliente_recebidos
  on public.gestao_plataforma_docs_cliente_recebidos
  for select to authenticated
  using (public.is_staff_user() and cliente_id = public.cliente_gestao_plataformas_id());

drop policy if exists staff_insert_docs_cliente_recebidos
  on public.gestao_plataforma_docs_cliente_recebidos;
create policy staff_insert_docs_cliente_recebidos
  on public.gestao_plataforma_docs_cliente_recebidos
  for insert to authenticated
  with check (public.is_staff_user() and cliente_id = public.cliente_gestao_plataformas_id());

drop policy if exists staff_update_docs_cliente_recebidos
  on public.gestao_plataforma_docs_cliente_recebidos;
create policy staff_update_docs_cliente_recebidos
  on public.gestao_plataforma_docs_cliente_recebidos
  for update to authenticated
  using (public.is_staff_user() and cliente_id = public.cliente_gestao_plataformas_id())
  with check (public.is_staff_user() and cliente_id = public.cliente_gestao_plataformas_id());

grant select, insert, update on table public.gestao_plataforma_docs_cliente_recebidos
  to authenticated, service_role;
