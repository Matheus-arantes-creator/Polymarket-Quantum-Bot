# Polymarket Quantum Bot

[English](./README.md)

O Odysseus Tradyn é construído com o Grok e lê o X.

O Grok faz parte do motor. Ele lê posts e notícias no X sobre um mercado e escreve o resumo, com um link em cada fonte. Ele estima uma probabilidade separada, com busca na web e no X, e o preço do mercado não entra nesse prompt. Depois que o bot calculou o tamanho da ordem, o Grok pode escrever uma explicação curta dessa operação. O Grok não envia a ordem sozinho.

Os próximos robôs leem o X. A ligação com o X é o caminho dos próximos robôs: notícias, posts e mercados de contagem de posts, como o dos posts do Elon Musk.

Bot de paper para o CLOB da Polymarket (v2), com várias estratégias num loop curto, checagem de risco e uma probabilidade separada do Grok quando você liga. Ordem real só sai depois que você arma.

Isto não é conselho financeiro. O bot não promete lucro. A maior parte do varejo perde dinheiro. Deixe `DRY_RUN=true` até você mesmo conferir o comportamento.

Os mercados e as respostas do Grok no `npm run demo` são simulados. Servem só para mostrar o funcionamento do loop e da tabela. Não são um resultado real.

## Arquitetura

O loop quente usa 50 ms por padrão (`TICK_MS`). Uma atualização de book no WebSocket do CLOB pode acordá-lo antes. A Gamma atualiza num cache mais lento (`GAMMA_REFRESH_MS`, 15 s). Detalhe em [docs/architecture.md](./docs/architecture.md).

```mermaid
flowchart TD
  tick[Loop quente]
  gamma[Cache de mercados da Gamma]
  books[Books do CLOB: WebSocket, REST se o book envelhece]
  strat[Estratégias em paralelo]
  risk[Risco: tamanho, limites de perda, profundidade, kill switch]
  geo[Geoblock: sem ordem nova se bloqueado ou se a consulta falhar]
  guard[Veto ou ensemble do Grok, quando esse modo está ligado]
  exec[Executor: paper ou CLOB ao vivo]
  shadow[Log shadow do Grok depois da ordem]
  cal[Calibração: Brier e log loss]

  tick --> gamma
  tick --> books
  gamma --> strat
  books --> strat
  strat --> risk
  risk --> geo
  geo --> guard
  guard --> exec
  exec --> shadow
  shadow --> cal
```

| Peça | Função |
| --- | --- |
| `arb` | Compra SIM e NÃO quando a soma dos asks, das taxas e de um buffer fica abaixo de 1. Esta árvore pública só traz este robô. |

Os outros robôs rodam no motor hospedado. O código deles não está neste repositório.

## Como o Grok entra

O Grok fica desligado até `GROK_ENABLED=true`. O cliente chama a Responses API da xAI (`POST https://api.x.ai/v1/responses`) com `GROK_MODEL` (padrão `grok-4.7`). A estimativa de probabilidade usa as ferramentas de servidor `web_search` e `x_search`. O preço do mercado não vai no prompt, para não ancorar o modelo. As chamadas dividem `GROK_MAX_CALLS_PER_HOUR` (padrão 30). Sem chave, com timeout, com erro da API ou com o teto da hora cheio, o Grok não abre ordem sozinho. Em veto e ensemble a ordem segue no tamanho que o bot já tinha calculado.

| Modo | O que faz |
| --- | --- |
| `shadow` | Depois da decisão. Grava `data/grok-shadow.jsonl` (hora, mercado, preço, probabilidade do bot, probabilidade do Grok, confiança, fontes). Não muda a ordem. |
| `veto` | Antes de enviar. Cancela se o Grok discordar da aposta por mais que `GROK_VETO_THRESHOLD` (padrão 0,15) e a confiança for pelo menos `GROK_MIN_CONFIDENCE` (padrão 0,6). O motivo vai para `data/grok-guard.jsonl`. |
| `ensemble` | Média do bot e do Grok, ponderada pela confiança. `GROK_WEIGHT` padrão 0,3, com teto fixo de 0,5. O Grok só pode reduzir ou cancelar o tamanho. Não aumenta e não inventa ordem. |

`npm run calibrate` lê esses logs, busca os mercados já resolvidos na Gamma pública e imprime o Brier score e o log loss do preço, do bot, do Grok e do ensemble. Também conta as ordens que o veto cancelou e um resultado hipotético dessas ordens. Com menos de 50 mercados resolvidos, avisa que a amostra é pequena demais para concluir qualquer coisa. O relatório não é caixa realizado e não descreve o que vem depois.

Com o Grok ligado, uma frase curta em inglês (no máximo 280 caracteres) pode ir para `data/grok-explanations.jsonl` depois de uma ordem enviada ou vetada. Essa frase não busca nada. Quem usa `web_search` e `x_search` são as estimativas de shadow, veto e ensemble.

