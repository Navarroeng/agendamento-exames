-- 175: ASO Assinado de RH pode vincular ao agendamento ocupacional.
-- Aplicação manual no SQL editor do Supabase, nesta ordem, antes do código que grava agendamento_id.
-- Não apaga arquivos. Linhas antigas permanecem sem vínculo.
-- O vigente da categoria continua sendo um por colaborador; demais ASOs de outros
-- atendimentos ficam ativos para a aba ASOs (sem substituido_em / sem removido_em).

alter table public.gestao_plataforma_documentos_rh
  add column if not exists agendamento_id uuid null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'gestao_plataforma_documentos_rh_agendamento_fk'
  ) then
    alter table public.gestao_plataforma_documentos_rh
      add constraint gestao_plataforma_documentos_rh_agendamento_fk
      foreign key (agendamento_id) references public.agendamentos (id);
  end if;
end $$;

create index if not exists idx_gestao_plataforma_documentos_rh_agendamento
  on public.gestao_plataforma_documentos_rh (cliente_id, agendamento_id)
  where agendamento_id is not null;

-- Um arquivo ativo por agendamento (não removido e não substituído naquele atendimento).
do $$
begin
  if not exists (
    select 1
    from public.gestao_plataforma_documentos_rh
    where agendamento_id is not null
      and arquivo_path is not null
      and removido_em is null
      and substituido_em is null
    group by cliente_id, agendamento_id
    having count(*) > 1
  ) then
    execute $idx$
      create unique index if not exists idx_gestao_plataforma_documentos_rh_aso_agendamento
        on public.gestao_plataforma_documentos_rh (cliente_id, agendamento_id)
        where agendamento_id is not null
          and arquivo_path is not null
          and removido_em is null
          and substituido_em is null
    $idx$;
  end if;
end $$;

comment on column public.gestao_plataforma_documentos_rh.agendamento_id is
  'Agendamento ocupacional do ASO assinado. Nulo = sem vínculo. O mesmo arquivo alimenta a aba ASOs e a categoria ASO Assinado.';

-- Validação do vínculo no trigger já usado pela gestão.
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
    if NEW.agendamento_id is not null and not exists (
      select 1 from public.agendamentos a
      where a.id = NEW.agendamento_id and a.cliente_id = NEW.cliente_id
    ) then
      raise exception 'O ASO assinado precisa vincular a um agendamento da AGROVIAS.';
    end if;
  end if;

  return NEW;
end;
$$;

-- Nova assinatura da publicação com vínculo opcional ao agendamento.
drop function if exists public.publicar_documento_rh_vigente(
  uuid, text, text, text, text, text, text, text, text, bigint, timestamptz, uuid, uuid, uuid
);

