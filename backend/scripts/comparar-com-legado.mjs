#!/usr/bin/env node
// Compara, campo a campo, as respostas do legado e da nova API para as mesmas rotas.
// Uso: LEGADO_URL=http://localhost:3302 NOVO_URL=http://localhost:3300 node scripts/comparar-com-legado.mjs
// Saída: por rota, quais caminhos de campo divergem e quantas vezes. Toda divergência
// listada deve corresponder a uma correção registrada no DECISOES.md.

const LEGADO = process.env.LEGADO_URL ?? 'http://localhost:3302';
const NOVO = process.env.NOVO_URL ?? 'http://localhost:3300';
const IGNORAR = new Set(['tempo_ms', 'consultas_sql', 'proximo_cursor', 'ultimaRequisicaoEm', 'consultasAcumuladas']);

const ROTAS = [
  '/health',
  '/api/reunioes',
  '/api/reunioes?plantaId=3',
  '/api/reunioes?nivel=n5',
  '/api/reunioes?turno=C',
  '/api/piaps',
  '/api/piaps?status=concluido&top3=true',
  '/api/escalonamentos',
  '/api/escalonamentos?nivelOrigem=N2&nivelDestino=N3',
  '/api/reunioes/1/resumo',
  '/api/reunioes/4242/resumo',
  '/api/reunioes/8/resumo',
  '/api/reunioes/999999/resumo',
  '/api/dashboard/1?dias=1',
  '/api/dashboard/0',
  '/api/dashboard/99999999999',
];

function diferencas(a, b, caminho = '', saida = []) {
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b)) return saida.push(`${caminho} (tipo)`), saida;
    if (a.length !== b.length) saida.push(`${caminho} (tamanho ${a.length}→${b.length})`);
    for (let i = 0; i < Math.min(a.length, b.length); i++) diferencas(a[i], b[i], `${caminho}[]`, saida);
    return saida;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const chave of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (IGNORAR.has(chave)) continue;
      const sub = caminho ? `${caminho}.${chave}` : chave;
      if (!(chave in a)) saida.push(`${sub} (só no novo)`);
      else if (!(chave in b)) saida.push(`${sub} (só no legado)`);
      else diferencas(a[chave], b[chave], sub, saida);
    }
    return saida;
  }
  if (a !== b) saida.push(`${caminho} (valor)`);
  return saida;
}

async function obter(base, rota) {
  const resposta = await fetch(base + rota);
  return { status: resposta.status, corpo: await resposta.json().catch(() => null) };
}

let rotasIguais = 0;
for (const rota of ROTAS) {
  const [legado, novo] = await Promise.all([obter(LEGADO, rota), obter(NOVO, rota)]);
  const difs = diferencas(legado.corpo, novo.corpo);
  if (legado.status !== novo.status) difs.unshift(`HTTP ${legado.status}→${novo.status}`);
  const contagem = new Map();
  for (const d of difs) contagem.set(d, (contagem.get(d) ?? 0) + 1);
  if (contagem.size === 0) rotasIguais++;
  console.log(`\n${rota}  ${contagem.size === 0 ? 'IGUAL' : `${difs.length} diferença(s)`}`);
  for (const [d, n] of contagem) console.log(`  ${n > 1 ? `${n}× ` : ''}${d}`);
}
console.log(`\n${rotasIguais}/${ROTAS.length} rotas idênticas (ignorando ${[...IGNORAR].join(', ')})`);
