-- 177: Catálogo NR enriquecido + registros de treinamento/certificado na Gestão AgroVias.
-- Aplicar após 176. Não altera certificados legados; novos registros usam gestao_plataforma_treinamentos.
-- Conteúdos programáticos e cargas horárias vêm do cadastro operacional (fontes oficiais NR),
-- sem seed inventado neste migration.
--
-- Vencimento do certificado (vencimento_em): na primeira emissão, o banco calcula sempre
-- a data civil de emitido_em em America/Sao_Paulo + 12 meses de calendário e rejeita
-- qualquer valor divergente. Distinto de proximo_treinamento_em. Após a emissão,
-- emitido_em, vencimento_em e numero_certificado são imutáveis.
--
-- Escopo do cliente: sempre public.cliente_gestao_plataformas_id() (ORC-2026-0087),
-- nunca seleção por razão social / nome parcial.
--
-- Colaborador × cliente: o trigger exige cliente_id = cliente_gestao_plataformas_id().
-- A pertinência do colaborador ao cadastro da AGROVIAS é validada na API
-- (listarColaboradoresPortal no mesmo clienteId), pois o id operacional é texto
-- consolidado do portal (CPF/chave), sem FK SQL estável.
--
-- Portal externo: SELECT na tabela só de treinamentos publicados vigentes.
-- Storage: leitura externa apenas de objetos cujo name coincide com
-- arquivo_gerado_path|arquivo_assinado_path|arquivo_externo_path de um registro
-- vigente e publicado — não a pasta treinamentos inteira. A política de RH (165)
-- permanece; staff continua com certificados|rh|treinamentos.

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
  -- Periodicidade operacional (próximo ciclo); não é o vencimento do certificado.
  proximo_treinamento_em date null,
  numero_certificado text null,
  emitido_em timestamptz null,
  -- Vencimento do certificado: 12 meses de calendário após a emissão (America/Sao_Paulo).
  vencimento_em date null,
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
    check (versao >= 1),
  constraint gestao_plataforma_treinamentos_emissao_vencimento_check
    check (
      (emitido_em is null and vencimento_em is null)
      or (emitido_em is not null and vencimento_em is not null)
    )
);

-- Ambientes onde a tabela já existia sem vencimento_em (migration anterior não aplicada
-- como definitiva): garante a coluna e a checagem de paridade emissão/vencimento.
alter table public.gestao_plataforma_treinamentos
  add column if not exists vencimento_em date null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'gestao_plataforma_treinamentos_emissao_vencimento_check'
  ) then
    alter table public.gestao_plataforma_treinamentos
      add constraint gestao_plataforma_treinamentos_emissao_vencimento_check
      check (
        (emitido_em is null and vencimento_em is null)
        or (emitido_em is not null and vencimento_em is not null)
      );
  end if;
end $$;

create unique index if not exists idx_gestao_plataforma_treinamentos_numero
  on public.gestao_plataforma_treinamentos (cliente_id, numero_certificado)
  where numero_certificado is not null;

create index if not exists idx_gestao_plataforma_treinamentos_pessoa
  on public.gestao_plataforma_treinamentos (cliente_id, colaborador_id, criado_em desc);

create index if not exists idx_gestao_plataforma_treinamentos_vigente
  on public.gestao_plataforma_treinamentos (cliente_id, colaborador_id)
  where vigente = true;

create index if not exists idx_gestao_plataforma_treinamentos_vencimento
  on public.gestao_plataforma_treinamentos (cliente_id, vencimento_em)
  where vencimento_em is not null;

create or replace function public.gestao_plataforma_treinamentos_validar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cliente uuid;
  v_emissao_civil date;
  v_vencimento_esperado date;
  v_primeira_emissao boolean;
begin
  v_cliente := public.cliente_gestao_plataformas_id();

  if v_cliente is null or NEW.cliente_id is distinct from v_cliente then
    raise exception 'Treinamentos NR ficam restritos ao cliente da Gestão de Plataformas (ORC-2026-0087).';
  end if;

  if NEW.curso_id is not null and not exists (
    select 1 from public.gestao_plataforma_cursos c
    where c.id = NEW.curso_id and c.cliente_id = NEW.cliente_id
  ) then
    raise exception 'O treinamento do catálogo precisa pertencer ao cliente da Gestão de Plataformas.';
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

  -- Após a primeira emissão: datas e número imutáveis.
  if TG_OP = 'UPDATE' and OLD.emitido_em is not null then
    if NEW.emitido_em is distinct from OLD.emitido_em then
      raise exception 'A data de emissão do certificado não pode ser alterada após a primeira emissão.';
    end if;
    if NEW.vencimento_em is distinct from OLD.vencimento_em then
      raise exception 'O vencimento do certificado não pode ser alterado após a primeira emissão.';
    end if;
    if OLD.numero_certificado is not null
      and NEW.numero_certificado is distinct from OLD.numero_certificado then
      raise exception 'O número do certificado não pode ser alterado após a primeira emissão.';
    end if;
    NEW.emitido_em := OLD.emitido_em;
    NEW.vencimento_em := OLD.vencimento_em;
    NEW.numero_certificado := coalesce(NEW.numero_certificado, OLD.numero_certificado);
    return NEW;
  end if;

  if NEW.emitido_em is null then
    if NEW.vencimento_em is not null then
      raise exception 'vencimento_em exige emitido_em.';
    end if;
    return NEW;
  end if;

  -- Primeira emissão (INSERT com emitido_em ou UPDATE que preenche emitido_em pela 1ª vez):
  -- calcula sempre emissão civil SP + 12 meses e rejeita valor divergente.
  v_primeira_emissao :=
    TG_OP = 'INSERT'
    or (TG_OP = 'UPDATE' and OLD.emitido_em is null);

  if not v_primeira_emissao then
    return NEW;
  end if;

  v_emissao_civil := (NEW.emitido_em at time zone 'America/Sao_Paulo')::date;
  v_vencimento_esperado := (v_emissao_civil + interval '12 months')::date;

  if NEW.vencimento_em is not null
    and NEW.vencimento_em is distinct from v_vencimento_esperado then
    raise exception
      'vencimento_em deve ser a data civil da emissão (America/Sao_Paulo) + 12 meses de calendário (esperado %).',
      v_vencimento_esperado;
  end if;

  NEW.vencimento_em := v_vencimento_esperado;
  return NEW;
