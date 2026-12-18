# Interface do CR Digital

Interface web que consome as seis rotas da nova API (`../backend`). TypeScript estrito, Vite e nenhum framework de UI: cada tela é uma função pura que recebe a resposta da API e devolve HTML, o que torna as telas fáceis de testar.

## Telas

![Painel com as 12 plantas](../docs/imagens/painel.png)

Mais capturas no [README da raiz](../README.md#interface).

| Tela | Rota da API | O que mostra |
|---|---|---|
| Painel | `/health` e `/api/dashboard/:plantaId` (12 plantas) | Medição mais recente de Delay, Speed Loss, Waste e OEE de cada planta, com semáforo, e quantas plantas estão no vermelho |
| Reuniões | `/api/reunioes` | Lista com filtros de planta, nível e turno, presença, PIAPs e planos em aberto; paginação por cursor |
| Resumo | `/api/reunioes/:id/resumo` | Presença, pauta com o tempo de cada pilar, indicadores com meta e override, planos, PIAPs e comentários |
| Dashboard | `/api/dashboard/:plantaId?dias=` | Um gráfico por KPI ao longo dos snapshots, com a meta; medições de cada dia com semáforo |
| PIAPs | `/api/piaps` | Anomalias com filtros de status e Top 3, cadeia de escalonamento e comentários |
| Escalonamentos | `/api/escalonamentos` | Cada subida de nível, a subida anterior e o PIAP de origem |
| Desempenho | — | Legado comparado à nova API (consultas, latência, carga, testes) e as correções feitas |

As telas de dados (reuniões, resumo, dashboard, PIAPs e escalonamentos) mostram o tempo e o número de consultas SQL que a API informou na resposta.

## Rodar

Pré-requisitos: Node.js 20.19 ou superior e a API rodando em `http://localhost:3300` (ver `../backend/README.md`).

```bash
cd frontend
npm ci
npm run dev        # http://localhost:5173
```

O Vite repassa `/api` e `/health` para a API (variável `API_URL`, padrão `http://localhost:3300`), então não é preciso CORS. Para o build de produção:

```bash
npm run build      # gera dist/
npm run preview    # serve dist/ em http://localhost:4173, com o mesmo repasse
```

## Testes

```bash
npm test               # 57 testes
npm run test:coverage
```

Cobrem formatação e escape de HTML (texto da API nunca vira marcação), montagem das URLs, a fonte de dados (resposta, erro `{erro}` da API, falha de rede), as rotas, cada tela renderizada com respostas de exemplo e a aplicação inteira no jsdom: painel, navegação até o dashboard e o resumo, paginação, nova tentativa quando "Carregar mais" falha, filtro, respostas que chegam fora de ordem e erro da API.

## Modo amostra

Uma demonstração hospedada como site estático (GitHub Pages, por exemplo) não alcança a API local. Para esses casos, `npm run build:amostra` grava respostas reais da API em `public/dados.json` (`scripts/gerar-amostra.mjs`: as 12 plantas, os filtros de um parâmetro, 3 páginas de cada lista e o resumo de cada reunião listada) e gera em `dist-amostra/` a mesma interface lendo dessas respostas. Combinações de filtros que não foram gravadas mostram um aviso. As chaves da amostra são os caminhos exatos que a interface pede; um teste garante que o script e a interface montam o mesmo caminho.

## Decisões

- **Sem framework.** São sete telas de leitura; funções `dados → HTML` e um roteador de 30 linhas bastam, e o bundle fica com 30 KB.
- **Rotas em `#nome` simples** (`#reunioes`, `#reuniao-12`, `#dashboard-3`), que funcionam em qualquer servidor estático, sem configuração de rotas no servidor. Os filtros ficam em memória.
- **Escape obrigatório.** Todo valor da API passa por `esc()` antes de entrar no HTML, inclusive ids e contagens; o que vira classe CSS (status do PIAP, semáforo) só entra se estiver numa lista de valores conhecidos. Há testes com `<script>` num campo e com aspas tentando sair de um atributo.
- **Semáforo com palavra, não só cor**, para leitura por daltônicos e em impressão.
- **Painel com 7 dias por planta:** o último dia quase nunca tem os quatro indicadores, então cada indicador mostra a medição mais recente dentro dos 7 dias com dados e a data quando ela é de um dia anterior. Se não houver medição na janela, o cartão diz isso.
- **Respostas atrasadas são descartadas:** trocar de tela, de filtro ou de período antes da resposta chegar não desenha dados do pedido anterior, e uma página pedida em "Carregar mais" não entra numa lista já refiltrada.
