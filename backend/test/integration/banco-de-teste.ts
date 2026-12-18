import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { carregarConfig, type ConfigBanco } from '../../src/config.js';
import { aplicarMigracoes } from '../../src/db/migrate.js';
import { criarPool } from '../../src/db/pool.js';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA = path.resolve(aqui, '../../../sql/schema.sql');
const MASSA = path.resolve(aqui, 'massa.sql');

export interface BancoDeTeste {
  config: ConfigBanco;
  pool: pg.Pool;
  remover(): Promise<void>;
}

/**
 * Cria um banco descartável no mesmo servidor do docker-compose, com o schema
 * original do repositório, as migrações da solução e a massa controlada.
 * Nada toca o banco pgr_teste carregado pelos CSVs.
 */
export async function criarBancoDeTeste(): Promise<BancoDeTeste> {
  const base = carregarConfig().banco;
  const nome = `pgr_it_${process.pid}_${Date.now()}`;
  const admin = new pg.Client({ host: base.host, port: base.porta, database: base.nome, user: base.usuario, password: base.senha });
  try {
    await admin.connect();
  } catch (erro) {
    throw new Error(
      `PostgreSQL indisponível em ${base.host}:${base.porta}. Suba o banco com "PGR_DB_PORT=${base.porta} ./scripts/carga.sh" ` +
        `(ou "docker compose up -d") antes de rodar os testes de integração. Causa: ${(erro as Error).message}`,
    );
  }
  await admin.query(`CREATE DATABASE ${nome}`);
  await admin.end();

  const config: ConfigBanco = { ...base, nome };
  const cliente = new pg.Client({ host: config.host, port: config.porta, database: nome, user: config.usuario, password: config.senha });
  await cliente.connect();
  await cliente.query(await readFile(SCHEMA, 'utf8'));
  await cliente.end();
  await aplicarMigracoes(config, () => undefined);
  const carga = new pg.Client({ host: config.host, port: config.porta, database: nome, user: config.usuario, password: config.senha });
  await carga.connect();
  await carga.query(await readFile(MASSA, 'utf8'));
  await carga.end();

  const pool = criarPool(config);
  return {
    config,
    pool,
    async remover() {
      await pool.end();
      const limpeza = new pg.Client({ host: base.host, port: base.porta, database: base.nome, user: base.usuario, password: base.senha });
      await limpeza.connect();
      await limpeza.query(`DROP DATABASE IF EXISTS ${nome} WITH (FORCE)`);
      await limpeza.end();
    },
  };
}
