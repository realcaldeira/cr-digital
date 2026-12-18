import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { criarApp } from '../../src/app.js';
import { criarPool } from '../../src/db/pool.js';
import { aplicarMigracoes } from '../../src/db/migrate.js';
import { criarBancoDeTeste, type BancoDeTeste } from './banco-de-teste.js';

let banco: BancoDeTeste;
let app: FastifyInstance;

beforeAll(async () => {
  banco = await criarBancoDeTeste();
  app = criarApp({ banco: banco.pool });
});

afterAll(async () => {
  await app?.close();
  await banco?.remover();
});

const get = async (url: string) => {
  const res = await app.inject(url);
  return { status: res.statusCode, corpo: res.json() };
};

describe('GET /health', () => {
  it('200 com o banco no ar', async () => {
    expect(await get('/health')).toEqual({ status: 200, corpo: { status: 'ok', servico: 'cr-digital-api', banco: 'postgres' } });
  });

  it('503 quando o banco não responde', async () => {
    const poolQuebrado = criarPool({ ...banco.config, porta: 1, timeoutConexaoMs: 500 });
    const appSemBanco = criarApp({ banco: poolQuebrado });
    const res = await appSemBanco.inject('/health');
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ status: 'erro', servico: 'cr-digital-api', banco: 'offline' });
    await appSemBanco.close();
    await poolQuebrado.end();
  });
});

describe('GET /api/reunioes', () => {
  it('lista com planta, presença, PIAPs e planos em aberto em uma consulta', async () => {
    const { status, corpo } = await get('/api/reunioes');
    expect(status).toBe(200);
    expect(corpo.consultas_sql).toBe(1);
    expect(corpo.total).toBe(4);
    expect(corpo.proximo_cursor).toBeNull();
    expect(corpo.itens[0]).toEqual({
      id: 1,
      planta_id: 1,
      planta_nome: 'Planta Teste Alfa (PT-A)',
      nivel: 'N1',
      data_reuniao: '2026-03-10',
      dia_semana: 'terça-feira',
      inicio: '2026-03-10 07:00:00',
      fim: '2026-03-10 07:45:00',
      status: 'CONCLUIDA',
      campo_timer_segundos: 1500,
      resumo_texto: 'Reunião N1 de teste',
      total_participantes: 4,
      total_presentes: 3,
      total_piaps: 2,
      total_planos_abertos: 2,
    });
    expect(corpo.itens[3]).toMatchObject({ id: 4, total_participantes: 0, total_piaps: 0, total_planos_abertos: 0, resumo_texto: null });
  });

  it.each([
    ['?plantaId=2', [3]],
    ['?nivel=n1', [1, 3]],
    ['?turno=C', [3]],
    ['?turno=manha', [1, 4]],
    ['?plantaId=1&nivel=N3', [2]],
    ['?plantaId=3', []],
  ])('filtro %s', async (query, ids) => {
    const { corpo } = await get(`/api/reunioes${query}`);
    expect(corpo.itens.map((r: { id: number }) => r.id)).toEqual(ids);
  });

  it('pagina por cursor sem repetir nem pular itens', async () => {
    const vistos: number[] = [];
    let cursor: number | null = 0;
    let paginas = 0;
    while (cursor !== null) {
      const { corpo } = await get(`/api/reunioes?limite=3&apos=${cursor}`);
      vistos.push(...corpo.itens.map((r: { id: number }) => r.id));
      cursor = corpo.proximo_cursor;
      paginas++;
    }
    expect(vistos).toEqual([1, 2, 3, 4]);
    expect(paginas).toBe(2);
  });

  it('o total de planos em aberto do SQL bate com a regra planoEmAberto do domínio', async () => {
    const lista = await get('/api/reunioes?limite=1');
    const resumo = await get('/api/reunioes/1/resumo');
    const abertosNoResumo = resumo.corpo.planos_acao.filter((p: { em_aberto: boolean }) => p.em_aberto).map((p: { id: number }) => p.id);
    expect(abertosNoResumo).toEqual([10, 13]);
    expect(lista.corpo.itens[0].total_planos_abertos).toBe(abertosNoResumo.length);
  });
});

