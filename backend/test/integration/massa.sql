-- Massa controlada para os testes de integração. Cada linha existe para exercitar
-- uma regra ou uma armadilha conhecida do legado; os comentários dizem qual.

INSERT INTO planta (id, nome, codigo, ativa) VALUES
  (1, 'Planta Teste Alfa', 'PT-A', TRUE),
  (2, 'Planta Teste Beta', 'PT-B', TRUE),
  (3, 'Planta Sem Dados', 'PT-C', TRUE);

INSERT INTO pessoa (id, nome, email, cargo, planta_id) VALUES
  (1, 'Ana Facilitadora', 'ana@teste.local', 'Supervisor de Turno', 1),
  (2, 'Bruno Secretário', 'bruno@teste.local', 'Técnico de Processo', 1),
  (3, 'Carla Operadora', 'carla@teste.local', 'Operador de Linha', 1),
  (4, 'Davi Coordenador', 'davi@teste.local', 'Coordenador de Área', 1),
  (5, 'Eva Especialista', 'eva@teste.local', 'Gerente de Manufatura', 2); -- de outra planta

-- ids fora da ordem da pauta: a resposta deve seguir pilar.ordem, não o id
INSERT INTO pilar (id, descricao, ordem) VALUES
  (1, 'Custo', 3),
  (2, 'Segurança', 1),
  (3, 'Qualidade', 2);

INSERT INTO indicador (id, nome, unidade, meta, limite_verde, limite_amarelo) VALUES
  (1, 'Delay', '%', 8, 4, 8),
  (2, 'Speed Loss', '%', 10, 5, 10),
  (3, 'Waste', '%', 5, 2.5, 5),
  (4, 'OEE', '%', 85, 85, 75);

INSERT INTO reuniao (id, planta_id, nivel, data_reuniao, dia_semana, inicio, fim, status, campo_timer_segundos, resumo_texto) VALUES
  (1, 1, 'N1', '2026-03-10', 'terça-feira', '2026-03-10 07:00:00', '2026-03-10 07:45:00', 'CONCLUIDA', 1500, 'Reunião N1 de teste'),
  (2, 1, 'N3', '2026-03-09', 'segunda-feira', '2026-03-09 15:00:00', '2026-03-09 15:45:00', 'CONCLUIDA', 900, 'Reunião N3 de teste'),
  (3, 2, 'N1', '2026-03-10', 'terça-feira', '2026-03-10 23:00:00', '2026-03-10 23:40:00', 'AGENDADA', 0, NULL),
  (4, 1, 'N2', '2026-03-11', 'quarta-feira', '2026-03-11 07:00:00', '2026-03-11 07:30:00', 'CANCELADA', 0, NULL);

-- presença da reunião 1: 3 de 4 presentes, com uma pessoa de outra planta
INSERT INTO reuniao_usuario (reuniao_id, pessoa_id, presente, papel) VALUES
  (1, 1, TRUE, 'Facilitador'),
  (1, 2, TRUE, 'Secretário'),
  (1, 3, FALSE, 'Participante'),
  (1, 5, TRUE, 'Especialista'),
  (2, 4, TRUE, 'Facilitador');

INSERT INTO reuniao_pilar (reuniao_id, pilar_id, timer_segundos, observacao) VALUES
  (1, 1, 300, 'Custo revisado'),
  (1, 2, 120, 'Segurança revisada'),
  (1, 3, 200, 'Qualidade revisada');

-- medições da reunião 1 (planta 1, 2026-03-10)
INSERT INTO indicador_valor (id, planta_id, reuniao_id, indicador_id, periodo, real, acumulado, override_valor, origem, payload) VALUES
  (1, 1, 1, 1, '2026-03-10', 6.0, 6.2, NULL, 'TELEMETRIA', '{}'),           -- Delay 6: cumpre a meta 8, mas é AMARELO pelas faixas
  (2, 1, 1, 4, '2026-03-10', 80.0, 79.5, NULL, 'TELEMETRIA', '{}'),         -- OEE 80: AMARELO (o resumo legado dizia VERDE)
  (3, 1, 1, 3, '2026-03-10', 7.0, 7.1, '2,0', 'OVERRIDE_MANUAL', '{}'),     -- Waste vermelho com override "2,0" → VERDE
  (4, 1, 1, 2, '2026-03-10', 3.0, 3.0, 'abc', 'OVERRIDE_MANUAL', '{}'),     -- override inválido é ignorado
  (5, 1, 2, 4, '2026-03-09', 70.0, 70.0, NULL, 'SISTEMA', '{}'),            -- OEE 70: VERMELHO, dia anterior
  (6, 1, NULL, 1, '2026-03-01', 1.0, 1.0, NULL, 'SISTEMA', '{}'),           -- dia fora da janela de 2 dias
  (7, 1, NULL, 3, '2026-03-05', 2.0, 2.0, NULL, 'SISTEMA', '{}');           -- dia com medição e sem snapshot

