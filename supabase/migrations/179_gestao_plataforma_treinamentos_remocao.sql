-- 179: remoção lógica de treinamentos NR (ficha do colaborador).
-- Soft-delete: vigente = false + auditoria de quem removeu e quando.
-- Não apaga arquivos de storage nem PDFs já baixados pelo usuário.
-- Listagens, portal e helper de storage já exigem vigente = true.
-- Aplicação: SQL Editor do Supabase ou scripts/apply-migration-179.ts.

alter table public.gestao_plataforma_treinamentos
  add column if not exists removido_em timestamptz null,
  add column if not exists removido_por text null;

comment on column public.gestao_plataforma_treinamentos.removido_em is
  'Momento em que o treinamento foi removido da ficha (exclusão lógica). O histórico permanece.';
comment on column public.gestao_plataforma_treinamentos.removido_por is
  'Pessoa (equipe Navarro) que removeu o treinamento da ficha.';

-- Índice auxiliar para consultas de histórico removido (opcional).
create index if not exists idx_gestao_plataforma_treinamentos_removido
  on public.gestao_plataforma_treinamentos (cliente_id, colaborador_id, removido_em)
  where removido_em is not null;
