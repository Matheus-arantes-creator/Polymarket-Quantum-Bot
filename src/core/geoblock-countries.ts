/**
 * Jurisdictions that must not open new orders.
 * ISO 3166-1 alpha-2 countries and ISO 3166-2 regions from
 * https://docs.polymarket.com/developers/CLOB/geoblock
 * (OFAC block, close-only on frontend and API, close-only on the frontend).
 * Canada and Ukraine are not listed as whole countries. Only the regions below.
 */
export const DEFAULT_BLOCKED_JURISDICTIONS = [
  'AR',
  'AU',
  'BE',
  'BI',
  'BR',
  'BY',
  'CA-AB',
  'CA-BC',
  'CA-ON',
  'CA-QC',
  'CD',
  'CF',
  'CU',
  'DE',
  'ET',
  'FR',
  'GB',
  'IE',
  'IQ',
  'IR',
  'IT',
  'JP',
  'KP',
  'KR',
  'LB',
  'LY',
  'MM',
  'MT',
  'NI',
  'NL',
  'NZ',
  'PL',
  'RU',
  'SD',
  'SG',
  'SI',
  'SK',
  'SO',
  'SS',
  'SY',
  'TH',
  'TW',
  'UA-09',
  'UA-14',
  'UA-43',
  'UM',
  'US',
  'VE',
  'YE',
  'ZW',
] as const;

export const DEFAULT_BLOCKED_COUNTRIES = DEFAULT_BLOCKED_JURISDICTIONS.join(',');

export function parseBlockedCountries(raw: string): string[] {
  return raw
    .split(/[,;\s]+/)
    .map((code) => code.trim().toUpperCase())
    .filter((code) => code.length > 0);
}

/** List entry that matches this response, or null. Never reads an IP. */
export function matchingBlockedCode(
  country: string,
  region: string,
  blocked: ReadonlySet<string>,
): string | null {
  const c = country.trim().toUpperCase();
  const r = region.trim().toUpperCase();
  if (c && blocked.has(c)) return c;
  if (r && blocked.has(r)) return r;
  if (c && r) {
    const combined = r.startsWith(`${c}-`) ? r : `${c}-${r}`;
    if (blocked.has(combined)) return combined;
  }
  return null;
}
