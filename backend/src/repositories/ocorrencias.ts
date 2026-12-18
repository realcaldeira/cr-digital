import type { Consultavel } from '../db/pool.js';
import type { Nivel } from '../domain/rotina.js';

export interface LinhaPiap {
  id: number;
  planta_id: number | null;
  reuniao_id: number | null;
  criado_por: number | null;
  autor_id: number | null;
  autor_nome: string | null;
  autor_cargo: string | null;
  problema: string | null;
  impacto: string | null;
  acao_imediata: string | null;
  top3: boolean | null;
  go_and_see: boolean | null;
  suporte_solicitado: boolean | null;
  status: string | null;
  criado_em: string | null;
}

export interface LinhaEscalonamento {
  id: number;
  piap_id: number | null;
  nivel_origem: string | null;
  nivel_destino: string | null;
  campo_escalonado_id: number | null;
  motivo: string | null;
  criado_em: string | null;
}

export interface LinhaComentario {
  id: number;
  entidade_id: number;
  pessoa_id: number | null;
  autor_nome: string | null;
  texto: string | null;
  criado_em: string | null;
}

const COLUNAS_PIAP = `
  p.id, p.planta_id, p.reuniao_id, p.criado_por,
  pe.id AS autor_id, pe.nome AS autor_nome, pe.cargo AS autor_cargo,
  p.problema, p.impacto, p.acao_imediata, p.top3, p.go_and_see, p.suporte_solicitado,
  p.status, p.criado_em`;

export interface FiltroPiaps {
  status?: string | undefined;
  top3?: boolean | undefined;
  limite: number;
  aposId: number;
}

export async function listarPiaps(db: Consultavel, filtro: FiltroPiaps): Promise<LinhaPiap[]> {
  const params: unknown[] = [filtro.aposId];
  const condicoes = ['p.id > $1'];
  if (filtro.status !== undefined) {
    params.push(filtro.status);
    condicoes.push(`UPPER(BTRIM(p.status, E' \t\r\n')) = $${params.length}`);
  }
  if (filtro.top3 !== undefined) {
    params.push(filtro.top3);
    // top3 nulo sai na resposta como false, então também entra no filtro top3=false
    condicoes.push(`COALESCE(p.top3, FALSE) = $${params.length}`);
  }
  params.push(filtro.limite + 1);
  const { rows } = await db.query<LinhaPiap>(
    `SELECT ${COLUNAS_PIAP}
       FROM piap p
       LEFT JOIN pessoa pe ON pe.id = p.criado_por
      WHERE ${condicoes.join(' AND ')}
      ORDER BY p.id
      LIMIT $${params.length}`,
    params,
  );
  return rows;
}

export async function piapsDaReuniao(db: Consultavel, reuniaoId: number): Promise<LinhaPiap[]> {
  const { rows } = await db.query<LinhaPiap>(
    `SELECT ${COLUNAS_PIAP}
       FROM piap p
       LEFT JOIN pessoa pe ON pe.id = p.criado_por
      WHERE p.reuniao_id = $1
      ORDER BY p.id`,
    [reuniaoId],
  );
  return rows;
}

const COLUNAS_ESCALONAMENTO = 'e.id, e.piap_id, e.nivel_origem, e.nivel_destino, e.campo_escalonado_id, e.motivo, e.criado_em';

export async function escalonamentosDosPiaps(db: Consultavel, piapIds: number[]): Promise<LinhaEscalonamento[]> {
  if (piapIds.length === 0) return [];
  const { rows } = await db.query<LinhaEscalonamento>(
    `SELECT ${COLUNAS_ESCALONAMENTO}
       FROM escalonamento e
      WHERE e.piap_id = ANY($1::bigint[])
      ORDER BY e.piap_id, e.id`,
    [piapIds],
  );
  return rows;
}

export async function escalonamentosDaReuniao(db: Consultavel, reuniaoId: number): Promise<LinhaEscalonamento[]> {
  const { rows } = await db.query<LinhaEscalonamento>(
    `SELECT ${COLUNAS_ESCALONAMENTO}
       FROM escalonamento e
       JOIN piap p ON p.id = e.piap_id
      WHERE p.reuniao_id = $1
      ORDER BY e.piap_id, e.id`,
    [reuniaoId],
  );
  return rows;
}

/**
 * Os N comentários mais recentes de cada entidade, com o nome do autor, em uma
 * consulta. O LATERAL com LIMIT usa o índice (entidade_tipo, entidade_id, criado_em DESC NULLS LAST, id DESC).
 * NULLS LAST: no padrão do PostgreSQL um comentário sem data viria antes de todos os datados.
 */
