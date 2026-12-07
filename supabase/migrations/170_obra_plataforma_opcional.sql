-- 170: a obra da Gestão de Plataformas pode existir sem plataforma.
-- O vínculo, quando houver, continua sendo o id da plataforma do mesmo cliente.
-- Arquivar a plataforma não apaga a obra nem o vínculo já gravado.

alter table public.gestao_plataforma_obras
  alter column plataforma_id drop not null;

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
    if NEW.arquivo_path is null
      or position(NEW.cliente_id::text || '/rh/' in NEW.arquivo_path) <> 1 then
      raise exception 'O documento de RH precisa ficar no armazenamento da AGROVIAS.';
    end if;
  end if;

  return NEW;
end;
$$;
