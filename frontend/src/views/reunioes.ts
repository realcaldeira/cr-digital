import type { FiltroReunioes } from '../api';
import { data, duracao, esc, hora, nomeCurtoPlanta, ou, rotulo } from '../formato';
import type { Pagina, ReuniaoLista } from '../tipos';
import { NIVEIS, NOMES_NIVEL, PLANTAS, TURNOS, cabecalho, opcoes } from './comum';

export function filtrosReunioes(f: FiltroReunioes): string {
  return `<form class="filtros" data-form="reunioes">
<label>Planta<select name="plantaId">${opcoes(PLANTAS.map((p) => [String(p), `Planta ${p}`] as const), f.plantaId ? String(f.plantaId) : '', 'Todas')}</select></label>
<label>Nível<select name="nivel">${opcoes(NIVEIS.map((n) => [n, `${n} · ${NOMES_NIVEL[n]}`] as const), f.nivel)}</select></label>
<label>Turno<select name="turno">${opcoes(TURNOS, f.turno)}</select></label>
</form>`;
}

export function linhaReuniao(r: ReuniaoLista): string {
  const presenca = r.total_participantes ? Math.round((r.total_presentes / r.total_participantes) * 100) : 0;
  return `<li><a class="reuniao" href="#reuniao-${esc(r.id)}" data-ir="reuniao-${esc(r.id)}">
<span class="quando"><b>${data(r.data_reuniao)}</b><small>${ou(r.dia_semana)} · ${hora(r.inicio)}–${hora(r.fim)}</small></span>
<span class="onde"><span class="nivel">${ou(r.nivel)}</span><span>${nomeCurtoPlanta(r.planta_nome)}<small>#${esc(r.id)} · ${rotulo(r.status)} · ${duracao(r.campo_timer_segundos)}</small></span></span>
<span class="presenca" title="${esc(r.total_presentes)} de ${esc(r.total_participantes)} presentes"><span class="barra"><i style="width:${presenca}%"></i></span><small>${esc(r.total_presentes)}/${esc(r.total_participantes)} presentes</small></span>
<span class="contadores"><b class="${r.total_piaps ? 'alerta' : ''}">${esc(r.total_piaps)}<small>PIAPs</small></b><b class="${r.total_planos_abertos ? 'alerta' : ''}">${esc(r.total_planos_abertos)}<small>planos abertos</small></b></span>
</a></li>`;
}

export function listaReunioes(p: Pagina<ReuniaoLista>): string {
  if (p.itens.length === 0) return '<li class="estado">Nenhuma reunião com esses filtros.</li>';
  return p.itens.map(linhaReuniao).join('');
}

export function telaReunioes(f: FiltroReunioes): string {
  return `${cabecalho('Reuniões', 'Rituais de N1 a N5, com presença, PIAPs e planos ainda em aberto. Toque numa reunião para ver o resumo completo.', '<div data-metricas></div>')}
${filtrosReunioes(f)}
<ul class="lista-reunioes" data-lista></ul><div data-mais></div>`;
}