describe('GET /api/reunioes/:id/resumo', () => {
  it('monta todos os blocos com número fixo de consultas', async () => {
    const { status, corpo } = await get('/api/reunioes/1/resumo');
    expect(status).toBe(200);
    expect(corpo.consultas_sql).toBe(9);
    expect(corpo.reuniao).toMatchObject({ id: 1, planta: { nome: 'Planta Teste Alfa', codigo: 'PT-A' }, nivel: 'N1' });
    expect(corpo.presenca).toEqual({ total: 4, presentes: 3, ausentes: 1 });
    expect(corpo.tempo_total_pilares_segundos).toBe(620);
  });

  it('mantém participantes de outra planta', async () => {
    const { corpo } = await get('/api/reunioes/1/resumo');
    expect(corpo.participantes.find((p: { pessoa_id: number }) => p.pessoa_id === 5)).toEqual({
      pessoa_id: 5,
      nome: 'Eva Especialista',
      email: 'eva@teste.local',
      cargo: 'Gerente de Manufatura',
      presente: true,
      papel: 'Especialista',
    });
  });

  it('devolve os pilares na ordem da pauta', async () => {
    const { corpo } = await get('/api/reunioes/1/resumo');
    expect(corpo.pilares.map((p: { descricao: string; ordem: number }) => [p.ordem, p.descricao])).toEqual([
      [1, 'Segurança'],
      [2, 'Qualidade'],
      [3, 'Custo'],
    ]);
  });

  it('indicadores com override, meta resolvida e o mesmo semáforo do dashboard', async () => {
    const { corpo } = await get('/api/reunioes/1/resumo');
    const resumo = corpo.indicadores.map((i: Record<string, unknown>) => [
      i.id,
      i.nome,
      i.real,
      i.override_valor,
      i.valor_efetivo,
      i.meta,
      i.tipo_periodo,
      i.semaforo,
    ]);
    expect(resumo).toEqual([
      [1, 'Delay', 6, null, 6, 8, 'DIA', 'AMARELO'],
      [4, 'Speed Loss', 3, null, 3, 10, 'CADASTRO', 'VERDE'],
      [3, 'Waste', 7, 2, 2, 5, 'CADASTRO', 'VERDE'],
      [2, 'OEE', 80, null, 80, 90, 'ANO', 'AMARELO'],
    ]);
  });

  it('planos com dono, flag em_aberto e comentários', async () => {
    const { corpo } = await get('/api/reunioes/1/resumo');
    expect(corpo.planos_acao[0]).toEqual({
      id: 10,
      dono: { id: 1, nome: 'Ana Facilitadora', cargo: 'Supervisor de Turno' },
      descricao: 'Plano em andamento',
      prazo: '2026-04-01',
      status: 'EM_ANDAMENTO',
      semaforo: 'VERMELHO',
      concluido: false,
      em_aberto: true,
      comentarios: [{ id: 10, autor: 'Carla Operadora', texto: 'Peça encomendada', criado_em: '2026-03-12 12:30:00' }],
    });
    expect(corpo.planos_acao.find((p: { id: number }) => p.id === 13)).toMatchObject({ dono: null, concluido: false, em_aberto: true });
  });

  it('PIAPs com a cadeia de escalonamento e comentários da reunião em ordem cronológica', async () => {
    const { corpo } = await get('/api/reunioes/1/resumo');
    expect(corpo.piaps.map((p: { id: number }) => p.id)).toEqual([1, 2]);
    expect(corpo.piaps[0].escalonamentos.map((e: { id: number; campo_escalonado_id: number | null }) => [e.id, e.campo_escalonado_id])).toEqual([
      [1, null],
      [2, 1],
      [4, 2],
    ]);
    expect(corpo.comentarios.map((c: { texto: string }) => c.texto)).toEqual(['Pauta aprovada', 'Ata enviada']);
  });

  it('404 para reunião inexistente', async () => {
    expect(await get('/api/reunioes/999/resumo')).toEqual({ status: 404, corpo: { erro: 'Reunião não encontrada' } });
  });
});

