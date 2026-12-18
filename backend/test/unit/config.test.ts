import { describe, expect, it } from 'vitest';
import { carregarConfig } from '../../src/config.js';
import { separarComandos } from '../../src/db/migrate.js';

describe('carregarConfig', () => {
  it('usa os mesmos padrões do legado', () => {
    const config = carregarConfig({});
    expect(config.porta).toBe(3300);
    expect(config.banco).toMatchObject({
      host: 'localhost',
      porta: 55432,
      nome: 'pgr_teste',
      usuario: 'pgr_dev',
      poolMax: 20,
    });
  });

  it('lê e apara as variáveis de ambiente', () => {
    const config = carregarConfig({ PORT: ' 8080 ', PGR_DB_HOST: ' db ', PGR_DB_POOL_MAX: '25' });
    expect(config.porta).toBe(8080);
    expect(config.banco.host).toBe('db');
    expect(config.banco.poolMax).toBe(25);
  });

  it('falha cedo com variável numérica inválida', () => {
    expect(() => carregarConfig({ PGR_DB_PORT: 'abc' })).toThrow(/PGR_DB_PORT/);
    expect(() => carregarConfig({ PGR_DB_POOL_MAX: '0' })).toThrow(/PGR_DB_POOL_MAX/);
  });
});

describe('separarComandos', () => {
  it('separa por ";" ignorando comentários de linha', () => {
    const sql = `-- cabeçalho; com ponto e vírgula
CREATE INDEX a ON t (x);

-- outro
CREATE INDEX b ON t (y);
ANALYZE;`;
    expect(separarComandos(sql)).toEqual(['CREATE INDEX a ON t (x)', 'CREATE INDEX b ON t (y)', 'ANALYZE']);
  });
});
