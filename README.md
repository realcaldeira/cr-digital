# CR Digital

Projeto pessoal de modernização de um sistema de rotinas industriais. Peguei uma API legada em .NET 8, lenta e com consultas em excesso, e reescrevi do zero em Node.js com TypeScript, medindo cada ganho. Também fiz uma interface web para navegar pelos dados.

O sistema acompanha a rotina de gestão de plantas industriais: reuniões de N1 a N5, presença, pauta cronometrada por pilar, quatro indicadores (Delay, Speed Loss, Waste e OEE) com metas e semáforo, anomalias (PIAPs), escalonamento entre níveis e planos de ação.

> Todos os dados são fictícios, gerados por script (`scripts/gerar-dados.js`).

## Resultado

| Rota | Consultas SQL (legado → novo) | Latência p50 (legado → novo) |
|---|---:|---:|
| `GET /api/reunioes` | 61 → 1 | 88 ms → < 1 ms |
| `GET /api/dashboard/:plantaId` | 96 → 4 | 149 ms → 1 ms |
| `GET /api/piaps` | 45 → 3 | 82 ms → < 1 ms |
| `GET /api/escalonamentos` | até 28 → 1 | 68 ms → < 1 ms |
| `GET /api/reunioes/:id/resumo` | 28 → 9 | 51 ms → < 1 ms |

Com 20 conexões simultâneas, o legado aguentou cerca de 100 requisições e depois passou a responder erro 500 em todas, porque abria uma conexão TCP por consulta; a nova API, com pool, terminou todas as rodadas sem erro. Pelo caminho apareceram nove problemas de comportamento no legado (semáforo divergente entre telas, medições que nunca apareciam, erro 500 para entrada inválida, entre outros), todos corrigidos e documentados.

Detalhes, medições e decisões em [backend/DECISOES.md](backend/DECISOES.md).

## Interface

![Painel com as 12 plantas e o semáforo de cada indicador](docs/imagens/painel.png)

| Dashboard da planta | Modo escuro |
|---|---|
| ![Dashboard com um gráfico por indicador e a linha da meta](docs/imagens/dashboard.png) | ![O mesmo dashboard no modo escuro](docs/imagens/dashboard-escuro.png) |
| **Resumo da reunião** | **PIAPs** |
| ![Resumo da reunião com presença, pauta, indicadores, planos e PIAPs](docs/imagens/resumo.png) | ![PIAPs com a escada de escalonamento de N1 a N5](docs/imagens/piaps.png) |

As telas de reuniões, resumo, dashboard, PIAPs e escalonamentos mostram, no canto, o tempo de resposta e quantas consultas SQL a API gastou. A tela **Desempenho** compara o legado com a nova API:

![Tela de desempenho comparando consultas, latência e carga](docs/imagens/desempenho.png)

## Estrutura

| Pasta | O que tem |
|---|---|
| `backend/` | Nova API: Node.js 20+, TypeScript estrito, Fastify 5, SQL parametrizado escrito à mão, migrações de índices, 160 testes unitários e 40 de integração |
| `frontend/` | Interface: TypeScript com Vite, sem framework, 57 testes |
| `legado/` | A API original em .NET 8, mantida para comparação |
| `sql/` | Esquema do banco e massa de dados em CSV |
| `scripts/` | Gerador de dados e carga no PostgreSQL (Linux/macOS e Windows) |
| `docs/use-cases.md` | Regras de negócio e jornadas do sistema |

## Rodar

Pré-requisitos: Docker com Docker Compose e Node.js 20.19 ou superior.

```bash
# 1. Banco: sobe o PostgreSQL 16 (porta 55432) e carrega os dados
PGR_DB_PORT=55432 ./scripts/carga.sh

# 2. API em http://localhost:3300
cd backend
npm ci
npm run build
npm run db:migrate
npm start

# 3. Interface em http://localhost:5173 (em outro terminal)
cd frontend
npm ci
npm run dev
```

No Windows, a carga é `.\scripts\carga.ps1`. O passo a passo completo, as variáveis de ambiente e os testes estão em [backend/README.md](backend/README.md) e [frontend/README.md](frontend/README.md).

Para comparar com o legado campo a campo (precisa do .NET 8 SDK), suba o legado em outra porta, com a API nova no ar:

```bash
PORT=3302 dotnet run --project legado
```

```bash
cd backend && LEGADO_URL=http://localhost:3302 NOVO_URL=http://localhost:3300 npm run comparar
```

## Rotas

- `GET /health`: estado do serviço e do banco
- `GET /api/reunioes`: reuniões com presença, PIAPs e planos em aberto; filtros `plantaId`, `nivel` e `turno`, paginação por cursor
- `GET /api/reunioes/:id/resumo`: tudo de uma reunião (presença, pauta, indicadores, planos, PIAPs, comentários)
- `GET /api/dashboard/:plantaId`: snapshots e KPIs da planta nos últimos dias, com meta, override e semáforo
- `GET /api/piaps`: anomalias com autor, escalonamentos e comentários; filtros `status` e `top3`
- `GET /api/escalonamentos`: trilha de subidas de nível com o registro anterior; filtros `nivelOrigem` e `nivelDestino`
