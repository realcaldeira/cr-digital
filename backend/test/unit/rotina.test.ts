import { describe, expect, it } from 'vitest';
import { ehNivel, normalizarStatus, normalizarTurno, piapEmAberto, planoEmAberto } from '../../src/domain/rotina.js';

describe('planoEmAberto', () => {
  it.each([
    [{ concluido: false, status: 'EM_ANDAMENTO' }, true],
    [{ concluido: false, status: 'NAO_INICIADO' }, true],
    [{ concluido: null, status: null }, true],
    [{ concluido: true, status: 'EM_ANDAMENTO' }, false], // flag concluido vence o status
    [{ concluido: false, status: 'CONCLUIDO' }, false],
    [{ concluido: false, status: 'CANCELADO' }, false],
    [{ concluido: false, status: ' cancelado ' }, false], // status normalizado
    [{ concluido: false, status: 'CONCLUIDO\t' }, false], // tab no fim, igual ao BTRIM do SQL
  ])('%j → %s', (plano, esperado) => {
    expect(planoEmAberto(plano)).toBe(esperado);
  });
});

describe('normalizarStatus', () => {
  it('remove só espaço, tab, CR e LF das pontas, como o BTRIM do SQL', () => {
    expect(normalizarStatus(' \t em_andamento \r\n')).toBe('EM_ANDAMENTO');
    expect(normalizarStatus('\u00a0CONCLUIDO')).toBe('\u00a0CONCLUIDO');
    expect(normalizarStatus(null)).toBe('');
  });
});

describe('piapEmAberto', () => {
  it.each([
    ['ABERTO', true],
    ['EM_ANALISE', true],
    ['EM_TRATATIVA', true],
    [null, true],
    ['CONCLUIDO', false],
    ['fechado', false],
    ['RESOLVIDO', false],
  ])('%j → %s', (status, esperado) => {
    expect(piapEmAberto(status)).toBe(esperado);
  });
});

describe('ehNivel', () => {
  it('aceita só N1 a N5', () => {
    expect(['N1', 'N2', 'N3', 'N4', 'N5'].every(ehNivel)).toBe(true);
    expect(['N0', 'N6', 'n1', '', 'N12'].some(ehNivel)).toBe(false);
  });
});

describe('normalizarTurno', () => {
  it.each([
    ['A', 'A'],
    ['manha', 'A'],
    ['Manhã', 'A'],
    ['b', 'B'],
    ['TARDE', 'B'],
    [' c ', 'C'],
    ['noite', 'C'],
  ])('%j → %s', (texto, turno) => {
    expect(normalizarTurno(texto)).toBe(turno);
  });

  it('turno desconhecido devolve null', () => {
    expect(normalizarTurno('D')).toBeNull();
    expect(normalizarTurno('madrugada')).toBeNull();
  });
});
