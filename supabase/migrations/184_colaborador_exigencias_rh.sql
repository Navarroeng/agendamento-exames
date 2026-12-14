-- 184: exigências documentais de RH individuais por colaborador.
-- Isolamento por cliente_id. Soft-remove com histórico de quem incluiu/removeu/restaurou.
-- Migração inicial: cada colaborador do cliente de Gestão de Plataformas recebe
-- as 8 categorias padrão já exibidas hoje, sem apagar arquivos existentes.
-- Também amplia o check de categoria para exigências personalizadas (personalizado_*).

alter table public.gestao_plataforma_documentos_rh
  drop constraint if exists gestao_plataforma_documentos_rh_categoria_check;

alter table public.gestao_plataforma_documentos_rh
  add constraint gestao_plataforma_documentos_rh_categoria_check
  check (
    categoria is null
    or categoria in (
      'aso_assinado',
      'comprovante_registro',
      'ficha_epis',
      'foto_3x4',
      'os',
      'rg',
      'cpf',
      'cnh'
    )
    or categoria ~ '^personalizado_[0-9a-f]{32}$'
  );

create or replace function public.categoria_efetiva_documento_rh(p_categoria text, p_identificacao text)
returns text
language plpgsql
immutable
as $$
declare
  n text;
begin
  if p_categoria in (
    'aso_assinado',
    'comprovante_registro',
    'ficha_epis',
    'foto_3x4',
    'os',
    'rg',
    'cpf',
    'cnh'
  ) then
    return p_categoria;
  end if;

  if p_categoria ~ '^personalizado_[0-9a-f]{32}$' then
    return p_categoria;
  end if;

  n := lower(btrim(coalesce(p_identificacao, '')));
  n := translate(
    n,
    'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ',
    'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn'
  );
  n := regexp_replace(n, '\.', '', 'g');
  n := regexp_replace(n, '[-_/]+', ' ', 'g');
  n := btrim(regexp_replace(n, '\s+', ' ', 'g'));

  return case n
    when 'aso assinado' then 'aso_assinado'
    when 'comprovante de registro' then 'comprovante_registro'
    when 'ficha de epis assinada' then 'ficha_epis'
    when 'ficha de epi assinada' then 'ficha_epis'
    when 'foto 3x4' then 'foto_3x4'
    when 'foto 3 x 4' then 'foto_3x4'
    when 'os' then 'os'
    when 'rg' then 'rg'
    when 'cpf' then 'cpf'
    when 'cnh' then 'cnh'
    else null
  end;
end;
$$;

create table if not exists public.gestao_plataforma_colaborador_exigencias_rh (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes (id),
  colaborador_id text not null check (char_length(btrim(colaborador_id)) >= 1),
  chave text not null,
  nome text not null,
  ativa boolean not null default true,
  criado_em timestamptz not null default now(),
  criado_por text null,
  atualizado_em timestamptz not null default now(),
  removido_em timestamptz null,
  removido_por text null,
  restaurado_em timestamptz null,
  restaurado_por text null,
  constraint gestao_plataforma_colaborador_exigencias_rh_chave_check
    check (
      chave in (
        'aso_assinado',
        'comprovante_registro',
        'ficha_epis',
        'foto_3x4',
        'os',
        'rg',
        'cpf',
        'cnh'
      )
      or chave ~ '^personalizado_[0-9a-f]{32}$'
    ),
  constraint gestao_plataforma_colaborador_exigencias_rh_nome_check
    check (char_length(btrim(nome)) between 2 and 120)
);

create unique index if not exists uq_gestao_plataforma_colaborador_exigencias_rh
  on public.gestao_plataforma_colaborador_exigencias_rh (cliente_id, colaborador_id, chave);

create index if not exists idx_gestao_plataforma_colaborador_exigencias_rh_colab
  on public.gestao_plataforma_colaborador_exigencias_rh (cliente_id, colaborador_id, ativa);

create index if not exists idx_gestao_plataforma_colaborador_exigencias_rh_ativas
  on public.gestao_plataforma_colaborador_exigencias_rh (cliente_id, colaborador_id)
  where ativa;

create table if not exists public.gestao_plataforma_colaborador_exigencias_rh_eventos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes (id),
  colaborador_id text not null check (char_length(btrim(colaborador_id)) >= 1),
  exigencia_id uuid not null references public.gestao_plataforma_colaborador_exigencias_rh (id),
  chave text not null,
  nome text not null,
  acao text not null check (acao in ('incluir', 'remover', 'restaurar')),
  ator text null,
  ocorrido_em timestamptz not null default now()
);

create index if not exists idx_gestao_plataforma_colaborador_exigencias_rh_eventos
  on public.gestao_plataforma_colaborador_exigencias_rh_eventos (cliente_id, colaborador_id, ocorrido_em desc);

alter table public.gestao_plataforma_colaborador_exigencias_rh enable row level security;
alter table public.gestao_plataforma_colaborador_exigencias_rh_eventos enable row level security;

drop policy if exists staff_select_gestao_plataforma_colaborador_exigencias_rh
  on public.gestao_plataforma_colaborador_exigencias_rh;
