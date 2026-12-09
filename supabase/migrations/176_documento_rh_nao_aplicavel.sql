-- 176: permite marcar categoria de RH como "Não se aplica" (ex.: CNH).
-- Aplicação manual no SQL Editor do Supabase, após a 175.
-- Não apaga arquivos. Linhas existentes permanecem iguais.

alter table public.gestao_plataforma_documentos_rh
  drop constraint if exists gestao_plataforma_documentos_rh_situacao_check;

alter table public.gestao_plataforma_documentos_rh
  add constraint gestao_plataforma_documentos_rh_situacao_check
  check (
    situacao in (
      'aguardando_envio',
      'recebido',
      'conferido',
      'reenvio_solicitado',
      'nao_aplicavel'
    )
  );

alter table public.gestao_plataforma_documento_rh_eventos
  drop constraint if exists gestao_plataforma_documento_rh_eventos_situacao_check;

alter table public.gestao_plataforma_documento_rh_eventos
  add constraint gestao_plataforma_documento_rh_eventos_situacao_check
  check (
    situacao in (
      'aguardando_envio',
      'recebido',
      'conferido',
      'reenvio_solicitado',
      'nao_aplicavel'
    )
  );

comment on constraint gestao_plataforma_documentos_rh_situacao_check on public.gestao_plataforma_documentos_rh is
  'nao_aplicavel marca a categoria como dispensada (sem arquivo), ex.: CNH.';
