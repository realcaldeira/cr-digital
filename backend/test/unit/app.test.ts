import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { criarApp } from '../../src/app.js';
import { bancoFalso } from './banco-falso.js';

let app: FastifyInstance | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

function iniciar(banco = bancoFalso()) {
  app = criarApp({ banco });
  return { app, banco };
}

describe('GET /health', () => {
  it('200 com o banco respondendo', async () => {
    const { app } = iniciar(bancoFalso([[/SELECT 1/, [{ '?column?': 1 }]]]));
    const res = await app.inject('/health');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok', servico: 'cr-digital-api', banco: 'postgres' });
  });

  it('503 sem expor a mensagem do driver quando o banco cai', async () => {
    const { app } = iniciar(bancoFalso([[/SELECT 1/, new Error('connect ECONNREFUSED 10.0.0.5:5432 senha=xyz')]]));
    const res = await app.inject('/health');
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ status: 'erro', servico: 'cr-digital-api', banco: 'offline' });
    expect(res.body).not.toContain('ECONNREFUSED');
  });
});

describe('validação de entrada vira 400 antes de qualquer consulta', () => {
  it.each([
    ['/api/dashboard/99999999999', 'plantaId fora da faixa permitida'],
    ['/api/dashboard/abc', 'plantaId inválido'],
    ['/api/dashboard/1?dias=31', 'dias fora da faixa permitida'],
    ['/api/reunioes?plantaId=x', 'plantaId inválido'],
    ['/api/reunioes?nivel=N9', 'nivel inválido'],
    ['/api/reunioes?turno=madrugada', 'turno inválido'],
    ['/api/reunioes?limite=500', 'limite fora da faixa permitida'],
    ['/api/reunioes?apos=abc', 'apos inválido'],
    ['/api/piaps?status=ABERTO%27--', 'Filtro de status inválido'],
    ['/api/piaps?top3=talvez', 'top3 inválido'],
    ['/api/escalonamentos?nivelDestino=X', 'nivelDestino inválido'],
    ['/api/reunioes/0/resumo', 'ID de reunião fora da faixa permitida'],
    ['/api/reunioes/abc/resumo', 'ID de reunião inválido'],
  ])('%s', async (url, mensagem) => {
    const { app, banco } = iniciar();
    const res = await app.inject(url);
    expect(res.statusCode).toBe(400);
    expect(res.json().erro).toBe(mensagem);
    expect(banco.chamadas).toHaveLength(0);
  });
});

describe('404', () => {
  it('rota desconhecida', async () => {
    const { app } = iniciar();
    const res = await app.inject('/api/nada?x=1');
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ erro: 'Rota não encontrada', caminho: '/api/nada' });
  });

  it('reunião inexistente', async () => {
    const { app } = iniciar();
    const res = await app.inject('/api/reunioes/123/resumo');
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ erro: 'Reunião não encontrada' });
  });

  it('planta inexistente no dashboard', async () => {
    const { app } = iniciar();
    const res = await app.inject('/api/dashboard/77');
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ erro: 'Planta não encontrada' });
  });
});

describe('URL malformada', () => {
  it('400 no formato {erro}, sem o corpo padrão do Fastify', async () => {
    const { app, banco } = iniciar();
    const res = await app.inject('/api/reunioes/%ZZ/resumo');
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ erro: 'Requisição inválida' });
    expect(banco.chamadas).toHaveLength(0);
  });
});

describe('métodos', () => {
  it.each(['POST', 'PUT', 'PATCH', 'DELETE'] as const)('%s responde 405 com Allow', async (method) => {
    const { app, banco } = iniciar();
    const res = await app.inject({ method, url: '/api/piaps' });
    expect(res.statusCode).toBe(405);
    expect(res.headers.allow).toBe('GET, HEAD');
    expect(res.json()).toEqual({ erro: 'Método não permitido', metodo_recebido: method });
    expect(banco.chamadas).toHaveLength(0);
  });
});

describe('erro inesperado', () => {
  it('500 genérico com request_id; o detalhe não vaza', async () => {
    const { app } = iniciar(bancoFalso([[/FROM reuniao/, new Error('relation "reuniao" does not exist')]]));
    const res = await app.inject({ url: '/api/reunioes', headers: { 'x-request-id': 'req-123' } });
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ erro: 'Erro interno', request_id: 'req-123' });
    expect(res.body).not.toContain('relation');
  });
});

describe('cabeçalhos e compatibilidade', () => {
  it('aceita barra final como o legado e devolve cabeçalhos de segurança', async () => {
    const { app } = iniciar();
    const res = await app.inject('/api/reunioes/');
    expect(res.statusCode).toBe(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.headers['content-type']).toContain('application/json');
  });

  it('gera id de requisição novo quando o recebido é inválido', async () => {
    const { app } = iniciar();
    const res = await app.inject({ url: '/api/piaps', headers: { 'x-request-id': '<script>' } });
    expect(res.headers['x-request-id']).not.toBe('<script>');
  });

  it('conta as consultas da requisição em consultas_sql', async () => {
    const { app } = iniciar();
    const res = await app.inject('/api/escalonamentos');
    expect(res.json()).toMatchObject({ consultas_sql: 1, total: 0, proximo_cursor: null, itens: [] });
    expect(typeof res.json().tempo_ms).toBe('number');
  });

  it('parâmetro repetido usa o primeiro valor', async () => {
    const { app, banco } = iniciar();
    await app.inject('/api/reunioes?plantaId=3&plantaId=4');
    expect(banco.chamadas[0]?.params).toContain(3);
    expect(banco.chamadas[0]?.params).not.toContain(4);
  });
});
