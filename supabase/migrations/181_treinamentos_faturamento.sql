-- 181: Treinamentos de qualquer empresa na mesma fatura dos exames.
-- Registros antigos ficam "a revisar" e não geram cobrança.
-- Um treinamento só pode estar em uma fatura ativa. O vínculo e a emissão são atômicos.
-- O portal externo continua restrito ao cliente da Gestão de Plataformas.

alter table public.gestao_plataforma_treinamentos
  add column if not exists situacao_financeira text not null default 'a_revisar',
  add column if not exists valor_catalogo_centavos integer null,
  add column if not exists valor_cobrado_centavos integer null,
  add column if not exists valor_ajustado_por text null,
  add column if not exists valor_ajustado_em timestamptz null,
  add column if not exists motivo_sem_cobranca text null,
  add column if not exists observacao_cobranca_anterior text null,
  add column if not exists observacao text null,
  add column if not exists colaborador_nome text null,
  add column if not exists fatura_ativa_id uuid null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'gestao_plataforma_treinamentos_situacao_financeira_check'
  ) then
    alter table public.gestao_plataforma_treinamentos
      add constraint gestao_plataforma_treinamentos_situacao_financeira_check
      check (
        situacao_financeira in (
          'a_revisar',
          'pendente',
          'sem_cobranca',
          'cobrado_anteriormente',
          'cancelado'
        )
      );
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'gestao_plataforma_treinamentos_fatura_ativa_fk'
  ) then
    alter table public.gestao_plataforma_treinamentos
      add constraint gestao_plataforma_treinamentos_fatura_ativa_fk
      foreign key (fatura_ativa_id) references public.faturas (id) on delete restrict;
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'gestao_plataforma_treinamentos_valor_cobrado_check'
  ) then
    alter table public.gestao_plataforma_treinamentos
      add constraint gestao_plataforma_treinamentos_valor_cobrado_check
      check (valor_cobrado_centavos is null or valor_cobrado_centavos >= 100);
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'gestao_plataforma_treinamentos_sem_cobranca_check'
  ) then
    alter table public.gestao_plataforma_treinamentos
      add constraint gestao_plataforma_treinamentos_sem_cobranca_check
      check (
        situacao_financeira <> 'sem_cobranca'
        or char_length(btrim(coalesce(motivo_sem_cobranca, ''))) >= 3
      );
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'gestao_plataforma_treinamentos_pendente_valor_check'
  ) then
    alter table public.gestao_plataforma_treinamentos
      add constraint gestao_plataforma_treinamentos_pendente_valor_check
      check (
        situacao_financeira <> 'pendente'
        or valor_cobrado_centavos is not null
      );
  end if;
end $$;

create index if not exists idx_gestao_plataforma_treinamentos_financeiro
  on public.gestao_plataforma_treinamentos (cliente_id, situacao_financeira, data_inicio);

create index if not exists idx_gestao_plataforma_treinamentos_fatura_ativa
  on public.gestao_plataforma_treinamentos (fatura_ativa_id)
  where fatura_ativa_id is not null;

alter table public.fatura_itens
  add column if not exists treinamento_id uuid null,
  add column if not exists tipo_item text not null default 'exame';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'fatura_itens_tipo_item_check'
  ) then
    alter table public.fatura_itens
      add constraint fatura_itens_tipo_item_check
      check (tipo_item in ('exame', 'treinamento'));
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'fatura_itens_treinamento_fk'
  ) then
    alter table public.fatura_itens
      add constraint fatura_itens_treinamento_fk
      foreign key (treinamento_id)
      references public.gestao_plataforma_treinamentos (id)
      on delete restrict;
  end if;
end $$;

create unique index if not exists uq_fatura_itens_treinamento_na_fatura
  on public.fatura_itens (fatura_id, treinamento_id)
  where treinamento_id is not null;

create table if not exists public.treinamento_fatura_vinculos (
  id uuid primary key default gen_random_uuid(),
  treinamento_id uuid not null
    references public.gestao_plataforma_treinamentos (id) on delete restrict,
  fatura_id uuid not null
    references public.faturas (id) on delete restrict,
  valor_centavos integer not null,
  descricao text not null,
  colaborador_nome text not null,
  data_realizacao date not null,
  vinculado_em timestamptz not null default now(),
  encerrado_em timestamptz null,
  motivo_encerramento text null
);

