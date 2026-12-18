import type { Consultavel } from '../db/pool.js';

export interface LinhaReuniao {
  id: number;
  planta_id: number | null;
  planta_nome: string | null;
  planta_codigo: string | null;
  planta_encontrada: boolean;
  nivel: string | null;
  data_reuniao: string | null;
  dia_semana: string | null;
  inicio: string | null;
  fim: string | null;
  status: string | null;
  campo_timer_segundos: number | null;
  resumo_texto: string | null;
}

export interface LinhaParticipante {
  pessoa_id: number;
  nome: string | null;
  email: string | null;
  cargo: string | null;
  presente: boolean | null;
  papel: string | null;
}

export interface LinhaPilar {
  pilar_id: number;
  descricao: string | null;
  ordem: number | null;
  timer_segundos: number | null;
  observacao: string | null;
}

export interface LinhaPlano {
  id: number;
  dono_id: number | null;
  dono_encontrado_id: number | null;
  dono_nome: string | null;
  dono_cargo: string | null;
  descricao: string | null;
  prazo: string | null;
  status: string | null;
  semaforo: string | null;
  concluido: boolean | null;
}

export async function buscarReuniao(db: Consultavel, reuniaoId: number): Promise<LinhaReuniao | null> {
  const { rows } = await db.query<LinhaReuniao>(
    `SELECT r.id, r.planta_id, pl.nome AS planta_nome, pl.codigo AS planta_codigo, (pl.id IS NOT NULL) AS planta_encontrada,
            r.nivel, r.data_reuniao, r.dia_semana, r.inicio, r.fim, r.status, r.campo_timer_segundos, r.resumo_texto
       FROM reuniao r
       LEFT JOIN planta pl ON pl.id = r.planta_id
      WHERE r.id = $1`,
    [reuniaoId],
  );
  return rows[0] ?? null;
}

/**
 * Participantes da lista de presença, sem filtrar pela planta da reunião: na base,
 * toda reunião tem um participante de outra unidade (especialista convidado).
 */
export async function participantes(db: Consultavel, reuniaoId: number): Promise<LinhaParticipante[]> {
  const { rows } = await db.query<LinhaParticipante>(
    `SELECT ru.pessoa_id, pe.nome, pe.email, pe.cargo, ru.presente, ru.papel
       FROM reuniao_usuario ru
       LEFT JOIN pessoa pe ON pe.id = ru.pessoa_id
      WHERE ru.reuniao_id = $1
      ORDER BY ru.pessoa_id`,
    [reuniaoId],
  );
  return rows;
}

/** Pilares na ordem estrita da pauta (pilar.ordem), que o legado não garantia. */
export async function pilares(db: Consultavel, reuniaoId: number): Promise<LinhaPilar[]> {
  const { rows } = await db.query<LinhaPilar>(
    `SELECT rp.pilar_id, pi.descricao, pi.ordem, rp.timer_segundos, rp.observacao
       FROM reuniao_pilar rp
       LEFT JOIN pilar pi ON pi.id = rp.pilar_id
      WHERE rp.reuniao_id = $1
      ORDER BY pi.ordem NULLS LAST, rp.pilar_id`,
    [reuniaoId],
  );
  return rows;
}

export async function planos(db: Consultavel, reuniaoId: number): Promise<LinhaPlano[]> {
  const { rows } = await db.query<LinhaPlano>(
    `SELECT pa.id, pa.dono_id, pe.id AS dono_encontrado_id, pe.nome AS dono_nome, pe.cargo AS dono_cargo,
            pa.descricao, pa.prazo, pa.status, pa.semaforo, pa.concluido
       FROM plano_acao pa
       LEFT JOIN pessoa pe ON pe.id = pa.dono_id
      WHERE pa.reuniao_id = $1
      ORDER BY pa.id`,
    [reuniaoId],
  );
  return rows;
}
