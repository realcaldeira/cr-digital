import { classeSemaforo, data, dataHora, duracao, esc, hora, numero, ou, rotulo, selo } from '../formato';
import type { Comentario, Resumo } from '../tipos';
import { NOMES_NIVEL, cabecalho, degraus, metricas } from './comum';

export function comentarios(lista: Comentario[], vazio = 'Sem comentários.'): string {
  if (lista.length === 0) return `<p class="nota">${esc(vazio)}</p>`;
  return `<ol class="comentarios">${lista
    .map((c) => `<li><p>${ou(c.texto)}</p><small>${ou(c.autor, 'Autor desconhecido')} · ${dataHora(c.criado_em)}</small></li>`)
    .join('')}</ol>`;
}

function pilares(r: Resumo): string {
  const max = Math.max(1, ...r.pilares.map((p) => p.timer_segundos ?? 0));
  if (r.pilares.length === 0) return '<p class="nota">Nenhum pilar registrado.</p>';
  return `<ol class="pilares">${r.pilares
    .map(
      (p) => `<li><span class="pilar-nome"><b>${ou(p.descricao)}</b><small>${ou(p.observacao, '')}</small></span>
<span class="pilar-tempo"><span class="barra"><i style="width:${(((p.timer_segundos ?? 0) / max) * 100).toFixed(1)}%"></i></span><small>${duracao(p.timer_segundos)}</small></span></li>`,
    )
    .join('')}</ol>`;
}

function indicadores(r: Resumo): string {
  if (r.indicadores.length === 0) return '<p class="nota">Nenhum indicador medido nesta reunião.</p>';
  return `<div class="ind-grade">${r.indicadores
    .map((k) => {
      const override = k.override_valor !== null;
      return `<article class="ind ind-${classeSemaforo(k.semaforo)}">
<header><b>${ou(k.nome)}</b>${selo(k.semaforo)}</header>
<p class="ind-valor">${numero(k.valor_efetivo)}<small>${k.unidade === '%' ? '%' : ''}</small></p>
<p class="ind-meta">meta ${numero(k.meta)} <small>(${rotulo(k.tipo_periodo)})</small></p>
${override ? `<p class="ind-override">override do gestor; medido ${numero(k.real)}</p>` : `<p class="ind-override fraco">acumulado ${numero(k.acumulado)}</p>`}
</article>`;
    })
    .join('')}</div>`;
}

function planos(r: Resumo): string {
  if (r.planos_acao.length === 0) return '<p class="nota">Nenhum plano de ação.</p>';
  return `<ul class="cartoes">${r.planos_acao
    .map(
      (p) => `<li class="cartao${p.em_aberto ? '' : ' cartao-fechado'}">
<header><span class="status">${rotulo(p.status)}</span>${p.em_aberto ? '<span class="tag tag-forte">em aberto</span>' : '<span class="tag">encerrado</span>'}</header>
<p>${ou(p.descricao)}</p>
<footer><span>${ou(p.dono?.nome, 'Sem dono')}${p.dono?.cargo ? ` · ${esc(p.dono.cargo)}` : ''}</span><span>prazo ${data(p.prazo)}</span></footer>
${p.comentarios.length ? `<details><summary>${p.comentarios.length} comentário(s)</summary>${comentarios(p.comentarios)}</details>` : ''}
</li>`,
    )
    .join('')}</ul>`;
}

function piaps(r: Resumo): string {
  if (r.piaps.length === 0) return '<p class="nota">Nenhuma anomalia registrada.</p>';
  return `<ul class="cartoes">${r.piaps
    .map(
      (p) => `<li class="cartao">
<header><span class="status">${rotulo(p.status)}</span>${p.top3 ? '<span class="tag tag-forte">Top 3</span>' : ''}</header>
<p><b>${ou(p.problema)}</b></p><p class="fraco">${ou(p.impacto, '')}</p>
${p.escalonamentos.length ? `<div class="cadeia">${p.escalonamentos.map((e) => degraus(e.nivel_origem, e.nivel_destino)).join('')}</div>` : '<p class="nota">Sem escalonamento.</p>'}
</li>`,
    )
    .join('')}</ul>`;
}

export function telaResumo(r: Resumo): string {
  const re = r.reuniao;
  const planta = re.planta ? `${re.planta.nome ?? ''}${re.planta.codigo ? ` (${re.planta.codigo})` : ''}` : `Planta ${re.planta_id ?? '?'}`;
  const nivel = re.nivel ? `${re.nivel} · ${NOMES_NIVEL[re.nivel] ?? ''}` : 'Nível não informado';
  const pct = r.presenca.total ? Math.round((r.presenca.presentes / r.presenca.total) * 100) : 0;
  return `<p class="voltar"><a href="#reunioes" data-ir="reunioes">← Reuniões</a></p>
${cabecalho(`Reunião ${re.id} · ${nivel}`, `${esc(planta)} · ${data(re.data_reuniao)}, ${ou(re.dia_semana)}, ${hora(re.inicio)} às ${hora(re.fim)} · ${rotulo(re.status)}`, metricas(r))}
<section class="faixa-resumo">
<div><span>Presença</span><b>${esc(r.presenca.presentes)}/${esc(r.presenca.total)}</b><small>${pct}% · ${esc(r.presenca.ausentes)} ausente(s)</small></div>
<div><span>Tempo nos pilares</span><b>${duracao(r.tempo_total_pilares_segundos)}</b><small>cronômetro da reunião: ${duracao(re.campo_timer_segundos)}</small></div>
<div><span>Planos</span><b>${r.planos_acao.filter((p) => p.em_aberto).length}<small> de ${r.planos_acao.length}</small></b><small>em aberto</small></div>
<div><span>PIAPs</span><b>${r.piaps.length}</b><small>anomalias registradas</small></div>
</section>
${re.resumo_texto ? `<p class="sintese">${esc(re.resumo_texto)}</p>` : ''}
<div class="duas">
<section><h2>Pauta</h2>${pilares(r)}</section>
<section><h2>Participantes</h2><ul class="pessoas">${r.participantes
    .map(
      (p) => `<li class="${p.presente ? '' : 'ausente'}"><b>${ou(p.nome)}</b><small>${ou(p.cargo, '')}${p.papel ? ` · ${esc(p.papel)}` : ''}</small><span class="tag${p.presente ? '' : ' tag-forte'}">${p.presente ? 'presente' : 'ausente'}</span></li>`,
    )
    .join('')}</ul></section>
</div>
<section><h2>Indicadores da reunião</h2>${indicadores(r)}</section>
<div class="duas">
<section><h2>Planos de ação</h2>${planos(r)}</section>
<section><h2>PIAPs</h2>${piaps(r)}</section>
</div>
<section><h2>Comentários</h2>${comentarios(r.comentarios)}</section>`;
}
