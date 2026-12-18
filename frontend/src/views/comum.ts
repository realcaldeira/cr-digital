import { esc } from '../formato';
import type { Metricas } from '../tipos';

export const NIVEIS = ['N1', 'N2', 'N3', 'N4', 'N5'] as const;
export const NOMES_NIVEL: Record<string, string> = {
  N1: 'Operação',
  N2: 'Coordenação',
  N3: 'Gerência de área',
  N4: 'Gerência geral',
  N5: 'Diretoria',
};
export const TURNOS = [
  ['A', 'A · 6h às 14h'],
  ['B', 'B · 14h às 22h'],
  ['C', 'C · 22h às 6h'],
] as const;
export const STATUS_PIAP = ['ABERTO', 'EM_ANALISE', 'EM_TRATATIVA', 'CONCLUIDO'] as const;
export const PLANTAS = Array.from({ length: 12 }, (_, i) => i + 1);

export function cabecalho(titulo: string, subtitulo: string, extra = ''): string {
  return `<header class="pag-topo"><div><h1>${esc(titulo)}</h1><p>${subtitulo}</p></div>${extra}</header>`;
}

/** Selo com o custo da requisição, vindo da própria API. */
export function metricas(m: Partial<Metricas> | null | undefined): string {
  if (!m || typeof m.tempo_ms !== 'number') return '';
  const c = m.consultas_sql ?? 0;
  return `<p class="metricas" title="Medido pela API em cada resposta">${esc(m.tempo_ms)} ms · ${esc(c)} ${c === 1 ? 'consulta SQL' : 'consultas SQL'}</p>`;
}

export function carregando(texto = 'Carregando…'): string {
  return `<div class="estado" role="status"><span class="giro" aria-hidden="true"></span>${esc(texto)}</div>`;
}

export function erro(mensagem: string, detalhe = ''): string {
  return `<div class="estado estado-erro" role="alert"><b>Não deu para carregar.</b> ${esc(mensagem)}${detalhe ? `<br><small>${esc(detalhe)}</small>` : ''}</div>`;
}

export function vazio(texto: string): string {
  return `<div class="estado">${esc(texto)}</div>`;
}

export function opcoes(lista: readonly (readonly [string, string])[], atual: string | null | undefined, todas = 'Todos'): string {
  return (
    `<option value="">${esc(todas)}</option>` +
    lista.map(([v, t]) => `<option value="${esc(v)}"${v === atual ? ' selected' : ''}>${esc(t)}</option>`).join('')
  );
}

export function maisItens(cursor: number | null, rotulo = 'Carregar mais'): string {
  return cursor === null
    ? '<p class="fim-lista">Fim da lista.</p>'
    : `<button type="button" class="mais" data-acao="mais" data-cursor="${esc(cursor)}">${esc(rotulo)}</button>`;
}

/** Degraus N1→N5 com origem e destino marcados. */
export function degraus(origem: string | null, destino: string | null): string {
  return `<span class="degraus" aria-label="De ${esc(origem ?? '?')} para ${esc(destino ?? '?')}">${NIVEIS.map((n) => {
    const cls = n === origem ? ' origem' : n === destino ? ' destino' : '';
    return `<i class="d${cls}">${n}</i>`;
  }).join('')}</span>`;
}
