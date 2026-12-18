import { criarApp } from './app.js';
import { carregarConfig } from './config.js';
import { criarPool } from './db/pool.js';

const config = carregarConfig();
// O callback só roda depois, quando uma conexão ociosa falha; até lá app já existe.
const pool = criarPool(config.banco, (erro) => app.log.warn({ err: erro }, 'conexão ociosa do pool descartada'));
const app = criarApp({ banco: pool, logger: { level: config.nivelLog } });

let encerrando = false;
async function encerrar(sinal: string) {
  if (encerrando) return;
  encerrando = true;
  app.log.info({ sinal }, 'encerrando: parando de aceitar conexões e drenando requisições');
  const forcar = setTimeout(() => process.exit(1), 10_000).unref();
  try {
    await app.close();
    await pool.end();
    clearTimeout(forcar);
    process.exit(0);
  } catch (erro) {
    app.log.error({ err: erro }, 'falha ao encerrar');
    process.exit(1);
  }
}

process.on('SIGINT', () => void encerrar('SIGINT'));
process.on('SIGTERM', () => void encerrar('SIGTERM'));

try {
  await app.listen({ port: config.porta, host: config.host });
} catch (erro) {
  app.log.error({ err: erro }, 'falha ao iniciar o servidor');
  await pool.end().catch(() => undefined);
  process.exit(1);
}
