import { describe, expect, it } from 'vitest';
import { ErroHttp } from '../../src/http/erros.js';
import type { LinhaMedicao } from '../../src/repositories/indicadores.js';
import { detalharKpi, indexarMetas } from '../../src/services/kpis.js';
import {
  listarPiapsComCadeia,
  listarReunioesComResumo,
  listarTrilhaEscalonamentos,
  montarDashboard,
  montarResumoReuniao,
  paginar,
} from '../../src/services/servicos.js';
import { bancoFalso } from './banco-falso.js';

const medicao = (parcial: Partial<LinhaMedicao>): LinhaMedicao => ({
  id: 1,
  planta_id: 1,
  reuniao_id: 10,
  indicador_id: 4,
  periodo: '2026-03-10',
  real: 80,
  acumulado: 79,
  override_valor: null,
  origem: 'TELEMETRIA',
  ind_nome: 'OEE',
  ind_unidade: '%',
  ind_meta: 85,
  ind_limite_verde: 85,
  ind_limite_amarelo: 75,
  ...parcial,
});

describe('paginar', () => {
  const linhas = [{ id: 3 }, { id: 5 }, { id: 9 }];

  it('com limite + 1 linhas há próxima página e o cursor é o último id devolvido', () => {
    expect(paginar(linhas, 2, (l) => l.id)).toEqual({ total: 2, proximo_cursor: 5, itens: [3, 5] });
  });

  it('com limite ou menos linhas não há próxima página', () => {
    expect(paginar(linhas, 3, (l) => l.id)).toEqual({ total: 3, proximo_cursor: null, itens: [3, 5, 9] });
    expect(paginar([], 3, (l: { id: number }) => l.id)).toEqual({ total: 0, proximo_cursor: null, itens: [] });
  });
});

describe('detalharKpi', () => {
  it('aplica override, meta por prioridade e semáforo do cadastro', () => {
    const metas = indexarMetas([
      { id: 1, planta_id: 1, indicador_id: 4, periodo: '2026-03-10', valor: '90', tipo_periodo: 'ANO' },
      { id: 2, planta_id: 1, indicador_id: 4, periodo: '2026-03-10', valor: '86', tipo_periodo: 'DIA' },
      { id: 3, planta_id: 2, indicador_id: 4, periodo: '2026-03-10', valor: '1', tipo_periodo: 'DIA' }, // outra planta
    ]);
    const kpi = detalharKpi(medicao({ override_valor: '88,5' }), metas);
    expect(kpi).toMatchObject({
      real: 80,
      override_valor: 88.5,
      valor_efetivo: 88.5,
      meta: 86,
      tipo_periodo: 'DIA',
      semaforo: 'VERDE',
    });
  });

  it('sem meta do período usa a meta do cadastro', () => {
    expect(detalharKpi(medicao({}), new Map())).toMatchObject({ meta: 85, tipo_periodo: 'CADASTRO', semaforo: 'AMARELO' });
  });

  it('sem cadastro do indicador não inventa semáforo nem nome', () => {
    const kpi = detalharKpi(
      medicao({ ind_nome: null, ind_unidade: null, ind_meta: null, ind_limite_verde: null, ind_limite_amarelo: null }),
      new Map(),
    );
    expect(kpi).toMatchObject({ nome: null, semaforo: null, meta: null, tipo_periodo: null });
  });
});

describe('listarReunioesComResumo', () => {
  it('formata o nome da planta como o legado e trata planta ausente', async () => {
    const banco = bancoFalso([
      [
        /FROM reuniao/,
        [
          { id: 1, planta_id: 2, planta_nome: 'Unidade Beta', planta_codigo: 'PL-02', campo_timer_segundos: 900 },
          { id: 2, planta_id: 99, planta_nome: null, planta_codigo: null, campo_timer_segundos: null },
        ],
      ],
    ]);
    const pagina = await listarReunioesComResumo(banco, { limite: 12, aposId: 0 });
    expect(pagina.itens.map((r) => r.planta_nome)).toEqual(['Unidade Beta (PL-02)', 'Unidade #99']);
    expect(pagina.itens[1]?.campo_timer_segundos).toBe(0);
    expect(banco.chamadas).toHaveLength(1);
  });

  it('monta o filtro só com parâmetros, nunca com texto do usuário', async () => {
    const banco = bancoFalso();
    await listarReunioesComResumo(banco, { plantaId: 3, nivel: 'N2', turno: 'C', limite: 5, aposId: 40 });
    const { sql, params } = banco.chamadas[0]!;
    expect(params).toEqual([40, 3, 'N2', 22, 6, 6]);
    expect(sql).toContain('EXTRACT(HOUR FROM r.inicio) >= $4 OR EXTRACT(HOUR FROM r.inicio) < $5');
    expect(sql).not.toMatch(/N2|= 3\b/);
  });
});

