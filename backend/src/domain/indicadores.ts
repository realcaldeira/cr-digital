import { parseNumero } from './numeros.js';

export type CorSemaforo = 'VERDE' | 'AMARELO' | 'VERMELHO';

export interface FaixasIndicador {
  nome: string;
  limiteVerde: number;
  limiteAmarelo: number;
}

/**
 * Sentido do indicador. A regra vem das próprias faixas do cadastro: se o limite verde
 * é maior que o amarelo, quanto maior, melhor (OEE: verde >= 85, amarelo >= 75).
 * Nos demais (Delay, Speed Loss, Waste) o verde é o menor limite.
 * Só quando as faixas empatam o nome decide, como fazia o legado.
 */
export function maiorEhMelhor(faixas: FaixasIndicador): boolean {
  if (faixas.limiteVerde !== faixas.limiteAmarelo) {
    return faixas.limiteVerde > faixas.limiteAmarelo;
  }
  return faixas.nome.trim().toUpperCase() === 'OEE';
}

/**
 * Semáforo único para dashboard e resumo de reunião.
 * - maior é melhor: valor >= verde → VERDE; valor >= amarelo → AMARELO; senão VERMELHO.
 * - menor é melhor: valor <= verde → VERDE; valor <= amarelo → AMARELO; senão VERMELHO.
 * Os limites são inclusivos, igual ao dashboard legado. O resumo legado tinha uma
 * condição de amarelo inalcançável para OEE (ver DECISOES.md).
 */
export function calcularSemaforo(valor: number | null, faixas: FaixasIndicador | null): CorSemaforo | null {
  if (valor === null || !Number.isFinite(valor) || faixas === null) return null;
  if (maiorEhMelhor(faixas)) {
    if (valor >= faixas.limiteVerde) return 'VERDE';
    if (valor >= faixas.limiteAmarelo) return 'AMARELO';
    return 'VERMELHO';
  }
  if (valor <= faixas.limiteVerde) return 'VERDE';
  if (valor <= faixas.limiteAmarelo) return 'AMARELO';
  return 'VERMELHO';
}

export interface ValorApurado {
  /** Override numérico válido lançado pelo gestor, ou null. */
  overrideValor: number | null;
  /** Valor usado no semáforo: override quando houver, senão o real medido. */
  valorEfetivo: number | null;
}

/**
 * Override vence o medido. O valor real continua na resposta para auditoria.
 * Override vazio ou não numérico é ignorado (comportamento do legado).
 */
export function apurarValor(real: number | null, overrideTexto: string | null): ValorApurado {
  const overrideValor = parseNumero(overrideTexto);
  return { overrideValor, valorEfetivo: overrideValor ?? real };
}

export interface MetaPeriodo {
  valor: string | null;
  tipoPeriodo: string | null;
  /** Id do registro; desempata metas do mesmo tipo (o mais recente vence). */
  id?: number;
}

export interface MetaResolvida {
  meta: number | null;
  /** DIA, MES, TRIMESTRE, ANO, ou CADASTRO quando veio do cadastro do indicador. */
  tipoPeriodo: string | null;
}

const PRIORIDADE_PERIODO = ['DIA', 'MES', 'TRIMESTRE', 'ANO'] as const;

function prioridade(tipo: string | null): number {
  const indice = PRIORIDADE_PERIODO.indexOf((tipo ?? '').trim().toUpperCase() as (typeof PRIORIDADE_PERIODO)[number]);
  return indice === -1 ? PRIORIDADE_PERIODO.length : indice;
}

/**
 * Meta do período com reserva. A base tem metas DIA, MES, TRIMESTRE e ANO para a mesma
 * planta, indicador e data; o legado pegava qualquer uma (LIMIT 1 sem ORDER BY).
 * Aqui a prioridade é fixa (DIA > MES > TRIMESTRE > ANO > outros) e, no mesmo tipo,
 * vence o registro mais recente (maior id), já que a base chega a ter 16 metas DIA para
 * a mesma planta, indicador e dia. Só vale meta numérica. Sem meta válida, usa a meta
 * do cadastro do indicador. O resultado não depende da ordem em que as linhas chegam.
 */
export function resolverMeta(metas: readonly MetaPeriodo[], metaCadastro: number | null): MetaResolvida {
  const ordenadas = [...metas].sort(
    (a, b) => prioridade(a.tipoPeriodo) - prioridade(b.tipoPeriodo) || (b.id ?? 0) - (a.id ?? 0),
  );
  for (const meta of ordenadas) {
    const valor = parseNumero(meta.valor);
    if (valor !== null) {
      return { meta: valor, tipoPeriodo: (meta.tipoPeriodo ?? '').trim().toUpperCase() || null };
    }
  }
  if (metaCadastro !== null && Number.isFinite(metaCadastro)) {
    return { meta: metaCadastro, tipoPeriodo: 'CADASTRO' };
  }
  return { meta: null, tipoPeriodo: null };
}

/** Tendência gravada no kpi_json do snapshot (chave "tendencia" ou "trend"). */
export function extrairTendencia(kpiJson: unknown): string {
  if (kpiJson !== null && typeof kpiJson === 'object' && !Array.isArray(kpiJson)) {
    const registro = kpiJson as Record<string, unknown>;
    for (const chave of ['tendencia', 'trend']) {
      const valor = registro[chave];
      if (typeof valor === 'string' && valor.trim() !== '') return valor.trim();
    }
  }
  return 'ESTAVEL';
}
