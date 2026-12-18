import { data, esc, numero, ou, rotulo, selo, tendencia } from '../formato';
import type { Dashboard, Kpi, Snapshot } from '../tipos';
import { PLANTAS, cabecalho, metricas } from './comum';
import { graficoLinha, pontosDe } from './grafico';

export const KPIS = [
  { campo: 'delay', nome: 'Delay', maiorMelhor: false },
  { campo: 'speed_loss', nome: 'Speed Loss', maiorMelhor: false },
  { campo: 'waste', nome: 'Waste', maiorMelhor: false },
  { campo: 'oee', nome: 'OEE', maiorMelhor: true },
] as const satisfies readonly { campo: keyof Snapshot; nome: string; maiorMelhor: boolean }[];

export const OPCOES_DIAS = [3, 7, 10, 14] as const;

/** Medição mais recente de cada indicador, entre todas as do período. */
export function ultimaPorIndicador(d: Dashboard): Map<string, Kpi> {
  const mapa = new Map<string, Kpi>();
  for (const dia of d.kpis_por_dia) {
    for (const k of dia.kpis) {
      if (!k.nome) continue;
      const atual = mapa.get(k.nome);
      const maisRecente =
        !atual || (k.periodo ?? '') > (atual.periodo ?? '') || ((k.periodo ?? '') === (atual.periodo ?? '') && k.medicao_id > atual.medicao_id);
      if (maisRecente) mapa.set(k.nome, k);
    }
  }
  return mapa;
}

function metaDe(ultimas: Map<string, Kpi>, nome: string): number | null {
  return ultimas.get(nome)?.meta ?? null;
}

export function filtrosDashboard(plantaId: number, dias: number): string {
  return `<form class="filtros" data-form="dashboard">
<label>Planta<select name="plantaId">${PLANTAS.map((p) => `<option value="${p}"${p === plantaId ? ' selected' : ''}>Planta ${p}</option>`).join('')}</select></label>
<label>Período<select name="dias">${OPCOES_DIAS.map((n) => `<option value="${n}"${n === dias ? ' selected' : ''}>${n} dias com dados</option>`).join('')}</select></label>
</form>`;
}

function linhaKpi(k: Kpi): string {
  const override = k.override_valor !== null;
  return `<tr>
<td><b>${ou(k.nome)}</b></td>
<td class="num">${numero(k.real)}</td>
<td class="num">${override ? `<b>${numero(k.override_valor)}</b><small class="tag">override</small>` : '—'}</td>
<td class="num">${numero(k.meta)}<small> ${rotulo(k.tipo_periodo)}</small></td>
<td>${selo(k.semaforo)}</td>
<td class="fraco">${rotulo(k.origem)}</td>
</tr>`;
}

export function telaDashboard(d: Dashboard): string {
  const ultimas = ultimaPorIndicador(d);
  const titulo = `${d.planta.nome ?? `Planta ${d.planta.id}`}${d.planta.codigo ? ` · ${d.planta.codigo}` : ''}`;
  const resumoKpis = KPIS.map((k) => {
    const u = ultimas.get(k.nome);
    return `<div class="kpi-tile"><span>${esc(k.nome)}</span><b>${u ? numero(u.valor_efetivo) : '—'}<small>${u?.unidade === '%' ? '%' : ''}</small></b>${selo(u?.semaforo)}</div>`;
  }).join('');

  const graficos = KPIS.map((k) =>
    graficoLinha(
      pontosDe(d.snapshots, (s) => s[k.campo], (s) => `snapshot ${s.id}${s.recalculado ? ', recalculado' : ''}`),
      { titulo: k.nome, unidade: '%', meta: metaDe(ultimas, k.nome), maiorMelhor: k.maiorMelhor },
    ),
  ).join('');

  const dias = d.kpis_por_dia
    .map(
      (dia, i) => `<details class="dia"${i === 0 ? ' open' : ''}>
<summary><b>${data(dia.periodo)}</b><span>${dia.kpis.length} medições</span>${contagemSemaforo(dia.kpis)}</summary>
<div class="rolagem"><table class="tabela"><thead><tr><th>Indicador</th><th class="num">Real</th><th class="num">Override</th><th class="num">Meta</th><th>Semáforo</th><th>Origem</th></tr></thead>
<tbody>${dia.kpis.map(linhaKpi).join('')}</tbody></table></div>
</details>`,
    )
    .join('');

  const snaps = [...d.snapshots]
    .map(
      (s) => `<tr><td>${data(s.periodo)}</td><td class="num">${numero(s.delay)}</td><td class="num">${numero(s.speed_loss)}</td><td class="num">${numero(s.waste)}</td><td class="num">${numero(s.oee)}</td><td>${tendencia(s.tendencia)}${s.recalculado ? ' <small class="tag">recalculado</small>' : ''}</td></tr>`,
    )
    .join('');

  return `${cabecalho(titulo, `Últimos ${esc(d.dias)} dias com dados: ${d.snapshots.length} snapshots e ${d.kpis_por_dia.reduce((n, x) => n + x.kpis.length, 0)} medições.`, metricas(d))}
<section class="kpi-faixa" aria-label="Medição mais recente de cada indicador">${resumoKpis}</section>
<section class="graficos" aria-label="Evolução dos snapshots">${graficos || ''}</section>
<section><h2>Medições por dia</h2><p class="nota">Cor pelas faixas do cadastro do indicador; quando há override, ele vale no lugar do real.</p>${dias || '<p class="nota">Nenhuma medição no período.</p>'}</section>
<section><h2>Snapshots</h2><div class="rolagem"><table class="tabela"><thead><tr><th>Dia</th><th class="num">Delay</th><th class="num">Speed Loss</th><th class="num">Waste</th><th class="num">OEE</th><th>Tendência</th></tr></thead><tbody>${snaps}</tbody></table></div></section>`;
}

export function contagemSemaforo(kpis: Kpi[]): string {
  const n = { VERDE: 0, AMARELO: 0, VERMELHO: 0 };
  for (const k of kpis) if (k.semaforo) n[k.semaforo]++;
  return `<span class="contagem"><i class="c-verde">${n.VERDE} verdes</i><i class="c-amarelo">${n.AMARELO} amarelos</i><i class="c-vermelho">${n.VERMELHO} vermelhos</i></span>`;
}
