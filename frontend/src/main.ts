import './estilo.css';
import { criarApi, type Api } from './api';
import { ErroApi, fonteAmostra, fonteAoVivo, type Amostra } from './fonte';
import { data } from './formato';
import { definirRota, hashDa, lerRota, type Rota } from './rotas';
import { carregando, erro, maisItens, metricas } from './views/comum';
import { filtrosDashboard, telaDashboard } from './views/dashboard';
import { telaEntrega } from './views/entrega';
import { listaEscalonamentos, listaPiaps, telaEscalonamentos, telaPiaps } from './views/ocorrencias';
import { DIAS_PAINEL, telaPainel, type ResultadoPlanta } from './views/painel';
import { listaReunioes, telaReunioes } from './views/reunioes';
import { telaResumo } from './views/resumo';
import { PLANTAS } from './views/comum';
import type { Pagina } from './tipos';

const app = document.getElementById('app')!;
const aviso = document.getElementById('aviso')!;
let api: Api;
let geracao = 0; // descarta respostas de uma tela que já foi trocada

// Filtros de cada tela ficam em memória para sobreviver à navegação.
const filtros = {
  reunioes: {} as Record<string, string>,
  piaps: {} as Record<string, string>,
  escalonamentos: {} as Record<string, string>,
  dias: 7,
};

const mensagem = (e: unknown) => (e instanceof ErroApi ? e.message : 'Erro inesperado.');
const num = (v: string | undefined) => (v ? Number(v) : null);

