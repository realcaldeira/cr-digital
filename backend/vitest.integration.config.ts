import { defineConfig } from 'vitest/config';

// Testes de integração: exigem o PostgreSQL do docker-compose em execução.
// Cada execução cria um banco temporário, aplica schema + migrações + massa
// controlada e o remove ao final.
export default defineConfig({
  test: {
    include: ['test/integration/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
