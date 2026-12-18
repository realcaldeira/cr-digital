import type { Consultavel } from '../../src/db/pool.js';

type Resposta = unknown[] | Error | ((params: unknown[] | undefined) => unknown[]);

/**
 * Dublê de banco: responde pela primeira expressão regular que casar com o SQL.
 * Sem regra correspondente devolve lista vazia. Registra todas as consultas.
 */
export function bancoFalso(regras: Array<[RegExp, Resposta]> = []) {
  const chamadas: Array<{ sql: string; params: unknown[] | undefined }> = [];
  const banco: Consultavel & { chamadas: typeof chamadas } = {
    chamadas,
    async query(sql: string, params?: unknown[]) {
      chamadas.push({ sql, params });
      for (const [regra, resposta] of regras) {
        if (!regra.test(sql)) continue;
        if (resposta instanceof Error) throw resposta;
        const rows = typeof resposta === 'function' ? resposta(params) : resposta;
        return { rows: rows as never[] };
      }
      return { rows: [] };
    },
  };
  return banco;
}
