/**
 * JSON Schema sent as text.format json_schema on the xAI Responses API.
 * probability and confidence are fractions in [0, 1]. reasoning stays short.
 */
export const probabilityEstimateJsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    probability: { type: 'number', minimum: 0, maximum: 1 },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
    reasoning: { type: 'string', minLength: 1, maxLength: 280 },
    sources: {
      type: 'array',
      items: { type: 'string' },
    },
  },
  required: ['probability', 'confidence', 'reasoning', 'sources'],
} as const;

export type ProbabilityEstimate = {
  probability: number;
  confidence: number;
  reasoning: string;
  sources: string[];
};

function inUnitInterval(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}

export function parseProbabilityEstimate(value: unknown): ProbabilityEstimate {
  if (!value || typeof value !== 'object') {
    throw new Error('ProbabilityEstimate is not an object');
  }
  const row = value as Record<string, unknown>;
  if (!inUnitInterval(row.probability)) {
    throw new Error('ProbabilityEstimate.probability must be between 0 and 1');
  }
  if (!inUnitInterval(row.confidence)) {
    throw new Error('ProbabilityEstimate.confidence must be between 0 and 1');
  }
  if (typeof row.reasoning !== 'string' || row.reasoning.length < 1 || row.reasoning.length > 280) {
    throw new Error('ProbabilityEstimate.reasoning must be a short string');
  }
  if (!Array.isArray(row.sources) || row.sources.some((item) => typeof item !== 'string')) {
    throw new Error('ProbabilityEstimate.sources must be an array of strings');
  }
  return {
    probability: row.probability,
    confidence: row.confidence,
    reasoning: row.reasoning,
    sources: row.sources,
  };
}
