// Rotas em nomes simples no hash (#reunioes, #reuniao-12, #dashboard-3): funcionam
// em qualquer servidor estático, sem regra de reescrita de URL no servidor.

export type Tela = 'painel' | 'reunioes' | 'reuniao' | 'dashboard' | 'piaps' | 'escalonamentos' | 'entrega';
export interface Rota {
  tela: Tela;
  id?: number;
}

const SIMPLES: Tela[] = ['painel', 'reunioes', 'piaps', 'escalonamentos', 'entrega', 'dashboard'];

export function lerRota(hash: string): Rota {
  const nome = hash.replace(/^#/, '');
  const comId = /^(reuniao|dashboard)-(\d{1,15})$/.exec(nome);
  if (comId) {
    const id = Number(comId[2]);
    if (id >= 1) return { tela: comId[1] as Tela, id };
  }
  return SIMPLES.includes(nome as Tela) ? { tela: nome as Tela } : { tela: 'painel' };
}

export function hashDa(rota: Rota): string {
  return rota.id ? `#${rota.tela}-${rota.id}` : rota.tela === 'painel' ? '' : `#${rota.tela}`;
}

/** Troca de tela: atualiza o hash sem disparar hashchange e avisa quem desenha. */
export function definirRota(rota: Rota) {
  const hash = hashDa(rota);
  try {
    history.pushState(null, '', hash || location.pathname + location.search);
  } catch {
    // navegador sem history disponível (iframe restrito): a navegação segue em memória
  }
  window.dispatchEvent(new CustomEvent<Rota>('rota', { detail: rota }));
}
