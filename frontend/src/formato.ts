// Formatação e escape. Todo texto vindo da API passa por esc() antes de virar HTML.

const ENTIDADES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function esc(valor: unknown): string {
  if (valor === null || valor === undefined) return '';
  return String(valor).replace(/[&<>"']/g, (c) => ENTIDADES[c] ?? c);
}

/** Texto ou travessão quando o dado não veio. */
export function ou(valor: unknown, vazio = '—'): string {
  return valor === null || valor === undefined || valor === '' ? vazio : esc(valor);
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** "2026-02-13" ou "2026-02-13 15:00:00" → "13 fev 2026". Sem fuso: a API manda data local. */
export function data(texto: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(texto ?? '');
  if (!m) return '—';
  return `${Number(m[3])} ${MESES[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
}

/** "2026-02-13" → "13/02". */
export function dataCurta(texto: string | null | undefined): string {
  const m = /^\d{4}-(\d{2})-(\d{2})/.exec(texto ?? '');
  return m ? `${m[2]}/${m[1]}` : '—';
}

/** "2026-02-13 15:00:00" → "15:00". */
export function hora(texto: string | null | undefined): string {
  const m = /(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(texto ?? '');
  return m ? `${m[1]}:${m[2]}` : '—';
}

export function dataHora(texto: string | null | undefined): string {
  return texto ? `${data(texto)}, ${hora(texto)}` : '—';
}

/** Segundos → "15 min 53 s", "1 h 02 min", "40 s". */
export function duracao(segundos: number | null | undefined): string {
  if (segundos === null || segundos === undefined || !Number.isFinite(segundos)) return '—';
  const s = Math.max(0, Math.round(segundos));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h) return `${h} h ${String(m).padStart(2, '0')} min`;
  if (m) return r ? `${m} min ${String(r).padStart(2, '0')} s` : `${m} min`;
  return `${r} s`;
}

export function numero(valor: number | null | undefined, casas = 2): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return '—';
  return valor.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: casas });
}

/** "EM_TRATATIVA" → "Em tratativa". */
export function rotulo(codigo: string | null | undefined): string {
  if (!codigo) return '—';
  const t = codigo.replace(/_/g, ' ').toLowerCase();
  return esc(t.charAt(0).toUpperCase() + t.slice(1));
}

const NOMES_SEMAFORO: Record<string, string> = { VERDE: 'Verde', AMARELO: 'Amarelo', VERMELHO: 'Vermelho' };

/** Sufixo de classe CSS do semáforo; qualquer valor fora da lista vira "nulo". */
export function classeSemaforo(semaforo: string | null | undefined): string {
  return semaforo && Object.hasOwn(NOMES_SEMAFORO, semaforo) ? semaforo.toLowerCase() : 'nulo';
}

/** Selo de semáforo: cor e palavra, para não depender só da cor. */
export function selo(semaforo: string | null | undefined): string {
  if (!semaforo || !Object.hasOwn(NOMES_SEMAFORO, semaforo)) return '<span class="selo selo-nulo">Sem faixa</span>';
  return `<span class="selo selo-${semaforo.toLowerCase()}"><i aria-hidden="true"></i>${NOMES_SEMAFORO[semaforo]}</span>`;
}

const SETAS: Record<string, string> = { MELHORA: '↗ Melhora', QUEDA: '↘ Queda', ESTAVEL: '→ Estável' };
export function tendencia(t: string | null | undefined): string {
  return t && Object.hasOwn(SETAS, t) ? SETAS[t]! : rotulo(t);
}

/** "Unidade Industrial Beta (PL-02)" → "Beta (PL-02)". */
export function nomeCurtoPlanta(nome: string | null | undefined): string {
  return nome ? esc(nome.replace(/^Unidade Industrial\s+/i, '')) : '—';
}