export async function comentariosRecentes(
  db: Consultavel,
  tipo: 'PIAP' | 'PLANO' | 'REUNIAO',
  entidadeIds: number[],
  porEntidade: number,
): Promise<LinhaComentario[]> {
  if (entidadeIds.length === 0) return [];
  const { rows } = await db.query<LinhaComentario>(
    `SELECT c.id, c.entidade_id, c.pessoa_id, pe.nome AS autor_nome, c.texto, c.criado_em
       FROM unnest($2::bigint[]) AS alvo(id)
      CROSS JOIN LATERAL (
            SELECT c.id, c.entidade_id, c.pessoa_id, c.texto, c.criado_em
              FROM comentario c
             WHERE c.entidade_tipo = $1 AND c.entidade_id = alvo.id
             ORDER BY c.criado_em DESC NULLS LAST, c.id DESC
             LIMIT $3
           ) c
       LEFT JOIN pessoa pe ON pe.id = c.pessoa_id
      ORDER BY c.entidade_id, c.criado_em DESC NULLS LAST, c.id DESC`,
    [tipo, entidadeIds, porEntidade],
  );
  return rows;
}

/**
 * Todos os comentários de uma reunião e dos planos de ação dela, em ordem cronológica.
 * UNION ALL em vez de OR: com OR + IN (subconsulta) o planejador lia pelo índice todos
 * os comentários de tipo PLANO (~6 mil) para depois filtrar; assim cada ramo vai direto
 * às entidades certas pelo índice (entidade_tipo, entidade_id, ...).
 */
export async function comentariosDaReuniaoEPlanos(
  db: Consultavel,
  reuniaoId: number,
): Promise<Array<LinhaComentario & { entidade_tipo: 'REUNIAO' | 'PLANO' }>> {
  const { rows } = await db.query<LinhaComentario & { entidade_tipo: 'REUNIAO' | 'PLANO' }>(
    `SELECT c.id, c.entidade_tipo, c.entidade_id, c.pessoa_id, pe.nome AS autor_nome, c.texto, c.criado_em
       FROM (
             SELECT c.* FROM comentario c
              WHERE c.entidade_tipo = 'REUNIAO' AND c.entidade_id = $1
             UNION ALL
             SELECT c.* FROM plano_acao pa
               JOIN comentario c ON c.entidade_tipo = 'PLANO' AND c.entidade_id = pa.id
              WHERE pa.reuniao_id = $1
            ) c
       LEFT JOIN pessoa pe ON pe.id = c.pessoa_id
      ORDER BY c.criado_em, c.id`,
    [reuniaoId],
  );
  return rows;
}

export interface FiltroEscalonamentos {
  nivelOrigem?: Nivel | undefined;
  nivelDestino?: Nivel | undefined;
  limite: number;
  aposId: number;
}

export interface LinhaTrilha extends LinhaEscalonamento {
  anterior_id: number | null;
  anterior_nivel_origem: string | null;
  anterior_nivel_destino: string | null;
  piap_encontrado_id: number | null;
  piap_problema: string | null;
  piap_status: string | null;
  piap_planta_id: number | null;
}

/** Trilha completa em uma consulta: subida anterior e PIAP vêm por JOIN em chave primária. */
export async function listarTrilha(db: Consultavel, filtro: FiltroEscalonamentos): Promise<LinhaTrilha[]> {
  const params: unknown[] = [filtro.aposId];
  const condicoes = ['e.id > $1'];
  if (filtro.nivelOrigem !== undefined) {
    params.push(filtro.nivelOrigem);
    condicoes.push(`e.nivel_origem = $${params.length}`);
  }
  if (filtro.nivelDestino !== undefined) {
    params.push(filtro.nivelDestino);
    condicoes.push(`e.nivel_destino = $${params.length}`);
  }
  params.push(filtro.limite + 1);
  const { rows } = await db.query<LinhaTrilha>(
    `SELECT ${COLUNAS_ESCALONAMENTO},
            ant.id AS anterior_id, ant.nivel_origem AS anterior_nivel_origem, ant.nivel_destino AS anterior_nivel_destino,
            p.id AS piap_encontrado_id, p.problema AS piap_problema, p.status AS piap_status, p.planta_id AS piap_planta_id
       FROM escalonamento e
       LEFT JOIN escalonamento ant ON ant.id = e.campo_escalonado_id
       LEFT JOIN piap p ON p.id = e.piap_id
      WHERE ${condicoes.join(' AND ')}
      ORDER BY e.id
      LIMIT $${params.length}`,
    params,
  );
  return rows;
}
