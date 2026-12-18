import type { Consultavel } from '../db/pool.js';

export interface LinhaPlanta {
  id: number;
  nome: string | null;
  codigo: string | null;
  ativa: boolean | null;
}

export interface LinhaSnapshot {
  id: number;
  planta_id: number;
  periodo: string;
  delay: number | null;
  speed_loss: number | null;
  waste: number | null;
  oee: number | null;
  kpi_json: unknown;
  recalculado: boolean | null;
}

export async function buscarPlanta(db: Consultavel, plantaId: number): Promise<LinhaPlanta | null> {
  const { rows } = await db.query<LinhaPlanta>('SELECT id, nome, codigo, ativa FROM planta WHERE id = $1', [plantaId]);
  return rows[0] ?? null;
}

export interface DiasDoDashboard {
  /** Dias com dados, do mais recente para o mais antigo. */
  periodos: string[];
  snapshots: LinhaSnapshot[];
}

/**
 * Os N dias mais recentes com dados da planta e os snapshots desses dias.
 *
 * "Dia com dados" é um dia com snapshot ou com medição: a base tem dias medidos sem
 * snapshot, e eles sumiriam do dashboard se a lista de dias saísse só dos snapshots.
 * São dias, não linhas: há vários snapshots por planta no mesmo dia.
 * Cada lado do UNION já para nos N dias mais recentes pelo índice (planta_id, periodo).
 * Ordem dos snapshots: dia mais recente primeiro; no mesmo dia, o mais novo primeiro.
 */
export async function diasESnapshots(db: Consultavel, plantaId: number, dias: number): Promise<DiasDoDashboard> {
  const { rows } = await db.query<Partial<LinhaSnapshot> & { dia: string; id: number | null }>(
    `WITH dias AS (
       SELECT periodo
         FROM (
           (SELECT DISTINCT periodo FROM dashboard_snapshot
             WHERE planta_id = $1 AND periodo IS NOT NULL ORDER BY periodo DESC LIMIT $2)
           UNION
           (SELECT DISTINCT periodo FROM indicador_valor
             WHERE planta_id = $1 AND periodo IS NOT NULL ORDER BY periodo DESC LIMIT $2)
         ) u
        ORDER BY periodo DESC
        LIMIT $2
     )
     SELECT d.periodo AS dia,
            s.id, s.planta_id, s.periodo, s.delay, s.speed_loss, s.waste, s.oee, s.kpi_json, s.recalculado
       FROM dias d
       LEFT JOIN dashboard_snapshot s ON s.planta_id = $1 AND s.periodo = d.periodo
      ORDER BY d.periodo DESC, s.id DESC`,
    [plantaId, dias],
  );
  const periodos = [...new Set(rows.map((r) => r.dia))];
  // id nulo: dia que só tem medição (a linha veio do LEFT JOIN sem snapshot)
  const snapshots = rows.filter((r) => r.id !== null).map(({ dia: _dia, ...snapshot }) => snapshot as LinhaSnapshot);
  return { periodos, snapshots };
}