create index if not exists idx_treinamento_fatura_vinculos_treinamento
  on public.treinamento_fatura_vinculos (treinamento_id, vinculado_em desc);

create index if not exists idx_treinamento_fatura_vinculos_fatura
  on public.treinamento_fatura_vinculos (fatura_id);

alter table public.treinamento_fatura_vinculos enable row level security;

drop policy if exists staff_select_treinamento_fatura_vinculos
  on public.treinamento_fatura_vinculos;
create policy staff_select_treinamento_fatura_vinculos
  on public.treinamento_fatura_vinculos for select to authenticated
  using (public.is_staff_user());

grant select on table public.treinamento_fatura_vinculos to authenticated, service_role;
grant insert, update on table public.treinamento_fatura_vinculos to service_role;

-- Catálogo compartilhado e empresas fora da Gestão de Plataformas.
-- Certificado emitido continua imutável. Cobrança faturada também.
create or replace function public.gestao_plataforma_treinamentos_validar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_emissao_civil date;
  v_vencimento_esperado date;
  v_primeira_emissao boolean;
  v_papel text;
  v_liberar boolean;
  v_vincular boolean;
begin
  if not exists (select 1 from public.clientes c where c.id = NEW.cliente_id) then
    raise exception 'A empresa do treinamento não está cadastrada.';
  end if;

  if NEW.curso_id is not null and not exists (
    select 1 from public.gestao_plataforma_cursos c where c.id = NEW.curso_id
  ) then
    raise exception 'O treinamento precisa existir no catálogo de NRs.';
  end if;

  if NEW.arquivo_gerado_path is not null
    and position(NEW.cliente_id::text || '/treinamentos/' in NEW.arquivo_gerado_path) <> 1 then
    raise exception 'O PDF gerado precisa ficar no armazenamento da empresa.';
  end if;

  if NEW.arquivo_assinado_path is not null
    and position(NEW.cliente_id::text || '/treinamentos/' in NEW.arquivo_assinado_path) <> 1 then
    raise exception 'O PDF assinado precisa ficar no armazenamento da empresa.';
  end if;

  if NEW.arquivo_externo_path is not null
    and position(NEW.cliente_id::text || '/treinamentos/' in NEW.arquivo_externo_path) <> 1
    and position(NEW.cliente_id::text || '/certificados/' in NEW.arquivo_externo_path) <> 1 then
    raise exception 'O anexo externo precisa ficar no armazenamento da empresa.';
  end if;

  v_papel := coalesce(current_setting('request.jwt.claim.role', true), '');
  v_liberar := coalesce(current_setting('app.liberar_treinamento_fatura', true), '') = '1';
  v_vincular := coalesce(current_setting('app.vincular_treinamento_fatura', true), '') = '1';

  if TG_OP = 'UPDATE' and OLD.fatura_ativa_id is not null and not v_liberar then
    if NEW.fatura_ativa_id is distinct from OLD.fatura_ativa_id
      or NEW.valor_cobrado_centavos is distinct from OLD.valor_cobrado_centavos
      or NEW.valor_catalogo_centavos is distinct from OLD.valor_catalogo_centavos
      or NEW.situacao_financeira is distinct from OLD.situacao_financeira
      or NEW.cliente_id is distinct from OLD.cliente_id
      or NEW.colaborador_id is distinct from OLD.colaborador_id
      or NEW.data_inicio is distinct from OLD.data_inicio
      or (NEW.vigente = false and OLD.vigente = true)
    then
      raise exception
        'Este treinamento está vinculado a uma fatura. Cancele ou reabra a emissão da fatura antes de alterar o valor ou remover o treinamento.';
    end if;
  end if;

  if TG_OP = 'UPDATE' and OLD.fatura_ativa_id is not null and v_liberar then
    if NEW.valor_cobrado_centavos is distinct from OLD.valor_cobrado_centavos
      or NEW.cliente_id is distinct from OLD.cliente_id
      or NEW.colaborador_id is distinct from OLD.colaborador_id
      or NEW.data_inicio is distinct from OLD.data_inicio
      or (NEW.vigente = false and OLD.vigente = true)
    then
      raise exception
        'Este treinamento está vinculado a uma fatura. Cancele ou reabra a emissão da fatura antes de alterar o valor ou remover o treinamento.';
    end if;
  end if;

  if TG_OP = 'UPDATE'
    and OLD.fatura_ativa_id is null
    and NEW.fatura_ativa_id is not null
    and not v_vincular
  then
    raise exception 'O vínculo com a fatura só pode ser feito na emissão.';
  end if;

  if v_papel = 'authenticated'
    and not public.is_admin_user()
    and not v_vincular
    and not v_liberar
    and NEW.situacao_financeira = 'pendente'
    and NEW.valor_cobrado_centavos is distinct from NEW.valor_catalogo_centavos
  then
    raise exception 'Ajuste de valor do treinamento exige administrador.';
  end if;

  if TG_OP = 'UPDATE'
    and NEW.vigente = false
    and OLD.vigente = true
    and NEW.fatura_ativa_id is null
    and OLD.situacao_financeira in ('pendente', 'a_revisar')
  then
    NEW.situacao_financeira := 'cancelado';
  end if;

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

