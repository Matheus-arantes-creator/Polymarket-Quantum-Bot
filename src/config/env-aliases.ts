/**
 * Map Odysseus-Tradyn / common Polymarket env names → Quantum bot keys.
 * Runs before Zod parse. Never logs secret values.
 */
const ALIASES: Array<[from: string, to: string]> = [
  ['CLOB_PRIVATE_KEY', 'PRIVATE_KEY'],
  ['POLY_PRIVATE_KEY', 'PRIVATE_KEY'],
  ['PK', 'PRIVATE_KEY'],

  ['CLOB_API_KEY', 'CLOB_API_KEY'],
  ['CLOB_SECRET', 'CLOB_API_SECRET'],
  ['CLOB_API_SECRET', 'CLOB_API_SECRET'],
  ['CLOB_PASS_PHRASE', 'CLOB_API_PASSPHRASE'],
  ['CLOB_PASSPHRASE', 'CLOB_API_PASSPHRASE'],
  ['CLOB_API_PASSPHRASE', 'CLOB_API_PASSPHRASE'],

  ['POLYMARKET_FUNDER', 'FUNDER_ADDRESS'],
  ['FUNDER', 'FUNDER_ADDRESS'],
  ['PROXY_ADDRESS', 'PROXY_WALLET'],
  ['POLYMARKET_PROXY', 'PROXY_WALLET'],
  ['POLY_PROXY_WALLET', 'PROXY_WALLET'],

  ['POLYMARKET_SIGNATURE_TYPE', 'SIGNATURE_TYPE'],
  ['SIG_TYPE', 'SIGNATURE_TYPE'],

  ['POLYMARKET_BUILDER_CODE', 'BUILDER_CODE'],
  ['BUILDER_CODE', 'BUILDER_CODE'],
  ['BUILDER_API_KEY', 'BUILDER_API_KEY'],
  ['BUILDER_SECRET', 'BUILDER_SECRET'],
  ['BUILDER_PASS_PHRASE', 'BUILDER_PASSPHRASE'],
  ['BUILDER_PASSPHRASE', 'BUILDER_PASSPHRASE'],

  // Odysseus mode REAL → arm live path (still requires DRY_RUN=false for orders)
  ['ODYSSEUS_MODE', 'ODYSSEUS_MODE'],
  ['ODYSSEUS_MIN_ORDER_USD', 'MIN_ORDER_USD'],
];

export function applyEnvAliases(): void {
  for (const [from, to] of ALIASES) {
    const v = process.env[from];
    if (v != null && v !== '' && (process.env[to] == null || process.env[to] === '')) {
      process.env[to] = v;
    }
  }

  // If PROXY missing but FUNDER set (Polymarket profile wallet)
  if (!process.env.PROXY_WALLET && process.env.FUNDER_ADDRESS) {
    process.env.PROXY_WALLET = process.env.FUNDER_ADDRESS;
  }
  if (!process.env.FUNDER_ADDRESS && process.env.PROXY_WALLET) {
    process.env.FUNDER_ADDRESS = process.env.PROXY_WALLET;
  }

  // REAL mode from Odysseus: prepare for live (explicit DRY_RUN still wins if set)
  const mode = (process.env.ODYSSEUS_MODE || process.env.TRADING_MODE || '').toUpperCase();
  if (mode === 'REAL' || mode === 'LIVE') {
    if (process.env.LIVE_ARMED == null || process.env.LIVE_ARMED === '') {
      process.env.LIVE_ARMED = 'true';
    }
  }
}
