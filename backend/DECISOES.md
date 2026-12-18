# Decisões técnicas

Este documento explica o que foi escolhido, por quê, o que foi medido e o que muda em relação ao legado. As contagens sobre os dados vêm de consultas na base carregada pelos CSVs (`SEED=20261130`).

## 1. Stack

| Escolha | Motivo | Alternativa descartada |
|---|---|---|
| Node.js + TypeScript (strict) | .NET e Node atenderiam igualmente. Tipos nas linhas do banco e nas respostas pegam erro de contrato em compilação. | .NET 10: igualmente válido; a decisão foi de familiaridade e de velocidade de iteração nos testes. |
| Fastify 5 | Roteamento rápido, `inject()` para testar HTTP sem abrir porta, log JSON (pino) com id de requisição. | Express: mais lento e sem `inject` nativo. |
| `pg` (node-postgres) com SQL escrito à mão | As rotas são leituras com agregação; o ganho está no formato da consulta, e o SQL fica visível para revisão e `EXPLAIN`. Tudo parametrizado. | ORM: geraria N+1 com facilidade e esconderia o SQL que precisa ser otimizado. |
| Vitest | Rápido, TypeScript sem configuração, cobertura v8. | Jest: mais configuração com ESM. |

Sem cache de aplicação. As rotas ficaram rápidas o suficiente com índices e consultas em lote, e um cache traria invalidação e estado compartilhado, exatamente o que o legado tinha de pior (vários dicionários estáticos escritos e nunca lidos, um deles lido sem trava).

## 2. Arquitetura

```
HTTP (app.ts) → validação (http/) → serviço (services/) → repositório SQL (repositories/)
                                         ↓
                              regras puras (domain/)
```