-- Staff interno vê e grava treinamentos de qualquer empresa cadastrada.
-- Conta externa permanece só no cliente da Gestão de Plataformas.
drop policy if exists staff_select_gestao_plataforma_treinamentos
  on public.gestao_plataforma_treinamentos;
drop policy if exists staff_insert_gestao_plataforma_treinamentos
  on public.gestao_plataforma_treinamentos;
drop policy if exists staff_update_gestao_plataforma_treinamentos
  on public.gestao_plataforma_treinamentos;

create policy staff_select_gestao_plataforma_treinamentos
  on public.gestao_plataforma_treinamentos for select to authenticated
  using (public.is_staff_user());

create policy staff_insert_gestao_plataforma_treinamentos
  on public.gestao_plataforma_treinamentos for insert to authenticated
  with check (public.is_staff_user());

create policy staff_update_gestao_plataforma_treinamentos
  on public.gestao_plataforma_treinamentos for update to authenticated
  using (public.is_staff_user())
  with check (public.is_staff_user());

drop policy if exists staff_select_treinamentos_empresas on storage.objects;
create policy staff_select_treinamentos_empresas
  on storage.objects for select to authenticated
  using (
    bucket_id = 'gestao-plataformas-anexos'
    and public.is_staff_user()
    and (storage.foldername(name))[2] = 'treinamentos'
    and exists (
      select 1 from public.clientes c
      where c.id::text = (storage.foldername(name))[1]
    )
  );

drop policy if exists staff_insert_treinamentos_empresas on storage.objects;
create policy staff_insert_treinamentos_empresas
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'gestao-plataformas-anexos'
    and public.is_staff_user()
    and (storage.foldername(name))[2] = 'treinamentos'
    and exists (
      select 1 from public.clientes c
      where c.id::text = (storage.foldername(name))[1]
    )
  );

drop policy if exists staff_update_treinamentos_empresas on storage.objects;
create policy staff_update_treinamentos_empresas
  on storage.objects for update to authenticated
  using (
    bucket_id = 'gestao-plataformas-anexos'
    and public.is_staff_user()
    and (storage.foldername(name))[2] = 'treinamentos'
    and exists (
      select 1 from public.clientes c
      where c.id::text = (storage.foldername(name))[1]
    )
  );