create or replace function public.publicar_documento_rh_vigente(
  p_cliente_id uuid,
  p_colaborador_id text,
  p_categoria text,
  p_identificacao text,
  p_origem text,
  p_responsavel text,
  p_arquivo_path text,
  p_arquivo_nome text,
  p_arquivo_tipo text,
  p_arquivo_tamanho bigint,
  p_enviado_em timestamptz,
  p_novo_id uuid,
  p_substituir_id uuid,
  p_documento_id uuid,
  p_agendamento_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_qtd integer;
  v_novo_vigente boolean := true;
  v_data_nova date;
  v_data_max date;
  v_agendamento_id uuid := p_agendamento_id;
begin
  if p_categoria is null or public.categoria_efetiva_documento_rh(p_categoria, p_identificacao) is distinct from p_categoria then
    raise exception 'Categoria de documento inválida.';
  end if;
  if char_length(btrim(coalesce(p_identificacao, ''))) < 2 then
    raise exception 'Informe a identificação do documento de RH.';
  end if;
  if p_substituir_id is not null and p_documento_id is not null then
    raise exception 'Envio de documento de RH inválido.';
  end if;
  if p_cliente_id is distinct from public.cliente_gestao_plataformas_id() then
    raise exception 'Gestão de Plataformas está habilitada apenas para o cliente do orçamento ORC-2026-0087.';
  end if;

  if v_agendamento_id is not null then
    if not exists (
      select 1 from public.agendamentos a
      where a.id = v_agendamento_id
        and a.cliente_id = p_cliente_id
        and lower(btrim(coalesce(a.status, ''))) in ('agendado', 'aso_retido')
    ) then
      raise exception 'Agendamento inválido para o ASO assinado.';
    end if;
  end if;

  -- Na substituição, preserva o vínculo do arquivo atual quando o pedido não informa outro.
  if p_substituir_id is not null and v_agendamento_id is null then
    select agendamento_id into v_agendamento_id
    from public.gestao_plataforma_documentos_rh
    where id = p_substituir_id
      and cliente_id = p_cliente_id
      and colaborador_id = p_colaborador_id;
  end if;

  perform pg_advisory_xact_lock(hashtext(p_cliente_id::text || ':' || p_colaborador_id), hashtext(p_categoria));

  if p_categoria = 'aso_assinado' and v_agendamento_id is not null then
    select a.data_agendamento::date into v_data_nova
    from public.agendamentos a
    where a.id = v_agendamento_id;

    select max(a.data_agendamento::date) into v_data_max
    from public.gestao_plataforma_documentos_rh d
    join public.agendamentos a on a.id = d.agendamento_id
    where d.cliente_id = p_cliente_id
      and d.colaborador_id = p_colaborador_id
      and d.arquivo_path is not null
      and d.removido_em is null
      and d.substituido_em is null
      and public.categoria_efetiva_documento_rh(d.categoria, d.identificacao) = 'aso_assinado'
      and d.id is distinct from coalesce(p_substituir_id, p_documento_id, p_novo_id)
      and (p_substituir_id is null or d.id is distinct from p_substituir_id);

    if v_data_max is not null and v_data_nova is not null and v_data_nova < v_data_max then
      v_novo_vigente := false;
    end if;
  elsif p_categoria = 'aso_assinado' and v_agendamento_id is null then
    select count(*) into v_qtd
    from public.gestao_plataforma_documentos_rh
    where cliente_id = p_cliente_id
      and colaborador_id = p_colaborador_id
      and vigente
      and arquivo_path is not null
      and removido_em is null
      and public.categoria_efetiva_documento_rh(categoria, identificacao) = p_categoria
      and id is distinct from coalesce(p_substituir_id, p_documento_id, p_novo_id);
    if v_qtd > 0 and p_substituir_id is null then
      raise exception 'Esta categoria já tem um arquivo vigente.'
        using errcode = '23505';
    end if;
  end if;

  if p_substituir_id is not null then
    update public.gestao_plataforma_documentos_rh
      set vigente = false,
          substituido_em = p_enviado_em
      where id = p_substituir_id
        and cliente_id = p_cliente_id
        and colaborador_id = p_colaborador_id
        and arquivo_path is not null
        and removido_em is null
        and substituido_em is null
        and public.categoria_efetiva_documento_rh(categoria, identificacao) = p_categoria;
    if not found then
      raise exception 'Este arquivo não pode ser substituído.'
        using errcode = 'P0001';
    end if;
    perform set_config('agrovias.rh_substituir', p_substituir_id::text, true);
  elsif v_novo_vigente then
    select count(*) into v_qtd
    from public.gestao_plataforma_documentos_rh
    where cliente_id = p_cliente_id
      and colaborador_id = p_colaborador_id
      and vigente
      and arquivo_path is not null
      and removido_em is null
      and public.categoria_efetiva_documento_rh(categoria, identificacao) = p_categoria
      and id is distinct from coalesce(p_documento_id, p_novo_id);
    if v_qtd > 0 then
      if p_categoria = 'aso_assinado' then
        update public.gestao_plataforma_documentos_rh
          set vigente = false
          where cliente_id = p_cliente_id
            and colaborador_id = p_colaborador_id
            and vigente
            and arquivo_path is not null
            and removido_em is null
            and public.categoria_efetiva_documento_rh(categoria, identificacao) = p_categoria
            and id is distinct from coalesce(p_documento_id, p_novo_id);
      else
        raise exception 'Esta categoria já tem um arquivo vigente.'
          using errcode = '23505';
      end if;
    end if;
  end if;

  if p_documento_id is not null then
    update public.gestao_plataforma_documentos_rh
      set identificacao = p_identificacao,
          categoria = p_categoria,
          origem = p_origem,
          vigente = v_novo_vigente,
          agendamento_id = v_agendamento_id,
          arquivo_path = p_arquivo_path,
          arquivo_nome = p_arquivo_nome,
          arquivo_tipo = p_arquivo_tipo,
          arquivo_tamanho = p_arquivo_tamanho,
          situacao = 'recebido',
          observacao = null,
          enviado_em = p_enviado_em,
          enviado_por = p_responsavel
      where id = p_documento_id
        and cliente_id = p_cliente_id
        and colaborador_id = p_colaborador_id
        and arquivo_path is null;
    if not found then
      raise exception 'Este documento não está aguardando envio.'
        using errcode = 'P0001';
    end if;
  else
    insert into public.gestao_plataforma_documentos_rh (
      id,
      cliente_id,
      colaborador_id,
      identificacao,
      categoria,
      origem,
      vigente,
      agendamento_id,
      arquivo_path,
      arquivo_nome,
      arquivo_tipo,
      arquivo_tamanho,
      situacao,
      enviado_em,
      enviado_por
    ) values (
      p_novo_id,
      p_cliente_id,
      p_colaborador_id,
      p_identificacao,
      p_categoria,
      p_origem,
      v_novo_vigente,
      v_agendamento_id,
      p_arquivo_path,
      p_arquivo_nome,
      p_arquivo_tipo,
      p_arquivo_tamanho,
      'recebido',
      p_enviado_em,
      p_responsavel
    );
  end if;

  insert into public.gestao_plataforma_documento_rh_eventos (
    cliente_id,
    documento_id,
    situacao,
    responsavel
  ) values (
    p_cliente_id,
    coalesce(p_documento_id, p_novo_id),
    'recebido',
    p_responsavel
  );
end;
$$;

revoke all on function public.publicar_documento_rh_vigente(
  uuid, text, text, text, text, text, text, text, text, bigint, timestamptz, uuid, uuid, uuid, uuid
) from public, anon, authenticated;
grant execute on function public.publicar_documento_rh_vigente(
  uuid, text, text, text, text, text, text, text, text, bigint, timestamptz, uuid, uuid, uuid, uuid
) to service_role;

comment on function public.publicar_documento_rh_vigente(
  uuid, text, text, text, text, text, text, text, text, bigint, timestamptz, uuid, uuid, uuid, uuid
) is
  'Publica arquivo de RH. Em ASO Assinado, o vigente é o do atendimento mais recente; os demais permanecem ativos para a aba ASOs.';
