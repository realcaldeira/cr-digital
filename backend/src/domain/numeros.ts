/**
 * Conversão de texto numérico vindo do banco (override_valor e meta_indicador.valor
 * são VARCHAR). Aceita ponto ou vírgula como separador decimal.
 *
 * É deliberadamente mais estrita que o legado (double.TryParse com NumberStyles.Any):
 * separador de milhar, notação científica e espaços internos são rejeitados, para que
 * um override digitado errado não vire silenciosamente outro número.
 */
const NUMERO_DECIMAL = /^[+-]?\d+(?:[.,]\d+)?$/;

export function parseNumero(texto: string | null | undefined): number | null {
  if (texto === null || texto === undefined) return null;
  const limpo = texto.trim();
  if (!NUMERO_DECIMAL.test(limpo)) return null;
  const valor = Number(limpo.replace(',', '.'));
  return Number.isFinite(valor) ? valor : null;
}