create or replace function public.salvar_fatura_cliente_atomica(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_status text;
  v_item jsonb;
  v_ids uuid[] := '{}';
  v_total numeric(12, 2) := 0;
  v_qtd integer := 0;
  v_claimed integer := 0;
  v_referencia uuid;
  v_inicio date;
  v_fim date;
  v_numero text;
  v_existente_status text;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') = 'service_role' then
    null;
  elsif not public.is_staff_user() then
    raise exception 'Acesso restrito à equipe Navarro.';
  end if;

  v_status := p->>'status';
  if v_status not in ('rascunho', 'emitida') then
    raise exception 'Situação de fatura inválida para esta emissão.';
  end if;

  v_referencia := nullif(p->>'referencia_id', '')::uuid;
  if v_referencia is null or not exists (
    select 1 from public.clientes c where c.id = v_referencia
  ) then
    raise exception 'Empresa de cobrança inválida.';
  end if;

  v_inicio := nullif(p->>'periodo_inicio', '')::date;
  v_fim := nullif(p->>'periodo_fim', '')::date;
  if v_inicio is null or v_fim is null or v_fim < v_inicio then
    raise exception 'Competência da fatura inválida.';
  end if;

  if jsonb_typeof(p->'itens') is distinct from 'array' or jsonb_array_length(p->'itens') = 0 then
    raise exception 'Não há valores a faturar para este cliente nesta competência.';
  end if;

  for v_item in select value from jsonb_array_elements(p->'itens')
  loop
    v_qtd := v_qtd + 1;
    v_total := v_total + round((v_item->>'valor_total')::numeric, 2);
    if coalesce(v_item->>'tipo_item', 'exame') = 'treinamento' then
      if nullif(v_item->>'treinamento_id', '') is null then
        raise exception 'Item de treinamento sem registro.';
      end if;
      v_ids := array_append(v_ids, (v_item->>'treinamento_id')::uuid);
    elsif nullif(v_item->>'agendamento_id', '') is null then
      raise exception 'Item de exame sem agendamento.';
    end if;
  end loop;

  if v_total < 1 then
    raise exception 'Não há valores a faturar para este cliente nesta competência.';
  end if;

  if cardinality(v_ids) > 0 and (
    select count(distinct x) from unnest(v_ids) x
  ) <> cardinality(v_ids) then
    raise exception 'Treinamento repetido na mesma fatura.';
  end if;

  if nullif(p->>'fatura_id', '') is not null then
    v_id := (p->>'fatura_id')::uuid;
    select status into v_existente_status
    from public.faturas
    where id = v_id
    for update;
    if v_existente_status is null then
      raise exception 'Fatura não encontrada.';
    end if;
    if v_existente_status <> 'rascunho' then
      raise exception 'Fatura emitida ou encerrada não pode ser alterada.';
    end if;

    perform set_config('app.liberar_treinamento_fatura', '1', true);
    update public.treinamento_fatura_vinculos
      set encerrado_em = now(), motivo_encerramento = 'rascunho_recalculado'
      where fatura_id = v_id and encerrado_em is null;
    update public.gestao_plataforma_treinamentos
      set fatura_ativa_id = null, atualizado_em = now()
      where fatura_ativa_id = v_id;
    perform set_config('app.liberar_treinamento_fatura', '0', true);

    delete from public.fatura_itens where fatura_id = v_id;

    update public.faturas
      set
        referencia_nome = p->>'referencia_nome',
        referencia_id = v_referencia,
        periodo_inicio = v_inicio,
        periodo_fim = v_fim,
        mes_referencia = nullif(p->>'mes_referencia', ''),
        data_vencimento = (p->>'data_vencimento')::date,
        valor_total = v_total,
        total_exames = v_qtd,
        status = v_status,
        gerado_por = nullif(p->>'gerado_por', ''),
        data_emissao = case
          when v_status = 'emitida' then coalesce(data_emissao, now())
          else data_emissao
        end
      where id = v_id;
  else
    v_numero := nullif(p->>'numero', '');
    if v_numero is null then
      raise exception 'Número da fatura ausente.';
    end if;
    insert into public.faturas (
      numero, tipo, referencia_nome, referencia_id, periodo_inicio, periodo_fim,
      mes_referencia, data_vencimento, valor_total, total_exames, status, gerado_por,
      data_emissao, fatura_origem_id
    ) values (
      v_numero,
      'cliente',
      p->>'referencia_nome',
      v_referencia,
      v_inicio,
      v_fim,
      nullif(p->>'mes_referencia', ''),
      (p->>'data_vencimento')::date,
      v_total,
      v_qtd,
      v_status,
      nullif(p->>'gerado_por', ''),
      case when v_status = 'emitida' then now() else null end,
      nullif(p->>'fatura_origem_id', '')::uuid
    )
    returning id into v_id;
  end if;

  insert into public.fatura_itens (
    fatura_id, agendamento_id, treinamento_id, tipo_item, data_agendamento,
    colaborador, cliente_nome, clinica_nome, tipo_aso, exame_nome,
    valor_unitario, quantidade, valor_total
  )
  select
    v_id,
    nullif(item->>'agendamento_id', '')::uuid,
    nullif(item->>'treinamento_id', '')::uuid,
    coalesce(nullif(item->>'tipo_item', ''), 'exame'),
    (item->>'data_agendamento')::date,
    item->>'colaborador',
    coalesce(item->>'cliente_nome', ''),
    coalesce(item->>'clinica_nome', ''),
    coalesce(item->>'tipo_aso', ''),
    item->>'exame_nome',
    round((item->>'valor_unitario')::numeric, 2),
    coalesce((item->>'quantidade')::integer, 1),
    round((item->>'valor_total')::numeric, 2)
  from jsonb_array_elements(p->'itens') item;

  if v_status = 'emitida' and cardinality(v_ids) > 0 then
    perform set_config('app.vincular_treinamento_fatura', '1', true);
    update public.gestao_plataforma_treinamentos t
      set fatura_ativa_id = v_id, atualizado_em = now()
      where t.id = any (v_ids)
        and t.vigente = true
        and t.situacao_financeira = 'pendente'
        and t.fatura_ativa_id is null
        and t.cliente_id = v_referencia
        and t.data_inicio >= v_inicio
        and t.data_inicio <= v_fim
        and t.valor_cobrado_centavos is not null
        and round(t.valor_cobrado_centavos / 100.0, 2) = (
          select round((i->>'valor_total')::numeric, 2)
          from jsonb_array_elements(p->'itens') i
          where (i->>'treinamento_id')::uuid = t.id
          limit 1
        );
    get diagnostics v_claimed = row_count;
    perform set_config('app.vincular_treinamento_fatura', '0', true);
    if v_claimed <> cardinality(v_ids) then
      raise exception
        'Um ou mais treinamentos não estão pendentes para esta empresa e competência, ou já foram faturados.';
    end if;

    insert into public.treinamento_fatura_vinculos (
      treinamento_id, fatura_id, valor_centavos, descricao, colaborador_nome, data_realizacao
    )
    select
      t.id,
      v_id,
      t.valor_cobrado_centavos,
      i.exame_nome,
      i.colaborador,
      t.data_inicio
    from public.gestao_plataforma_treinamentos t
    join public.fatura_itens i
      on i.fatura_id = v_id and i.treinamento_id = t.id
    where t.id = any (v_ids);
  end if;

  return v_id;
end;
$$;

create or replace function public.liberar_treinamentos_fatura(p_fatura_id uuid, p_motivo text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_qtd integer := 0;
  v_status text;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
    and not public.is_staff_user()
  then
    raise exception 'Acesso restrito à equipe Navarro.';
  end if;

  select status into v_status
  from public.faturas
  where id = p_fatura_id and tipo = 'cliente'
  for update;

  if p_motivo = 'fatura_reaberta' then
    if v_status is null or v_status not in ('emitida', 'vencida') then
      raise exception 'Somente faturas emitidas (ou vencidas) podem ter a emissão cancelada.';
    end if;
    update public.faturas
      set status = 'rascunho',
          data_emissao = null,
          pago = false,
          data_pagamento = null,
          observacao_pagamento = null,
          comprovante_pagamento_path = null,
          comprovante_pagamento_nome = null
      where id = p_fatura_id;
    delete from public.fatura_itens where fatura_id = p_fatura_id;
  end if;

  perform set_config('app.liberar_treinamento_fatura', '1', true);
  update public.treinamento_fatura_vinculos
    set encerrado_em = now(),
        motivo_encerramento = coalesce(nullif(btrim(p_motivo), ''), 'fatura_reaberta')
    where fatura_id = p_fatura_id and encerrado_em is null;

  update public.gestao_plataforma_treinamentos
    set fatura_ativa_id = null, atualizado_em = now()
    where fatura_ativa_id = p_fatura_id
      and vigente = true
      and situacao_financeira = 'pendente';
  get diagnostics v_qtd = row_count;
  perform set_config('app.liberar_treinamento_fatura', '0', true);
  return v_qtd;
end;
$$;

revoke all on function public.salvar_fatura_cliente_atomica(jsonb) from public;
revoke all on function public.liberar_treinamentos_fatura(uuid, text) from public;
grant execute on function public.salvar_fatura_cliente_atomica(jsonb) to authenticated, service_role;
grant execute on function public.liberar_treinamentos_fatura(uuid, text) to authenticated, service_role;

comment on column public.gestao_plataforma_treinamentos.situacao_financeira is
  'Decisão de cobrança. Pagamento vem da fatura vinculada. Registros anteriores à cobrança nascem a_revisar.';

comment on column public.gestao_plataforma_treinamentos.valor_cobrado_centavos is
  'Valor combinado em centavos, congelado no registro. Alteração posterior do catálogo não o modifica.';

comment on column public.gestao_plataforma_treinamentos.fatura_ativa_id is
  'Única fatura ativa deste treinamento. Histórico adicional fica em treinamento_fatura_vinculos.';

comment on table public.treinamento_fatura_vinculos is
  'Histórico dos vínculos treinamento-fatura. Não é apagado quando a emissão é reaberta.';