end;
$$;

drop trigger if exists trg_gestao_plataforma_treinamentos_validar
  on public.gestao_plataforma_treinamentos;
create trigger trg_gestao_plataforma_treinamentos_validar
  before insert or update on public.gestao_plataforma_treinamentos
  for each row execute function public.gestao_plataforma_treinamentos_validar();

-- Helper security definer: path liberado ao portal só se vinculado a registro publicado vigente.
create or replace function public.gestao_plataforma_treinamento_arquivo_publicado(p_path text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.gestao_plataforma_treinamentos t
    where t.cliente_id = public.cliente_gestao_plataformas_id()
      and t.vigente = true
      and t.situacao in ('aguardando_assinaturas', 'assinado', 'anexo_externo')
      and p_path is not null
      and btrim(p_path) <> ''
      and p_path in (
        t.arquivo_gerado_path,
        t.arquivo_assinado_path,
        t.arquivo_externo_path
      )
  );
$$;

revoke all on function public.gestao_plataforma_treinamento_arquivo_publicado(text) from public;
grant execute on function public.gestao_plataforma_treinamento_arquivo_publicado(text)
  to authenticated, service_role;

alter table public.gestao_plataforma_treinamentos enable row level security;

drop policy if exists staff_select_gestao_plataforma_treinamentos
  on public.gestao_plataforma_treinamentos;
drop policy if exists staff_insert_gestao_plataforma_treinamentos
  on public.gestao_plataforma_treinamentos;
drop policy if exists staff_update_gestao_plataforma_treinamentos
  on public.gestao_plataforma_treinamentos;
drop policy if exists externo_select_gestao_plataforma_treinamentos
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

-- Conta externa: somente leitura de publicados (espelha o filtro da API do portal).
create policy externo_select_gestao_plataforma_treinamentos
  on public.gestao_plataforma_treinamentos for select to authenticated
  using (
    public.acesso_externo_agrovias()
    and cliente_id = public.cliente_gestao_plataformas_id()
    and vigente = true
    and situacao in ('aguardando_assinaturas', 'assinado', 'anexo_externo')
  );

grant select, insert, update on table public.gestao_plataforma_treinamentos
  to authenticated, service_role;

-- Staff: amplia pastas permitidas com treinamentos, mantendo certificados e rh.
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

-- Portal externo: NÃO libera a pasta treinamentos inteira.
-- Só paths vinculados a registro vigente + publicado.
-- Outras políticas do bucket: externo_select_gestao_plataformas_rh (165) só pasta rh;
-- staff_* exigem is_staff_user() — conta externa não as usa.
drop policy if exists externo_select_gestao_plataformas_treinamentos on storage.objects;
create policy externo_select_gestao_plataformas_treinamentos
  on storage.objects for select to authenticated
  using (
    bucket_id = 'gestao-plataformas-anexos'
    and public.acesso_externo_agrovias()
    and (storage.foldername(name))[1] = public.cliente_gestao_plataformas_id()::text
    and (storage.foldername(name))[2] in ('treinamentos', 'certificados')
    and public.gestao_plataforma_treinamento_arquivo_publicado(name)
  );

comment on table public.gestao_plataforma_treinamentos is
  'Registros de treinamento NR da AGROVIAS. Snapshot congela dados na emissão; PDF gerado não equivale a certificado assinado. vencimento_em (12 meses após emissão) é distinto de proximo_treinamento_em.';

comment on column public.gestao_plataforma_treinamentos.proximo_treinamento_em is
  'Previsão operacional do próximo ciclo de capacitação (periodicidade do catálogo). Não é o vencimento do certificado.';

comment on column public.gestao_plataforma_treinamentos.emitido_em is
  'Instante da primeira emissão do certificado. Imutável após preenchido; reabrir/baixar/regenerar não renova.';

comment on column public.gestao_plataforma_treinamentos.vencimento_em is
  'Data civil do vencimento do certificado. Na 1ª emissão o banco fixa emissão America/Sao_Paulo + 12 meses e rejeita divergência; imutável depois. Distinta de proximo_treinamento_em.';

comment on column public.gestao_plataforma_treinamentos.snapshot is
  'Congela dados do certificado na emissão, incluindo emitidoEm e vencimentoEm.';

comment on function public.gestao_plataforma_treinamento_arquivo_publicado(text) is
  'True se o path de storage está vinculado a treinamento vigente e publicado (aguardando_assinaturas|assinado|anexo_externo).';

comment on column public.gestao_plataforma_cursos.conteudo_programatico is
  'Sugestão de conteúdo programático cadastrada operacionalmente conforme a NR aplicável; sem seed automático.';
