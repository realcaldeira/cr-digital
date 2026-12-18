import { data, dataCurta, esc, numero, selo } from '../formato';
import type { Dashboard, Saude } from '../tipos';
import { KPIS, contagemSemaforo, ultimaPorIndicador } from './dashboard';

/**
 * Dias com dados lidos por planta. Um dia sozinho quase nunca tem os quatro indicadores;
 * com 3 dias ainda faltava indicador em algumas plantas. É a mesma janela padrão do dashboard.
 */
export const DIAS_PAINEL = 7;

export interface ResultadoPlanta {
  plantaId: number;
  dashboard: Dashboard | null;
  erro: string | null;
}

function cartaoPlanta(r: ResultadoPlanta): string {
  if (!r.dashboard) {
    return `<article class="planta planta-erro"><h3>Planta ${r.plantaId}</h3><p>${esc(r.erro ?? 'Sem dados')}</p></article>`;
  }
  const d = r.dashboard;
  const ultimas = ultimaPorIndicador(d);
  const dia = d.kpis_por_dia[0];
  const pior = KPIS.some((k) => ultimas.get(k.nome)?.semaforo === 'VERMELHO');
  const linhas = KPIS.map((k) => {
    const u = ultimas.get(k.nome);
    const antigo = u && dia && u.periodo !== dia.periodo ? `<small> em ${dataCurta(u.periodo)}</small>` : '';
    return `<li><span>${esc(k.nome)}${antigo}</span><b>${u ? numero(u.valor_efetivo, 1) : '—'}</b>${u ? selo(u.semaforo) : `<span class="selo selo-nulo">Sem medição em ${DIAS_PAINEL} dias</span>`}</li>`;
  }).join('');
  return `<article class="planta${pior ? ' planta-alerta' : ''}">
<a class="planta-link" href="#dashboard-${esc(d.planta.id)}" data-ir="dashboard-${esc(d.planta.id)}">
<header><span class="codigo">${esc(d.planta.codigo ?? `#${esc(d.planta.id)}`)}</span><h3>${esc((d.planta.nome ?? '').replace(/^Unidade Industrial\s+/i, '') || `Planta ${esc(d.planta.id)}`)}</h3></header>
<ul>${linhas}</ul>
<footer>${dia ? `${data(dia.periodo)} · ${contagemSemaforo(dia.kpis)}` : 'Sem medições recentes'}</footer>
</a></article>`;
}

export function telaPainel(plantas: ResultadoPlanta[], saude: Saude | null, modo: 'ao-vivo' | 'amostra'): string {
  const ok = plantas.filter((p) => p.dashboard);
  const todos = ok.flatMap((p) => p.dashboard!.kpis_por_dia[0]?.kpis ?? []);
  const vermelhas = ok.filter((p) => KPIS.some((k) => ultimaPorIndicador(p.dashboard!).get(k.nome)?.semaforo === 'VERMELHO')).length;
  const banco = modo === 'amostra' ? 'Amostra gravada da API, sem conexão ao vivo' : saude ? (saude.banco === 'postgres' ? 'API e banco no ar' : 'Banco fora do ar') : 'API fora do ar';

  return `<section class="heroi">
<div class="heroi-texto">
<p class="sobre">CR Digital · rotinas de excelência operacional</p>
<h1>${vermelhas ? `${vermelhas} de ${ok.length} plantas com indicador no vermelho` : `${ok.length} plantas sem indicador no vermelho`}</h1>
<p>Medição mais recente de Delay, Speed Loss, Waste e OEE em cada planta, com a cor pelas faixas do cadastro do indicador. Toque numa planta para ver a evolução.</p>
<p class="status-api"><i class="${modo === 'amostra' ? 'amostra' : saude?.banco === 'postgres' ? 'on' : 'off'}" aria-hidden="true"></i>${esc(banco)}</p>
</div>
<div class="heroi-total" aria-label="Medições do último dia">${contagemSemaforo(todos)}<span>${todos.length} medições no dia mais recente de cada planta</span></div>
</section>
<section class="plantas" aria-label="Plantas">${plantas.map(cartaoPlanta).join('')}</section>`;
}
