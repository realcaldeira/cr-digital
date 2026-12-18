import type { Dashboard, EscalonamentoTrilha, Pagina, Piap, ReuniaoLista, Resumo } from '../src/tipos';

const kpi = (o: Partial<Dashboard['kpis_por_dia'][number]['kpis'][number]>) => ({
  medicao_id: 1, indicador_id: 1, nome: 'Delay', unidade: '%', periodo: '2026-03-10', real: 5, acumulado: 5,
  override_valor: null, valor_efetivo: 5, meta: 8, tipo_periodo: 'DIA', origem: 'SISTEMA', semaforo: 'AMARELO' as const, ...o,
});

export const dashboard: Dashboard = {
  tempo_ms: 3, consultas_sql: 4,
  planta: { id: 1, nome: 'Unidade Industrial Alfa', codigo: 'PL-01' },
  dias: 2,
  snapshots: [
    { id: 30, planta_id: 1, periodo: '2026-03-10', delay: 6, speed_loss: 4, waste: 2, oee: 80, tendencia: 'QUEDA', recalculado: false },
    { id: 20, planta_id: 1, periodo: '2026-03-09', delay: 9, speed_loss: 5, waste: null, oee: 86, tendencia: 'MELHORA', recalculado: true },
  ],
  kpis_por_dia: [
    { periodo: '2026-03-10', kpis: [kpi({ medicao_id: 10 }), kpi({ medicao_id: 11, nome: 'Waste', indicador_id: 3, valor_efetivo: 9, semaforo: 'VERMELHO', meta: 5 })] },
    { periodo: '2026-03-09', kpis: [kpi({ medicao_id: 5, nome: 'OEE', indicador_id: 4, periodo: '2026-03-09', valor_efetivo: 88, semaforo: 'VERDE', meta: 85, override_valor: 88, real: 70 })] },
  ],
};

export const reuniao: ReuniaoLista = {
  id: 7, planta_id: 2, planta_nome: 'Unidade Industrial Beta (PL-02)', nivel: 'N2', data_reuniao: '2026-02-13',
  dia_semana: 'sexta-feira', inicio: '2026-02-13 15:00:00', fim: '2026-02-13 15:45:00', status: 'CONCLUIDA',
  campo_timer_segundos: 953, resumo_texto: 'x', total_participantes: 4, total_presentes: 3, total_piaps: 2, total_planos_abertos: 0,
};

export const pagina = <T>(itens: T[], proximo_cursor: number | null = null): Pagina<T> => ({
  tempo_ms: 1, consultas_sql: 1, total: itens.length, proximo_cursor, itens,
});

export const piap: Piap = {
  id: 3, planta_id: 5, reuniao_id: 7, criado_por: { id: 1, nome: 'Ana', cargo: 'Operadora' },
  problema: '<script>alert(1)</script>', impacto: 'Alto', acao_imediata: 'Parar a linha', top3: true, go_and_see: false,
  suporte_solicitado: true, status: 'EM_TRATATIVA', criado_em: '2026-10-22 08:15:00',
  escalonamentos: [{ id: 1, nivel_origem: 'N2', nivel_destino: 'N3', campo_escalonado_id: null, motivo: 'm', criado_em: null }],
  comentarios: [{ id: 9, autor: null, texto: 'ok', criado_em: '2026-10-23 10:00:00' }],
};

export const escalonamento: EscalonamentoTrilha = {
  id: 5, piap_id: 4, nivel_origem: 'N4', nivel_destino: 'N5', campo_escalonado_id: 4, motivo: 'Subida',
  criado_em: '2026-04-29 11:00:00', escalonamento_anterior: { id: 4, nivel_origem: 'N3', nivel_destino: 'N4' },
  piap_resumo: { problema: 'Desvio #4', status: 'EM_TRATATIVA', planta_id: 8 },
};

export const resumo: Resumo = {
  tempo_ms: 7, consultas_sql: 9,
  reuniao: { id: 2, planta_id: 5, planta: { nome: 'Unidade Industrial Épsilon', codigo: 'PL-05' }, nivel: 'N2', data_reuniao: '2026-10-22',
    dia_semana: 'quinta-feira', inicio: '2026-10-22 15:00:00', fim: '2026-10-22 15:45:00', status: 'CONCLUIDA', campo_timer_segundos: 1072, resumo_texto: 'Síntese' },
  tempo_total_pilares_segundos: 1522,
  presenca: { total: 4, presentes: 3, ausentes: 1 },
  participantes: [
    { pessoa_id: 1, nome: 'Ana', cargo: 'Operadora', presente: true, papel: 'Facilitador' },
    { pessoa_id: 2, nome: 'Bia', cargo: null, presente: false, papel: null },
  ],
  pilares: [
    { pilar_id: 1, descricao: 'Segurança', ordem: 1, timer_segundos: 338, observacao: null },
    { pilar_id: 2, descricao: 'Qualidade', ordem: 2, timer_segundos: 169, observacao: 'ok' },
  ],
  indicadores: [{ id: 1, indicador_id: 2, nome: 'Speed Loss', unidade: '%', periodo: '2026-10-22', real: 7.05, acumulado: 7, override_valor: 4.49, valor_efetivo: 4.49, meta: 10, tipo_periodo: 'DIA', origem: 'MANUAL', semaforo: 'VERDE' }],
  planos_acao: [
    { id: 1, dono: { id: 3, nome: 'Caio', cargo: 'Líder' }, descricao: 'Plano A', prazo: '2026-05-29', status: 'NAO_INICIADO', semaforo: 'VERDE', concluido: false, em_aberto: true, comentarios: [] },
    { id: 2, dono: null, descricao: 'Plano B', prazo: null, status: 'CONCLUIDO', semaforo: null, concluido: true, em_aberto: false, comentarios: [] },
  ],
  piaps: [],
  comentarios: [],
};