describe('montarDashboard', () => {
  const snapshots = [
    { dia: '2026-03-10', id: 30, planta_id: 1, periodo: '2026-03-10', oee: 80, kpi_json: { tendencia: 'QUEDA' }, recalculado: null },
    { dia: '2026-03-10', id: 29, planta_id: 1, periodo: '2026-03-10', oee: 81, kpi_json: { trend: 'MELHORA' }, recalculado: true },
    { dia: '2026-03-09', id: 20, planta_id: 1, periodo: '2026-03-09', oee: 70, kpi_json: null, recalculado: false },
  ];

  it('consulta cada dia uma vez e devolve as medições uma vez por dia', async () => {
    const banco = bancoFalso([
      [/FROM planta/, [{ id: 1, nome: 'Alfa', codigo: 'PL-01', ativa: true }]],
      [/FROM dashboard_snapshot/, snapshots],
      [/FROM indicador_valor/, [medicao({ id: 1 }), medicao({ id: 2, periodo: '2026-03-09', real: 60 })]],
    ]);
    const dash = await montarDashboard(banco, 1, 2);

    const consultaMedicoes = banco.chamadas.find((c) => /FROM indicador_valor iv/.test(c.sql));
    expect(consultaMedicoes?.params).toEqual([1, ['2026-03-10', '2026-03-09']]);
    expect(banco.chamadas).toHaveLength(4);

    expect(dash.planta).toEqual({ id: 1, nome: 'Alfa', codigo: 'PL-01' });
    expect(dash.snapshots.map((s) => [s.id, s.periodo, s.tendencia, s.recalculado])).toEqual([
      [30, '2026-03-10', 'QUEDA', false],
      [29, '2026-03-10', 'MELHORA', true],
      [20, '2026-03-09', 'ESTAVEL', false],
    ]);
    expect(dash.snapshots[0]).not.toHaveProperty('kpis');
    expect(dash.snapshots[0]).not.toHaveProperty('dia');
    expect(dash.kpis_por_dia.map((d) => [d.periodo, d.kpis.map((k) => k.medicao_id)])).toEqual([
      ['2026-03-10', [1]],
      ['2026-03-09', [2]],
    ]);
    expect(dash.kpis_por_dia[1]?.kpis[0]?.semaforo).toBe('VERMELHO');
  });

  it('dia com medição e sem snapshot entra em kpis_por_dia', async () => {
    const semSnapshot = { dia: '2026-03-08', id: null, planta_id: null, periodo: null, kpi_json: null, recalculado: null };
    const banco = bancoFalso([
      [/FROM planta/, [{ id: 1, nome: 'Alfa', codigo: 'PL-01', ativa: true }]],
      [/FROM dashboard_snapshot/, [snapshots[0], semSnapshot]],
      [/FROM indicador_valor/, [medicao({ id: 1 }), medicao({ id: 9, periodo: '2026-03-08' })]],
    ]);
    const dash = await montarDashboard(banco, 1, 2);

    expect(banco.chamadas.find((c) => /FROM indicador_valor iv/.test(c.sql))?.params).toEqual([1, ['2026-03-10', '2026-03-08']]);
    expect(dash.snapshots.map((s) => s.id)).toEqual([30]);
    expect(dash.kpis_por_dia.map((d) => [d.periodo, d.kpis.map((k) => k.medicao_id)])).toEqual([
      ['2026-03-10', [1]],
      ['2026-03-08', [9]],
    ]);
    expect(banco.chamadas).toHaveLength(4);
  });

  it('planta inexistente é 404', async () => {
    await expect(montarDashboard(bancoFalso(), 5, 10)).rejects.toMatchObject({ status: 404 });
  });

  it('planta sem snapshot nem medição devolve listas vazias sem consultar medições', async () => {
    const banco = bancoFalso([[/FROM planta/, [{ id: 1, nome: 'Alfa', codigo: 'PL-01', ativa: true }]]]);
    const dash = await montarDashboard(banco, 1, 10);
    expect(dash.snapshots).toEqual([]);
    expect(dash.kpis_por_dia).toEqual([]);
    expect(banco.chamadas).toHaveLength(2);
  });
});

