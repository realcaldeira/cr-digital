export const NIVEIS = ['N1', 'N2', 'N3', 'N4', 'N5'] as const;
export type Nivel = (typeof NIVEIS)[number];

export function ehNivel(texto: string): texto is Nivel {
  return (NIVEIS as readonly string[]).includes(texto);
}

/**
 * Normalização de status igual à do SQL (BTRIM com espaço, tab, CR e LF + UPPER), para
 * que a contagem feita no banco e a regra aplicada aqui nunca divirjam.
 */
export function normalizarStatus(status: string | null): string {
  return (status ?? '').replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, '').toUpperCase();
}

/** Plano em aberto: não concluído e com status diferente de CONCLUIDO e CANCELADO. */
export function planoEmAberto(plano: { concluido: boolean | null; status: string | null }): boolean {
  if (plano.concluido === true) return false;
  const status = normalizarStatus(plano.status);
  return status !== 'CONCLUIDO' && status !== 'CANCELADO';
}

/**
 * Status de PIAP considerados encerrados. A lista é a mesma usada pelo legado ao
 * contar PIAPs abertos; a base só usa CONCLUIDO, mas FECHADO e RESOLVIDO ficam por
 * compatibilidade.
 */
const STATUS_PIAP_ENCERRADO = new Set(['CONCLUIDO', 'FECHADO', 'RESOLVIDO']);

export function piapEmAberto(status: string | null): boolean {
  return !STATUS_PIAP_ENCERRADO.has((status ?? '').trim().toUpperCase());
}

/**
 * Turnos aceitos pelo filtro herdado do legado (?turno=). As faixas são de hora
 * cheia de início da reunião; o turno C atravessa a meia-noite.
 */
export const TURNOS = {
  A: { de: 6, ate: 14 },
  B: { de: 14, ate: 22 },
  C: { de: 22, ate: 6 },
} as const;
export type Turno = keyof typeof TURNOS;

const APELIDOS_TURNO: Record<string, Turno> = {
  A: 'A',
  MANHA: 'A',
  B: 'B',
  TARDE: 'B',
  C: 'C',
  NOITE: 'C',
};

export function normalizarTurno(texto: string): Turno | null {
  const limpo = texto
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');
  return APELIDOS_TURNO[limpo] ?? null;
}
