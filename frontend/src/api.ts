import { ErroApi, type Fonte } from './fonte';
import type { Dashboard, EscalonamentoTrilha, Pagina, Piap, ReuniaoLista, Resumo, Saude } from './tipos';

type Parametros = Record<string, string | number | boolean | null | undefined>;

/**
 * Monta o caminho com a query em ordem alfabética e sem parâmetros vazios. A ordem fixa
 * faz o mesmo filtro gerar sempre a mesma chave, que é como a amostra gravada é indexada.
 */
export function caminho(base: string, parametros: Parametros = {}): string {
  const pares = Object.entries(parametros)
    .filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== false)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return pares.length ? `${base}?${pares.join('&')}` : base;
}

export interface FiltroReunioes {
  plantaId?: number | null;
  nivel?: string | null;
  turno?: string | null;
  apos?: number | null;
}
export interface FiltroPiaps {
  status?: string | null;
  top3?: boolean;
  apos?: number | null;
}
export interface FiltroEscalonamentos {
  nivelOrigem?: string | null;
  nivelDestino?: string | null;
  apos?: number | null;
}

export const LIMITE = 12;

export function criarApi(fonte: Fonte) {
  return {
    modo: fonte.modo,
    // Com o banco fora do ar o /health responde 503 com o corpo de sempre; esse corpo é
    // a resposta, não um erro: sem isso o painel diria "API fora do ar".
    saude: () =>
      fonte.buscar<Saude>('/health').catch((e: unknown) => {
        if (e instanceof ErroApi && e.status === 503 && typeof e.detalhes.banco === 'string') return e.detalhes as unknown as Saude;
        throw e;
      }),
    reunioes: (f: FiltroReunioes = {}) =>
      fonte.buscar<Pagina<ReuniaoLista>>(caminho('/api/reunioes', { ...f, limite: LIMITE })),
    resumo: (id: number) => fonte.buscar<Resumo>(`/api/reunioes/${id}/resumo`),
    dashboard: (plantaId: number, dias: number) =>
      fonte.buscar<Dashboard>(caminho(`/api/dashboard/${plantaId}`, { dias })),
    piaps: (f: FiltroPiaps = {}) => fonte.buscar<Pagina<Piap>>(caminho('/api/piaps', { ...f, limite: LIMITE })),
    escalonamentos: (f: FiltroEscalonamentos = {}) =>
      fonte.buscar<Pagina<EscalonamentoTrilha>>(caminho('/api/escalonamentos', { ...f, limite: LIMITE })),
  };
}

export type Api = ReturnType<typeof criarApi>;
