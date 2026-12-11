-- 181: Suporte multi-NR (NR12, NR18, NR20, NR35 + NR06 preservada) e validade dinâmica.
-- Aplicar após 180. Não altera certificados já emitidos (snapshots e datas permanecem intactos)
-- e não altera preços, vínculos ou conteúdos preenchidos manualmente no catálogo.
--
-- Principais mudanças:
-- 1) Remove a regra global do trigger que forçava vencimento_em = emissão + 12 meses em todas as NRs.
-- 2) Permite vencimento_em NULL quando a NR/curso não fixa periodicidade (ex.: NR-12, NR-35 Eventual,
--    NR-20 Iniciação/Específico), mantendo bloqueio de vencimento_em sem emitido_em e imutabilidade
--    após a primeira emissão.
-- 3) Acrescenta metadados técnicos opcionais por emissão (periodicidade, origem da validade,
--    modelo NR, máquina/equipamento e atividade NR-12, curso e classe da instalação NR-20).

alter table public.gestao_plataforma_treinamentos
  add column if not exists periodicidade_meses integer null,
  add column if not exists origem_validade text null,
  add column if not exists modelo_nr_id text null,
  add column if not exists maquina_equipamento text null,
  add column if not exists atividade_desenvolvida text null,
  add column if not exists classe_instalacao_nr20 text null,
  add column if not exists curso_nr20 text null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'gestao_plataforma_treinamentos_periodicidade_check'
  ) then
    alter table public.gestao_plataforma_treinamentos
      add constraint gestao_plataforma_treinamentos_periodicidade_check
      check (periodicidade_meses is null or periodicidade_meses > 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'gestao_plataforma_treinamentos_origem_validade_check'
  ) then
    alter table public.gestao_plataforma_treinamentos
      add constraint gestao_plataforma_treinamentos_origem_validade_check
      check (origem_validade is null or origem_validade in ('normativo', 'interno'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'gestao_plataforma_treinamentos_classe_nr20_check'
  ) then
    alter table public.gestao_plataforma_treinamentos
      add constraint gestao_plataforma_treinamentos_classe_nr20_check
      check (classe_instalacao_nr20 is null or classe_instalacao_nr20 in ('I', 'II', 'III'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'gestao_plataforma_treinamentos_curso_nr20_check'
  ) then
    alter table public.gestao_plataforma_treinamentos
      add constraint gestao_plataforma_treinamentos_curso_nr20_check
      check (
        curso_nr20 is null
        or curso_nr20 in (
          'iniciacao',
          'basico',
          'intermediario',
          'avancado_1',
          'avancado_2',
          'especifico'
        )
      );
  end if;
end $$;

-- Substitui a constraint de paridade emissão/vencimento:
-- vencimento_em exige emitido_em, mas emitido_em pode existir com vencimento_em NULL
-- quando a NR/curso não possui prazo periódico fixo.
alter table public.gestao_plataforma_treinamentos
  drop constraint if exists gestao_plataforma_treinamentos_emissao_vencimento_check;

alter table public.gestao_plataforma_treinamentos
  add constraint gestao_plataforma_treinamentos_emissao_vencimento_check
  check (emitido_em is not null or vencimento_em is null);

create or replace function public.gestao_plataforma_treinamentos_validar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cliente uuid;
  v_data_ref date;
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

  -- Após a primeira emissão: datas e número permanecem imutáveis.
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

  -- Primeira emissão: respeita a periodicidade aplicável ao curso/NR.
  -- Quando vencimento_em for NULL, não inventa vencimento anual.
  if NEW.vencimento_em is not null then
    v_data_ref := coalesce(
      NEW.data_conclusao,
      NEW.data_inicio,
      (NEW.emitido_em at time zone 'America/Sao_Paulo')::date
    );
    if NEW.vencimento_em < v_data_ref then
      raise exception
        'vencimento_em (%) não pode ser anterior à data de referência do treinamento (%).',
        NEW.vencimento_em,
        v_data_ref;
    end if;
  end if;

  return NEW;
end;
$$;

comment on column public.gestao_plataforma_treinamentos.vencimento_em is
  'Data civil do vencimento do certificado conforme periodicidade aplicável ao curso/NR (ou NULL quando sem prazo periódico fixo). Imutável após a primeira emissão.';

comment on column public.gestao_plataforma_treinamentos.periodicidade_meses is
  'Periodicidade em meses aplicada à emissão (normativa ou prazo interno), ou NULL quando sem prazo fixo.';

comment on column public.gestao_plataforma_treinamentos.origem_validade is
  'Distingue prazo normativo (normativo) de eventual prazo interno mais restritivo (interno).';

comment on column public.gestao_plataforma_treinamentos.maquina_equipamento is
  'Identificação obrigatória da máquina/equipamento na NR-12.';

comment on column public.gestao_plataforma_treinamentos.atividade_desenvolvida is
  'Identificação obrigatória da atividade desenvolvida na NR-12.';

comment on column public.gestao_plataforma_treinamentos.classe_instalacao_nr20 is
  'Classe da instalação (I, II ou III) conforme Anexo I da NR-20.';

comment on column public.gestao_plataforma_treinamentos.curso_nr20 is
  'Curso oficial da NR-20 (iniciacao, basico, intermediario, avancado_1, avancado_2, especifico).';