function marcarMenu(rota: Rota) {
  const ativo = rota.tela === 'reuniao' ? 'reunioes' : rota.tela;
  document.querySelectorAll<HTMLAnchorElement>('nav.menu a').forEach((a) => {
    if (a.dataset.tela === ativo) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

/** Liga um formulário de filtros: cada mudança grava o filtro e recarrega a lista. */
function ligarFiltros(form: HTMLFormElement | null, destino: Record<string, string>, recarregar: () => void) {
  form?.addEventListener('change', () => {
    for (const k of Object.keys(destino)) delete destino[k];
    new FormData(form).forEach((v, k) => {
      if (typeof v === 'string' && v !== '') destino[k] = v;
    });
    recarregar();
  });
}

/** Lista paginada por cursor: primeira página, "Carregar mais" e filtros. */
async function telaLista<T extends Pagina<unknown>>(
  html: string,
  chave: 'reunioes' | 'piaps' | 'escalonamentos',
  buscar: (apos: number | null) => Promise<T>,
  desenhar: (p: T) => string,
) {
  app.innerHTML = html;
  const lista = app.querySelector<HTMLElement>('[data-lista]')!;
  const mais = app.querySelector<HTMLElement>('[data-mais]')!;
  const caixaMetricas = app.querySelector<HTMLElement>('[data-metricas]')!;
  const minha = geracao;
  let pedido = 0; // só a resposta do pedido mais recente desenha (filtro trocado ou página nova)

  const carregar = async (apos: number | null) => {
    const meu = ++pedido;
    const valido = () => minha === geracao && meu === pedido;
    if (apos === null) lista.innerHTML = carregando();
    mais.innerHTML = apos === null ? '' : carregando('Carregando mais…');
    try {
      const pagina = await buscar(apos);
      if (!valido()) return;
      if (apos === null) lista.innerHTML = desenhar(pagina);
      else lista.insertAdjacentHTML('beforeend', desenhar(pagina));
      mais.innerHTML = pagina.itens.length ? maisItens(pagina.proximo_cursor) : '';
      caixaMetricas.innerHTML = metricas(pagina);
    } catch (e) {
      if (!valido()) return;
      if (apos === null) lista.innerHTML = erro(mensagem(e));
      // a página seguinte falhou: mantém o que já foi carregado e deixa repetir o pedido
      else mais.innerHTML = erro(mensagem(e)) + maisItens(apos, 'Tentar de novo');
    }
  };

  mais.addEventListener('click', (ev) => {
    const botao = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-acao="mais"]');
    if (botao) void carregar(Number(botao.dataset.cursor));
  });
  ligarFiltros(app.querySelector('form.filtros'), filtros[chave], () => void carregar(null));
  await carregar(null);
}

async function painel() {
  app.innerHTML = carregando('Lendo as 12 plantas…');
  const minha = geracao;
  const [saude, ...plantas] = await Promise.all([
    api.saude().catch(() => null),
    ...PLANTAS.map(async (plantaId): Promise<ResultadoPlanta> => {
      try {
        return { plantaId, dashboard: await api.dashboard(plantaId, DIAS_PAINEL), erro: null };
      } catch (e) {
        return { plantaId, dashboard: null, erro: mensagem(e) };
      }
    }),
  ]);
  if (minha !== geracao) return;
  app.innerHTML = telaPainel(plantas, saude, api.modo);
}

async function dashboard(plantaId: number) {
  let pedido = 0;
  const desenhar = async () => {
    const minha = geracao;
    const meu = ++pedido;
    const valido = () => minha === geracao && meu === pedido;
    const corpo = app.querySelector<HTMLElement>('[data-corpo]')!;
    corpo.innerHTML = carregando();
    try {
      const d = await api.dashboard(plantaId, filtros.dias);
      if (valido()) corpo.innerHTML = telaDashboard(d);
    } catch (e) {
      if (valido()) corpo.innerHTML = erro(mensagem(e));
    }
  };
  app.innerHTML = `${filtrosDashboard(plantaId, filtros.dias)}<div data-corpo></div>`;
  app.querySelector('form')!.addEventListener('change', (ev) => {
    const alvo = ev.target as HTMLSelectElement;
    if (alvo.name === 'dias') {
      filtros.dias = Number(alvo.value);
      void desenhar();
    } else {
      definirRota({ tela: 'dashboard', id: Number(alvo.value) });
    }
  });
  await desenhar();
}

async function resumo(id: number) {
  app.innerHTML = carregando();
  const minha = geracao;
  try {
    const r = await api.resumo(id);
    if (minha === geracao) app.innerHTML = telaResumo(r);
  } catch (e) {
    if (minha === geracao) {
      app.innerHTML = `<p class="voltar"><a href="#reunioes" data-ir="reunioes">← Reuniões</a></p>${erro(mensagem(e))}`;
    }
  }
}

let mostrada: string | null = null;

async function mostrar(rota: Rota) {
  mostrada = hashDa(rota);
  geracao++;
  marcarMenu(rota);
  window.scrollTo({ top: 0 });
  const f = filtros;
  switch (rota.tela) {
    case 'painel':
      return painel();
    case 'dashboard':
      return dashboard(rota.id ?? 1);
    case 'reuniao':
      return resumo(rota.id!);
    case 'entrega':
      app.innerHTML = telaEntrega();
      return;
    case 'piaps':
      return telaLista(
        telaPiaps({ status: f.piaps.status ?? null, top3: f.piaps.top3 === 'on' }),
        'piaps',
        (apos) => api.piaps({ status: f.piaps.status ?? null, top3: f.piaps.top3 === 'on', apos }),
        listaPiaps,
      );
    case 'escalonamentos':
      return telaLista(
        telaEscalonamentos({ nivelOrigem: f.escalonamentos.nivelOrigem ?? null, nivelDestino: f.escalonamentos.nivelDestino ?? null }),
        'escalonamentos',
        (apos) => api.escalonamentos({ nivelOrigem: f.escalonamentos.nivelOrigem ?? null, nivelDestino: f.escalonamentos.nivelDestino ?? null, apos }),
        listaEscalonamentos,
      );
    case 'reunioes':
    default:
      return telaLista(
        telaReunioes({ plantaId: num(f.reunioes.plantaId), nivel: f.reunioes.nivel ?? null, turno: f.reunioes.turno ?? null }),
        'reunioes',
        (apos) => api.reunioes({ plantaId: num(f.reunioes.plantaId), nivel: f.reunioes.nivel ?? null, turno: f.reunioes.turno ?? null, apos }),
        listaReunioes,
      );
  }
}

// Dica dos pontos do gráfico (passar o mouse ou focar com o teclado).
const dica = document.createElement('div');
dica.className = 'dica';
dica.setAttribute('role', 'tooltip');
document.body.append(dica);
function mostrarDica(ev: Event) {
  const ponto = (ev.target as HTMLElement).closest<HTMLElement>('.ponto');
  if (!ponto) return void dica.classList.remove('visivel');
  const r = ponto.getBoundingClientRect();
  dica.textContent = ponto.dataset.dica ?? '';
  dica.style.left = `${Math.min(window.innerWidth - 12, Math.max(12, r.left + r.width / 2))}px`;
  dica.style.top = `${r.top + window.scrollY}px`;
  dica.classList.add('visivel');
}
document.addEventListener('pointerover', mostrarDica);
document.addEventListener('focusin', mostrarDica);
document.addEventListener('pointerleave', () => dica.classList.remove('visivel'));

// Links internos usam a rota em memória (o hash é só um nome simples, como #reuniao-12).
document.addEventListener('click', (ev) => {
  const link = (ev.target as HTMLElement).closest<HTMLAnchorElement>('[data-ir]');
  if (!link || ev.metaKey || ev.ctrlKey) return;
  ev.preventDefault();
  definirRota(lerRota(`#${link.dataset.ir}`));
});
window.addEventListener('rota', (ev) => void mostrar((ev as CustomEvent<Rota>).detail));
// Voltar/avançar dispara popstate e, se o hash mudou, também hashchange: desenha uma vez só.
const pelaUrl = () => {
  const rota = lerRota(location.hash);
  if (hashDa(rota) !== mostrada) void mostrar(rota);
};
window.addEventListener('hashchange', pelaUrl);
window.addEventListener('popstate', pelaUrl);

/** Baixa a amostra (alguns MB) mostrando o progresso em bytes. */
async function lerAmostra(): Promise<Amostra> {
  const resposta = await fetch('dados.json');
  if (!resposta.ok || !resposta.body) throw new Error(`HTTP ${resposta.status}`);
  const leitor = resposta.body.getReader();
  const partes: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    partes.push(value);
    bytes += value.length;
    app.innerHTML = carregando(`Abrindo a amostra gravada da API… ${(bytes / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`);
  }
  return JSON.parse(await new Blob(partes as BlobPart[]).text()) as Amostra;
}

async function iniciar() {
  if (import.meta.env.MODE === 'amostra') {
    app.innerHTML = carregando('Abrindo a amostra gravada da API…');
    try {
      const amostra = await lerAmostra();
      api = criarApi(fonteAmostra(amostra));
      aviso.innerHTML = `<b>Amostra gravada da API em ${data(amostra.gerado_em)}.</b> As telas, os filtros mais usados e a paginação funcionam sobre respostas reais; combinações de filtros fora da amostra pedem o projeto rodando localmente.`;
      aviso.hidden = false;
    } catch {
      app.innerHTML = erro('Não foi possível abrir dados.json.');
      return;
    }
  } else {
    api = criarApi(fonteAoVivo(import.meta.env.VITE_API_URL ?? ''));
  }
  await mostrar(lerRota(location.hash));
}

void iniciar();

