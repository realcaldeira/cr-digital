import { esc, numero } from '../formato';
import { cabecalho } from './comum';

// Números medidos no legado e na nova API; a fonte de cada um é o backend/DECISOES.md.
export const CONSULTAS = [
  ['Reuniões', 61, 1],
  ['Dashboard', 96, 4],
  ['PIAPs', 45, 3],
  ['Escalonamentos', 28, 1],
  ['Resumo', 28, 9],
] as const;

export const LATENCIA = [
  ['Reuniões', 88, 0.5],
  ['Dashboard', 149, 1],
  ['PIAPs', 82, 0.5],
  ['Escalonamentos', 68, 0.5],
  ['Resumo', 51, 0.5],
] as const;

export const CARGA = [
  ['Reuniões', 15846, 2, '102 de 21.748'],
  ['Dashboard', 2214, 12, '0 de 33.667'],
  ['PIAPs', 9747, 2, '0 de 33.489'],
  ['Escalonamentos', 18430, 1, '0 de 33.603'],
  ['Resumo', 4114, 6, '0 de 33.684'],
] as const;

const CORRECOES = [
  ['Semáforo do OEE no resumo', 'OEE entre 75 e 85 saía verde no resumo e amarelo no dashboard: 4.550 medições. Agora as duas telas usam a mesma regra.'],
  ['Medições escondidas', 'O dashboard lia 8 medições por dia sem ordem; 36.759 nunca apareciam. Agora vêm todas, ordenadas.'],
  ['Dias que eram linhas', '“dias=10” trazia 10 snapshots, 2 a 4 dias. Agora são os 10 dias mais recentes com dados.'],
  ['Meta ambígua', 'Prioridade fixa DIA, MES, TRIMESTRE, ANO e, no mesmo tipo, a mais recente; sem meta, a do cadastro.'],
  ['Resumo sem meta', 'A especificação pede meta por indicador; agora ela vem, com o tipo de período.'],
  ['Pauta fora de ordem', 'Pilares agora seguem a ordem do cadastro.'],
  ['500 por entrada inválida', 'Ids fora da faixa e filtros inválidos agora são 400, com os valores aceitos.'],
  ['Detalhe interno vazando', 'O 500 do legado expunha a mensagem da exceção. Agora só leva um request_id.'],
  ['Pool desligado', 'Uma conexão por consulta derrubava o legado sob carga. Agora há pool com teto e timeouts.'],
] as const;

function barras(linhas: readonly (readonly [string, number, number])[], unidade: string, legenda: [string, string]): string {
  const max = Math.max(...linhas.map((l) => l[1]));
  return `<div class="barras">${linhas
    .map(
      ([nome, antes, depois]) => `<div class="barra-par"><b>${esc(nome)}</b>
<span class="b-antes"><i style="width:${((antes / max) * 70).toFixed(1)}%"></i>${legenda[0]} ${numero(antes)}${unidade}</span>
<span class="b-depois"><i style="width:${Math.max((depois / max) * 70, 0.8).toFixed(1)}%"></i>${legenda[1]} ${depois < 1 ? `&lt; 1` : numero(depois)}${unidade}</span></div>`,
    )
    .join('')}</div>`;
}

export function telaEntrega(): string {
  return `${cabecalho('Desempenho', 'O legado comparado à nova API: consultas, latência, carga e o que foi corrigido. Os números vêm do backend/DECISOES.md.')}
<section class="numeros">
<div><b>200</b><span>testes no backend: 160 unitários e 40 de integração contra um PostgreSQL real</span></div>
<div><b>94%</b><span>das linhas cobertas pelos unitários; 100% nas regras de domínio</span></div>
<div><b>9</b><span>índices criados por migração, cada um ligado a uma consulta</span></div>
<div><b>0</b><span>erros da nova API com 20 conexões simultâneas</span></div>
</section>
<div class="duas">
<section><h2>Consultas ao banco por requisição</h2><p class="nota">Página padrão de cada rota. O legado faz uma consulta por item e por relação.</p>${barras(CONSULTAS, '', ['legado', 'nova'])}</section>
<section><h2>Uma requisição por vez, p50</h2><p class="nota">Uma conexão, 8 s por rota, ids variados.</p>${barras(LATENCIA, ' ms', ['legado', 'nova'])}</section>
</div>
<section><h2>Sob carga: 20 conexões por 8 s</h2>
<div class="rolagem"><table class="tabela"><thead><tr><th>Rota</th><th class="num">Nova, req/s</th><th class="num">Nova, p99</th><th class="num">Legado, respostas 200</th></tr></thead><tbody>
${CARGA.map(([r, rps, p99, leg]) => `<tr><td>${r}</td><td class="num">${numero(rps)}</td><td class="num">${p99} ms</td><td class="num">${leg}</td></tr>`).join('')}
</tbody></table></div>
<p class="nota">Sem pool, o legado abre uma conexão TCP por consulta, esgota as portas locais e responde 500 até uns 20 s depois de a carga parar. Mesmo Mac, PostgreSQL 16 em Docker: os números comparam as duas versões, não medem capacidade de produção.</p></section>
<section><h2>O que o legado fazia errado, e foi corrigido</h2><ol class="correcoes">${CORRECOES.map(([t, d]) => `<li><b>${esc(t)}</b><span>${esc(d)}</span></li>`).join('')}</ol></section>
<section><h2>Como rodar</h2><pre class="bloco-cod">PGR_DB_PORT=55432 ./scripts/carga.sh
cd backend &amp;&amp; npm ci &amp;&amp; npm run build &amp;&amp; npm run db:migrate &amp;&amp; npm start
cd frontend &amp;&amp; npm ci &amp;&amp; npm run dev     # http://localhost:5173</pre></section>`;
}
