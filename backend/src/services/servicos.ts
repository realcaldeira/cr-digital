import type { Consultavel } from '../db/pool.js';
import { extrairTendencia } from '../domain/indicadores.js';
import { planoEmAberto } from '../domain/rotina.js';
import { naoEncontrado } from '../http/erros.js';
import { buscarPlanta, diasESnapshots } from '../repositories/dashboard.js';
import {
  medicoesDaPlantaNosDias,
  medicoesDaReuniao,
  metasDaPlantaNosDias,
  metasDasMedicoesDaReuniao,
} from '../repositories/indicadores.js';
import {
  comentariosDaReuniaoEPlanos,
  comentariosRecentes,
  escalonamentosDaReuniao,
  escalonamentosDosPiaps,
  listarPiaps,
  listarTrilha,
  piapsDaReuniao,
  type FiltroEscalonamentos,
  type FiltroPiaps,
  type LinhaComentario,
  type LinhaEscalonamento,
} from '../repositories/ocorrencias.js';
import { listarReunioes, type FiltroReunioes } from '../repositories/reunioes.js';
import { buscarReuniao, participantes, pilares, planos } from '../repositories/resumo.js';
import { detalharKpi, indexarMetas, type KpiDetalhado } from './kpis.js';

export interface Pagina<T> {
  /** Quantidade de itens nesta página (mesmo significado do legado). */
  total: number;
  /** Passe em ?apos= para obter a página seguinte; null quando não há mais itens. */
  proximo_cursor: number | null;
  itens: T[];
}

/** Recebe limite + 1 linhas e decide se há próxima página. */
export function paginar<L extends { id: number }, T>(linhas: L[], limite: number, mapear: (linha: L) => T): Pagina<T> {
  const temMais = linhas.length > limite;
  const pagina = temMais ? linhas.slice(0, limite) : linhas;
  const itens = pagina.map(mapear);
  return { total: itens.length, proximo_cursor: temMais ? (pagina.at(-1)?.id ?? null) : null, itens };
}

function agrupar<T, K>(itens: readonly T[], chave: (item: T) => K): Map<K, T[]> {
  const grupos = new Map<K, T[]>();
  for (const item of itens) {
    const k = chave(item);
    const lista = grupos.get(k);
    if (lista) lista.push(item);
    else grupos.set(k, [item]);
  }
  return grupos;
}

const bool = (valor: boolean | null) => valor === true;

// ---------------------------------------------------------------------------
// GET /api/reunioes
// ---------------------------------------------------------------------------
export async function listarReunioesComResumo(db: Consultavel, filtro: FiltroReunioes) {
  const linhas = await listarReunioes(db, filtro);
  return paginar(linhas, filtro.limite, (r) => ({
    id: r.id,
    planta_id: r.planta_id,
    planta_nome:
      r.planta_nome !== null
        ? `${r.planta_nome} (${r.planta_codigo ?? 'N/A'})`
        : r.planta_id !== null
          ? `Unidade #${r.planta_id}`
          : null,
    nivel: r.nivel,
    data_reuniao: r.data_reuniao,
    dia_semana: r.dia_semana,
    inicio: r.inicio,
    fim: r.fim,
    status: r.status,
    campo_timer_segundos: r.campo_timer_segundos ?? 0,
    resumo_texto: r.resumo_texto,
    total_participantes: r.total_participantes,
    total_presentes: r.total_presentes,
    total_piaps: r.total_piaps,
    total_planos_abertos: r.total_planos_abertos,
  }));
}

