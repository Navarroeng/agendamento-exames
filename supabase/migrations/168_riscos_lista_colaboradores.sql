-- Conferência de colaboradores da pesquisa psicossocial.
-- A situação (ativo/demitido) continua na relação consolidada.
-- Esta ficha guarda o identificador estável e a data de nascimento,
-- além de correções de nome, CPF e cargo feitas no cadastro.
-- A seleção vale só para a edição da pesquisa.

create table if not exists public.cliente_colaboradores (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null
    references public.clientes (id) on delete cascade,
  cpf_vinculo text not null,
  nome text null,
  cargo text null,
  cpf_cadastro text null,
  data_nascimento date null,
  cadastro_editado_em timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cliente_colaboradores_cpf_vinculo_check
    check (char_length(cpf_vinculo) > 0),
  constraint cliente_colaboradores_cliente_vinculo_unico
    unique (cliente_id, cpf_vinculo)
);

comment on table public.cliente_colaboradores is
  'Identidade estável do colaborador no cliente. Não define situação (ativo/demitido) e não substitui vagas, agendamentos ou movimentações.';

comment on column public.cliente_colaboradores.cpf_vinculo is
  'Chave de encontro com a relação consolidada (CPF da fonte, ou marcador quando o CPF ainda não existe). Não muda quando o CPF exibido é corrigido.';

comment on column public.cliente_colaboradores.cpf_cadastro is
  'CPF corrigido no cadastro. A pesquisa usa este valor; a situação continua pelo cpf_vinculo.';

comment on column public.cliente_colaboradores.data_nascimento is
  'Data de nascimento do colaborador. Pode ficar em branco no cadastro; a pesquisa só exige o campo dos selecionados.';

comment on column public.cliente_colaboradores.cadastro_editado_em is
  'Preenchido quando nome, CPF, cargo ou nascimento foram salvos no cadastro. Enquanto nulo, nome e cargo exibidos seguem a relação consolidada.';

create index if not exists idx_cliente_colaboradores_cliente
  on public.cliente_colaboradores (cliente_id);

create table if not exists public.riscos_lista_colaboradores (
  id uuid primary key default gen_random_uuid(),
  orcamento_id uuid null
    references public.orcamentos (id) on delete cascade,
  campanha_id uuid null
    references public.riscos_campanhas (id) on delete cascade,
  colaborador_id uuid not null
    references public.cliente_colaboradores (id) on delete cascade,
  selecionado boolean not null default true,
  exclusao_manual boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint riscos_lista_colaboradores_alvo_check check (
    (orcamento_id is not null and campanha_id is null)
    or (orcamento_id is null and campanha_id is not null)
  )
);

comment on table public.riscos_lista_colaboradores is
  'Seleção da lista da pesquisa. A exclusão não demite nem apaga o colaborador em Clientes.';

create unique index if not exists idx_riscos_lista_colaboradores_orcamento
  on public.riscos_lista_colaboradores (orcamento_id, colaborador_id)
  where orcamento_id is not null;

create unique index if not exists idx_riscos_lista_colaboradores_campanha
  on public.riscos_lista_colaboradores (campanha_id, colaborador_id)
  where campanha_id is not null;

alter table public.orcamento_riscos_psicossociais
  add column if not exists lista_confirmada boolean not null default false;

alter table public.orcamento_riscos_psicossociais
  add column if not exists lista_confirmada_em timestamptz null;

alter table public.orcamento_riscos_psicossociais
  add column if not exists lista_confirmada_por text null;

alter table public.orcamento_riscos_psicossociais
  add column if not exists lista_confirmacao_hash text null;

comment on column public.orcamento_riscos_psicossociais.lista_confirmada is
  'Lista de colaboradores confirmada para esta edição da pesquisa. Não exige solicitação, planilha ou anexo.';

alter table public.riscos_campanha_fluxo
  add column if not exists lista_confirmada boolean not null default false;

alter table public.riscos_campanha_fluxo
  add column if not exists lista_confirmada_em timestamptz null;

alter table public.riscos_campanha_fluxo
  add column if not exists lista_confirmada_por text null;

alter table public.riscos_campanha_fluxo
  add column if not exists lista_confirmacao_hash text null;

alter table public.riscos_campanha_participantes
  add column if not exists colaborador_id uuid null
    references public.cliente_colaboradores (id) on delete set null;

comment on column public.riscos_campanha_participantes.colaborador_id is
  'Identificador estável do colaborador em Clientes. Permite atualizar CPF e nascimento sem duplicar o participante.';

create index if not exists idx_riscos_participantes_colaborador
  on public.riscos_campanha_participantes (campanha_id, colaborador_id)
  where colaborador_id is not null;

do $$
declare
  r record;
begin
  for r in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'riscos_campanha_participantes'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%origem%'
  loop
    execute format(
      'alter table public.riscos_campanha_participantes drop constraint %I',
      r.conname
    );
  end loop;
end $$;

alter table public.riscos_campanha_participantes
  add constraint riscos_campanha_participantes_origem_check
  check (origem in ('manual', 'importacao', 'cadastro_cliente'));

alter table public.cliente_colaboradores enable row level security;
alter table public.riscos_lista_colaboradores enable row level security;

drop policy if exists "staff_select_cliente_colaboradores"
  on public.cliente_colaboradores;
drop policy if exists "staff_insert_cliente_colaboradores"
  on public.cliente_colaboradores;
drop policy if exists "staff_update_cliente_colaboradores"
  on public.cliente_colaboradores;

create policy "staff_select_cliente_colaboradores"
  on public.cliente_colaboradores for select to authenticated
  using (public.is_staff_user());

create policy "staff_insert_cliente_colaboradores"
  on public.cliente_colaboradores for insert to authenticated
  with check (public.is_staff_user());

create policy "staff_update_cliente_colaboradores"
  on public.cliente_colaboradores for update to authenticated
  using (public.is_staff_user())
  with check (public.is_staff_user());

drop policy if exists "staff_select_riscos_lista_colaboradores"
  on public.riscos_lista_colaboradores;
drop policy if exists "staff_insert_riscos_lista_colaboradores"
  on public.riscos_lista_colaboradores;
drop policy if exists "staff_update_riscos_lista_colaboradores"
  on public.riscos_lista_colaboradores;
drop policy if exists "staff_delete_riscos_lista_colaboradores"
  on public.riscos_lista_colaboradores;

create policy "staff_select_riscos_lista_colaboradores"
  on public.riscos_lista_colaboradores for select to authenticated
  using (public.is_staff_user());

create policy "staff_insert_riscos_lista_colaboradores"
  on public.riscos_lista_colaboradores for insert to authenticated
  with check (public.is_staff_user());

create policy "staff_update_riscos_lista_colaboradores"
  on public.riscos_lista_colaboradores for update to authenticated
  using (public.is_staff_user())
  with check (public.is_staff_user());

create policy "staff_delete_riscos_lista_colaboradores"
  on public.riscos_lista_colaboradores for delete to authenticated
  using (public.is_staff_user());

grant select, insert, update on table public.cliente_colaboradores
  to authenticated, service_role;

grant select, insert, update, delete on table public.riscos_lista_colaboradores
  to authenticated, service_role;
