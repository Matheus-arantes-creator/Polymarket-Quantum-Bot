/**
 * A taxa de builder é fixa por builder code, não por ordem.
 * GET https://clob.polymarket.com/fees/builder-fees/<builder_code>
 * devolve builder_maker_fee_rate_bps, builder_taker_fee_rate_bps e enabled.
 * https://docs.polymarket.com/programs/builders/fees
 * Teto: 100 bps taker (1%) e 50 bps maker (0,5%).
 * O code público deste repositório aponta para 50 bps (0,5%), dentro dos dois tetos.
 * O code em si vem do ambiente. Sem code, a ordem sai sem atribuição.
 */

export type BuilderAudience = 'public' | 'hosted';

export const PUBLIC_BUILDER_TAKER_BPS = 50;
export const PUBLIC_BUILDER_MAKER_BPS = 50;
export const HOSTED_BUILDER_TAKER_BPS = 0;
export const HOSTED_BUILDER_MAKER_BPS = 0;

export interface BuilderChoice {
  audience: BuilderAudience;
  code: string;
  takerBps: number;
  makerBps: number;
}

export function selectBuilderCode(
  audience: BuilderAudience,
  codes: { publicCode?: string; hostedCode?: string },
): BuilderChoice {
  if (audience === 'hosted') {
    return {
      audience,
      code: (codes.hostedCode ?? '').trim(),
      takerBps: HOSTED_BUILDER_TAKER_BPS,
      makerBps: HOSTED_BUILDER_MAKER_BPS,
    };
  }
  return {
    audience: 'public',
    code: (codes.publicCode ?? '').trim(),
    takerBps: PUBLIC_BUILDER_TAKER_BPS,
    makerBps: PUBLIC_BUILDER_MAKER_BPS,
  };
}

/** Linha de log antes da ordem. O code é identificador público, não é segredo de API. */
export function builderLogLine(choice: BuilderChoice): string {
  const code = choice.code.length > 0 ? choice.code : '(vazio)';
  return `builder ${choice.audience} code=${code} taker_bps=${choice.takerBps} maker_bps=${choice.makerBps}`;
}
