#!/usr/bin/env node
// Grava respostas reais da API em public/dados.json, para a interface rodar sem API
// (modo "amostra", para uma demonstração estática). Uso: API_URL=http://localhost:3300 npm run amostra
import { realpathSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const API = process.env.API_URL ?? 'http://localhost:3300';
const PAGINAS = Number(process.env.PAGINAS ?? 3);
const LIMITE = 12; // o mesmo de src/api.ts
const PLANTAS = Array.from({ length: 12 }, (_, i) => i + 1);
const NIVEIS = ['N1', 'N2', 'N3', 'N4', 'N5'];
const DIAS = [3, 7, 10, 14]; // opções do dashboard; o painel usa 7

/** Mesma regra de src/api.ts#caminho: query em ordem alfabética, sem vazios. */
export function caminho(base, parametros = {}) {
  const pares = Object.entries(parametros)
    .filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== false)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return pares.length ? `${base}?${pares.join('&')}` : base;
}

async function main() {
  const respostas = {};
  const reunioesComResumo = new Set();

  async function buscar(c) {
    if (c in respostas) return respostas[c];
    const r = await fetch(API + c);
    if (!r.ok) throw new Error(`${c} → HTTP ${r.status}`);
    respostas[c] = await r.json();
    return respostas[c];
  }

  async function paginas(base, filtro, aoItem) {
    let apos = null;
    for (let i = 0; i < PAGINAS; i++) {
      const p = await buscar(caminho(base, { ...filtro, apos, limite: LIMITE }));
      p.itens.forEach(aoItem);
      if (p.proximo_cursor === null || p.itens.length === 0) break;
      apos = p.proximo_cursor;
    }
  }

  await buscar('/health');
  for (const p of PLANTAS) for (const dias of DIAS) await buscar(caminho(`/api/dashboard/${p}`, { dias }));

  const filtrosReunioes = [{}, ...PLANTAS.map((plantaId) => ({ plantaId })), ...NIVEIS.map((nivel) => ({ nivel })), ...['A', 'B', 'C'].map((turno) => ({ turno }))];
  for (const f of filtrosReunioes) await paginas('/api/reunioes', f, (r) => reunioesComResumo.add(r.id));

  const filtrosPiaps = [{}, { top3: true }, ...['ABERTO', 'EM_ANALISE', 'EM_TRATATIVA', 'CONCLUIDO'].map((status) => ({ status }))];
  for (const f of filtrosPiaps) await paginas('/api/piaps', f, (p) => p.reuniao_id && reunioesComResumo.add(p.reuniao_id));

  const filtrosEsc = [{}, ...NIVEIS.map((nivelOrigem) => ({ nivelOrigem })), ...NIVEIS.map((nivelDestino) => ({ nivelDestino }))];
  for (const f of filtrosEsc) await paginas('/api/escalonamentos', f, () => undefined);

  for (const id of reunioesComResumo) await buscar(`/api/reunioes/${id}/resumo`);

  const hoje = new Date();
  const dataLocal = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
  const amostra = { gerado_em: dataLocal, api: 'cr-digital-api', respostas };
  const destino = fileURLToPath(new URL('../public/dados.json', import.meta.url));
  await mkdir(fileURLToPath(new URL('../public', import.meta.url)), { recursive: true });
  const texto = JSON.stringify(amostra);
  await writeFile(destino, texto);
  console.log(`${Object.keys(respostas).length} respostas, ${reunioesComResumo.size} resumos, ${(texto.length / 1024 / 1024).toFixed(2)} MB → public/dados.json`);
}

// realpath: funciona também quando o script é chamado por um symlink
if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  main().catch((e) => {
    console.error(`Falhou: ${e.message}. A API está rodando em ${API}?`);
    process.exit(1);
  });
}
