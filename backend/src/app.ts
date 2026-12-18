import Fastify, { type FastifyInstance, type FastifyReply, type FastifyServerOptions } from 'fastify';
import { ContadorConsultas, type Consultavel } from './db/pool.js';
import { ErroHttp } from './http/erros.js';
import * as validar from './http/validacao.js';
import {
  listarPiapsComCadeia,
  listarReunioesComResumo,
  listarTrilhaEscalonamentos,
  montarDashboard,
  montarResumoReuniao,
} from './services/servicos.js';

export const SERVICO = 'cr-digital-api';

/** Tamanhos de página padrão iguais aos do legado (12 reuniões, 12 PIAPs, 15 escalonamentos). */
export const LIMITES_PADRAO = { reunioes: 12, piaps: 12, escalonamentos: 15 } as const;
export const DIAS_PADRAO_DASHBOARD = 10;
export const DIAS_MAXIMO_DASHBOARD = 30;

export interface OpcoesApp {
  banco: Consultavel;
  logger?: FastifyServerOptions['logger'];
}

type Query = Record<string, unknown>;
type Params = Record<string, string | undefined>;

declare module 'fastify' {
  interface FastifyRequest {
    inicioMs: number;
    db: ContadorConsultas;
  }
}

export function criarApp({ banco, logger = false }: OpcoesApp): FastifyInstance {
  const app = Fastify({
    logger,
    routerOptions: { ignoreTrailingSlash: true },
    // Erros do próprio roteador (ex.: URL com %ZZ) no mesmo formato {erro} das demais respostas.
    frameworkErrors: (_erro, _req, reply) => {
      (reply as FastifyReply).code(400).send({ erro: 'Requisição inválida' });
    },
    genReqId: (req) => {
      const recebido = req.headers['x-request-id'];
      return typeof recebido === 'string' && /^[\w.-]{1,64}$/.test(recebido) ? recebido : crypto.randomUUID();
    },
  });

  app.decorateRequest('inicioMs', 0);
  app.decorateRequest('db', null as unknown as ContadorConsultas);

  app.addHook('onRequest', async (req, reply) => {
    req.inicioMs = performance.now();
    req.db = new ContadorConsultas(banco);
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      // Em hook async, responder exige devolver o reply para interromper o ciclo.
      return reply
        .code(405)
        .header('allow', 'GET, HEAD')
        .send({ erro: 'Método não permitido', metodo_recebido: req.method });
    }
  });

  app.addHook('onSend', async (req, reply, payload) => {
    reply.header('x-content-type-options', 'nosniff');
    reply.header('x-request-id', req.id);
    reply.header('cache-control', 'no-store');
    return payload;
  });

  /** Acrescenta os diagnósticos que o legado já expunha (tempo e consultas da requisição). */
  const comMetricas = <T extends object>(req: { inicioMs: number; db: ContadorConsultas }, corpo: T) => ({
    tempo_ms: Math.round(performance.now() - req.inicioMs),
    consultas_sql: req.db.total,
    ...corpo,
  });

  app.get('/health', async (_req, reply) => {
    try {
      await banco.query('SELECT 1');
      return { status: 'ok', servico: SERVICO, banco: 'postgres' };
    } catch (erro) {
      app.log.error({ err: erro }, 'healthcheck: banco indisponível');
      return reply.code(503).send({ status: 'erro', servico: SERVICO, banco: 'offline' });
    }
  });

  app.get('/api/reunioes', async (req) => {
    const q = req.query as Query;
    const filtro = {
      plantaId: validar.idPlantaOpcional(validar.primeiro(q.plantaId)),
      nivel: validar.nivelOpcional(validar.primeiro(q.nivel)),
      turno: validar.turnoOpcional(validar.primeiro(q.turno)),
      ...validar.paginacao(
        { limite: validar.primeiro(q.limite), apos: validar.primeiro(q.apos) },
        LIMITES_PADRAO.reunioes,
      ),
    };
    return comMetricas(req, await listarReunioesComResumo(req.db, filtro));
  });

  app.get('/api/reunioes/:id/resumo', async (req) => {
    const id = validar.idRegistro((req.params as Params).id, 'ID de reunião');
    return comMetricas(req, await montarResumoReuniao(req.db, id));
  });

  app.get('/api/dashboard/:plantaId', async (req) => {
    const plantaId = validar.idPlanta((req.params as Params).plantaId);
    const q = req.query as Query;
    const dias = validar.faixaOpcional(validar.primeiro(q.dias), 'dias', DIAS_PADRAO_DASHBOARD, DIAS_MAXIMO_DASHBOARD);
    return comMetricas(req, await montarDashboard(req.db, plantaId, dias));
  });

  app.get('/api/piaps', async (req) => {
    const q = req.query as Query;
    const filtro = {
      status: validar.statusOpcional(validar.primeiro(q.status)),
      top3: validar.booleanoOpcional(validar.primeiro(q.top3), 'top3'),
      ...validar.paginacao({ limite: validar.primeiro(q.limite), apos: validar.primeiro(q.apos) }, LIMITES_PADRAO.piaps),
    };
    return comMetricas(req, await listarPiapsComCadeia(req.db, filtro));
  });

  app.get('/api/escalonamentos', async (req) => {
    const q = req.query as Query;
    const filtro = {
      nivelOrigem: validar.nivelOpcional(validar.primeiro(q.nivelOrigem), 'nivelOrigem'),
      nivelDestino: validar.nivelOpcional(validar.primeiro(q.nivelDestino), 'nivelDestino'),
      ...validar.paginacao(
        { limite: validar.primeiro(q.limite), apos: validar.primeiro(q.apos) },
        LIMITES_PADRAO.escalonamentos,
      ),
    };
    return comMetricas(req, await listarTrilhaEscalonamentos(req.db, filtro));
  });

  app.setNotFoundHandler((req, reply) => {
    reply.code(404).send({ erro: 'Rota não encontrada', caminho: req.url.split('?')[0] });
  });

  app.setErrorHandler((erro, req, reply) => {
    if (erro instanceof ErroHttp) {
      return reply.code(erro.status).send(erro.corpo());
    }
    const status = (erro as { statusCode?: number }).statusCode;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      // Erros de protocolo do próprio Fastify (JSON malformado, URL inválida etc.).
      return reply.code(status).send({ erro: 'Requisição inválida' });
    }
    // Detalhe fica no log, junto com o id da requisição; o cliente recebe só o id.
    req.log.error({ err: erro }, 'erro não tratado');
    return reply.code(500).send({ erro: 'Erro interno', request_id: req.id });
  });

  return app;
}
