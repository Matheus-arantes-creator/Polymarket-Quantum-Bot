/**
 * Caminho ao vivo do motor público.
 *
 * Usa @polymarket/client (ts-sdk): createSecureClient, placeLimitOrder,
 * placeMarketOrder, cancelOrder, cancelAll e sendOrderHeartbeat.
 * O heartbeat é POST /v1/heartbeats. A primeira chamada aceita arma o cancelamento
 * se o processo morrer. Intervalo de 5 s. Fonte:
 * https://docs.polymarket.com/api-reference/trade/send-heartbeat
 *
 * Nenhuma função de ordem ficou em @polymarket/clob-client-v2.
 * O pacote antigo pode continuar instalado, mas o executor não importa mais ele.
 *
 * A assinatura delegada do cliente (Privy + session key) mora no tradyn-server,
 * fora deste repositório público.
 */
export const SDK_LIVE = '@polymarket/client' as const;
