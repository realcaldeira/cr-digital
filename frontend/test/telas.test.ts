import { describe, expect, it } from 'vitest';
import { contagemSemaforo, telaDashboard, ultimaPorIndicador } from '../src/views/dashboard';
import { telaEntrega } from '../src/views/entrega';
import { graficoLinha, pontosDe } from '../src/views/grafico';
import { cartaoPiap, linhaEscalonamento, listaEscalonamentos, listaPiaps } from '../src/views/ocorrencias';
import { telaPainel } from '../src/views/painel';
import { filtrosReunioes, linhaReuniao, listaReunioes } from '../src/views/reunioes';
import { telaResumo } from '../src/views/resumo';
import { degraus, maisItens, metricas } from '../src/views/comum';
import { dashboard, escalonamento, pagina, piap, reuniao, resumo } from './fixtures';

const dom = (html: string) => {
  const div = document.createElement('div');
  div.innerHTML = html;
  return div;
};

describe('dashboard', () => {
  it('pega a medição mais recente de cada indicador, mesmo de dias diferentes', () => {
    const u = ultimaPorIndicador(dashboard);
    expect(u.get('Delay')?.medicao_id).toBe(10);
    expect(u.get('OEE')?.periodo).toBe('2026-03-09');
    expect(u.has('Speed Loss')).toBe(false);
  });

  it('desenha KPIs, um gráfico por indicador, medições por dia e snapshots', () => {
    const t = dom(telaDashboard(dashboard));
    expect(t.querySelector('h1')?.textContent).toBe('Unidade Industrial Alfa · PL-01');
    expect(t.querySelectorAll('.kpi-tile')).toHaveLength(4);
    expect(t.querySelectorAll('figure.graf')).toHaveLength(4);
    expect(t.querySelectorAll('details.dia')).toHaveLength(2);
    expect(t.querySelector('details.dia')?.hasAttribute('open')).toBe(true);
    expect(t.textContent).toContain('override');
    expect(t.textContent).toContain('recalculado');
    expect(t.querySelector('.metricas')?.textContent).toBe('3 ms · 4 consultas SQL');
  });

  it('conta os semáforos do dia', () => {
    expect(dom(contagemSemaforo(dashboard.kpis_por_dia[0]!.kpis)).textContent).toBe('0 verdes1 amarelos1 vermelhos');
  });
});

describe('gráfico', () => {
  it('ordena os snapshots no tempo e coloca a meta na escala', () => {
    const pontos = pontosDe(dashboard.snapshots, (s) => s.delay);
    expect(pontos.map((p) => p.rotulo)).toEqual(['09/03', '10/03']);
    const g = dom(graficoLinha(pontos, { titulo: 'Delay', unidade: '%', meta: 8, maiorMelhor: false }));
    const pts = [...g.querySelectorAll<HTMLElement>('.ponto')];
    expect(pts.map((p) => p.dataset.dica)).toEqual(['09/03: 9%', '10/03: 6%']);
    expect(pts[0]!.style.left).toBe('0%');
    expect(pts[1]!.style.left).toBe('100%');
    const topo = (el: HTMLElement) => parseFloat(el.style.top);
    expect(topo(pts[0]!)).toBeLessThan(topo(g.querySelector<HTMLElement>('.meta')!)); // 9 acima da meta 8
    expect(g.textContent).toContain('quanto menor, melhor');
  });

  it('pula valores nulos e trata série vazia', () => {
    const pontos = pontosDe(dashboard.snapshots, (s) => s.waste);
    expect(dom(graficoLinha(pontos, { titulo: 'Waste', unidade: '%', meta: null, maiorMelhor: false })).querySelectorAll('.ponto')).toHaveLength(1);
    expect(graficoLinha([], { titulo: 'X', unidade: '', meta: null, maiorMelhor: true })).toContain('Sem valores');
    expect(graficoLinha([{ rotulo: 'a', valor: 5 }], { titulo: 'X', unidade: '', meta: null, maiorMelhor: true })).toContain('left:50.00%');
  });
});

describe('painel', () => {
  it('conta plantas no vermelho e mostra erro de planta sem derrubar o resto', () => {
    const t = dom(
      telaPainel(
        [
          { plantaId: 1, dashboard, erro: null },
          { plantaId: 2, dashboard: null, erro: 'Planta não encontrada' },
        ],
        { status: 'ok', servico: 'api', banco: 'postgres' },
        'ao-vivo',
      ),
    );
    expect(t.querySelector('h1')?.textContent).toBe('1 de 1 plantas com indicador no vermelho');
    expect(t.querySelector('.planta-alerta a')?.getAttribute('data-ir')).toBe('dashboard-1');
    expect(t.querySelector('.planta-erro')?.textContent).toContain('Planta não encontrada');
    expect(t.textContent).toContain('OEE em 09/03'); // medição de dia anterior é sinalizada
    expect(t.textContent).toContain('API e banco no ar');
  });
  it('indicador sem medição na janela diz isso, em vez de parecer sem faixa', () => {
    const t = dom(telaPainel([{ plantaId: 1, dashboard, erro: null }], null, 'ao-vivo'));
    const speedLoss = [...t.querySelectorAll('.planta li')].find((li) => li.textContent!.startsWith('Speed Loss'))!;
    expect(speedLoss.textContent).toContain('Sem medição em 7 dias');
  });

  it('diz quando são dados gravados', () => {
    expect(telaPainel([], { status: 'ok', servico: 'api', banco: 'postgres' }, 'amostra')).toContain('Amostra gravada da API');
    expect(telaPainel([], null, 'ao-vivo')).toContain('API fora do ar');
    expect(telaPainel([], { status: 'erro', servico: 'api', banco: 'offline' }, 'ao-vivo')).toContain('Banco fora do ar');
  });
});

