import { describe, expect, it } from 'vitest';
import { classeSemaforo, data, dataCurta, dataHora, duracao, esc, hora, nomeCurtoPlanta, numero, ou, rotulo, selo, tendencia } from '../src/formato';

describe('esc', () => {
  it('neutraliza HTML vindo da API', () => {
    expect(esc('<img src=x onerror="a()">&\'')).toBe('&lt;img src=x onerror=&quot;a()&quot;&gt;&amp;&#39;');
    expect(esc(null)).toBe('');
    expect(esc(0)).toBe('0');
  });
  it('ou usa travessão para ausente e escapa o resto', () => {
    expect(ou(null)).toBe('—');
    expect(ou('')).toBe('—');
    expect(ou('<b>')).toBe('&lt;b&gt;');
    expect(ou(undefined, 'nada')).toBe('nada');
  });
});

describe('datas e horas', () => {
  it('formata sem passar por fuso horário', () => {
    expect(data('2026-01-01')).toBe('1 jan 2026');
    expect(data('2026-12-31 23:30:00')).toBe('31 dez 2026');
    expect(dataCurta('2026-03-09')).toBe('09/03');
    expect(hora('2026-02-13 15:00:00')).toBe('15:00');
    expect(hora('2026-02-13 15:07:09.004171')).toBe('15:07');
    expect(dataHora('2026-02-13 07:05:00')).toBe('13 fev 2026, 07:05');
  });
  it('aceita ausência', () => {
    expect(data(null)).toBe('—');
    expect(dataCurta('lixo')).toBe('—');
    expect(hora(undefined)).toBe('—');
    expect(dataHora(null)).toBe('—');
  });
});

describe('duracao', () => {
  it.each([
    [40, '40 s'],
    [60, '1 min'],
    [953, '15 min 53 s'],
    [3720, '1 h 02 min'],
    [null, '—'],
    [Number.NaN, '—'],
  ])('%s → %s', (s, esperado) => expect(duracao(s)).toBe(esperado));
});

describe('números e rótulos', () => {
  it('usa vírgula decimal', () => {
    expect(numero(9.012)).toBe('9,01');
    expect(numero(15846)).toBe('15.846');
    expect(numero(null)).toBe('—');
  });
  it('transforma códigos em texto', () => {
    expect(rotulo('EM_TRATATIVA')).toBe('Em tratativa');
    expect(rotulo(null)).toBe('—');
    expect(tendencia('QUEDA')).toBe('↘ Queda');
    expect(tendencia('OUTRA')).toBe('Outra');
    expect(nomeCurtoPlanta('Unidade Industrial Beta (PL-02)')).toBe('Beta (PL-02)');
    expect(nomeCurtoPlanta(null)).toBe('—');
  });
  it('selo traz palavra além da cor', () => {
    expect(selo('VERMELHO')).toContain('Vermelho');
    expect(selo('VERMELHO')).toContain('selo-vermelho');
    expect(selo(null)).toContain('Sem faixa');
    expect(selo('<x>')).toContain('Sem faixa');
  });

  it('classeSemaforo só devolve classes conhecidas', () => {
    expect(classeSemaforo('VERMELHO')).toBe('vermelho');
    expect(classeSemaforo(null)).toBe('nulo');
    expect(classeSemaforo('x" onmouseover="a()')).toBe('nulo');
    expect(classeSemaforo('constructor')).toBe('nulo');
  });
});
