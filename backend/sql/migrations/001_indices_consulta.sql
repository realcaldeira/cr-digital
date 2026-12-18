-- Índices para as rotas de leitura do CR Digital.
-- O schema original só tem as chaves primárias e o UNIQUE de planta.codigo; toda busca
-- por reuniao_id, piap_id, planta_id ou entidade varria a tabela inteira.
-- Cada comando roda fora de transação para permitir CREATE INDEX CONCURRENTLY
-- (não bloqueia escrita em produção). IF NOT EXISTS torna a migração reaplicável.

-- /api/reunioes?plantaId= : recorta a página por planta já na ordem de id
CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_reuniao_planta_id ON reuniao (planta_id, id);

-- Contagens e blocos do resumo por reunião
-- (reuniao_usuario e reuniao_pilar já são atendidas pelas chaves primárias)
CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_piap_reuniao ON piap (reuniao_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_plano_acao_reuniao ON plano_acao (reuniao_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_indicador_valor_reuniao ON indicador_valor (reuniao_id);

-- Cadeia de escalonamentos por PIAP, já na ordem de exibição
CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_escalonamento_piap ON escalonamento (piap_id, id);

-- Dashboard: snapshots mais recentes, medições e metas da planta no dia
CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_dashboard_snapshot_planta_periodo ON dashboard_snapshot (planta_id, periodo DESC, id DESC);
CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_indicador_valor_planta_periodo ON indicador_valor (planta_id, periodo);
CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_meta_indicador_planta_periodo ON meta_indicador (planta_id, periodo, indicador_id);

-- Comentários polimórficos: os N mais recentes de cada entidade, com os sem data por último
CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_comentario_entidade_recentes ON comentario (entidade_tipo, entidade_id, criado_em DESC NULLS LAST, id DESC);

-- Estatísticas atualizadas para o planejador escolher os índices novos
ANALYZE;
