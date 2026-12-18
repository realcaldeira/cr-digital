import { describe, expect, it } from 'vitest';
import {
  apurarValor,
  calcularSemaforo,
  extrairTendencia,
  maiorEhMelhor,
  resolverMeta,
  type FaixasIndicador,
} from '../../src/domain/indicadores.js';
import { parseNumero } from '../../src/domain/numeros.js';

// Faixas reais do cadastro (sql/dados/indicador.csv)
const DELAY: FaixasIndicador = { nome: 'Delay', limiteVerde: 4, limiteAmarelo: 8 };
const SPEED_LOSS: FaixasIndicador = { nome: 'Speed Loss', limiteVerde: 5, limiteAmarelo: 10 };
const WASTE: FaixasIndicador = { nome: 'Waste', limiteVerde: 2.5, limiteAmarelo: 5 };
const OEE: FaixasIndicador = { nome: 'OEE', limiteVerde: 85, limiteAmarelo: 75 };

describe('parseNumero', () => {
  it.each([
    ['8', 8],
    ['8.5', 8.5],
    ['8,5', 8.5],
    [' 12.34 ', 12.34],
    ['-1,5', -1.5],
    ['+3', 3],
  ])('converte %j em %d', (texto, esperado) => {
    expect(parseNumero(texto)).toBe(esperado);
  });

  it.each([null, undefined, '', '   ', 'abc', '1,234.5', '1e3', '8.', '.5', '8 5', 'NaN', 'Infinity'])(
    'rejeita %j',
    (texto) => {
      expect(parseNumero(texto)).toBeNull();
    },
  );
});

describe('maiorEhMelhor', () => {
  it('deduz o sentido pelas faixas do cadastro', () => {
    expect(maiorEhMelhor(OEE)).toBe(true);
    expect(maiorEhMelhor(DELAY)).toBe(false);
    expect(maiorEhMelhor(SPEED_LOSS)).toBe(false);
    expect(maiorEhMelhor(WASTE)).toBe(false);
  });

  it('usa o nome só quando as faixas empatam', () => {
    expect(maiorEhMelhor({ nome: ' oee ', limiteVerde: 80, limiteAmarelo: 80 })).toBe(true);
    expect(maiorEhMelhor({ nome: 'Delay', limiteVerde: 5, limiteAmarelo: 5 })).toBe(false);
  });

  it('não depende do nome quando as faixas indicam o sentido', () => {
    expect(maiorEhMelhor({ nome: 'Disponibilidade', limiteVerde: 95, limiteAmarelo: 90 })).toBe(true);
  });
});

describe('calcularSemaforo', () => {
  describe('indicadores em que menor é melhor', () => {
    it.each([
      [DELAY, 0, 'VERDE'],
      [DELAY, 4, 'VERDE'], // limite verde é inclusivo
      [DELAY, 4.01, 'AMARELO'],
      [DELAY, 8, 'AMARELO'], // limite amarelo é inclusivo
      [DELAY, 8.01, 'VERMELHO'],
      [SPEED_LOSS, 5, 'VERDE'],
      [SPEED_LOSS, 10, 'AMARELO'],
      [SPEED_LOSS, 16, 'VERMELHO'],
      [WASTE, 2.5, 'VERDE'],
      [WASTE, 2.51, 'AMARELO'],
      [WASTE, 5.01, 'VERMELHO'],
    ] as const)('%o com %d → %s', (faixas, valor, cor) => {
      expect(calcularSemaforo(valor, faixas)).toBe(cor);
    });
  });

  describe('OEE: maior é melhor', () => {
    it.each([
      [94, 'VERDE'],
      [85, 'VERDE'],
      [84.99, 'AMARELO'],
      [75, 'AMARELO'],
      [74.99, 'VERMELHO'],
      [58, 'VERMELHO'],
    ] as const)('OEE %d → %s', (valor, cor) => {
      expect(calcularSemaforo(valor, OEE)).toBe(cor);
    });

    it('regressão do legado: OEE entre 75 e 85 é AMARELO também no resumo da reunião', () => {
      // O resumo legado testava "valor < amarelo" e depois "valor >= verde" (inalcançável),
      // e devolvia VERDE para 78,25. GerenciadorCrDigital.cs:691
      expect(calcularSemaforo(78.25, OEE)).toBe('AMARELO');
      expect(calcularSemaforo(83.19, OEE)).toBe('AMARELO');
    });
  });

  it('sem valor ou sem cadastro do indicador não há semáforo', () => {
    expect(calcularSemaforo(null, DELAY)).toBeNull();
    expect(calcularSemaforo(Number.NaN, DELAY)).toBeNull();
    expect(calcularSemaforo(5, null)).toBeNull();
  });
});

