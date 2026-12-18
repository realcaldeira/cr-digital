import type { Consultavel } from '../db/pool.js';

/** Medição de indicador já com o cadastro do indicador (nome, unidade, faixas). */
export interface LinhaMedicao {
  id: number;
  planta_id: number | null;
  reuniao_id: number | null;
  indicador_id: number | null;
  periodo: string | null;
  real: number | null;
  acumulado: number | null;
  override_valor: string | null;
  origem: string | null;
  ind_nome: string | null;
  ind_unidade: string | null;
  ind_meta: number | null;
  ind_limite_verde: number | null;
  ind_limite_amarelo: number | null;
}

export interface LinhaMeta {
  id: number;
  planta_id: number;
  indicador_id: number;
  periodo: string;
  valor: string | null;
  tipo_periodo: string | null;
}

const COLUNAS_MEDICAO = `
  iv.id, iv.planta_id, iv.reuniao_id, iv.indicador_id, iv.periodo, iv.real, iv.acumulado,
  iv.override_valor, iv.origem,
  i.nome AS ind_nome, i.unidade AS ind_unidade, i.meta AS ind_meta,
  i.limite_verde AS ind_limite_verde, i.limite_amarelo AS ind_limite_amarelo`;

/** Todas as medições de uma planta nos dias pedidos, em ordem estável. */
export async function medicoesDaPlantaNosDias(db: Consultavel, plantaId: number, dias: string[]): Promise<LinhaMedicao[]> {
  if (dias.length === 0) return [];
  const { rows } = await db.query<LinhaMedicao>(
    `SELECT ${COLUNAS_MEDICAO}
       FROM indicador_valor iv
       LEFT JOIN indicador i ON i.id = iv.indicador_id
      WHERE iv.planta_id = $1 AND iv.periodo = ANY($2::date[])
      ORDER BY iv.periodo DESC, iv.indicador_id, iv.id`,
    [plantaId, dias],
  );
  return rows;
}

/** Metas candidatas (todos os tipos de período) de uma planta nos dias pedidos. */
export async function metasDaPlantaNosDias(db: Consultavel, plantaId: number, dias: string[]): Promise<LinhaMeta[]> {
  if (dias.length === 0) return [];
  const { rows } = await db.query<LinhaMeta>(
    `SELECT id, planta_id, indicador_id, periodo, valor, tipo_periodo
       FROM meta_indicador
      WHERE planta_id = $1 AND periodo = ANY($2::date[])`,
    [plantaId, dias],
  );
  return rows;
}

export async function medicoesDaReuniao(db: Consultavel, reuniaoId: number): Promise<LinhaMedicao[]> {
  const { rows } = await db.query<LinhaMedicao>(
    `SELECT ${COLUNAS_MEDICAO}
       FROM indicador_valor iv
       LEFT JOIN indicador i ON i.id = iv.indicador_id
      WHERE iv.reuniao_id = $1
      ORDER BY iv.indicador_id, iv.id`,
    [reuniaoId],
  );
  return rows;
}

/** Metas que casam com as medições da reunião (mesma planta, indicador e dia). */
export async function metasDasMedicoesDaReuniao(db: Consultavel, reuniaoId: number): Promise<LinhaMeta[]> {
  const { rows } = await db.query<LinhaMeta>(
    `SELECT DISTINCT mi.id, mi.planta_id, mi.indicador_id, mi.periodo, mi.valor, mi.tipo_periodo
       FROM indicador_valor iv
       JOIN meta_indicador mi
         ON mi.planta_id = iv.planta_id
        AND mi.indicador_id = iv.indicador_id
        AND mi.periodo = iv.periodo
      WHERE iv.reuniao_id = $1`,
    [reuniaoId],
  );
  return rows;
}
