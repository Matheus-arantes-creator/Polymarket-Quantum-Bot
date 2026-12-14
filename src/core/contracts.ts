/**
 * Endereços oficiais na Polygon (chain id 137).
 * Fonte: https://docs.polymarket.com/resources/contracts
 * Não hardcodar de memória: estes valores foram copiados dessa página.
 */

export const POLYGON_CAIP2 = 'eip155:137';

export const CTF_EXCHANGE = '0xE111180000d2663C0091e4f400237545B87B996B';
export const NEG_RISK_CTF_EXCHANGE = '0xe2222d279d744050d28e00520010520000310F59';

export const EXCHANGE_CONTRACTS: readonly string[] = [CTF_EXCHANGE, NEG_RISK_CTF_EXCHANGE];

const EXCHANGE_SET = new Set(EXCHANGE_CONTRACTS.map((item) => item.toLowerCase()));

export function isOfficialExchange(address: string): boolean {
  return EXCHANGE_SET.has(address.trim().toLowerCase());
}