- **domain/** não conhece banco nem HTTP: semáforo, valor efetivo com override, resolução de meta, plano em aberto, turnos. É onde estão os testes de regra de negócio.
- **repositories/** só tem SQL parametrizado e tipos das linhas.
- **services/** junta as linhas e aplica as regras. Recebe uma interface `Consultavel` (só `query`), o que permite testar com um banco falso.
- Cada requisição recebe um `ContadorConsultas` que envolve o pool. É dele que sai o `consultas_sql` da resposta, e os testes de integração usam esse número para provar que não há N+1.
- Nenhum estado global mutável. O processo pode ser replicado atrás de um balanceador.

## 3. Otimizações

### 3.1 Consultas em número fixo

O legado faz uma consulta por item e por relação, e abre uma conexão nova para cada uma. A nova API faz um número fixo de consultas por rota, qualquer que seja o tamanho da página:

| Rota | Legado (página padrão) | Nova | Como |
|---|---:|---:|---|
| `/api/reunioes` (12 itens) | 61 | 1 | página recortada primeiro; planta por JOIN; presença, PIAPs e planos abertos por `LATERAL` com `count(*)` |
| `/api/dashboard/1` (10 dias) | 96 | 4 | planta e snapshots em paralelo; depois medições e metas de todos os dias de uma vez |
| `/api/piaps` (12 itens) | 45 | 3 | PIAPs com autor por JOIN; escalonamentos por `piap_id = ANY($1)`; 5 comentários mais recentes de cada PIAP por `unnest` + `LATERAL ... LIMIT 5` |
| `/api/escalonamentos` (15 itens) | 20 a 28 | 1 | subida anterior e PIAP por JOIN em chave primária |
| `/api/reunioes/1/resumo` | 28 | 9 | uma consulta por bloco, todas filtradas por `reuniao_id` e disparadas em paralelo depois de confirmar que a reunião existe |

O resumo poderia virar uma consulta única com `json_agg`, mas ficaria difícil de ler e de testar. Nove consultas indexadas e paralelas custam menos de 1 ms de banco cada.

### 3.2 Índices

O `schema.sql` só cria chaves primárias e o `UNIQUE` de `planta.codigo`; toda busca por `reuniao_id`, `piap_id`, `planta_id` ou comentário varria a tabela inteira. A migração `sql/migrations/001_indices_consulta.sql` cria nove índices, cada um ligado a uma consulta:

| Índice | Atende |
|---|---|
| `reuniao (planta_id, id)` | lista filtrada por planta, já na ordem do cursor |
| `piap (reuniao_id)`, `plano_acao (reuniao_id)`, `indicador_valor (reuniao_id)` | contagens da lista e blocos do resumo |
| `escalonamento (piap_id, id)` | cadeia de cada PIAP, já ordenada (index-only scan) |
| `dashboard_snapshot (planta_id, periodo DESC, id DESC)` | últimos dias da planta (index-only scan) |
| `indicador_valor (planta_id, periodo)`, `meta_indicador (planta_id, periodo, indicador_id)` | medições e metas do dashboard |
| `comentario (entidade_tipo, entidade_id, criado_em DESC NULLS LAST, id DESC)` | N comentários mais recentes por entidade sem ordenar; `NULLS LAST` porque, no padrão do PostgreSQL, um comentário sem data viria antes de todos os datados |

Presença e pilares já são atendidos pelas chaves primárias `(reuniao_id, ...)`. Os índices usam `CREATE INDEX CONCURRENTLY IF NOT EXISTS` (não bloqueiam escrita e a migração pode ser reaplicada) e a migração termina com `ANALYZE`. Um `CONCURRENTLY` interrompido deixa o índice marcado como `INVALID` com o mesmo nome, e o `IF NOT EXISTS` o pularia para sempre; por isso a migração remove antes os índices `ix_*` inválidos para que sejam recriados (há teste de integração que provoca essa falha).

Exemplos medidos com `EXPLAIN ANALYZE` na base carregada:

| Consulta | Antes | Depois |
|---|---|---|
| PIAPs de uma reunião | Seq Scan, 275 páginas lidas | Index Scan |
| 5 comentários mais recentes de um PIAP | Seq Scan + Sort, 547 páginas | Index Scan com LIMIT |
| Medições de uma planta num dia | Seq Scan, 1.448 páginas | Bitmap Index Scan |
| Comentários da reunião e dos planos dela | — | 1,29 ms → 0,12 ms trocando `OR ... IN (subconsulta)` por `UNION ALL` (o `OR` fazia o planejador ler todos os ~6 mil comentários de planos) |

### 3.3 Pool de conexões

O legado desligou o pool (`Pooling=false`) depois de um "incidente de conexões presas". Isso troca um problema por outro pior: cada consulta abre uma conexão TCP nova. No benchmark com 20 conexões simultâneas, o legado esgotou as portas locais (conexões em `TIME_WAIT`) e passou a responder `500 Failed to connect` **mesmo depois de a carga parar**.

Conexão "presa" normalmente é conexão emprestada e não devolvida. Aqui:

- todo acesso usa `pool.query`, que empresta e devolve a conexão sozinho, inclusive em erro;
- o pool tem teto (`PGR_DB_POOL_MAX`, padrão 20: o resumo dispara 8 consultas em paralelo, e com 10 conexões duas requisições simultâneas já disputavam o pool), espera máxima por conexão (5 s), `statement_timeout` (10 s) e `idle_in_transaction_session_timeout`;
- um erro em conexão ociosa não derruba o processo;
- no `SIGTERM` o servidor para de aceitar conexões, termina as requisições em andamento e fecha o pool.

## 4. Resultados

Ambiente: MacBook (Apple Silicon), PostgreSQL 16 em Docker (OrbStack), legado rodando em container `dotnet/sdk:8.0` em Release, nova API com Node 26. Carga com autocannon (`npm run bench`), 8 s por rota, ids variados entre as requisições. Os números servem para comparar as duas versões na mesma máquina, não como capacidade de produção.

### Latência sem concorrência (1 conexão)

Mede o custo de uma requisição isolada, sem fila.

| Rota | Legado p50 | Legado p99 | Nova p50 | Nova p99 | Legado req/s | Nova req/s |
|---|---:|---:|---:|---:|---:|---:|
| `/api/reunioes` | 88 ms | 101 ms | < 1 ms | 1 ms | 11 | 1.229 |
| `/api/dashboard/:plantaId` | 149 ms | 181 ms | 1 ms | 2 ms | 6 | 903 |
| `/api/piaps` | 82 ms | 90 ms | < 1 ms | < 1 ms | 12 | 2.149 |
| `/api/escalonamentos` | 68 ms | 106 ms | < 1 ms | < 1 ms | 28 | 3.183 |
| `/api/reunioes/:id/resumo` | 51 ms | 118 ms | < 1 ms | < 1 ms | 20 | 1.653 |

### Sob carga (20 conexões simultâneas)

| Rota | Nova sem índices (req/s, p99) | Nova com índices (req/s, p50, p99) | Legado: respostas 200 em 8 s |
|---|---:|---:|---:|
| `/health` | 43.732 | 45.776 · 0 · 0 ms | 22.167 (sem banco) |
| `/api/reunioes` | 734 · 36 ms | 15.846 · 1 · 2 ms | 102 de 21.748 |
| `/api/dashboard/:plantaId` | 1.126 · 22 ms | 2.214 · 8 · 12 ms | 0 de 33.667 |
| `/api/piaps` | 748 · 34 ms | 9.747 · 2 · 2 ms | 0 de 33.489 |
| `/api/escalonamentos` | 17.332 · 1 ms | 18.430 · 1 · 1 ms | 0 de 33.603 |
| `/api/reunioes/:id/resumo` | 591 · 41 ms | 4.114 · 4 · 6 ms | 0 de 33.684 |

A nova API terminou todas as rodadas com zero erros. O legado aguentou cerca de 100 requisições e depois passou a responder `500 Failed to connect` em todas: sem pool, cada consulta abre uma conexão TCP, as portas locais se esgotam em `TIME_WAIT`, e ele só volta a responder uns 20 segundos depois de a carga parar. Por isso a coluna dele mostra respostas com sucesso, não req/s.

A coluna "sem índices" (medida com pool de 10) isola o efeito da migração: reuniões ganham 21× e PIAPs 13× só por trocar varreduras por busca em índice. Em escalonamentos as consultas já usavam chave primária. O resumo foi de 591 para 2.305 req/s com os índices e para 4.114 quando o pool padrão passou de 10 para 20 conexões (seção 7).

## 5. Diferenças em relação ao legado

Os nomes de campo e o formato das respostas foram mantidos. O script `npm run comparar` compara as duas APIs campo a campo; com a base de referência, listas de reuniões, PIAPs e escalonamentos saem idênticas. Toda outra diferença é uma destas, feita de propósito:

### Correções

1. **Semáforo do OEE no resumo da reunião.** O resumo legado testava `valor < amarelo` e, dentro disso, `valor >= verde`, condição impossível para o OEE (verde 85, amarelo 75). Resultado: OEE entre 75 e 85 aparecia **VERDE** no resumo e **AMARELO** no dashboard. Isso atinge 4.550 das 16.000 medições de OEE (28%). Agora as duas telas usam a mesma função (`domain/indicadores.ts`). (`GerenciadorCrDigital.cs:691`)
2. **Dashboard escondia medições.** O legado lia `LIMIT 8` medições por dia, sem `ORDER BY`. A base tem 17,1 medições por planta e dia em média, e 36.759 das 64.000 nunca apareciam (e as que apareciam podiam mudar entre chamadas). Agora vêm todas, ordenadas por dia, indicador e id. (`MotorIndicadoresLegado.cs:246`)
3. **`dias` contava linhas, não dias.** Há 3,4 snapshots por planta e dia; `dias=10` devolvia 10 snapshots (2 a 4 dias) e repetia as mesmas consultas para cada snapshot do mesmo dia. Agora `dias=N` traz os N dias mais recentes com dados, com todos os snapshots de cada um, e cada dia é consultado uma vez. "Dia com dados" é um dia com snapshot ou com medição: 265 dias de planta têm medição e nenhum snapshot (1.257 medições), e sumiriam se a lista de dias saísse só dos snapshots; nesses dias `kpis_por_dia` traz as medições e não há snapshot correspondente. Snapshot com `periodo` nulo não pertence a dia nenhum e fica de fora. (`MotorIndicadoresLegado.cs:170`)
4. **Meta ambígua.** Há metas `DIA`, `MES`, `TRIMESTRE` e `ANO` para a mesma planta, indicador e data em 9.100 combinações, e até 16 metas do mesmo tipo para a mesma chave; o legado pegava qualquer uma (`LIMIT 1` sem ordem). Agora a prioridade é fixa: DIA, MES, TRIMESTRE, ANO e, no mesmo tipo, o registro mais recente (maior `id`), então a resposta não depende da ordem em que o banco devolve as linhas. Meta não numérica é ignorada; sem meta válida, vale a do cadastro do indicador e `tipo_periodo` passa a ser `CADASTRO` (o legado dizia `DIA`, o que era falso). (`MotorIndicadoresLegado.cs:289`)
5. **Resumo sem meta.** A especificação pede meta por indicador no resumo; o legado consultava a meta e descartava. Agora os indicadores do resumo têm `meta` e `tipo_periodo`. (`GerenciadorCrDigital.cs:727`)
6. **Pilares fora de ordem.** A pauta tem ordem estrita, mas a consulta legada não ordenava. Agora vêm por `pilar.ordem`. (`GerenciadorCrDigital.cs:599`)
7. **Erros 500 por entrada inválida.** `/api/dashboard/99999999999` estourava o `int.Parse` e virava 500. Agora ids fora da faixa do tipo da coluna são `400`. Filtros inválidos que o legado ignorava em silêncio (`turno`, `top3`, `dias`) também são `400`, com os valores aceitos.
8. **Vazamento de detalhe interno.** O legado devolvia `ex.Message` no campo `detalhe` (inclusive endereço do banco). Agora o `500` traz só `request_id`; o detalhe vai para o log. `/health` responde `503` (não `500`) sem detalhe.
9. **Ordem dos comentários.** Os 5 comentários mais recentes de um PIAP agora desempatam por `id`, e os comentários do resumo vêm em ordem cronológica.

### Acréscimos (não quebram clientes existentes)

- Paginação por cursor (`limite`, `apos`, `proximo_cursor`). Sem os parâmetros, a resposta é a mesma do legado.
- No resumo: bloco `presenca` (total, presentes, ausentes), `em_aberto` em cada plano, `id` e `autor` nos comentários dos planos, `criado_em` nos escalonamentos dos PIAPs.
- No dashboard: `dias` efetivamente usado e `periodo` em cada KPI.
- Cabeçalhos `x-request-id`, `x-content-type-options: nosniff` e `cache-control: no-store`.

### Mudança de contrato no dashboard

No legado cada snapshot trazia os KPIs do seu dia (até 8). Com todas as medições do dia (correção 2) e vários snapshots por dia, repetir a lista em cada snapshot fazia a resposta crescer ~10× (planta 1, `dias=30`: 561 KB). Agora os snapshots vêm sem `kpis` e as medições vêm uma vez por dia em `kpis_por_dia: [{ periodo, kpis }]`, na mesma ordem dos snapshots. O cliente liga um ao outro por `periodo`. Tamanho resultante, planta 1:

| `dias` | Legado (8 KPIs truncados, por snapshot) | Nova, KPIs repetidos por snapshot | Nova, `kpis_por_dia` |
|---:|---:|---:|---:|
| 10 | 18,7 KB | 155 KB | 46 KB |
| 30 | 55 KB | 561 KB | 144 KB |

A resposta continua maior que a do legado porque traz as 17 medições por dia que ele escondia; um cliente que só quer a tendência usa `snapshots`, que segue pequeno.

### Nulos no lugar de valores inventados

O legado preenchia campo ausente com um valor plausível: nível `"N1"`, status `"ABERTA"`, texto `""`, número `0` e semáforo `"VERDE"` para indicador sem cadastro. Isso faz um dado faltante parecer um dado bom (um indicador desconhecido aparecia verde). A nova API devolve `null` nesses casos, e o semáforo é `null` quando não há valor ou faixas para calcular.

### Mantido de propósito

- `total` continua sendo a quantidade de itens da página, como no legado. Mudar o significado quebraria clientes; um total geral exigiria `count(*)` em cada chamada e foi deixado de fora (o cursor resolve a navegação).
- Semáforo pelas faixas do cadastro, não pela meta. O `use-cases.md` diz "verde: dentro ou acima da meta", mas o cadastro define verde ≤ 4% para Delay com meta de 8%; pela meta, 14.952 medições mudariam de cor. Seguimos as faixas, que são o que o legado e o cadastro aplicam; a mudança deve ser decidida pelo negócio.
- O sentido do indicador (maior é melhor) sai das faixas: se `limite_verde > limite_amarelo`, maior é melhor. O nome `OEE` só decide quando as faixas empatam. Um indicador novo com faixas coerentes funciona sem mudar código.
- Participantes não são filtrados pela planta da reunião: em 100% das reuniões há um participante de outra unidade (especialista convidado), e filtrar o faria sumir.
- Plano em aberto: `concluido` diferente de verdadeiro e status (sem espaços nas pontas, maiúsculo) diferente de `CONCLUIDO` e `CANCELADO`. A mesma normalização (espaço, tab, CR, LF) é usada no SQL da lista e no TypeScript do resumo, para as duas contagens nunca divergirem.
- O nível de origem de um escalonamento vem de `nivel_origem`, não do nível da reunião: na base, a primeira subida não parte do nível da reunião de origem em 5.933 dos 8.000 PIAPs (74%).
- Campos de diagnóstico `tempo_ms` e `consultas_sql` foram mantidos.

## 6. Testes

- **Unitários (`npm test`)**: regras de domínio (limites inclusivos do semáforo para os quatro KPIs, OEE invertido, regressão do bug do resumo, override com vírgula, override inválido e override zero, prioridade de meta, plano em aberto), validação de cada parâmetro, montagem das respostas com banco falso (agrupamentos, nulos, paginação) e a camada HTTP (`400` sem tocar no banco, `404`, `405`, `500` sem vazamento, `503` no health).
- **Integração (`npm run test:integration`)**: sobem um banco temporário com o `schema.sql` original, as migrações e uma massa pequena em que cada linha existe para exercitar uma regra (comentário no próprio `massa.sql`). Verificam o contrato de cada rota, os filtros, a paginação sem repetir nem pular itens, o número de consultas por rota, que esse número não cresce com a página, e que a contagem de planos em aberto feita em SQL bate com a regra em TypeScript.
- **Números**: 160 testes unitários e 40 de integração. Cobertura dos unitários: 94% das linhas no geral, 100% em `domain/`; `db/` (pool e migração) é coberto pelos testes de integração.
- **Pasta limpa**: o projeto copiado sem `node_modules` passou por `npm ci`, typecheck, testes unitários e de integração, build, migração e subida da API com Node 20.20 (Linux) e Node 26 (macOS).
- **Comparação com o legado (`npm run comparar`)** e **carga (`npm run bench`)**: scripts manuais, porque dependem do legado rodando.

## 7. Revisão de código

Ao fim da implementação reli o código inteiro como revisor, procurando erro de comportamento, de desempenho e de operação, e medindo o que dava para medir (tamanho das respostas, pool sob 200 conexões). O que encontrei e o que fiz:

| Achado | Gravidade | Tratamento |
|---|---|---|
| Dashboard ~10× maior que o legado: KPIs do dia repetidos em cada snapshot | média | corrigido: `kpis_por_dia` (ver seção 5) |
| Escolha de meta não determinística entre metas do mesmo tipo (até 16 por chave) | média-baixa | corrigido: desempate por `id` mais recente, com teste unitário e de integração |
| Migração pulava índice `INVALID` deixado por `CONCURRENTLY` interrompido | baixa | corrigido, com teste de integração que provoca a falha |
| Resumo dispara 8 consultas paralelas num pool de 10 | baixa | pool padrão passou a 20; a 200 conexões o resumo já respondia sem erro |
| URL malformada (`%ZZ`) devolvia o corpo de erro do Fastify | baixa | corrigido: `frameworkErrors` devolve `{erro}`, com teste |
| `TRIM` do SQL e `trim()` do JS removem caracteres diferentes | detalhe | corrigido: mesma lista de caracteres nos dois lados, com teste |
| Erro de conexão ociosa do pool não era logado | detalhe | corrigido |
| Hook do `405` não retornava o `reply` | detalhe | corrigido |
| `db:migrate` dependia do `tsx` (dependência de desenvolvimento) | detalhe | corrigido: roda de `dist/`; `db:migrate:dev` usa o fonte |
| Nulos no lugar dos padrões do legado e snapshot sem `periodo` omitido não estavam documentados | doc | documentado na seção 5 |
| Dashboard pulava dias com medição e sem snapshot (265 dias de planta, 1.257 medições) | média | corrigido: os dias saem da união de snapshots e medições, ainda em 4 consultas; teste unitário e de integração |
| Migração chamada por um symlink saía com código 0 sem migrar nada | média-baixa | corrigido: o caminho do script é comparado depois de `realpath` |
| TIMESTAMP com fração de segundo sairia fora do formato do contrato | baixa | corrigido: a fração é cortada na leitura, com teste (a base atual não tem nenhum caso) |
| Filtro de status dos PIAPs não ignorava espaços nas pontas, ao contrário do resto do código | detalhe | corrigido |
| `top3=false` não trazia PIAP com `top3` nulo, que a própria API devolve como `false` | baixa | corrigido: o filtro compara `COALESCE(top3, FALSE)`, com teste de integração (a base atual não tem nenhum caso) |
| Comentário sem data passaria na frente nos "5 mais recentes" | baixa | corrigido: ordenação e índice com `NULLS LAST`; a migração `002` remove o índice antigo das bases já migradas, com teste |

## 8. Frontend

Para navegar pelos dados e ver o efeito das otimizações: `../frontend`, TypeScript com Vite e sem framework, consumindo as seis rotas (painel das 12 plantas, reuniões, resumo, dashboard com gráficos, PIAPs, escalonamentos). Cada tela exibe o `tempo_ms` e o `consultas_sql` da resposta. 57 testes, incluindo a aplicação inteira no jsdom. Detalhes e decisões em `../frontend/README.md`.

## 9. O que ficou de fora


- **Rotas de escrita**: as jornadas descrevem criação e edição, mas esta versão cobre só as seis rotas de leitura. Se vierem, as sequências precisam de `setval` depois da carga, porque o script grava os ids prontos e as sequências ficam em 1.
- **Reprocessamento histórico e cascateamento N1→N5 de KPIs**: descritos no `use-cases.md`, sem rota correspondente no contrato.
- **Total geral nas listas**: ver "Mantido de propósito".
- **Autenticação, rate limiting e métricas Prometheus**: fora do escopo deste projeto; o lugar natural é um plugin Fastify ou o gateway.
