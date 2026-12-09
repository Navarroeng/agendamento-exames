-- 177: Catálogo NR enriquecido + registros de treinamento/certificado na Gestão AgroVias.
-- Aplicar após 176. Não altera certificados legados; novos registros usam gestao_plataforma_treinamentos.
-- Conteúdos programáticos e cargas horárias vêm do cadastro operacional (fontes oficiais NR),
-- sem seed inventado neste migration.

alter table public.gestao_plataforma_cursos
  add column if not exists codigo text null,
  add column if not exists titulo_treinamento text null,
  add column if not exists conteudo_programatico text null,
  add column if not exists carga_horaria_minutos integer null,
  add column if not exists carga_horaria_teoria_minutos integer null,
  add column if not exists carga_horaria_pratica_minutos integer null,
  add column if not exists tipo_treinamento text null,
  add column if not exists modalidade text null,
  add column if not exists periodicidade_meses integer null,
  add column if not exists instrutores jsonb not null default '[]'::jsonb,
  add column if not exists responsavel_tecnico_nome text null,
  add column if not exists responsavel_tecnico_qualificacao text null,
  add column if not exists organizacao_ministrante text null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'gestao_plataforma_cursos_tipo_check'
  ) then
    alter table public.gestao_plataforma_cursos
      add constraint gestao_plataforma_cursos_tipo_check
      check (
        tipo_treinamento is null
        or tipo_treinamento in ('inicial', 'periodico', 'eventual')
      );
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'gestao_plataforma_cursos_carga_check'
  ) then
    alter table public.gestao_plataforma_cursos
      add constraint gestao_plataforma_cursos_carga_check
      check (
        carga_horaria_minutos is null
        or carga_horaria_minutos > 0
      );
  end if;
end $$;

create table if not exists public.gestao_plataforma_treinamentos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes (id),
  colaborador_id text not null,
  curso_id uuid null references public.gestao_plataforma_cursos (id),
  situacao text not null,
  codigo_nr text null,
  nome_treinamento text not null,
  conteudo_programatico text null,
  data_inicio date null,
  data_conclusao date null,
  carga_horaria_minutos integer null,
  local_realizacao text null,
  tipo_treinamento text null,
  modalidade text null,
  instrutores jsonb not null default '[]'::jsonb,
  responsavel_tecnico_nome text null,
  responsavel_tecnico_qualificacao text null,
  organizacao_ministrante text null,
  proximo_treinamento_em date null,
  numero_certificado text null,
  emitido_em timestamptz null,
  snapshot jsonb null,
  versao integer not null default 1,
  versao_anterior_id uuid null references public.gestao_plataforma_treinamentos (id),
  vigente boolean not null default true,
  arquivo_gerado_path text null,
  arquivo_gerado_nome text null,
  arquivo_assinado_path text null,
  arquivo_assinado_nome text null,
  arquivo_externo_path text null,
  arquivo_externo_nome text null,
  arquivo_tipo text null,
  arquivo_tamanho bigint null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint gestao_plataforma_treinamentos_colaborador_check
    check (char_length(btrim(colaborador_id)) >= 1),
  constraint gestao_plataforma_treinamentos_nome_check
    check (char_length(btrim(nome_treinamento)) >= 2),
  constraint gestao_plataforma_treinamentos_situacao_check
    check (
      situacao in (
        'rascunho',
        'concluido',
        'aguardando_assinaturas',
        'assinado',
        'anexo_externo'
      )
    ),
  constraint gestao_plataforma_treinamentos_tipo_check
    check (
      tipo_treinamento is null
      or tipo_treinamento in ('inicial', 'periodico', 'eventual')
    ),
  constraint gestao_plataforma_treinamentos_periodo_check
    check (
      data_inicio is null
      or data_conclusao is null
      or data_conclusao >= data_inicio
    ),
  constraint gestao_plataforma_treinamentos_versao_check
    check (versao >= 1)
);

create unique index if not exists idx_gestao_plataforma_treinamentos_numero
  on public.gestao_plataforma_treinamentos (cliente_id, numero_certificado)
  where numero_certificado is not null;

create index if not exists idx_gestao_plataforma_treinamentos_pessoa
  on public.gestao_plataforma_treinamentos (cliente_id, colaborador_id, criado_em desc);

create index if not exists idx_gestao_plataforma_treinamentos_vigente
  on public.gestao_plataforma_treinamentos (cliente_id, colaborador_id)
  where vigente = true;

