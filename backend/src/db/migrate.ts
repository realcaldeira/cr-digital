import { realpathSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { carregarConfig, type ConfigBanco } from '../config.js';

const PASTA_MIGRACOES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../sql/migrations');

/** Separa o arquivo em comandos (os arquivos de migração não usam ';' dentro de literais). */
export function separarComandos(sql: string): string[] {
  return sql
    .split('\n')
    .filter((linha) => !linha.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((comando) => comando.trim())
    .filter(Boolean);
}

/**
 * Aplica, em ordem de nome, todos os .sql da pasta de migrações. Cada comando roda
 * isolado (sem transação), requisito do CREATE INDEX CONCURRENTLY. Os comandos são
 * idempotentes, então reaplicar é seguro.
 */
export async function aplicarMigracoes(banco: ConfigBanco, log: (msg: string) => void = console.log): Promise<void> {
  const cliente = new pg.Client({
    host: banco.host,
    port: banco.porta,
    database: banco.nome,
    user: banco.usuario,
    password: banco.senha,
  });
  await cliente.connect();
  try {
    // CREATE INDEX CONCURRENTLY interrompido (timeout, Ctrl-C) deixa um índice INVALID
    // com o mesmo nome; o IF NOT EXISTS o pularia e o planejador o ignoraria. Remove
    // esses restos antes de reaplicar, para que sejam recriados.
    const { rows: invalidos } = await cliente.query<{ nome: string }>(
      `SELECT c.relname AS nome
         FROM pg_index i
         JOIN pg_class c ON c.oid = i.indexrelid
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE NOT i.indisvalid AND n.nspname = current_schema() AND c.relname LIKE 'ix\\_%'`,
    );
    for (const { nome } of invalidos) {
      await cliente.query(`DROP INDEX CONCURRENTLY IF EXISTS ${cliente.escapeIdentifier(nome)}`);
      log(`índice inválido removido para recriação: ${nome}`);
    }
    const arquivos = (await readdir(PASTA_MIGRACOES)).filter((f) => f.endsWith('.sql')).sort();
    for (const arquivo of arquivos) {
      const comandos = separarComandos(await readFile(path.join(PASTA_MIGRACOES, arquivo), 'utf8'));
      const inicio = performance.now();
      for (const comando of comandos) await cliente.query(comando);
      log(`migração ${arquivo}: ${comandos.length} comando(s) em ${Math.round(performance.now() - inicio)} ms`);
    }
  } finally {
    await cliente.end();
  }
}

// realpath: o Node resolve symlinks em import.meta.url, mas não em argv[1]. Sem isso,
// chamar o script por um symlink (pasta "current" de um deploy) sairia com código 0
// sem migrar nada.
const executadoDireto = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === realpathSync(process.argv[1]);
if (executadoDireto) {
  aplicarMigracoes(carregarConfig().banco).catch((erro: unknown) => {
    console.error('falha ao aplicar migrações:', erro instanceof Error ? erro.message : erro);
    process.exit(1);
  });
}
