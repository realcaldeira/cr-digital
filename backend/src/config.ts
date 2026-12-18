export interface ConfigBanco {
  host: string;
  porta: number;
  nome: string;
  usuario: string;
  senha: string;
  poolMax: number;
  timeoutConexaoMs: number;
  timeoutConsultaMs: number;
}

export interface Config {
  porta: number;
  host: string;
  nivelLog: string;
  banco: ConfigBanco;
}

type Ambiente = Record<string, string | undefined>;

function texto(env: Ambiente, chave: string, padrao: string): string {
  const valor = env[chave]?.trim();
  return valor ? valor : padrao;
}

function inteiro(env: Ambiente, chave: string, padrao: number, minimo: number, maximo: number): number {
  const bruto = env[chave]?.trim();
  if (!bruto) return padrao;
  const valor = Number(bruto);
  if (!Number.isInteger(valor) || valor < minimo || valor > maximo) {
    throw new Error(`Variável de ambiente ${chave} inválida: "${bruto}" (esperado inteiro entre ${minimo} e ${maximo})`);
  }
  return valor;
}

/** Mesmas variáveis e padrões do legado, mais as de pool e timeout. */
export function carregarConfig(env: Ambiente = process.env): Config {
  return {
    porta: inteiro(env, 'PORT', 3300, 1, 65_535),
    host: texto(env, 'HOST', '0.0.0.0'),
    nivelLog: texto(env, 'LOG_LEVEL', 'info'),
    banco: {
      host: texto(env, 'PGR_DB_HOST', 'localhost'),
      porta: inteiro(env, 'PGR_DB_PORT', 55432, 1, 65_535),
      nome: texto(env, 'PGR_DB_NAME', 'pgr_teste'),
      usuario: texto(env, 'PGR_DB_USER', 'pgr_dev'),
      senha: texto(env, 'PGR_DB_PASSWORD', 'pgr_dev_password'),
      poolMax: inteiro(env, 'PGR_DB_POOL_MAX', 20, 1, 200),
      timeoutConexaoMs: inteiro(env, 'PGR_DB_CONNECT_TIMEOUT_MS', 5_000, 100, 60_000),
      timeoutConsultaMs: inteiro(env, 'PGR_DB_STATEMENT_TIMEOUT_MS', 10_000, 100, 120_000),
    },
  };
}