// ---------------------------------------------------------------------------
// GET /api/dashboard/:plantaId
// ---------------------------------------------------------------------------
export async function montarDashboard(db: Consultavel, plantaId: number, dias: number) {
  const [planta, { periodos, snapshots }] = await Promise.all([buscarPlanta(db, plantaId), diasESnapshots(db, plantaId, dias)]);
  if (planta === null) throw naoEncontrado('Planta não encontrada');

  // Cada dia é consultado uma vez, mesmo com vários snapshots no mesmo dia. Os dias
  // incluem os que têm medição e nenhum snapshot.
  const [medicoes, metas] = await Promise.all([
    medicoesDaPlantaNosDias(db, plantaId, periodos),
    metasDaPlantaNosDias(db, plantaId, periodos),
  ]);
  const indiceMetas = indexarMetas(metas);
  const kpisPorDia = new Map<string, KpiDetalhado[]>();
  for (const [periodo, linhas] of agrupar(medicoes, (m) => m.periodo)) {
    if (periodo !== null) kpisPorDia.set(periodo, linhas.map((linha) => detalharKpi(linha, indiceMetas)));
  }

  return {
    planta: { id: planta.id, nome: planta.nome, codigo: planta.codigo },
    dias,
    // Snapshots do mesmo dia compartilham as medições do dia: elas vão uma vez só em
    // kpis_por_dia, em vez de repetidas dentro de cada snapshot (até 11 snapshots/dia).
    snapshots: snapshots.map((s) => ({
      id: s.id,
      planta_id: s.planta_id,
      periodo: s.periodo,
      delay: s.delay,
      speed_loss: s.speed_loss,
      waste: s.waste,
      oee: s.oee,
      tendencia: extrairTendencia(s.kpi_json),
      recalculado: bool(s.recalculado),
    })),
    kpis_por_dia: periodos.map((periodo) => ({ periodo, kpis: kpisPorDia.get(periodo) ?? [] })),
  };
}

// ---------------------------------------------------------------------------
// GET /api/piaps
// ---------------------------------------------------------------------------
const escalonamentoDto = (e: LinhaEscalonamento) => ({
  id: e.id,
  nivel_origem: e.nivel_origem,
  nivel_destino: e.nivel_destino,
  campo_escalonado_id: e.campo_escalonado_id,
  motivo: e.motivo,
  criado_em: e.criado_em,
});

const comentarioDto = (c: LinhaComentario) => ({
  id: c.id,
  autor: c.autor_nome ?? 'N/A',
  texto: c.texto,
  criado_em: c.criado_em,
});

export const COMENTARIOS_POR_PIAP = 5;

export async function listarPiapsComCadeia(db: Consultavel, filtro: FiltroPiaps) {
  const linhas = await listarPiaps(db, filtro);
  const ids = linhas.slice(0, filtro.limite).map((p) => p.id);
  const [escalonamentos, comentarios] = await Promise.all([
    escalonamentosDosPiaps(db, ids),
    comentariosRecentes(db, 'PIAP', ids, COMENTARIOS_POR_PIAP),
  ]);
  const escPorPiap = agrupar(escalonamentos, (e) => e.piap_id);
  const comPorPiap = agrupar(comentarios, (c) => c.entidade_id);

  return paginar(linhas, filtro.limite, (p) => ({
    id: p.id,
    planta_id: p.planta_id,
    reuniao_id: p.reuniao_id,
    criado_por: p.autor_id !== null ? { id: p.autor_id, nome: p.autor_nome, cargo: p.autor_cargo } : null,
    problema: p.problema,
    impacto: p.impacto,
    acao_imediata: p.acao_imediata,
    top3: bool(p.top3),
    go_and_see: bool(p.go_and_see),
    suporte_solicitado: bool(p.suporte_solicitado),
    status: p.status,
    criado_em: p.criado_em,
    escalonamentos: (escPorPiap.get(p.id) ?? []).map(escalonamentoDto),
    comentarios: (comPorPiap.get(p.id) ?? []).map(comentarioDto),
  }));
}

// ---------------------------------------------------------------------------
// GET /api/escalonamentos
// ---------------------------------------------------------------------------
export async function listarTrilhaEscalonamentos(db: Consultavel, filtro: FiltroEscalonamentos) {
  const linhas = await listarTrilha(db, filtro);
  return paginar(linhas, filtro.limite, (e) => ({
    id: e.id,
    piap_id: e.piap_id,
    nivel_origem: e.nivel_origem,
    nivel_destino: e.nivel_destino,
    campo_escalonado_id: e.campo_escalonado_id,
    escalonamento_anterior:
      e.anterior_id !== null
        ? { id: e.anterior_id, nivel_origem: e.anterior_nivel_origem, nivel_destino: e.anterior_nivel_destino }
        : null,
    motivo: e.motivo,
    criado_em: e.criado_em,
    piap_resumo:
      e.piap_encontrado_id !== null
        ? { problema: e.piap_problema, status: e.piap_status, planta_id: e.piap_planta_id }
        : null,
  }));
}