describe('listarPiapsComCadeia', () => {
  it('agrupa escalonamentos e comentários por PIAP em consultas únicas', async () => {
    const banco = bancoFalso([
      [
        /FROM piap p/,
        [
          { id: 1, autor_id: 7, autor_nome: 'Ana', autor_cargo: 'Supervisor', top3: true },
          { id: 2, autor_id: null, top3: null },
          { id: 3 }, // linha extra: indica próxima página, não entra no resultado
        ],
      ],
      [
        /FROM escalonamento/,
        [
          { id: 10, piap_id: 1, nivel_origem: 'N1', nivel_destino: 'N2', campo_escalonado_id: null },
          { id: 11, piap_id: 1, nivel_origem: 'N2', nivel_destino: 'N3', campo_escalonado_id: 10 },
        ],
      ],
      [/FROM unnest/, [{ id: 99, entidade_id: 2, autor_nome: null, texto: 'ok', criado_em: '2026-01-01 12:30:00' }]],
    ]);
    const pagina = await listarPiapsComCadeia(banco, { limite: 2, aposId: 0 });

    expect(banco.chamadas).toHaveLength(3);
    expect(banco.chamadas[1]?.params).toEqual([[1, 2]]);
    expect(pagina.proximo_cursor).toBe(2);
    expect(pagina.itens[0]).toMatchObject({
      criado_por: { id: 7, nome: 'Ana', cargo: 'Supervisor' },
      top3: true,
      comentarios: [],
    });
    expect(pagina.itens[0]?.escalonamentos.map((e) => e.id)).toEqual([10, 11]);
    expect(pagina.itens[1]).toMatchObject({ criado_por: null, top3: false, escalonamentos: [] });
    expect(pagina.itens[1]?.comentarios).toEqual([
      { id: 99, autor: 'N/A', texto: 'ok', criado_em: '2026-01-01 12:30:00' },
    ]);
  });
});

describe('listarTrilhaEscalonamentos', () => {
  it('monta subida anterior e resumo do PIAP só quando existem', async () => {
    const banco = bancoFalso([
      [
        /FROM escalonamento e/,
        [
          { id: 2, piap_id: 5, anterior_id: 1, anterior_nivel_origem: 'N1', anterior_nivel_destino: 'N2', piap_encontrado_id: 5, piap_problema: 'x', piap_status: 'ABERTO', piap_planta_id: 3 },
          { id: 3, piap_id: 404, anterior_id: null, piap_encontrado_id: null },
        ],
      ],
    ]);
    const { itens } = await listarTrilhaEscalonamentos(banco, { limite: 15, aposId: 0 });
    expect(itens[0]).toMatchObject({
      escalonamento_anterior: { id: 1, nivel_origem: 'N1', nivel_destino: 'N2' },
      piap_resumo: { problema: 'x', status: 'ABERTO', planta_id: 3 },
    });
    expect(itens[1]).toMatchObject({ escalonamento_anterior: null, piap_resumo: null });
  });
});

describe('montarResumoReuniao', () => {
  it('reunião inexistente é 404 e não dispara os demais blocos', async () => {
    const banco = bancoFalso();
    const erro = await montarResumoReuniao(banco, 1).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroHttp);
    expect((erro as ErroHttp).status).toBe(404);
    expect(banco.chamadas).toHaveLength(1);
  });

  it('monta todos os blocos com 9 consultas fixas', async () => {
    const banco = bancoFalso([
      [
        /FROM reuniao r/,
        [{ id: 1, planta_id: 1, planta_nome: 'Alfa', planta_codigo: 'PL-01', planta_encontrada: true, nivel: 'N1', campo_timer_segundos: null }],
      ],
      [
        /FROM reuniao_usuario/,
        [
          { pessoa_id: 1, nome: 'Ana', presente: true, papel: 'Facilitador' },
          { pessoa_id: 2, nome: null, presente: false, papel: null },
        ],
      ],
      [/FROM reuniao_pilar/, [{ pilar_id: 2, descricao: 'Qualidade', ordem: 1, timer_segundos: 100, observacao: null }, { pilar_id: 1, descricao: null, ordem: 2, timer_segundos: null, observacao: 'x' }]],
      [/FROM plano_acao pa\s+LEFT JOIN pessoa/, [{ id: 7, dono_encontrado_id: null, status: 'CANCELADO', concluido: false }]],
      [
        /UNION ALL/,
        [
          { id: 1, entidade_tipo: 'PLANO', entidade_id: 7, autor_nome: 'Ana', texto: 'p', criado_em: 'a' },
          { id: 2, entidade_tipo: 'REUNIAO', entidade_id: 1, autor_nome: null, texto: 'r', criado_em: 'b' },
        ],
      ],
    ]);
    const resumo = await montarResumoReuniao(banco, 1);

    expect(banco.chamadas).toHaveLength(9);
    expect(resumo.reuniao.planta).toEqual({ nome: 'Alfa', codigo: 'PL-01' });
    expect(resumo.presenca).toEqual({ total: 2, presentes: 1, ausentes: 1 });
    expect(resumo.participantes[1]).toMatchObject({ nome: 'Desconhecido', presente: false, papel: 'PARTICIPANTE' });
    expect(resumo.pilares.map((p) => [p.pilar_id, p.descricao, p.timer_segundos, p.observacao])).toEqual([
      [2, 'Qualidade', 100, ''],
      [1, 'Pilar', 0, 'x'],
    ]);
    expect(resumo.tempo_total_pilares_segundos).toBe(100);
    expect(resumo.planos_acao[0]).toMatchObject({ dono: null, em_aberto: false, comentarios: [{ id: 1, autor: 'Ana', texto: 'p', criado_em: 'a' }] });
    expect(resumo.comentarios).toEqual([{ id: 2, autor: 'N/A', texto: 'r', criado_em: 'b' }]);
  });
});
