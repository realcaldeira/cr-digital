import pg from 'pg';
import type { ConfigBanco } from '../config.js';

// Conversões globais do driver, alinhadas ao contrato do legado:
// - DATE e TIMESTAMP chegam como texto ("2026-02-13" / "2026-02-13 15:00:00"), sem
//   passar por Date do JavaScript, que aplicaria o fuso do servidor e trocaria o dia.
//   A fração de segundo sai: o contrato é "yyyy-MM-dd HH:mm:ss", como no legado.
// - BIGINT (ids BIGSERIAL) vira number. Os ids da base cabem com folga em 2^53; a
//   validação de entrada impede ids acima disso.
const { types } = pg;
types.setTypeParser(types.builtins.DATE, (valor) => valor);
export const timestampSemFracao = (valor: string) => valor.replace(/\.\d+$/, '');
types.setTypeParser(types.builtins.TIMESTAMP, timestampSemFracao);
types.setTypeParser(types.builtins.INT8, (valor) => Number(valor));

/** Interface mínima de acesso a dados: permite contar consultas e usar dublês nos testes. */
export interface Consultavel {
  query<T extends pg.QueryResultRow = pg.QueryResultRow>(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: T[] }>;
}

export function criarPool(config: ConfigBanco, aoErroOcioso: (erro: Error) => void = () => undefined): pg.Pool {
  const pool = new pg.Pool({
    host: config.host,
    port: config.porta,
    database: config.nome,
    user: config.usuario,
    password: config.senha,
    // O legado desligou o pool depois de um incidente de "conexões presas". A causa
    // típica é conexão emprestada e nunca devolvida. Aqui todo acesso passa por
    // pool.query (empresta e devolve sozinho) e há limites em todas as pontas:
    max: config.poolMax,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: config.timeoutConexaoMs,
    statement_timeout: config.timeoutConsultaMs,
    query_timeout: config.timeoutConsultaMs + 1_000,
    idle_in_transaction_session_timeout: 10_000,
    application_name: 'cr-digital-api',
  });
  // Erro em conexão ociosa (ex.: banco reiniciou) não pode derrubar o processo;
  // o pool descarta a conexão e o erro vai para o log.
  pool.on('error', aoErroOcioso);
  return pool;
}

/** Envolve o pool para contar as consultas de uma requisição (campo consultas_sql). */
export class ContadorConsultas implements Consultavel {
  total = 0;

  constructor(private readonly alvo: Consultavel) {}

  query<T extends pg.QueryResultRow = pg.QueryResultRow>(sql: string, params?: unknown[]) {
    this.total++;
    return this.alvo.query<T>(sql, params);
  }
}
