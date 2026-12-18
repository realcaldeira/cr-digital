import { describe, expect, it } from 'vitest';
import { timestampSemFracao } from '../../src/db/pool.js';

describe('timestampSemFracao', () => {
  it('mantém o formato do contrato, com ou sem fração de segundo no banco', () => {
    expect(timestampSemFracao('2026-02-13 15:00:00')).toBe('2026-02-13 15:00:00');
    expect(timestampSemFracao('2026-12-18 13:25:57.004171')).toBe('2026-12-18 13:25:57');
    expect(timestampSemFracao('2026-12-18 13:25:57.5')).toBe('2026-12-18 13:25:57');
  });
});
