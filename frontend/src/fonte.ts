// De onde vêm os dados. "ao vivo" chama a API; "amostra" lê respostas gravadas da API
// num arquivo dados.json (usado onde a API não está acessível, como numa demonstração estática).

export class ErroApi extends Error {
  constructor(
    readonly status: number,
    mensagem: string,
    readonly detalhes: Record<string, unknown> = {},
  ) {
    super(mensagem);
    this.name = 'ErroApi';
  }
}

export interface Fonte {
  readonly modo: 'ao-vivo' | 'amostra';
  buscar<T>(caminho: string): Promise<T>;
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export function fonteAoVivo(base = '', fetcher: Fetch = (u, i) => fetch(u, i)): Fonte {
  return {
    modo: 'ao-vivo',
    async buscar<T>(caminho: string): Promise<T> {
      let resposta: Response;
      try {
        resposta = await fetcher(base + caminho, { headers: { accept: 'application/json' } });
      } catch {
        throw new ErroApi(0, 'Não foi possível falar com a API. Ela está rodando na porta 3300?');
      }
      const corpo = (await resposta.json().catch(() => null)) as Record<string, unknown> | null;
      if (!resposta.ok) {
        const mensagem = typeof corpo?.erro === 'string' ? corpo.erro : `Erro ${resposta.status}`;
        throw new ErroApi(resposta.status, mensagem, corpo ?? {});
      }
      return corpo as T;
    },
  };
}

/** Respostas gravadas, indexadas pelo caminho exato da requisição (ver api.ts#caminho). */
export interface Amostra {
  gerado_em: string;
  respostas: Record<string, unknown>;
}

export function fonteAmostra(amostra: Amostra): Fonte {
  return {
    modo: 'amostra',
    async buscar<T>(caminho: string): Promise<T> {
      if (!(caminho in amostra.respostas)) {
        throw new ErroApi(
          404,
          'Esta combinação não está na amostra gravada. Rode o projeto localmente para consultar a API ao vivo.',
          { caminho },
        );
      }
      return amostra.respostas[caminho] as T;
    },
  };
}