describe('apurarValor (override)', () => {
  it('override numérico vence o valor medido, que continua disponível', () => {
    expect(apurarValor(7.05, '4.49')).toEqual({ overrideValor: 4.49, valorEfetivo: 4.49 });
  });

  it('aceita override com vírgula decimal', () => {
    expect(apurarValor(7, '2,5')).toEqual({ overrideValor: 2.5, valorEfetivo: 2.5 });
  });

  it('override vazio ou inválido é ignorado e vale o real', () => {
    expect(apurarValor(7, null)).toEqual({ overrideValor: null, valorEfetivo: 7 });
    expect(apurarValor(7, '')).toEqual({ overrideValor: null, valorEfetivo: 7 });
    expect(apurarValor(7, 'n/d')).toEqual({ overrideValor: null, valorEfetivo: 7 });
  });

  it('override zero é um valor válido, não ausência', () => {
    expect(apurarValor(7, '0')).toEqual({ overrideValor: 0, valorEfetivo: 0 });
  });

  it('o semáforo usa o valor efetivo', () => {
    const { valorEfetivo } = apurarValor(9.5, '3.1'); // real vermelho, override verde
    expect(calcularSemaforo(valorEfetivo, DELAY)).toBe('VERDE');
  });
});

describe('resolverMeta', () => {
  it('prioriza DIA, depois MES, TRIMESTRE e ANO', () => {
    const metas = [
      { valor: '90', tipoPeriodo: 'ANO' },
      { valor: '7.5', tipoPeriodo: 'MES' },
      { valor: '8', tipoPeriodo: 'DIA' },
      { valor: '7', tipoPeriodo: 'TRIMESTRE' },
    ];
    expect(resolverMeta(metas, 10)).toEqual({ meta: 8, tipoPeriodo: 'DIA' });
    expect(resolverMeta(metas.filter((m) => m.tipoPeriodo !== 'DIA'), 10)).toEqual({ meta: 7.5, tipoPeriodo: 'MES' });
  });

  it('a ordem de chegada do banco não muda o resultado', () => {
    const a = [
      { valor: '1', tipoPeriodo: 'TRIMESTRE' },
      { valor: '2', tipoPeriodo: 'mes' },
    ];
    expect(resolverMeta(a, null)).toEqual(resolverMeta([...a].reverse(), null));
    expect(resolverMeta(a, null)).toEqual({ meta: 2, tipoPeriodo: 'MES' });
  });

  it('no mesmo tipo de período vence o registro mais recente, em qualquer ordem de chegada', () => {
    // A base chega a ter 16 metas DIA para a mesma planta, indicador e dia.
    const metas = [
      { id: 10, valor: '8', tipoPeriodo: 'DIA' },
      { id: 42, valor: '6', tipoPeriodo: 'DIA' },
      { id: 99, valor: '1', tipoPeriodo: 'MES' },
    ];
    expect(resolverMeta(metas, null)).toEqual({ meta: 6, tipoPeriodo: 'DIA' });
    expect(resolverMeta([...metas].reverse(), null)).toEqual({ meta: 6, tipoPeriodo: 'DIA' });
  });

  it('ignora meta não numérica e cai para a próxima', () => {
    expect(
      resolverMeta(
        [
          { valor: 'a definir', tipoPeriodo: 'DIA' },
          { valor: '9,5', tipoPeriodo: 'MES' },
        ],
        10,
      ),
    ).toEqual({ meta: 9.5, tipoPeriodo: 'MES' });
  });

  it('sem meta do período, usa a meta do cadastro do indicador', () => {
    expect(resolverMeta([], 85)).toEqual({ meta: 85, tipoPeriodo: 'CADASTRO' });
    expect(resolverMeta([{ valor: null, tipoPeriodo: 'DIA' }], 5)).toEqual({ meta: 5, tipoPeriodo: 'CADASTRO' });
  });

  it('sem nenhuma meta disponível devolve null', () => {
    expect(resolverMeta([], null)).toEqual({ meta: null, tipoPeriodo: null });
  });

  it('tipo desconhecido perde para os conhecidos, mas ainda vale antes do cadastro', () => {
    expect(resolverMeta([{ valor: '3', tipoPeriodo: 'SEMANA' }, { valor: '4', tipoPeriodo: 'ANO' }], 5)).toEqual({
      meta: 4,
      tipoPeriodo: 'ANO',
    });
    expect(resolverMeta([{ valor: '3', tipoPeriodo: 'SEMANA' }], 5)).toEqual({ meta: 3, tipoPeriodo: 'SEMANA' });
  });
});

describe('extrairTendencia', () => {
  it('lê "tendencia" e, na falta, "trend"', () => {
    expect(extrairTendencia({ tendencia: 'MELHORA' })).toBe('MELHORA');
    expect(extrairTendencia({ trend: 'QUEDA' })).toBe('QUEDA');
    expect(extrairTendencia({ tendencia: 'MELHORA', trend: 'QUEDA' })).toBe('MELHORA');
  });

  it.each([null, undefined, 'texto', 42, [], {}, { tendencia: '' }, { tendencia: 3 }])(
    'devolve ESTAVEL para %j',
    (valor) => {
      expect(extrairTendencia(valor)).toBe('ESTAVEL');
    },
  );
});
