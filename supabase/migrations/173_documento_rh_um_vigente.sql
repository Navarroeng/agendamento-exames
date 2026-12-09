-- 173: uma categoria de RH aceita um arquivo vigente por colaborador.
-- Aplicação manual no SQL editor do Supabase.
-- Não altera nem apaga linhas já gravadas. Se a mesma categoria já tiver
-- mais de um vigente, todos permanecem e a ficha informa a organização.
-- O índice único só é criado quando não há esse acúmulo, para a migration aplicar.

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

create or replace function public.documento_rh_impedir_segundo_vigente()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_categoria text;
  v_outros integer;
  v_substituicao text;
begin
  v_categoria := public.categoria_efetiva_documento_rh(NEW.categoria, NEW.identificacao);
  if v_categoria is null or NEW.vigente is not true or NEW.arquivo_path is null then
    return NEW;
  end if;

  v_substituicao := coalesce(current_setting('agrovias.rh_substituir', true), '');
  if v_substituicao <> '' and exists (
    select 1
    from public.gestao_plataforma_documentos_rh
    where id = v_substituicao::uuid
      and cliente_id = NEW.cliente_id
      and colaborador_id = NEW.colaborador_id
      and vigente is not true
  ) then
    return NEW;
  end if;

  select count(*) into v_outros
  from public.gestao_plataforma_documentos_rh
  where cliente_id = NEW.cliente_id
    and colaborador_id = NEW.colaborador_id
    and vigente
    and arquivo_path is not null
    and id is distinct from NEW.id
    and public.categoria_efetiva_documento_rh(categoria, identificacao) = v_categoria;

  if v_outros > 0 then
    raise exception 'Esta categoria já tem um arquivo vigente.'
      using errcode = '23505';
  end if;

  return NEW;
end;
$$;

drop trigger if exists trg_documento_rh_um_vigente on public.gestao_plataforma_documentos_rh;
create trigger trg_documento_rh_um_vigente
  before insert or update on public.gestao_plataforma_documentos_rh
  for each row
  execute function public.documento_rh_impedir_segundo_vigente();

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
  p_documento_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_qtd integer;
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

  perform pg_advisory_xact_lock(hashtext(p_cliente_id::text || ':' || p_colaborador_id), hashtext(p_categoria));

  if p_substituir_id is not null then
    update public.gestao_plataforma_documentos_rh
      set vigente = false,
          substituido_em = p_enviado_em
      where id = p_substituir_id
        and cliente_id = p_cliente_id
        and colaborador_id = p_colaborador_id
        and vigente
        and arquivo_path is not null
        and public.categoria_efetiva_documento_rh(categoria, identificacao) = p_categoria;
    if not found then
      raise exception 'Este arquivo não pode ser substituído.'
        using errcode = 'P0001';
    end if;
    perform set_config('agrovias.rh_substituir', p_substituir_id::text, true);
  else
    select count(*) into v_qtd
    from public.gestao_plataforma_documentos_rh
    where cliente_id = p_cliente_id
      and colaborador_id = p_colaborador_id
      and vigente
      and arquivo_path is not null
      and public.categoria_efetiva_documento_rh(categoria, identificacao) = p_categoria
      and id is distinct from coalesce(p_documento_id, p_novo_id);
    if v_qtd > 0 then
      raise exception 'Esta categoria já tem um arquivo vigente.'
        using errcode = '23505';
    end if;
  end if;

  if p_documento_id is not null then
    update public.gestao_plataforma_documentos_rh
      set identificacao = p_identificacao,
          categoria = p_categoria,
          origem = p_origem,
          vigente = true,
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
      true,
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
  uuid, text, text, text, text, text, text, text, text, bigint, timestamptz, uuid, uuid, uuid
) from public, anon, authenticated;
grant execute on function public.publicar_documento_rh_vigente(
  uuid, text, text, text, text, text, text, text, text, bigint, timestamptz, uuid, uuid, uuid
) to service_role;

do $$
begin
  if not exists (
    select 1
    from public.gestao_plataforma_documentos_rh
    where vigente
      and categoria is not null
      and arquivo_path is not null
    group by cliente_id, colaborador_id, categoria
    having count(*) > 1
  ) then
    execute $idx$
      create unique index if not exists idx_gestao_plataforma_documentos_rh_um_vigente
        on public.gestao_plataforma_documentos_rh (cliente_id, colaborador_id, categoria)
        where vigente and categoria is not null and arquivo_path is not null
    $idx$;
  end if;
end $$;

comment on function public.publicar_documento_rh_vigente(
  uuid, text, text, text, text, text, text, text, text, bigint, timestamptz, uuid, uuid, uuid
) is
  'Publica um arquivo vigente de RH por categoria. A substituição só conclui na mesma transação; falha mantém a versão anterior.';
