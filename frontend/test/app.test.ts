import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dashboard, pagina, reuniao, resumo } from './fixtures';

// Sobe a aplicação inteira no jsdom com fetch falso e navega pelas telas.
const respostas: Record<string, unknown> = {};
const atrasos: Record<string, number> = {}; // ms até a resposta chegar
const pedidos: string[] = [];

const espera = () => new Promise((r) => setTimeout(r, 5));
async function ate(cond: () => boolean) {
  for (let i = 0; i < 200 && !cond(); i++) await espera();
}

beforeEach(async () => {
  document.body.innerHTML = `<nav class="menu"><a data-tela="reunioes"></a></nav><p id="aviso" hidden></p><main id="app"></main>`;
  for (let p = 1; p <= 12; p++) respostas[`/api/dashboard/${p}?dias=7`] = { ...dashboard, planta: { ...dashboard.planta, id: p } };
  respostas['/health'] = { status: 'ok', servico: 'api', banco: 'postgres' };
  respostas['/api/reunioes?limite=12'] = pagina([reuniao], 7);
  respostas['/api/reunioes?apos=7&limite=12'] = pagina([{ ...reuniao, id: 8 }], null);
  respostas['/api/reunioes/7/resumo'] = resumo;
  vi.stubGlobal('fetch', async (url: string) => {
    pedidos.push(url);
    if (atrasos[url]) await new Promise((r) => setTimeout(r, atrasos[url]));
    if (url in respostas) return new Response(JSON.stringify(respostas[url]));
    return new Response(JSON.stringify({ erro: 'Reunião não encontrada' }), { status: 404 });
  });
  vi.stubGlobal('scrollTo', () => undefined);
  location.hash = '';
  vi.resetModules();
  await import('../src/main');
  // espera a tela inicial assentar (inclui o hashchange do reset acima)
  await ate(() => document.querySelectorAll('#app .planta').length === 12);
  await espera();
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const k of Object.keys(atrasos)) delete atrasos[k];
});

const app = () => document.getElementById('app')!;
const clicar = (seletor: string) => app().querySelector<HTMLElement>(seletor)!.click();

describe('aplicação', () => {
  it('abre no painel com as 12 plantas', async () => {
    await ate(() => app().querySelectorAll('.planta').length === 12);
    expect(app().querySelectorAll('.planta')).toHaveLength(12);
    expect(pedidos).toContain('/health');
  });

  it('navega da planta para o dashboard, e da lista de reuniões para o resumo, com paginação', async () => {
    await ate(() => !!app().querySelector('.planta a'));
    respostas['/api/dashboard/1?dias=7'] = dashboard;
    clicar('.planta a');
    await ate(() => !!app().querySelector('.kpi-faixa'));
    expect(app().querySelector('h1')?.textContent).toContain('Alfa');

    window.dispatchEvent(new CustomEvent('rota', { detail: { tela: 'reunioes' } }));
    await ate(() => !!app().querySelector('.reuniao'));
    expect(document.querySelector('nav a')?.getAttribute('aria-current')).toBe('page');
    clicar('[data-acao="mais"]');
    await ate(() => app().querySelectorAll('.reuniao').length === 2);
    expect(app().textContent).toContain('Fim da lista');

    clicar('.reuniao');
    await ate(() => !!app().querySelector('.faixa-resumo'));
    expect(app().querySelector('h1')?.textContent).toContain('Reunião 2');
  });

  it('mostra o erro da API sem quebrar a tela', async () => {
    window.dispatchEvent(new CustomEvent('rota', { detail: { tela: 'reuniao', id: 999 } }));
    await ate(() => !!app().querySelector('.estado-erro'));
    expect(app().querySelector('.estado-erro')?.textContent).toContain('Reunião não encontrada');
    expect(app().querySelector('[data-ir="reunioes"]')).not.toBeNull();
  });

  it('um filtro troca a consulta', async () => {
    window.dispatchEvent(new CustomEvent('rota', { detail: { tela: 'reunioes' } }));
    await ate(() => !!app().querySelector('.reuniao'));
    respostas['/api/reunioes?limite=12&nivel=N2'] = pagina([], null);
    const sel = app().querySelector<HTMLSelectElement>('[name=nivel]')!;
    sel.value = 'N2';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    await ate(() => app().textContent!.includes('Nenhuma reunião'));
    expect(pedidos).toContain('/api/reunioes?limite=12&nivel=N2');
  });

  it('a resposta de um filtro antigo que chega por último não sobrescreve a lista', async () => {
    window.dispatchEvent(new CustomEvent('rota', { detail: { tela: 'reunioes' } }));
    await ate(() => !!app().querySelector('.reuniao'));
    respostas['/api/reunioes?limite=12&nivel=N1'] = pagina([{ ...reuniao, id: 41, nivel: 'N1' }], null);
    respostas['/api/reunioes?limite=12&nivel=N3'] = pagina([{ ...reuniao, id: 43, nivel: 'N3' }], null);
    atrasos['/api/reunioes?limite=12&nivel=N1'] = 60;
    const sel = app().querySelector<HTMLSelectElement>('[name=nivel]')!;
    for (const nivel of ['N1', 'N3']) {
      sel.value = nivel;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    await new Promise((r) => setTimeout(r, 120)); // as duas respostas já chegaram, a de N1 por último
    const ids = [...app().querySelectorAll('[data-lista] [data-ir^="reuniao-"]')].map((a) => a.getAttribute('data-ir'));
    expect(ids).toEqual(['reuniao-43']);
  });

  it('"Carregar mais" que falha mantém a lista e deixa tentar de novo', async () => {
    window.dispatchEvent(new CustomEvent('rota', { detail: { tela: 'reunioes' } }));
    await ate(() => !!app().querySelector('[data-acao="mais"]'));
    const segundaPagina = respostas['/api/reunioes?apos=7&limite=12'];
    delete respostas['/api/reunioes?apos=7&limite=12']; // a API falha nesta chamada
    clicar('[data-acao="mais"]');
    await ate(() => !!app().querySelector('[data-mais] .estado-erro'));
    expect(app().querySelectorAll('.reuniao')).toHaveLength(1);
    const botao = app().querySelector<HTMLButtonElement>('[data-mais] [data-acao="mais"]')!;
    expect(botao.textContent).toBe('Tentar de novo');
    expect(botao.dataset.cursor).toBe('7');

    respostas['/api/reunioes?apos=7&limite=12'] = segundaPagina;
    botao.click();
    await ate(() => app().querySelectorAll('.reuniao').length === 2);
    expect(app().querySelector('[data-mais] .estado-erro')).toBeNull();
  });

  it('página pedida em "Carregar mais" não entra na lista depois de trocar o filtro', async () => {
    window.dispatchEvent(new CustomEvent('rota', { detail: { tela: 'reunioes' } }));
    await ate(() => !!app().querySelector('[data-acao="mais"]'));
    atrasos['/api/reunioes?apos=7&limite=12'] = 60;
    respostas['/api/reunioes?limite=12&nivel=N3'] = pagina([{ ...reuniao, id: 43, nivel: 'N3' }], null);
    clicar('[data-acao="mais"]');
    const sel = app().querySelector<HTMLSelectElement>('[name=nivel]')!;
    sel.value = 'N3';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 120));
    const ids = [...app().querySelectorAll('[data-lista] [data-ir^="reuniao-"]')].map((a) => a.getAttribute('data-ir'));
    expect(ids).toEqual(['reuniao-43']);
  });
});
