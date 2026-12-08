-- 172: documentos de RH da ficha passam a ter categoria, origem e versão vigente.
-- Aplicação manual no SQL editor do Supabase, antes de publicar o código que grava essas colunas.
-- Linhas já existentes permanecem vigentes, sem categoria e sem origem.
-- A associação ao nome da categoria é feita na aplicação, só quando a identificação coincide.

alter table public.gestao_plataforma_documentos_rh
  add column if not exists categoria text null,
  add column if not exists origem text null,
  add column if not exists vigente boolean not null default true,
  add column if not exists substituido_em timestamptz null;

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
  );

alter table public.gestao_plataforma_documentos_rh
  drop constraint if exists gestao_plataforma_documentos_rh_origem_check;

alter table public.gestao_plataforma_documentos_rh
  add constraint gestao_plataforma_documentos_rh_origem_check
  check (origem is null or origem in ('navarro', 'agrovias'));

create index if not exists idx_gestao_plataforma_documentos_rh_vigente
  on public.gestao_plataforma_documentos_rh (cliente_id, colaborador_id, categoria)
  where vigente;

comment on column public.gestao_plataforma_documentos_rh.categoria is
  'Categoria fixa da ficha. Nulo permanece em Outros documentos.';
comment on column public.gestao_plataforma_documentos_rh.origem is
  'navarro ou agrovias, conforme quem enviou o arquivo.';
comment on column public.gestao_plataforma_documentos_rh.vigente is
  'Versão em uso. A substituição grava a nova linha e só então marca a anterior como não vigente.';

-- Pedido sem arquivo continua válido. Arquivo gravado precisa ficar na pasta rh do cliente.
create or replace function public.gestao_plataformas_validar_linha()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cliente uuid;
  v_orcamento uuid;
  v_ativas integer;
begin
  v_cliente := public.cliente_gestao_plataformas_id();
  v_orcamento := public.orcamento_gestao_plataformas_id();

  if v_cliente is null or NEW.cliente_id is distinct from v_cliente then
    raise exception
      'Gestão de Plataformas está habilitada apenas para o cliente do orçamento ORC-2026-0087.';
  end if;

  if TG_TABLE_NAME = 'gestao_plataformas' then
    if NEW.orcamento_id is distinct from v_orcamento then
      raise exception
        'A plataforma precisa permanecer vinculada ao orçamento ORC-2026-0087.';
    end if;
    if NEW.arquivada_em is null then
      select count(*) into v_ativas
      from public.gestao_plataformas
      where cliente_id = NEW.cliente_id
        and arquivada_em is null
        and id is distinct from NEW.id;
      if v_ativas >= 10 then
        raise exception 'O limite é de 10 plataformas ativas.';
      end if;
    end if;
  elsif TG_TABLE_NAME = 'gestao_plataforma_obras' then
    if NEW.plataforma_id is not null and not exists (
      select 1 from public.gestao_plataformas p
      where p.id = NEW.plataforma_id and p.cliente_id = NEW.cliente_id
    ) then
      raise exception 'A obra precisa pertencer a uma plataforma da AGROVIAS.';
    end if;
  elsif TG_TABLE_NAME = 'gestao_plataforma_alocacoes' then
    if not exists (
      select 1 from public.gestao_plataforma_obras o
      where o.id = NEW.obra_id and o.cliente_id = NEW.cliente_id
    ) then
      raise exception 'A alocação precisa pertencer a uma obra da AGROVIAS.';
    end if;
  elsif TG_TABLE_NAME = 'gestao_plataforma_requisitos' then
    if not exists (
      select 1 from public.gestao_plataforma_obras o
      where o.id = NEW.obra_id and o.cliente_id = NEW.cliente_id
    ) then
      raise exception 'O requisito precisa pertencer a uma obra da AGROVIAS.';
    end if;
    if NEW.agendamento_id is not null and not exists (
      select 1 from public.agendamentos a
      where a.id = NEW.agendamento_id and a.cliente_id = NEW.cliente_id
    ) then
      raise exception 'O exame vinculado precisa ser um agendamento da AGROVIAS.';
    end if;
    if NEW.certificado_id is not null and not exists (
      select 1 from public.gestao_plataforma_certificados c
      where c.id = NEW.certificado_id
        and c.cliente_id = NEW.cliente_id
        and (
          NEW.colaborador_id is null
          or c.colaborador_id = NEW.colaborador_id
        )
    ) then
      raise exception 'O certificado precisa ser o da ficha deste colaborador na AGROVIAS.';
    end if;
  elsif TG_TABLE_NAME = 'gestao_plataforma_requisito_eventos' then
    if not exists (
      select 1 from public.gestao_plataforma_requisitos r
      where r.id = NEW.requisito_id and r.cliente_id = NEW.cliente_id
    ) then
      raise exception 'O histórico precisa pertencer a um requisito da AGROVIAS.';
    end if;
  elsif TG_TABLE_NAME = 'gestao_plataforma_liberacoes' then
    if not exists (
      select 1 from public.gestao_plataforma_obras o
      where o.id = NEW.obra_id and o.cliente_id = NEW.cliente_id
    ) then
      raise exception 'A liberação precisa pertencer a uma obra da AGROVIAS.';
    end if;
    if not exists (
      select 1 from public.gestao_plataforma_alocacoes a
      where a.obra_id = NEW.obra_id
        and a.colaborador_id = NEW.colaborador_id
        and a.cliente_id = NEW.cliente_id
        and a.encerrada_em is null
    ) then
      raise exception 'A liberação exige uma alocação em aberto nesta obra.';
    end if;
  elsif TG_TABLE_NAME = 'gestao_plataforma_cursos' then
    null;
  elsif TG_TABLE_NAME = 'gestao_plataforma_certificados' then
    if not exists (
      select 1 from public.gestao_plataforma_cursos c
      where c.id = NEW.curso_id and c.cliente_id = NEW.cliente_id
    ) then
      raise exception 'O curso precisa pertencer ao catálogo da AGROVIAS.';
    end if;
    if NEW.arquivo_path is not null
      and position(NEW.cliente_id::text || '/certificados/' in NEW.arquivo_path) <> 1 then
      raise exception 'O certificado precisa ficar no armazenamento da AGROVIAS.';
    end if;
  elsif TG_TABLE_NAME = 'gestao_plataforma_documentos_rh' then
    if NEW.arquivo_path is not null
      and position(NEW.cliente_id::text || '/rh/' in NEW.arquivo_path) <> 1 then
      raise exception 'O documento de RH precisa ficar no armazenamento da AGROVIAS.';
    end if;
  end if;

  return NEW;
end;
$$;
