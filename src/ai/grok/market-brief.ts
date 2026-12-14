import { grokClientFromEnv, type GrokClient, type JsonSchema } from './client.js';

/**
 * Explica um mercado com a busca do X na API da xAI.
 * https://docs.x.ai/developers/tools/x-search (o host público atual é https://docs.grok.com/developers/tools/x-search)
 * POST https://api.x.ai/v1/responses com a ferramenta x_search.
 * Desligado sem XAI_API_KEY ou com GROK_ENABLED=false. Não envia ordem.
 * Não entra no ciclo de 5, 15 e 60 min: isso é um comando separado.
 */

export const marketBriefSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    resumo: { type: 'string' },
    fatos: { type: 'array', items: { type: 'string' } },
    riscos: { type: 'array', items: { type: 'string' } },
    entrada: { type: 'string' },
    fontes: { type: 'array', items: { type: 'string' } },
  },
  required: ['resumo', 'fatos', 'riscos', 'entrada', 'fontes'],
} as const;

export interface MarketBrief {
  resumo: string;
  fatos: string[];
  riscos: string[];
  entrada: string;
  fontes: string[];
}

export function parseMarketBrief(value: unknown): MarketBrief {
  if (!value || typeof value !== 'object') throw new Error('brief invalido');
  const row = value as Record<string, unknown>;
  const resumo = typeof row.resumo === 'string' ? row.resumo.trim() : '';
  const entrada = typeof row.entrada === 'string' ? row.entrada.trim() : '';
  const fatos = stringList(row.fatos);
  const riscos = stringList(row.riscos);
  const fontes = stringList(row.fontes).filter((item) => item.startsWith('http'));
  if (!resumo || !entrada) throw new Error('brief incompleto');
  return { resumo, fatos, riscos, entrada, fontes };
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

export async function explainMarket(client: GrokClient, slug: string): Promise<MarketBrief | null> {
  const input = [
    'Leia noticias e posts no X sobre este mercado da Polymarket.',
    'Nao invente fonte. Cada fonte tem que ser um link.',
    'Diga o que muda o preco, os riscos, e por que uma entrada faria ou nao sentido.',
    'Voce nao envia ordem.',
    `Slug: ${slug}`,
  ].join('\n');
  return client.completeStructured({
    input,
    schemaName: 'MarketBrief',
    schema: marketBriefSchema as unknown as JsonSchema,
    parse: parseMarketBrief,
    tools: [{ type: 'x_search' }],
  });
}

export function explainMarketFromEnv(slug: string, fetchImpl?: typeof fetch): Promise<MarketBrief | null> {
  return explainMarket(grokClientFromEnv(fetchImpl), slug);
}
