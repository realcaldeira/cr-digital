import { defineConfig } from 'vitest/config';

// A API roda em outra porta; o proxy evita CORS no desenvolvimento e no preview.
const API = process.env.API_URL ?? 'http://localhost:3300';
const proxy = { '/api': API, '/health': API };

export default defineConfig(({ mode }) => ({
  // Caminhos relativos: o build funciona servido de qualquer pasta (inclusive num site estático de demonstração).
  base: './',
  // public/ só guarda a amostra gravada (dados.json); o build normal não a leva.
  publicDir: mode === 'amostra' ? 'public' : false,
  server: { port: 5173, proxy },
  preview: { port: 4173, proxy },
  build: { target: 'es2022', sourcemap: true },
  test: { environment: 'jsdom', include: ['test/**/*.test.ts'], coverage: { include: ['src/**'] } },
}));