// ---------------------------------------------------------------------------
// GET /api/reunioes/:id/resumo
// ---------------------------------------------------------------------------
export async function montarResumoReuniao(db: Consultavel, reuniaoId: number) {
  const reuniao = await buscarReuniao(db, reuniaoId);
  if (reuniao === null) throw naoEncontrado('Reunião não encontrada');

  // Blocos independentes: todos filtram por reuniao_id, então podem ir em paralelo.
  const [listaPresenca, listaPilares, medicoes, metas, listaPlanos, listaPiaps, escalonamentos, comentarios] =
    await Promise.all([
      participantes(db, reuniaoId),
      pilares(db, reuniaoId),
      medicoesDaReuniao(db, reuniaoId),
      metasDasMedicoesDaReuniao(db, reuniaoId),
      planos(db, reuniaoId),
      piapsDaReuniao(db, reuniaoId),
      escalonamentosDaReuniao(db, reuniaoId),
      comentariosDaReuniaoEPlanos(db, reuniaoId),
    ]);

  const indiceMetas = indexarMetas(metas);
  const escPorPiap = agrupar(escalonamentos, (e) => e.piap_id);
  const comentariosPlano = agrupar(
    comentarios.filter((c) => c.entidade_tipo === 'PLANO'),
    (c) => c.entidade_id,
  );

  const pilaresDto = listaPilares.map((p) => ({
    pilar_id: p.pilar_id,
    descricao: p.descricao ?? 'Pilar',
    ordem: p.ordem,
    timer_segundos: p.timer_segundos ?? 0,
    observacao: p.observacao ?? '',
  }));

  const presentes = listaPresenca.filter((p) => p.presente === true).length;

  return {
    reuniao: {
      id: reuniao.id,
      planta_id: reuniao.planta_id,
      planta: reuniao.planta_encontrada ? { nome: reuniao.planta_nome, codigo: reuniao.planta_codigo } : null,
      nivel: reuniao.nivel,
      data_reuniao: reuniao.data_reuniao,
      dia_semana: reuniao.dia_semana,
      inicio: reuniao.inicio,
      fim: reuniao.fim,
      status: reuniao.status,
      campo_timer_segundos: reuniao.campo_timer_segundos ?? 0,
      resumo_texto: reuniao.resumo_texto,
    },
    tempo_total_pilares_segundos: pilaresDto.reduce((soma, p) => soma + p.timer_segundos, 0),
    presenca: { total: listaPresenca.length, presentes, ausentes: listaPresenca.length - presentes },
    participantes: listaPresenca.map((p) => ({
      pessoa_id: p.pessoa_id,
      nome: p.nome ?? 'Desconhecido',
      email: p.email,
      cargo: p.cargo,
      presente: bool(p.presente),
      papel: p.papel ?? 'PARTICIPANTE',
    })),
    pilares: pilaresDto,
    indicadores: medicoes.map((m) => {
      const kpi = detalharKpi(m, indiceMetas);
      // Mantém o nome de campo do legado ("id") para a medição.
      const { medicao_id, ...resto } = kpi;
      return { id: medicao_id, ...resto };
    }),
    planos_acao: listaPlanos.map((pa) => ({
      id: pa.id,
      dono: pa.dono_encontrado_id !== null ? { id: pa.dono_encontrado_id, nome: pa.dono_nome, cargo: pa.dono_cargo } : null,
      descricao: pa.descricao,
      prazo: pa.prazo,
      status: pa.status,
      semaforo: pa.semaforo,
      concluido: bool(pa.concluido),
      em_aberto: planoEmAberto(pa),
      comentarios: (comentariosPlano.get(pa.id) ?? []).map(comentarioDto),
    })),
    piaps: listaPiaps.map((p) => ({
      id: p.id,
      criado_por_id: p.criado_por,
      problema: p.problema,
      impacto: p.impacto,
      acao_imediata: p.acao_imediata,
      top3: bool(p.top3),
      go_and_see: bool(p.go_and_see),
      suporte_solicitado: bool(p.suporte_solicitado),
      status: p.status,
      criado_em: p.criado_em,
      escalonamentos: (escPorPiap.get(p.id) ?? []).map(escalonamentoDto),
    })),
    comentarios: comentarios.filter((c) => c.entidade_tipo === 'REUNIAO').map(comentarioDto),
  };
}
