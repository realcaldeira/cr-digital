# CR Digital API (Node.js + TypeScript)

Backend que substitui a aplicação legada em `../legado` (.NET 8). Expõe as mesmas seis rotas de leitura, com os mesmos nomes de campo, consultas em número fixo por requisição, índices próprios e testes automatizados.

As escolhas técnicas, as otimizações e cada diferença de comportamento em relação ao legado estão em [DECISOES.md](DECISOES.md).

## Requisitos

- Node.js 20.11 ou superior (testado em 20 e 26)
- Docker com Docker Compose, para o PostgreSQL 16 do repositório

## Do zero até a API no ar

Todos os comandos partem da raiz do repositório.

```bash
# 1. Banco: sobe o PostgreSQL (porta 55432) e carrega os CSVs
PGR_DB_PORT=55432 ./scripts/carga.sh
```

No Windows, use `.\scripts\carga.ps1` com `$env:PGR_DB_PORT = "55432"`.

```bash
# 2. Dependências, compilação e índices (a migração é idempotente: pode rodar de novo)
cd backend
npm ci
npm run build
npm run db:migrate
```

```bash
# 3. Iniciar (porta 3300, a mesma do legado)
npm start
```

Para desenvolvimento, `npm run dev` recarrega a cada alteração.

```bash
# 4. Interface web em http://localhost:5173, ver ../frontend/README.md
cd ../frontend && npm ci && npm run dev
```

```bash
# 5. Conferir
curl http://localhost:3300/health
curl "http://localhost:3300/api/reunioes?plantaId=1&limite=5"
curl http://localhost:3300/api/reunioes/1/resumo
```

## Testes

```bash
# Unitários: regras de negócio, validação, montagem das respostas e erros HTTP. Não precisam de banco.
npm test

# Integração: precisam do PostgreSQL do passo 1 no ar.
# Criam um banco temporário (schema original + migrações + massa controlada) e o removem ao final.
npm run test:integration

# Os dois em sequência
npm run test:all

# Cobertura dos unitários (relatório em coverage/)
npm run test:coverage
```

## Rotas

Todas aceitam `GET` (e `HEAD`); outros métodos recebem `405`. Erros têm o formato `{ "erro": "...", ... }` e nunca expõem mensagens internas; um `500` traz só o `request_id`, que também vai no cabeçalho `x-request-id` e no log.

| Rota | Parâmetros | Observação |
|---|---|---|
| `GET /health` | — | `200` com o banco no ar, `503` sem ele |
| `GET /api/reunioes` | `plantaId`, `nivel` (N1–N5), `turno` (A/B/C ou MANHA/TARDE/NOITE), `limite` (1–100, padrão 12), `apos` | 1 consulta |
| `GET /api/reunioes/:id/resumo` | — | 9 consultas fixas; `404` se a reunião não existe |
| `GET /api/dashboard/:plantaId` | `dias` (1–30, padrão 10) | 4 consultas; `404` se a planta não existe |
| `GET /api/piaps` | `status`, `top3` (true/false), `limite` (padrão 12), `apos` | 3 consultas |
| `GET /api/escalonamentos` | `nivelOrigem`, `nivelDestino`, `limite` (padrão 15), `apos` | 1 consulta |

### Paginação

As listas devolvem `total` (itens nesta página, como o legado), `proximo_cursor` e `itens`. Para a próxima página, repita a chamada com `?apos=<proximo_cursor>`; `null` indica que acabou. Sem `limite` e sem `apos` a resposta é a mesma do legado.

Toda resposta de sucesso traz também `tempo_ms` e `consultas_sql` da própria requisição, como o legado fazia.

## Configuração

| Variável | Padrão | Uso |
|---|---|---|
| `PORT` | `3300` | Porta HTTP |
| `HOST` | `0.0.0.0` | Interface de escuta |
| `LOG_LEVEL` | `info` | Nível do log JSON (pino) |
| `PGR_DB_HOST` | `localhost` | Host do PostgreSQL |
| `PGR_DB_PORT` | `55432` | Porta do PostgreSQL |
| `PGR_DB_NAME` | `pgr_teste` | Banco |
| `PGR_DB_USER` | `pgr_dev` | Usuário |
| `PGR_DB_PASSWORD` | `pgr_dev_password` | Senha |
| `PGR_DB_POOL_MAX` | `20` | Conexões máximas no pool |
| `PGR_DB_CONNECT_TIMEOUT_MS` | `5000` | Espera máxima por uma conexão |
| `PGR_DB_STATEMENT_TIMEOUT_MS` | `10000` | Tempo máximo de uma consulta no PostgreSQL |

## Medir e comparar com o legado

Com o legado e a nova API no ar ao mesmo tempo (o legado em outra porta, por exemplo `PORT=3302`):

```bash
# Diferenças campo a campo entre as respostas (toda diferença deve estar no DECISOES.md)
LEGADO_URL=http://localhost:3302 NOVO_URL=http://localhost:3300 npm run comparar

# Carga com autocannon, uma rota por vez; grava resultados/bench-<rotulo>.json
BASE_URL=http://localhost:3300 ROTULO=novo DURACAO=10 CONEXOES=20 npm run bench
```

## Estrutura

```
src/
  domain/        regras puras: semáforo, override, meta, plano em aberto, turnos
  http/          validação de entrada e erros HTTP
  repositories/  SQL parametrizado, um arquivo por assunto
  services/      montagem das respostas a partir das linhas e das regras
  db/            pool, contagem de consultas e migrações
  app.ts         rotas Fastify, 404/405 e tratamento de erros
  server.ts      inicialização e encerramento gracioso
sql/migrations/  índices (CREATE INDEX CONCURRENTLY IF NOT EXISTS)
test/unit/       testes sem banco
test/integration/ testes contra PostgreSQL real, com massa em massa.sql
scripts/         benchmark e comparação com o legado
```
