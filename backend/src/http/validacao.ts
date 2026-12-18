import { NIVEIS, ehNivel, normalizarTurno, type Nivel, type Turno } from '../domain/rotina.js';
import { requisicaoInvalida } from './erros.js';

/** Maior valor de INTEGER no PostgreSQL (planta.id é SERIAL). */
export const MAX_INT4 = 2_147_483_647;
/** Ids BIGSERIAL são devolvidos como number; acima disso perderiam precisão. */
export const MAX_ID_SEGURO = Number.MAX_SAFE_INTEGER;

type Texto = string | undefined | null;

const vazio = (valor: Texto): valor is undefined | null | '' => valor === undefined || valor === null || valor.trim() === '';

/** Query strings repetidas (?a=1&a=2) chegam como array; só a primeira vale. */
export function primeiro(valor: unknown): string | undefined {
  if (Array.isArray(valor)) return primeiro(valor[0]);
  return typeof valor === 'string' ? valor : undefined;
}

function inteiroNaFaixa(valor: string, campo: string, minimo: number, maximo: number): number {
  const limpo = valor.trim();
  if (!/^\d+$/.test(limpo)) {
    throw requisicaoInvalida(`${campo} inválido`, { valor_recebido: valor });
  }
  const numero = Number(limpo);
  if (!Number.isSafeInteger(numero) || numero < minimo || numero > maximo) {
    throw requisicaoInvalida(`${campo} fora da faixa permitida`, { valor_recebido: valor, minimo, maximo });
  }
  return numero;
}

export function idPlanta(valor: Texto, campo = 'plantaId'): number {
  if (vazio(valor)) throw requisicaoInvalida(`${campo} obrigatório`);
  return inteiroNaFaixa(valor, campo, 1, MAX_INT4);
}

export function idPlantaOpcional(valor: Texto): number | undefined {
  return vazio(valor) ? undefined : idPlanta(valor);
}

export function idRegistro(valor: Texto, campo: string): number {
  if (vazio(valor)) throw requisicaoInvalida(`${campo} obrigatório`);
  return inteiroNaFaixa(valor, campo, 1, MAX_ID_SEGURO);
}

export function nivelOpcional(valor: Texto, campo = 'nivel'): Nivel | undefined {
  if (vazio(valor)) return undefined;
  const limpo = valor.trim().toUpperCase();
  if (!ehNivel(limpo)) {
    throw requisicaoInvalida(`${campo} inválido`, { valores_aceitos: NIVEIS });
  }
  return limpo;
}

export function turnoOpcional(valor: Texto): Turno | undefined {
  if (vazio(valor)) return undefined;
  const turno = normalizarTurno(valor);
  if (turno === null) {
    throw requisicaoInvalida('turno inválido', { valores_aceitos: ['A', 'B', 'C', 'MANHA', 'TARDE', 'NOITE'] });
  }
  return turno;
}

export function statusOpcional(valor: Texto): string | undefined {
  if (vazio(valor)) return undefined;
  const limpo = valor.trim().toUpperCase();
  if (!/^[A-Z0-9_]{1,30}$/.test(limpo)) {
    throw requisicaoInvalida('Filtro de status inválido');
  }
  return limpo;
}

export function booleanoOpcional(valor: Texto, campo: string): boolean | undefined {
  if (vazio(valor)) return undefined;
  const limpo = valor.trim().toLowerCase();
  if (['true', '1', 'sim'].includes(limpo)) return true;
  if (['false', '0', 'nao', 'não'].includes(limpo)) return false;
  throw requisicaoInvalida(`${campo} inválido`, { valores_aceitos: ['true', 'false'] });
}

export function faixaOpcional(valor: Texto, campo: string, padrao: number, maximo: number): number {
  if (vazio(valor)) return padrao;
  return inteiroNaFaixa(valor, campo, 1, maximo);
}

export interface Paginacao {
  limite: number;
  /** Cursor exclusivo: devolve itens com id maior que este. 0 (ou ausente) = início. */
  aposId: number;
}

export const LIMITE_MAXIMO = 100;

export function paginacao(query: { limite?: Texto; apos?: Texto }, limitePadrao: number): Paginacao {
  return {
    limite: faixaOpcional(query.limite, 'limite', limitePadrao, LIMITE_MAXIMO),
    aposId: vazio(query.apos) ? 0 : inteiroNaFaixa(query.apos, 'apos', 0, MAX_ID_SEGURO),
  };
}