create or replace function public.gestao_plataforma_treinamentos_validar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  agrovias uuid;
begin
  select id into agrovias
  from public.clientes
  where upper(btrim(coalesce(razao_social, ''))) like '%AGROVIAS%'
  order by created_at asc
  limit 1;

  if agrovias is null or NEW.cliente_id <> agrovias then
    raise exception 'Treinamentos NR ficam restritos ao cliente AGROVIAS.';
  end if;

  if NEW.curso_id is not null and not exists (
    select 1 from public.gestao_plataforma_cursos c
    where c.id = NEW.curso_id and c.cliente_id = NEW.cliente_id
  ) then
    raise exception 'O treinamento do catálogo precisa pertencer à AGROVIAS.';
  end if;

  if NEW.arquivo_gerado_path is not null
    and position(NEW.cliente_id::text || '/treinamentos/' in NEW.arquivo_gerado_path) <> 1 then
    raise exception 'O PDF gerado precisa ficar no armazenamento da AGROVIAS.';
  end if;

  if NEW.arquivo_assinado_path is not null
    and position(NEW.cliente_id::text || '/treinamentos/' in NEW.arquivo_assinado_path) <> 1 then
    raise exception 'O PDF assinado precisa ficar no armazenamento da AGROVIAS.';
  end if;

  if NEW.arquivo_externo_path is not null
    and position(NEW.cliente_id::text || '/treinamentos/' in NEW.arquivo_externo_path) <> 1
    and position(NEW.cliente_id::text || '/certificados/' in NEW.arquivo_externo_path) <> 1 then
    raise exception 'O anexo externo precisa ficar no armazenamento da AGROVIAS.';
  end if;

  return NEW;
end;
$$;

drop trigger if exists trg_gestao_plataforma_treinamentos_validar
  on public.gestao_plataforma_treinamentos;
create trigger trg_gestao_plataforma_treinamentos_validar
  before insert or update on public.gestao_plataforma_treinamentos
  for each row execute function public.gestao_plataforma_treinamentos_validar();

alter table public.gestao_plataforma_treinamentos enable row level security;

drop policy if exists staff_select_gestao_plataforma_treinamentos
  on public.gestao_plataforma_treinamentos;
drop policy if exists staff_insert_gestao_plataforma_treinamentos
  on public.gestao_plataforma_treinamentos;
drop policy if exists staff_update_gestao_plataforma_treinamentos
  on public.gestao_plataforma_treinamentos;

create policy staff_select_gestao_plataforma_treinamentos
  on public.gestao_plataforma_treinamentos for select to authenticated
  using (
    public.is_staff_user()
    and cliente_id = public.cliente_gestao_plataformas_id()
  );

create policy staff_insert_gestao_plataforma_treinamentos
  on public.gestao_plataforma_treinamentos for insert to authenticated
  with check (
    public.is_staff_user()
    and cliente_id = public.cliente_gestao_plataformas_id()
  );

create policy staff_update_gestao_plataforma_treinamentos
  on public.gestao_plataforma_treinamentos for update to authenticated
  using (
    public.is_staff_user()
    and cliente_id = public.cliente_gestao_plataformas_id()
  )
  with check (
    public.is_staff_user()
    and cliente_id = public.cliente_gestao_plataformas_id()
  );

grant select, insert, update on table public.gestao_plataforma_treinamentos
  to authenticated, service_role;

drop policy if exists staff_select_gestao_plataformas_anexos on storage.objects;
create policy staff_select_gestao_plataformas_anexos
  on storage.objects for select to authenticated
  using (
    bucket_id = 'gestao-plataformas-anexos'
    and public.is_staff_user()
    and (storage.foldername(name))[1] = public.cliente_gestao_plataformas_id()::text
    and (storage.foldername(name))[2] in ('certificados', 'rh', 'treinamentos')
  );

drop policy if exists staff_insert_gestao_plataformas_anexos on storage.objects;
create policy staff_insert_gestao_plataformas_anexos
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'gestao-plataformas-anexos'
    and public.is_staff_user()
    and (storage.foldername(name))[1] = public.cliente_gestao_plataformas_id()::text
    and (storage.foldername(name))[2] in ('certificados', 'rh', 'treinamentos')
  );

comment on table public.gestao_plataforma_treinamentos is
  'Registros de treinamento NR da AGROVIAS. Snapshot congela dados na emissão; PDF gerado não equivale a certificado assinado.';

comment on column public.gestao_plataforma_cursos.conteudo_programatico is
  'Sugestão de conteúdo programático cadastrada operacionalmente conforme a NR aplicável; sem seed automático.';
