import { describe, expect, it } from 'vitest';
import { ErroHttp } from '../../src/http/erros.js';
import * as v from '../../src/http/validacao.js';

function erroDe(fn: () => unknown): ErroHttp {
  try {
    fn();
  } catch (erro) {
    if (erro instanceof ErroHttp) return erro;
    throw erro;
  }
  throw new Error('era esperado um ErroHttp');
}

describe('idPlanta', () => {
  it('aceita inteiros positivos dentro de INTEGER', () => {
    expect(v.idPlanta('1')).toBe(1);
    expect(v.idPlanta(' 12 ')).toBe(12);
    expect(v.idPlanta('2147483647')).toBe(2_147_483_647);
  });

  it('número acima de INTEGER vira 400, não 500 (o legado estourava o int.Parse)', () => {
    const erro = erroDe(() => v.idPlanta('99999999999'));
    expect(erro.status).toBe(400);
    expect(erro.corpo()).toMatchObject({ erro: 'plantaId fora da faixa permitida', maximo: v.MAX_INT4 });
  });

  it.each(['0', '-1', '1.5', 'abc', '1;DROP TABLE planta', '١٢'])('rejeita %j com 400', (valor) => {
    expect(erroDe(() => v.idPlanta(valor)).status).toBe(400);
  });

  it('vazio é obrigatório na rota e opcional no filtro', () => {
    expect(erroDe(() => v.idPlanta('')).mensagem).toBe('plantaId obrigatório');
    expect(v.idPlantaOpcional(undefined)).toBeUndefined();
    expect(v.idPlantaOpcional('  ')).toBeUndefined();
  });
});

describe('idRegistro', () => {
  it('aceita ids BIGSERIAL até 2^53 - 1', () => {
    expect(v.idRegistro('9007199254740991', 'id')).toBe(Number.MAX_SAFE_INTEGER);
    expect(erroDe(() => v.idRegistro('9007199254740992', 'id')).status).toBe(400);
  });
});

describe('nivelOpcional', () => {
  it('normaliza caixa e espaços', () => {
    expect(v.nivelOpcional(' n3 ')).toBe('N3');
    expect(v.nivelOpcional(undefined)).toBeUndefined();
  });

  it('rejeita nível fora de N1..N5 listando os aceitos', () => {
    const erro = erroDe(() => v.nivelOpcional('N6', 'nivelOrigem'));
    expect(erro.corpo()).toEqual({ erro: 'nivelOrigem inválido', valores_aceitos: ['N1', 'N2', 'N3', 'N4', 'N5'] });
  });
});

describe('turnoOpcional', () => {
  it('turno inválido é 400 (o legado ignorava em silêncio)', () => {
    expect(erroDe(() => v.turnoOpcional('Z')).status).toBe(400);
    expect(v.turnoOpcional('tarde')).toBe('B');
  });
});

describe('statusOpcional', () => {
  it('normaliza e aceita só [A-Z0-9_]', () => {
    expect(v.statusOpcional('em_analise')).toBe('EM_ANALISE');
    expect(erroDe(() => v.statusOpcional("ABERTO' OR 1=1 --")).status).toBe(400);
    expect(erroDe(() => v.statusOpcional('X'.repeat(31))).status).toBe(400);
  });
});

describe('booleanoOpcional', () => {
  it.each([
    ['true', true],
    ['1', true],
    ['SIM', true],
    ['false', false],
    ['0', false],
    ['não', false],
  ])('%j → %s', (texto, esperado) => {
    expect(v.booleanoOpcional(texto, 'top3')).toBe(esperado);
  });

  it('valor desconhecido é 400', () => {
    expect(erroDe(() => v.booleanoOpcional('talvez', 'top3')).status).toBe(400);
  });
});

describe('paginacao', () => {
  it('usa o tamanho de página do legado por padrão', () => {
    expect(v.paginacao({}, 12)).toEqual({ limite: 12, aposId: 0 });
  });

  it('aceita limite e cursor', () => {
    expect(v.paginacao({ limite: '50', apos: '120' }, 12)).toEqual({ limite: 50, aposId: 120 });
  });

  it('cursor 0 é o mesmo que começar do início', () => {
    expect(v.paginacao({ apos: '0' }, 12)).toEqual({ limite: 12, aposId: 0 });
  });

  it('limita o tamanho da página', () => {
    expect(erroDe(() => v.paginacao({ limite: '101' }, 12)).status).toBe(400);
    expect(erroDe(() => v.paginacao({ limite: '0' }, 12)).status).toBe(400);
    expect(erroDe(() => v.paginacao({ apos: '-5' }, 12)).status).toBe(400);
  });
});

describe('primeiro', () => {
  it('em parâmetro repetido usa o primeiro valor', () => {
    expect(v.primeiro(['3', '4'])).toBe('3');
    expect(v.primeiro('3')).toBe('3');
    expect(v.primeiro(undefined)).toBeUndefined();
    expect(v.primeiro(42)).toBeUndefined();
  });
});
