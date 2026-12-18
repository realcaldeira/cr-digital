import {
  apurarValor,
  calcularSemaforo,
  resolverMeta,
  type CorSemaforo,
  type FaixasIndicador,
  type MetaPeriodo,
} from '../domain/indicadores.js';
import type { LinhaMedicao, LinhaMeta } from '../repositories/indicadores.js';

export interface KpiDetalhado {
  medicao_id: number;
  indicador_id: number | null;
  nome: string | null;
  unidade: string | null;
  periodo: string | null;
  real: number | null;
  acumulado: number | null;
  override_valor: number | null;
  valor_efetivo: number | null;
  meta: number | null;
  tipo_periodo: string | null;
  origem: string | null;
  semaforo: CorSemaforo | null;
}

const chaveMeta = (plantaId: number | null, indicadorId: number | null, periodo: string | null) =>
  `${plantaId}|${indicadorId}|${periodo}`;

export function indexarMetas(metas: readonly LinhaMeta[]): Map<string, MetaPeriodo[]> {
  const indice = new Map<string, MetaPeriodo[]>();
  for (const meta of metas) {
    const chave = chaveMeta(meta.planta_id, meta.indicador_id, meta.periodo);
    const lista = indice.get(chave) ?? [];
    lista.push({ id: meta.id, valor: meta.valor, tipoPeriodo: meta.tipo_periodo });
    indice.set(chave, lista);
  }
  return indice;
}

function faixas(linha: LinhaMedicao): FaixasIndicador | null {
  if (linha.ind_nome === null || linha.ind_limite_verde === null || linha.ind_limite_amarelo === null) return null;
  return { nome: linha.ind_nome, limiteVerde: linha.ind_limite_verde, limiteAmarelo: linha.ind_limite_amarelo };
}

/** Uma medição com override, meta resolvida e semáforo: a mesma regra no dashboard e no resumo. */
export function detalharKpi(linha: LinhaMedicao, metas: Map<string, MetaPeriodo[]>): KpiDetalhado {
  const { overrideValor, valorEfetivo } = apurarValor(linha.real, linha.override_valor);
  const meta = resolverMeta(metas.get(chaveMeta(linha.planta_id, linha.indicador_id, linha.periodo)) ?? [], linha.ind_meta);
  return {
    medicao_id: linha.id,
    indicador_id: linha.indicador_id,
    nome: linha.ind_nome,
    unidade: linha.ind_unidade,
    periodo: linha.periodo,
    real: linha.real,
    acumulado: linha.acumulado,
    override_valor: overrideValor,
    valor_efetivo: valorEfetivo,
    meta: meta.meta,
    tipo_periodo: meta.tipoPeriodo,
    origem: linha.origem,
    semaforo: calcularSemaforo(valorEfetivo, faixas(linha)),
  };
}
