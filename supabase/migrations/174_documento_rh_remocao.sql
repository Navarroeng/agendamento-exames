-- 174: registra quem removeu o arquivo vigente de RH e quando.
-- Aplicação manual no SQL editor do Supabase.
-- Não apaga o arquivo nem reativa versão anterior. A linha sai de vigente e fica no histórico.

alter table public.gestao_plataforma_documentos_rh
  add column if not exists removido_em timestamptz null,
  add column if not exists removido_por text null;

comment on column public.gestao_plataforma_documentos_rh.removido_em is
  'Momento em que o arquivo deixou de ser o vigente da categoria. O histórico permanece.';
comment on column public.gestao_plataforma_documentos_rh.removido_por is
  'Pessoa que removeu o arquivo vigente.';
