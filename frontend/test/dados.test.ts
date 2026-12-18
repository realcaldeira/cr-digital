import { describe, expect, it, vi } from 'vitest';
import { caminho, criarApi } from '../src/api';
import { ErroApi, fonteAmostra, fonteAoVivo, type Fonte } from '../src/fonte';
import { hashDa, lerRota } from '../src/rotas';
// @ts-expect-error script .mjs sem tipos
import { caminho as caminhoDoScript } from '../scripts/gerar-amostra.mjs';

describe('caminho', () => {
  it('ordena a query e descarta vazios, para a chave ser estável', () => {
    expect(caminho('/api/x', { turno: 'A', apos: null, nivel: 'N2', top3: false, plantaId: 3 })).toBe('/api/x?nivel=N2&plantaId=3&turno=A');
    expect(caminho('/api/x', { b: '', a: undefined })).toBe('/api/x');
    expect(caminho('/api/x', { status: 'EM ANALISE&x' })).toBe('/api/x?status=EM%20ANALISE%26x');
  });
});

describe('gerador da amostra', () => {
  it('grava com a mesma chave que a interface pede', () => {
    for (const p of [{}, { plantaId: 3, apos: 24, limite: 12 }, { top3: true, status: 'ABERTO', limite: 12 }, { dias: 7 }]) {
      expect(caminhoDoScript('/api/x', p)).toBe(caminho('/api/x', p));
    }
  });
});

describe('criarApi', () => {
  it('saude devolve o corpo do 503 (banco fora do ar) e repassa os outros erros', async () => {
    const corpo = { status: 'erro', servico: 'api', banco: 'offline' };
    const com = (status: number, json: unknown) =>
      criarApi(fonteAoVivo('', async () => new Response(JSON.stringify(json), { status })));
    expect(await com(503, corpo).saude()).toEqual(corpo);
    await expect(com(503, { erro: 'indisponível' }).saude()).rejects.toBeInstanceOf(ErroApi);
    await expect(com(500, corpo).saude()).rejects.toBeInstanceOf(ErroApi);
  });

  it('monta o caminho de cada rota com o limite da página', async () => {
    const pedidos: string[] = [];
    const fonte: Fonte = { modo: 'ao-vivo', buscar: async (c) => (pedidos.push(c), {}) as never };
    const api = criarApi(fonte);
    await api.saude();
    await api.reunioes({ plantaId: 2, nivel: null, apos: 24 });
    await api.resumo(9);
    await api.dashboard(3, 7);
    await api.piaps({ status: 'ABERTO', top3: true });
    await api.escalonamentos({ nivelOrigem: 'N1' });
    expect(pedidos).toEqual([
      '/health',
      '/api/reunioes?apos=24&limite=12&plantaId=2',
      '/api/reunioes/9/resumo',
      '/api/dashboard/3?dias=7',
      '/api/piaps?limite=12&status=ABERTO&top3=true',
      '/api/escalonamentos?limite=12&nivelOrigem=N1',
    ]);
  });
});

describe('fonteAoVivo', () => {
  const resposta = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status });

  it('devolve o JSON da API', async () => {
    const f = vi.fn(async () => resposta(200, { ok: 1 }));
    await expect(fonteAoVivo('http://api', f).buscar('/health')).resolves.toEqual({ ok: 1 });
    expect(f).toHaveBeenCalledWith('http://api/health', expect.anything());
  });
  it('transforma o {erro} da API em ErroApi com status e detalhes', async () => {
    const f = async () => resposta(400, { erro: 'turno inválido', valores_aceitos: ['A'] });
    const e = await fonteAoVivo('', f).buscar('/x').catch((x) => x);
    expect(e).toBeInstanceOf(ErroApi);
    expect(e).toMatchObject({ status: 400, message: 'turno inválido', detalhes: { valores_aceitos: ['A'] } });
  });
  it('erro sem corpo JSON e falha de rede viram mensagens legíveis', async () => {
    await expect(fonteAoVivo('', async () => new Response('x', { status: 502 })).buscar('/x')).rejects.toThrow('Erro 502');
    await expect(fonteAoVivo('', async () => { throw new TypeError('fetch failed'); }).buscar('/x')).rejects.toThrow('porta 3300');
  });
});

describe('fonteAmostra', () => {
  const amostra = { gerado_em: '2026-12-18', respostas: { '/health': { status: 'ok' } } };
  it('responde o que foi gravado', async () => {
    await expect(fonteAmostra(amostra).buscar('/health')).resolves.toEqual({ status: 'ok' });
  });
  it('avisa quando a combinação não está na amostra', async () => {
    await expect(fonteAmostra(amostra).buscar('/api/x')).rejects.toMatchObject({ status: 404, message: expect.stringContaining('amostra') });
  });
});

describe('rotas', () => {
  it.each([
    ['', { tela: 'painel' }],
    ['#reunioes', { tela: 'reunioes' }],
    ['#reuniao-42', { tela: 'reuniao', id: 42 }],
    ['#dashboard-3', { tela: 'dashboard', id: 3 }],
    ['#reuniao-0', { tela: 'painel' }],
    ['#qualquer', { tela: 'painel' }],
    ['#/reunioes', { tela: 'painel' }],
  ])('%s', (hash, rota) => expect(lerRota(hash)).toEqual(rota));

  it('gera hashes simples, sem barra nem query', () => {
    expect(hashDa({ tela: 'painel' })).toBe('');
    expect(hashDa({ tela: 'piaps' })).toBe('#piaps');
    expect(hashDa({ tela: 'reuniao', id: 9 })).toBe('#reuniao-9');
  });
});
