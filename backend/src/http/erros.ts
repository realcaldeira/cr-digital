/** Erro com status HTTP e corpo seguro para o cliente (nunca carrega detalhe interno). */
export class ErroHttp extends Error {
  constructor(
    readonly status: number,
    readonly mensagem: string,
    readonly detalhes: Record<string, unknown> = {},
  ) {
    super(mensagem);
    this.name = 'ErroHttp';
  }

  corpo(): Record<string, unknown> {
    return { erro: this.mensagem, ...this.detalhes };
  }
}

export const requisicaoInvalida = (mensagem: string, detalhes: Record<string, unknown> = {}) =>
  new ErroHttp(400, mensagem, detalhes);

export const naoEncontrado = (mensagem: string) => new ErroHttp(404, mensagem);