describe('GET /api/dashboard/:plantaId', () => {
  it('snapshots dos N dias mais recentes, com KPIs completos do dia', async () => {
    const { status, corpo } = await get('/api/dashboard/1?dias=2');
    expect(status).toBe(200);
    expect(corpo.consultas_sql).toBe(4);
    expect(corpo.planta).toEqual({ id: 1, nome: 'Planta Teste Alfa', codigo: 'PT-A' });
    expect(corpo.snapshots.map((s: { id: number; periodo: string; tendencia: string; recalculado: boolean }) => [s.id, s.periodo, s.tendencia, s.recalculado])).toEqual([
      [2, '2026-03-10', 'QUEDA', true],
      [1, '2026-03-10', 'MELHORA', false],
      [3, '2026-03-09', 'ESTAVEL', false],
    ]);
    // medições vão uma vez por dia, não repetidas em cada snapshot do mesmo dia
    expect(corpo.snapshots[0]).not.toHaveProperty('kpis');
    expect(corpo.kpis_por_dia.map((d: { periodo: string }) => d.periodo)).toEqual(['2026-03-10', '2026-03-09']);
    const dia10 = corpo.kpis_por_dia[0].kpis.map((k: { medicao_id: number; nome: string; semaforo: string; meta: number }) => [k.medicao_id, k.nome, k.semaforo, k.meta]);
    expect(dia10).toEqual([
      [1, 'Delay', 'AMARELO', 8],
      [4, 'Speed Loss', 'VERDE', 10],
      [3, 'Waste', 'VERDE', 5],
      [2, 'OEE', 'AMARELO', 90],
    ]);
    expect(corpo.kpis_por_dia[1].kpis).toMatchObject([
      { medicao_id: 5, nome: 'OEE', valor_efetivo: 70, semaforo: 'VERMELHO', meta: 82, tipo_periodo: 'DIA' },
    ]);
  });

  it('a meta de outra planta não vaza', async () => {
    const { corpo } = await get('/api/dashboard/1?dias=1');
    expect(corpo.kpis_por_dia[0].kpis[0]).toMatchObject({ nome: 'Delay', meta: 8, tipo_periodo: 'DIA' });
  });

  it('padrão de 10 dias pega também o snapshot antigo', async () => {
    const { corpo } = await get('/api/dashboard/1');
    expect(corpo.dias).toBe(10);
    expect(corpo.snapshots.map((s: { id: number }) => s.id)).toEqual([2, 1, 3, 4]);
    expect(corpo.kpis_por_dia.at(-1)).toMatchObject({ periodo: '2026-03-01', kpis: [{ medicao_id: 6 }] });
  });

  it('dia com medição e sem snapshot conta como dia com dados', async () => {
    const { corpo } = await get('/api/dashboard/1?dias=3');
    expect(corpo.consultas_sql).toBe(4);
    expect(corpo.kpis_por_dia.map((d: { periodo: string }) => d.periodo)).toEqual(['2026-03-10', '2026-03-09', '2026-03-05']);
    expect(corpo.kpis_por_dia[2].kpis).toMatchObject([{ medicao_id: 7, nome: 'Waste', semaforo: 'VERDE' }]);
    expect(corpo.snapshots.map((s: { id: number }) => s.id)).toEqual([2, 1, 3]);
  });

  it('planta sem snapshots responde 200 com lista vazia', async () => {
    const { status, corpo } = await get('/api/dashboard/3');
    expect(status).toBe(200);
    expect(corpo.snapshots).toEqual([]);
    expect(corpo.kpis_por_dia).toEqual([]);
  });

  it('404 para planta inexistente e 400 para id fora de INTEGER', async () => {
    expect((await get('/api/dashboard/50')).status).toBe(404);
    expect((await get('/api/dashboard/99999999999')).status).toBe(400);
  });
});

describe('GET /api/piaps', () => {
  it('PIAPs com autor, cadeia e só os 5 comentários mais recentes, em 3 consultas', async () => {
    const { corpo } = await get('/api/piaps');
    expect(corpo.consultas_sql).toBe(3);
    expect(corpo.total).toBe(3);
    const piap1 = corpo.itens[0];
    expect(piap1).toMatchObject({
      id: 1,
      planta_id: 1,
      reuniao_id: 1,
      criado_por: { id: 1, nome: 'Ana Facilitadora', cargo: 'Supervisor de Turno' },
      top3: true,
      go_and_see: true,
      suporte_solicitado: false,
      status: 'ABERTO',
      criado_em: '2026-03-10 08:15:00',
    });
    expect(piap1.escalonamentos.map((e: { id: number }) => e.id)).toEqual([1, 2, 4]);
    expect(piap1.escalonamentos[1]).toEqual({
      id: 2,
      nivel_origem: 'N2',
      nivel_destino: 'N3',
      campo_escalonado_id: 1,
      motivo: 'Exige parada de linha',
      criado_em: '2026-03-10 11:00:00',
    });
    expect(piap1.comentarios.map((c: { id: number; autor: string }) => [c.id, c.autor])).toEqual([
      [7, 'Ana Facilitadora'],
      [6, 'Eva Especialista'],
      [5, 'Davi Coordenador'],
      [4, 'N/A'],
      [3, 'Carla Operadora'],
    ]);
    expect(corpo.itens[2]).toMatchObject({ id: 3, criado_por: null, comentarios: [] });
  });

  it.each([
    ['?status=em_analise', [3]],
    ['?status=CONCLUIDO', [2]],
    ['?top3=true', [1, 3]],
    ['?top3=0', [2]],
    ['?status=ABERTO&top3=false', []],
  ])('filtro %s', async (query, ids) => {
    const { corpo } = await get(`/api/piaps${query}`);
    expect(corpo.itens.map((p: { id: number }) => p.id)).toEqual(ids);
  });

  it('PIAP com top3 nulo sai como false e entra no filtro top3=false', async () => {
    await banco.pool.query('UPDATE piap SET top3 = NULL WHERE id = 3');
    try {
      const semFiltro = await get('/api/piaps');
      expect(semFiltro.corpo.itens[2]).toMatchObject({ id: 3, top3: false });
      expect((await get('/api/piaps?top3=false')).corpo.itens.map((p: { id: number }) => p.id)).toEqual([2, 3]);
      expect((await get('/api/piaps?top3=true')).corpo.itens.map((p: { id: number }) => p.id)).toEqual([1]);
    } finally {
      await banco.pool.query('UPDATE piap SET top3 = TRUE WHERE id = 3');
    }
  });

  it('comentário sem data não passa na frente dos mais recentes', async () => {
    await banco.pool.query('UPDATE comentario SET criado_em = NULL WHERE id IN (1, 2)');
    try {
      const { corpo } = await get('/api/piaps');
      expect(corpo.itens[0].comentarios.map((c: { id: number }) => c.id)).toEqual([7, 6, 5, 4, 3]);
    } finally {
      await banco.pool.query(
        `UPDATE comentario SET criado_em = CASE id WHEN 1 THEN TIMESTAMP '2026-03-10 09:00:00' ELSE TIMESTAMP '2026-03-11 09:00:00' END WHERE id IN (1, 2)`,
      );
    }
  });

  it('o número de consultas não cresce com o tamanho da página', async () => {
    const pequena = await get('/api/piaps?limite=1');
    const grande = await get('/api/piaps?limite=100');
    expect(pequena.corpo.consultas_sql).toBe(grande.corpo.consultas_sql);
    expect(pequena.corpo.proximo_cursor).toBe(1);
  });
});