describe('reuniões', () => {
  it('linha com data, nível, presença e contadores, apontando para o resumo', () => {
    const t = dom(linhaReuniao(reuniao));
    expect(t.querySelector('a')?.getAttribute('data-ir')).toBe('reuniao-7');
    expect(t.textContent).toContain('13 fev 2026');
    expect(t.textContent).toContain('Beta (PL-02)');
    expect(t.textContent).toContain('3/4 presentes');
    expect(t.querySelector<HTMLElement>('.barra i')?.style.width).toBe('75%');
    expect(t.querySelector('.contadores .alerta')?.textContent).toContain('2');
  });
  it('lista vazia e filtros marcados', () => {
    expect(listaReunioes(pagina([]))).toContain('Nenhuma reunião');
    const f = dom(filtrosReunioes({ plantaId: 3, nivel: 'N2', turno: 'B' }));
    expect(f.querySelector<HTMLSelectElement>('[name=plantaId]')!.value).toBe('3');
    expect(f.querySelector<HTMLSelectElement>('[name=nivel]')!.value).toBe('N2');
    expect(f.querySelector<HTMLSelectElement>('[name=turno]')!.value).toBe('B');
  });
});

describe('resumo', () => {
  it('mostra presença, pauta, indicadores, planos e participantes', () => {
    const t = dom(telaResumo(resumo));
    expect(t.querySelector('h1')?.textContent).toBe('Reunião 2 · N2 · Coordenação');
    expect(t.querySelector('.faixa-resumo')?.textContent).toContain('3/4');
    expect(t.querySelectorAll('.pilares li')).toHaveLength(2);
    expect(t.querySelector<HTMLElement>('.pilares .barra i')?.style.width).toBe('100%');
    expect(t.querySelector('.ind')?.textContent).toContain('override do gestor; medido 7,05');
    expect(t.querySelectorAll('.cartao-fechado')).toHaveLength(1);
    expect(t.querySelector('.pessoas .ausente')?.textContent).toContain('ausente');
    expect(t.textContent).toContain('Nenhuma anomalia registrada');
    expect(t.textContent).toContain('Sem comentários');
  });
});

describe('valores da API em atributos', () => {
  const ataque = 'x" onmouseover="alert(1)';

  it('semáforo desconhecido no resumo vira a classe "nulo"', () => {
    const indicadores = [{ ...resumo.indicadores[0]!, semaforo: ataque as never }];
    const artigo = dom(telaResumo({ ...resumo, indicadores })).querySelector('.ind')!;
    expect(artigo.getAttribute('onmouseover')).toBeNull();
    expect(artigo.className).toBe('ind ind-nulo');
  });

  it('id que não é número não sai do atributo', () => {
    const link = dom(linhaReuniao({ ...reuniao, id: ataque as unknown as number })).querySelector('a')!;
    expect(link.getAttribute('onmouseover')).toBeNull();
    expect(link.dataset.ir).toBe(`reuniao-${ataque}`);
    const piapLink = dom(cartaoPiap({ ...piap, reuniao_id: ataque as unknown as number })).querySelector('footer a')!;
    expect(piapLink.getAttribute('onmouseover')).toBeNull();
  });
});

describe('PIAPs e escalonamentos', () => {
  it('status desconhecido não vira atributo nem classe', () => {
    const t = dom(cartaoPiap({ ...piap, status: 'x" onmouseover="alert(1)' }));
    const li = t.querySelector('li')!;
    expect(li.getAttribute('onmouseover')).toBeNull();
    expect(li.className).toBe('cartao piap piap-outro');
    expect(dom(cartaoPiap(piap)).querySelector('li')!.className).toBe('cartao piap piap-em_tratativa');
  });

  it('escapa texto da API em vez de executar', () => {
    const t = dom(cartaoPiap(piap));
    expect(t.querySelector('script')).toBeNull();
    expect(t.querySelector('h3')?.textContent).toBe('<script>alert(1)</script>');
    expect(t.textContent).toContain('Top 3');
    expect(t.textContent).toContain('Suporte solicitado');
    expect(t.textContent).toContain('Autor desconhecido');
    expect(t.querySelector('[data-ir]')?.getAttribute('data-ir')).toBe('reuniao-7');
  });
  it('degraus marcam origem e destino', () => {
    const t = dom(degraus('N2', 'N4'));
    expect(t.querySelector('.origem')?.textContent).toBe('N2');
    expect(t.querySelector('.destino')?.textContent).toBe('N4');
  });
  it('escalonamento mostra a subida anterior', () => {
    expect(dom(linhaEscalonamento(escalonamento)).textContent).toContain('depois de N3 → N4 (#4)');
    expect(dom(linhaEscalonamento({ ...escalonamento, escalonamento_anterior: null })).textContent).toContain('primeira subida');
    expect(listaEscalonamentos(pagina([]))).toContain('Nenhum escalonamento');
    expect(listaPiaps(pagina([]))).toContain('Nenhum PIAP');
  });
});

describe('comum e entrega', () => {
  it('métricas e paginação', () => {
    expect(metricas({ tempo_ms: 2, consultas_sql: 1 })).toContain('1 consulta SQL');
    expect(metricas(null)).toBe('');
    expect(maisItens(24)).toContain('data-cursor="24"');
    expect(maisItens(null)).toContain('Fim da lista');
  });
  it('a página de desempenho traz os números medidos', () => {
    const t = dom(telaEntrega());
    expect(t.querySelectorAll('.numeros div')).toHaveLength(4);
    expect(t.querySelectorAll('.barra-par')).toHaveLength(10);
    expect(t.querySelectorAll('.correcoes li')).toHaveLength(9);
  });
});