create policy staff_select_gestao_plataforma_colaborador_exigencias_rh
  on public.gestao_plataforma_colaborador_exigencias_rh
  for select to authenticated
  using (public.is_staff_user() and cliente_id = public.cliente_gestao_plataformas_id());

drop policy if exists staff_insert_gestao_plataforma_colaborador_exigencias_rh
  on public.gestao_plataforma_colaborador_exigencias_rh;
create policy staff_insert_gestao_plataforma_colaborador_exigencias_rh
  on public.gestao_plataforma_colaborador_exigencias_rh
  for insert to authenticated
  with check (public.is_staff_user() and cliente_id = public.cliente_gestao_plataformas_id());

drop policy if exists staff_update_gestao_plataforma_colaborador_exigencias_rh
  on public.gestao_plataforma_colaborador_exigencias_rh;
create policy staff_update_gestao_plataforma_colaborador_exigencias_rh
  on public.gestao_plataforma_colaborador_exigencias_rh
  for update to authenticated
  using (public.is_staff_user() and cliente_id = public.cliente_gestao_plataformas_id())
  with check (public.is_staff_user() and cliente_id = public.cliente_gestao_plataformas_id());

drop policy if exists staff_select_gestao_plataforma_colaborador_exigencias_rh_eventos
  on public.gestao_plataforma_colaborador_exigencias_rh_eventos;
create policy staff_select_gestao_plataforma_colaborador_exigencias_rh_eventos
  on public.gestao_plataforma_colaborador_exigencias_rh_eventos
  for select to authenticated
  using (public.is_staff_user() and cliente_id = public.cliente_gestao_plataformas_id());

drop policy if exists staff_insert_gestao_plataforma_colaborador_exigencias_rh_eventos
  on public.gestao_plataforma_colaborador_exigencias_rh_eventos;
create policy staff_insert_gestao_plataforma_colaborador_exigencias_rh_eventos
  on public.gestao_plataforma_colaborador_exigencias_rh_eventos
  for insert to authenticated
  with check (public.is_staff_user() and cliente_id = public.cliente_gestao_plataformas_id());

grant select, insert, update on public.gestao_plataforma_colaborador_exigencias_rh to authenticated;
grant select, insert on public.gestao_plataforma_colaborador_exigencias_rh_eventos to authenticated;

comment on table public.gestao_plataforma_colaborador_exigencias_rh is
  'Exigências documentais de RH por colaborador. Remover exigência não apaga anexos.';
comment on column public.gestao_plataforma_colaborador_exigencias_rh.ativa is
  'false = exigência removida da documentação necessária deste colaborador (restaurável).';

-- Seed: colaboradores do cliente de Gestão de Plataformas recebem as 8 exigências padrão.
insert into public.gestao_plataforma_colaborador_exigencias_rh (
  cliente_id,
  colaborador_id,
  chave,
  nome,
  ativa,
  criado_por
)
select
  c.cliente_id,
  c.colaborador_id,
  cat.chave,
  cat.nome,
  true,
  'migration_184'
from (
  -- O colaborador da Gestão é identificado por texto (CPF ou chave do cadastro),
  -- o mesmo valor usado em alocações e documentos de RH.
  select cc.cliente_id, cc.cpf_vinculo as colaborador_id
  from public.cliente_colaboradores cc
  where cc.cliente_id = public.cliente_gestao_plataformas_id()
  union
  select a.cliente_id, a.colaborador_id
  from public.gestao_plataforma_alocacoes a
  where a.cliente_id = public.cliente_gestao_plataformas_id()
  union
  select d.cliente_id, d.colaborador_id
  from public.gestao_plataforma_documentos_rh d
  where d.cliente_id = public.cliente_gestao_plataformas_id()
) c
cross join (
  values
    ('aso_assinado', 'ASO Assinado'),
    ('comprovante_registro', 'Comprovante de Registro'),
    ('ficha_epis', 'Ficha de EPIs assinada'),
    ('foto_3x4', 'Foto 3x4'),
    ('os', 'O.S.'),
    ('rg', 'RG'),
    ('cpf', 'CPF'),
    ('cnh', 'CNH')
) as cat(chave, nome)
where c.cliente_id = public.cliente_gestao_plataformas_id()
  and char_length(btrim(coalesce(c.colaborador_id, ''))) >= 1
on conflict (cliente_id, colaborador_id, chave) do nothing;

insert into public.gestao_plataforma_colaborador_exigencias_rh_eventos (
  cliente_id,
  colaborador_id,
  exigencia_id,
  chave,
  nome,
  acao,
  ator
)
select
  e.cliente_id,
  e.colaborador_id,
  e.id,
  e.chave,
  e.nome,
  'incluir',
  'migration_184'
from public.gestao_plataforma_colaborador_exigencias_rh e
where e.criado_por = 'migration_184'
  and not exists (
    select 1
    from public.gestao_plataforma_colaborador_exigencias_rh_eventos ev
    where ev.exigencia_id = e.id
      and ev.acao = 'incluir'
      and ev.ator = 'migration_184'
  );