describe('GET /api/escalonamentos', () => {
  it('trilha com subida anterior e resumo do PIAP em uma consulta', async () => {
    const { corpo } = await get('/api/escalonamentos');
    expect(corpo.consultas_sql).toBe(1);
    expect(corpo.itens.map((e: { id: number }) => e.id)).toEqual([1, 2, 3, 4]);
    expect(corpo.itens[3]).toEqual({
      id: 4,
      piap_id: 1,
      nivel_origem: 'N3',
      nivel_destino: 'N4',
      campo_escalonado_id: 2,
      escalonamento_anterior: { id: 2, nivel_origem: 'N2', nivel_destino: 'N3' },
      motivo: 'Aprovação de investimento',
      criado_em: '2026-03-10 13:00:00',
      piap_resumo: { problema: 'Parada da linha 2', status: 'ABERTO', planta_id: 1 },
    });
    expect(corpo.itens[0].escalonamento_anterior).toBeNull();
  });

  it.each([
    ['?nivelOrigem=n3', [3, 4]],
    ['?nivelDestino=N2', [1]],
    ['?nivelOrigem=N2&nivelDestino=N3', [2]],
    ['?nivelOrigem=N5', []],
  ])('filtro %s', async (query, ids) => {
    const { corpo } = await get(`/api/escalonamentos${query}`);
    expect(corpo.itens.map((e: { id: number }) => e.id)).toEqual(ids);
  });
});

describe('migração', () => {
  it('recria um índice deixado INVALID por um CREATE INDEX CONCURRENTLY que falhou', async () => {
    const indiceValido = async () =>
      (
        await banco.pool.query<{ valido: boolean }>(
          `SELECT i.indisvalid AS valido FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid WHERE c.relname = 'ix_piap_reuniao'`,
        )
      ).rows[0]?.valido;

    await banco.pool.query('DROP INDEX ix_piap_reuniao');
    // UNIQUE sobre coluna com duplicatas falha no meio e deixa o índice INVALID com o nome
    await expect(banco.pool.query('CREATE UNIQUE INDEX CONCURRENTLY ix_piap_reuniao ON piap (planta_id)')).rejects.toThrow();
    expect(await indiceValido()).toBe(false);

    const log: string[] = [];
    await aplicarMigracoes(banco.config, (msg) => log.push(msg));
    expect(await indiceValido()).toBe(true);
    expect(log.some((l) => l.includes('ix_piap_reuniao'))).toBe(true);
  });

  it('troca o índice antigo de comentários pelo que ordena com NULLS LAST', async () => {
    const indices = async () =>
      (
        await banco.pool.query<{ nome: string }>(
          `SELECT indexname AS nome FROM pg_indexes WHERE tablename = 'comentario' AND indexname LIKE 'ix\\_%' ORDER BY 1`,
        )
      ).rows.map((r) => r.nome);

    // base migrada por uma versão anterior: ainda tem o índice com o nome antigo
    await banco.pool.query('CREATE INDEX ix_comentario_entidade ON comentario (entidade_tipo, entidade_id, criado_em DESC, id DESC)');
    await aplicarMigracoes(banco.config, () => {});
    expect(await indices()).toEqual(['ix_comentario_entidade_recentes']);
  });
});