-- várias metas para o mesmo indicador e dia: vale DIA > MES > TRIMESTRE > ANO, depois o cadastro
INSERT INTO meta_indicador (id, planta_id, indicador_id, periodo, valor, tipo_periodo) VALUES
  (1, 1, 1, '2026-03-10', '7.5', 'MES'),
  (2, 1, 1, '2026-03-10', '8', 'DIA'),
  (3, 1, 4, '2026-03-10', '90', 'ANO'),
  (4, 1, 3, '2026-03-10', 'n/a', 'DIA'), -- meta inválida: cai para o cadastro (5)
  (5, 2, 1, '2026-03-10', '1', 'DIA'),   -- outra planta: não pode vazar
  (6, 1, 4, '2026-03-09', '80', 'DIA'),
  (7, 1, 4, '2026-03-09', '82', 'DIA');  -- empate de tipo: vence o registro mais recente (id 7)

-- planos da reunião 1: abertos são 10 e 13
INSERT INTO plano_acao (id, reuniao_id, planta_id, dono_id, descricao, prazo, status, semaforo, concluido) VALUES
  (10, 1, 1, 1, 'Plano em andamento', '2026-04-01', 'EM_ANDAMENTO', 'VERMELHO', FALSE),
  (11, 1, 1, 2, 'Plano concluído', '2026-03-20', 'CONCLUIDO', 'VERDE', TRUE),
  (12, 1, 1, 3, 'Plano cancelado', '2026-03-25', 'CANCELADO', 'AMARELO', FALSE),
  (13, 1, 1, NULL, 'Plano sem dono e sem status', NULL, NULL, NULL, NULL),
  (14, 1, 1, 4, 'Plano com status em minúsculas', '2026-03-30', 'concluido', 'VERDE', FALSE),
  (15, 1, 1, 4, 'Plano com tab no status', '2026-03-30', E'CANCELADO\t', 'VERDE', FALSE);

INSERT INTO piap (id, planta_id, reuniao_id, criado_por, problema, impacto, acao_imediata, top3, go_and_see, suporte_solicitado, status, criado_em) VALUES
  (1, 1, 1, 1, 'Parada da linha 2', 'Perda de 3%', 'Troca de rolamento', TRUE, TRUE, FALSE, 'ABERTO', '2026-03-10 08:15:00'),
  (2, 1, 1, 2, 'Refugo acima do normal', 'Perda de 1%', 'Ajuste de setup', FALSE, FALSE, TRUE, 'CONCLUIDO', '2026-03-10 08:20:00'),
  (3, 1, 2, NULL, 'Sem autor', 'Impacto baixo', 'Nenhuma', TRUE, FALSE, FALSE, 'em_analise', '2026-03-09 08:15:00');

-- cadeia N1 → N2 → N3 → N4 do PIAP 1, encadeada por campo_escalonado_id
INSERT INTO escalonamento (id, piap_id, nivel_origem, nivel_destino, campo_escalonado_id, motivo, criado_em) VALUES
  (1, 1, 'N1', 'N2', NULL, 'Sem recurso no turno', '2026-03-10 09:00:00'),
  (2, 1, 'N2', 'N3', 1, 'Exige parada de linha', '2026-03-10 11:00:00'),
  (3, 3, 'N3', 'N4', NULL, 'Investimento', '2026-03-09 09:00:00'),
  (4, 1, 'N3', 'N4', 2, 'Aprovação de investimento', '2026-03-10 13:00:00');

-- 7 comentários no PIAP 1 (só os 5 mais recentes aparecem), 2 na reunião 1 e 1 no plano 10
INSERT INTO comentario (id, entidade_tipo, entidade_id, pessoa_id, texto, criado_em) VALUES
  (1, 'PIAP', 1, 1, 'c1', '2026-03-10 09:00:00'),
  (2, 'PIAP', 1, 2, 'c2', '2026-03-11 09:00:00'),
  (3, 'PIAP', 1, 3, 'c3', '2026-03-12 09:00:00'),
  (4, 'PIAP', 1, NULL, 'c4 sem autor', '2026-03-13 09:00:00'),
  (5, 'PIAP', 1, 4, 'c5', '2026-03-14 09:00:00'),
  (6, 'PIAP', 1, 5, 'c6', '2026-03-15 09:00:00'),
  (7, 'PIAP', 1, 1, 'c7 empate de horário', '2026-03-15 09:00:00'),
  (8, 'REUNIAO', 1, 2, 'Ata enviada', '2026-03-10 10:00:00'),
  (9, 'REUNIAO', 1, 1, 'Pauta aprovada', '2026-03-10 07:50:00'),
  (10, 'PLANO', 10, 3, 'Peça encomendada', '2026-03-12 12:30:00'),
  (11, 'REUNIAO', 2, 1, 'Outra reunião', '2026-03-09 16:00:00');

-- dois snapshots no dia 10, um no dia 9, um antigo
INSERT INTO dashboard_snapshot (id, planta_id, periodo, delay, speed_loss, waste, oee, kpi_json, recalculado) VALUES
  (1, 1, '2026-03-10', 6.0, 3.0, 2.0, 80.0, '{"tendencia": "MELHORA"}', FALSE),
  (2, 1, '2026-03-10', 6.5, 3.5, 2.5, 79.0, '{"trend": "QUEDA"}', TRUE),
  (3, 1, '2026-03-09', 7.0, 4.0, 3.0, 70.0, '{"delay": 7.0}', NULL),
  (4, 1, '2026-03-01', 1.0, 1.0, 1.0, 90.0, '{"tendencia": "ESTAVEL"}', FALSE),
  (5, 2, '2026-03-10', 9.9, 9.9, 9.9, 50.0, '{"tendencia": "QUEDA"}', FALSE);
