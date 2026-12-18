-- O índice de comentários passou a ordenar com NULLS LAST e ganhou outro nome
-- (ix_comentario_entidade_recentes, criado na 001). Remove o antigo das bases que já
-- tinham sido migradas; numa base nova este comando não faz nada.
DROP INDEX CONCURRENTLY IF EXISTS ix_comentario_entidade;
