import type { Consultavel } from '../db/pool.js';
import { TURNOS, type Nivel, type Turno } from '../domain/rotina.js';

export interface FiltroReunioes {
  plantaId?: number | undefined;
  nivel?: Nivel | undefined;
  turno?: Turno | undefined;
  limite: number;
  aposId: number;
}

export interface LinhaReuniaoLista {
  id: number;
  planta_id: number | null;
  planta_nome: string | null;
  planta_codigo: string | null;
  nivel: string | null;
  data_reuniao: string | null;
  dia_semana: string | null;
  inicio: string | null;
  fim: string | null;
  status: string | null;
  campo_timer_segundos: number | null;
  resumo_texto: string | null;
  total_participantes: number;
  total_presentes: number;
  total_piaps: number;
  total_planos_abertos: number;
}

/**
 * Uma consulta, qualquer que seja o tamanho da página: a página de reuniões é
 * recortada primeiro (índice em id ou em planta_id, id) e só então cada reunião
 * recebe planta e contagens por LATERAL, cada uma servida por índice em reuniao_id.
 * Busca limite + 1 linhas para saber se existe próxima página.
 */
export async function listarReunioes(db: Consultavel, filtro: FiltroReunioes): Promise<LinhaReuniaoLista[]> {
  const params: unknown[] = [filtro.aposId];
  const condicoes = ['r.id > $1'];

  if (filtro.plantaId !== undefined) {
    params.push(filtro.plantaId);
    condicoes.push(`r.planta_id = $${params.length}`);
  }
  if (filtro.nivel !== undefined) {
    params.push(filtro.nivel);
    condicoes.push(`r.nivel = $${params.length}`);
  }
  if (filtro.turno !== undefined) {
    const { de, ate } = TURNOS[filtro.turno];
    params.push(de, ate);
    const [pDe, pAte] = [`$${params.length - 1}`, `$${params.length}`];
    condicoes.push(
      de < ate
        ? `(EXTRACT(HOUR FROM r.inicio) >= ${pDe} AND EXTRACT(HOUR FROM r.inicio) < ${pAte})`
        : `(EXTRACT(HOUR FROM r.inicio) >= ${pDe} OR EXTRACT(HOUR FROM r.inicio) < ${pAte})`,
    );
  }
  params.push(filtro.limite + 1);

  const sql = `
    SELECT r.id, r.planta_id, pl.nome AS planta_nome, pl.codigo AS planta_codigo,
           r.nivel, r.data_reuniao, r.dia_semana, r.inicio, r.fim, r.status,
           r.campo_timer_segundos, r.resumo_texto,
           pres.total_participantes, pres.total_presentes,
           pi.total_piaps, pa.total_planos_abertos
      FROM (
            SELECT r.*
              FROM reuniao r
             WHERE ${condicoes.join(' AND ')}
             ORDER BY r.id
             LIMIT $${params.length}
           ) r
      LEFT JOIN planta pl ON pl.id = r.planta_id
     CROSS JOIN LATERAL (
            SELECT count(*)::int AS total_participantes,
                   count(*) FILTER (WHERE ru.presente)::int AS total_presentes
              FROM reuniao_usuario ru
             WHERE ru.reuniao_id = r.id
           ) pres
     CROSS JOIN LATERAL (
            SELECT count(*)::int AS total_piaps FROM piap p WHERE p.reuniao_id = r.id
           ) pi
     CROSS JOIN LATERAL (
            -- mesma regra de domain/rotina.ts#planoEmAberto (coberta por teste de integração)
            SELECT count(*)::int AS total_planos_abertos
              FROM plano_acao pa
             WHERE pa.reuniao_id = r.id
               AND pa.concluido IS NOT TRUE
               AND UPPER(BTRIM(COALESCE(pa.status, ''), E' \t\r\n')) NOT IN ('CONCLUIDO', 'CANCELADO')
           ) pa
     ORDER BY r.id`;

  const { rows } = await db.query<LinhaReuniaoLista>(sql, params);
  return rows;
}
