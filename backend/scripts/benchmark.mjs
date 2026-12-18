#!/usr/bin/env node
// Carga HTTP com autocannon nas seis rotas, uma de cada vez.
// Uso: BASE_URL=http://localhost:3300 ROTULO=novo DURACAO=10 CONEXOES=20 node scripts/benchmark.mjs
// Grava resultados/bench-<rotulo>.json e imprime uma tabela em Markdown.
import { mkdir, writeFile } from 'node:fs/promises';
import autocannon from 'autocannon';

const BASE = process.env.BASE_URL ?? 'http://localhost:3300';
const ROTULO = process.env.ROTULO ?? 'novo';
const DURACAO = Number(process.env.DURACAO ?? 10);
const CONEXOES = Number(process.env.CONEXOES ?? 20);

// Ids variados para não medir só cache de uma linha.
const ids = (n, max) => Array.from({ length: n }, (_, i) => 1 + ((i * 7919) % max));
const ROTAS = [
  { nome: 'GET /health', caminhos: ['/health'] },
  { nome: 'GET /api/reunioes', caminhos: ['/api/reunioes', ...ids(11, 12).map((p) => `/api/reunioes?plantaId=${p}`)] },
  { nome: 'GET /api/dashboard/:plantaId', caminhos: ids(12, 12).map((p) => `/api/dashboard/${p}`) },
  { nome: 'GET /api/piaps', caminhos: ['/api/piaps', '/api/piaps?status=ABERTO', '/api/piaps?top3=true'] },
  { nome: 'GET /api/escalonamentos', caminhos: ['/api/escalonamentos', '/api/escalonamentos?nivelOrigem=N2'] },
  { nome: 'GET /api/reunioes/:id/resumo', caminhos: ids(200, 20000).map((id) => `/api/reunioes/${id}/resumo`) },
];

const resultados = [];
for (const rota of ROTAS) {
  const r = await autocannon({
    url: BASE,
    connections: CONEXOES,
    duration: DURACAO,
    requests: rota.caminhos.map((path) => ({ method: 'GET', path })),
  });
  const linha = {
    rota: rota.nome,
    req_por_s: Math.round(r.requests.average),
    p50_ms: r.latency.p50,
    p99_ms: r.latency.p99,
    max_ms: r.latency.max,
    total: r.requests.total,
    erros: r.errors + r.timeouts + r.non2xx,
  };
  resultados.push(linha);
  console.error(`${ROTULO} ${linha.rota}: ${linha.req_por_s} req/s, p50 ${linha.p50_ms} ms, p99 ${linha.p99_ms} ms, erros ${linha.erros}`);
}

await mkdir('resultados', { recursive: true });
await writeFile(
  `resultados/bench-${ROTULO}.json`,
  JSON.stringify({ base: BASE, duracao_s: DURACAO, conexoes: CONEXOES, quando: new Date().toISOString(), resultados }, null, 2),
);

console.log(`\n| Rota (${ROTULO}) | req/s | p50 (ms) | p99 (ms) | máx (ms) | erros |`);
console.log('|---|---:|---:|---:|---:|---:|');
for (const l of resultados) console.log(`| ${l.rota} | ${l.req_por_s} | ${l.p50_ms} | ${l.p99_ms} | ${l.max_ms} | ${l.erros} |`);
