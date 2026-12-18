import { dataCurta, esc, numero } from '../formato';

export interface Ponto {
  rotulo: string; // dia, para o eixo e a dica
  valor: number | null;
  detalhe?: string; // texto extra da dica
}

export interface OpcoesGrafico {
  titulo: string;
  unidade: string;
  meta: number | null;
  maiorMelhor: boolean;
}

/**
 * Linha de um KPI ao longo dos snapshots. A linha é SVG esticado (viewBox 0..100), e os
 * pontos, a meta e os rótulos são HTML posicionados em %, para o texto não deformar e
 * o gráfico acompanhar a largura sem JavaScript de medição.
 */
export function graficoLinha(pontos: Ponto[], o: OpcoesGrafico): string {
  const validos = pontos.filter((p): p is Ponto & { valor: number } => p.valor !== null && Number.isFinite(p.valor));
  if (validos.length === 0) {
    return `<figure class="graf"><figcaption><b>${esc(o.titulo)}</b></figcaption><p class="graf-vazio">Sem valores no período.</p></figure>`;
  }
  const valores = validos.map((p) => p.valor).concat(o.meta === null ? [] : [o.meta]);
  let min = Math.min(...valores);
  let max = Math.max(...valores);
  const folga = (max - min || Math.abs(max) || 1) * 0.12;
  min -= folga;
  max += folga;
  const y = (v: number) => 100 - ((v - min) / (max - min)) * 100;
  const x = (i: number) => (pontos.length === 1 ? 50 : (i / (pontos.length - 1)) * 100);

  const indice = new Map(pontos.map((p, i) => [p, i]));
  const linha = validos.map((p) => `${x(indice.get(p)!).toFixed(2)},${y(p.valor).toFixed(2)}`).join(' ');
  const ultimo = validos[validos.length - 1]!;
  const sufixo = o.unidade === '%' ? '%' : o.unidade ? ` ${o.unidade}` : '';

  const pontosHtml = pontos
    .map((p, i) => {
      if (p.valor === null) return '';
      const dica = `${p.rotulo}: ${numero(p.valor)}${sufixo}${p.detalhe ? ` · ${p.detalhe}` : ''}`;
      return `<button type="button" class="ponto" style="left:${x(i).toFixed(2)}%;top:${y(p.valor).toFixed(2)}%" aria-label="${esc(dica)}" data-dica="${esc(dica)}"></button>`;
    })
    .join('');

  const meta =
    o.meta === null
      ? ''
      : `<div class="meta" style="top:${y(o.meta).toFixed(2)}%"></div>`;
  const legendaMeta = o.meta === null ? '' : `<small class="graf-meta"><i></i>meta ${numero(o.meta)}${esc(sufixo)}</small>`;

  const primeiroDia = pontos[0]?.rotulo ?? '';
  const ultimoDia = pontos[pontos.length - 1]?.rotulo ?? '';

  return `<figure class="graf">
<figcaption><b>${esc(o.titulo)}</b><span class="graf-atual">${numero(ultimo.valor)}${esc(sufixo)}<small> no último snapshot</small></span>${legendaMeta}<small>${o.maiorMelhor ? 'quanto maior, melhor' : 'quanto menor, melhor'}</small></figcaption>
<div class="area">${meta}<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${linha}" /></svg>${pontosHtml}</div>
<div class="eixo"><span>${esc(primeiroDia)}</span><span>${esc(ultimoDia)}</span></div>
</figure>`;
}

/** Ordena snapshots do mais antigo ao mais recente e gera os pontos de um campo. */
export function pontosDe<T extends { periodo: string; id: number }>(itens: T[], campo: (t: T) => number | null, detalhe?: (t: T) => string): Ponto[] {
  return [...itens]
    .sort((a, b) => a.periodo.localeCompare(b.periodo) || a.id - b.id)
    .map((t) => ({ rotulo: dataCurta(t.periodo), valor: campo(t), ...(detalhe ? { detalhe: detalhe(t) } : {}) }));
}