Mercados de 5, 15 e 60 minutos pulam o guarda do Grok. O modelo fica fora desse ciclo de decisão.

## Construído com o Grok

`npm run grok:explicar -- <slug>` lê posts e notícias de um mercado pela busca do X na API da xAI (`POST https://api.x.ai/v1/responses`, ferramenta `x_search`) e devolve um resumo, fatos que movem o preço, riscos e por que uma entrada faria ou não faria sentido, sempre com o link da fonte. Usa a sua `XAI_API_KEY`. Fica desligado se `GROK_ENABLED` não for true ou se a chave estiver vazia. Não envia ordem. Documentação: https://docs.grok.com/developers/tools/x-search

## Início rápido

```bash
npm install
npm run demo
```

`npm run demo` roda dois ticks do loop quente em modo shadow, em paper, com mercados, books, uma resposta de geoblock e respostas do Grok gravadas em `fixtures/`. Não lê `XAI_API_KEY` e não usa a rede. No fim mostra a tabela de calibração. Esses mercados e essas respostas do Grok são simulados, só para mostrar o funcionamento, e não são um resultado real. Duas das quatro chamadas do fixture erram de propósito, então a tabela sai misturada. A amostra é pequena. O aviso dessa tabela é o recado: esses números não servem para operar.

```bash
cp .env.example .env
npm test
npm run build
npm start
```

Mesa: `http://localhost:3000`. Também `/healthz`, `/api/snapshot`, `/api/ready`, `/api/sizing`.

## Variáveis de ambiente

Copie `.env.example`. A tabela traz o que muda o comportamento. O arquivo lista o resto.

| Variável | Padrão | Significado |
| --- | --- | --- |
| `DRY_RUN` | `true` | Preenchimento em paper. Sem ordem real. |
| `LIVE_ARMED` | `false` | Segunda trava para ordem real. |
| `TRADING_MODE` | vazio | `REAL` ou `LIVE` liga `LIVE_ARMED` quando ele está vazio. |
| `PRIVATE_KEY` | vazio | Assinatura no CLOB ao vivo. `CLOB_PRIVATE_KEY` entra como alias. |
| `ORDER_SIZE_USD` | `5` | Teto de dólares por ordem. |
| `TICK_MS` | `50` | Intervalo do loop quente. |
| `XAI_API_KEY` | vazio | Chave da xAI. Não é usada com o Grok desligado. |
| `GROK_ENABLED` | `false` | Interruptor geral. `false` não chama a API. |
| `GROK_MODE` | `shadow` | `shadow`, `veto` ou `ensemble`. |
| `GROK_MODEL` | `grok-4.7` | Id do modelo na Responses API. |
| `GROK_MAX_CALLS_PER_HOUR` | `30` | Teto compartilhado por estimativas e explicações. |
| `GROK_VETO_THRESHOLD` | `0.15` | O veto só vale se a folga for maior que isto. |
| `GROK_MIN_CONFIDENCE` | `0.6` | O veto só vale com confiança igual ou acima disto. |
| `GROK_WEIGHT` | `0.3` | Peso do ensemble. O guard não deixa passar de 0,5. |
| `BLOCKED_COUNTRIES` | conjunto restrito na API | Lista de fechamento. Ver segurança. |

Ordem ao vivo exige `DRY_RUN=false`, `LIVE_ARMED=true` e chave privada. Veja [deploy/GO-LIVE.md](./deploy/GO-LIVE.md) e [deploy/LIVE.md](./deploy/LIVE.md). Hospedagem: [deploy/DEPLOY-FREE.md](./deploy/DEPLOY-FREE.md). O servidor fica na Irlanda (AWS eu-west-1, Fly `dub`) ou na Holanda (Oracle Amsterdam, Fly `ams`). Ele precisa ficar fora das jurisdições restritas da API.

## Segurança

- Chave só no ambiente. `.env` está no gitignore. O CI roda gitleaks no histórico.
- Use uma carteira dedicada, só com a banca que você aceita operar. Não aponte `PRIVATE_KEY` para uma carteira pessoal.
- O geoblock roda na partida e a cada 6 horas (`GET https://polymarket.com/api/geoblock`). Se `blocked` for true, se o país ou a região estiver em `BLOCKED_COUNTRIES`, ou se a consulta falhar, o bot não abre ordem nova. Ainda pode vender para reduzir uma posição que já tem. O log guarda o motivo e o código do país. Não guarda o IP.
- A lista padrão segue as restrições da API (bloqueio OFAC e só fechamento no frontend e na API), inclusive BR, SK e SI. IE, JP, MT, NL e KR são só de fechamento no frontend da Polymarket. A API não é restrita nesses países, então eles ficam fora da lista padrão. CA e UA não entram como país inteiro. Só as regiões listadas (`CA-ON`, `UA-43` e as outras do `.env.example`).
- Se o cliente CLOB ao vivo não subir, o processo não cai para paper em silêncio.

## Licença

MIT. Copyright 2026 Matheus Arantes. Veja [LICENSE](./LICENSE).
