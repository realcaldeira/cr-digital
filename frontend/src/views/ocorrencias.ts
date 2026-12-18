import type { FiltroEscalonamentos, FiltroPiaps } from '../api';
import { dataHora, esc, ou, rotulo } from '../formato';
import type { EscalonamentoTrilha, Pagina, Piap } from '../tipos';
import { NIVEIS, NOMES_NIVEL, STATUS_PIAP, cabecalho, degraus, opcoes } from './comum';
import { comentarios } from './resumo';

export function filtrosPiaps(f: FiltroPiaps): string {
  return `<form class="filtros" data-form="piaps">
<label>Status<select name="status">${opcoes(STATUS_PIAP.map((s) => [s, s.replace('_', ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase())] as const), f.status)}</select></label>
<label class="check"><input type="checkbox" name="top3"${f.top3 ? ' checked' : ''}> Só Top 3</label>
</form>`;
}

function marcas(p: Piap): string {
  return [p.top3 && 'Top 3', p.go_and_see && 'Go and see', p.suporte_solicitado && 'Suporte solicitado']
    .filter(Boolean)
    .map((t, i) => `<span class="tag${i === 0 && p.top3 ? ' tag-forte' : ''}">${t}</span>`)
    .join('');
}

/** Classe CSS do status: só status conhecidos viram classe (o texto vem do banco). */
const classeStatus = (s: string | null) =>
  s && (STATUS_PIAP as readonly string[]).includes(s) ? s.toLowerCase() : 'outro';

export function cartaoPiap(p: Piap): string {
  return `<li class="cartao piap piap-${classeStatus(p.status)}">
<header><span class="status">${rotulo(p.status)}</span>${marcas(p)}<span class="fraco">#${esc(p.id)} · planta ${ou(p.planta_id)}</span></header>
<h3>${ou(p.problema)}</h3>
<dl><dt>Impacto</dt><dd>${ou(p.impacto)}</dd><dt>Ação imediata</dt><dd>${ou(p.acao_imediata)}</dd></dl>
<div class="cadeia">${p.escalonamentos.length ? p.escalonamentos.map((e) => degraus(e.nivel_origem, e.nivel_destino)).join('') : '<span class="nota">Não escalonado</span>'}</div>
<footer><span>${ou(p.criado_por?.nome, 'Autor desconhecido')}${p.criado_por?.cargo ? ` · ${esc(p.criado_por.cargo)}` : ''}</span><span>${dataHora(p.criado_em)}</span>
${p.reuniao_id ? `<a href="#reuniao-${esc(p.reuniao_id)}" data-ir="reuniao-${esc(p.reuniao_id)}">Reunião ${esc(p.reuniao_id)} →</a>` : ''}</footer>
<details><summary>${p.comentarios.length} comentário(s) mais recentes</summary>${comentarios(p.comentarios)}</details>
</li>`;
}

export function listaPiaps(p: Pagina<Piap>): string {
  return p.itens.length ? p.itens.map(cartaoPiap).join('') : '<li class="estado">Nenhum PIAP com esses filtros.</li>';
}

export function telaPiaps(f: FiltroPiaps): string {
  return `${cabecalho('PIAPs', 'Anomalias registradas nas reuniões, com a cadeia de escalonamento e os cinco comentários mais recentes de cada uma.', '<div data-metricas></div>')}
${filtrosPiaps(f)}
<ul class="cartoes cartoes-grade" data-lista></ul><div data-mais></div>`;
}

export function filtrosEscalonamentos(f: FiltroEscalonamentos): string {
  const niveis = NIVEIS.map((n) => [n, `${n} · ${NOMES_NIVEL[n]}`] as const);
  return `<form class="filtros" data-form="escalonamentos">
<label>Origem<select name="nivelOrigem">${opcoes(niveis, f.nivelOrigem)}</select></label>
<label>Destino<select name="nivelDestino">${opcoes(niveis, f.nivelDestino)}</select></label>
</form>`;
}

export function linhaEscalonamento(e: EscalonamentoTrilha): string {
  return `<li class="esc">
<span class="esc-niveis">${degraus(e.nivel_origem, e.nivel_destino)}<small>${ou(e.nivel_origem)} → ${ou(e.nivel_destino)}</small></span>
<span class="esc-texto"><b>${ou(e.piap_resumo?.problema, `PIAP ${e.piap_id ?? '?'}`)}</b><small>${ou(e.motivo)}</small></span>
<span class="esc-meta"><span class="status">${rotulo(e.piap_resumo?.status)}</span><small>${dataHora(e.criado_em)}</small>
<small>${e.escalonamento_anterior ? `depois de ${ou(e.escalonamento_anterior.nivel_origem)} → ${ou(e.escalonamento_anterior.nivel_destino)} (#${esc(e.escalonamento_anterior.id)})` : 'primeira subida'}</small></span>
</li>`;
}

export function listaEscalonamentos(p: Pagina<EscalonamentoTrilha>): string {
  return p.itens.length ? p.itens.map(linhaEscalonamento).join('') : '<li class="estado">Nenhum escalonamento com esses filtros.</li>';
}

export function telaEscalonamentos(f: FiltroEscalonamentos): string {
  return `${cabecalho('Escalonamentos', 'Cada subida de nível, com a subida anterior da mesma cadeia e o PIAP de origem.', '<div data-metricas></div>')}
${filtrosEscalonamentos(f)}
<ul class="lista-esc" data-lista></ul><div data-mais></div>`;
}
