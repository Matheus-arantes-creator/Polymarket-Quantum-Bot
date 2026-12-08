import { env } from '../../config/env.js';
import {
  parseProbabilityEstimate,
  probabilityEstimateJsonSchema,
  type ProbabilityEstimate,
} from './schemas.js';

const RESPONSES_URL = 'https://api.x.ai/v1/responses';

export type GrokMode = 'shadow' | 'veto' | 'ensemble';

export type JsonSchema = Record<string, unknown>;

/** Server-side tools. The API runs them; this client does not loop on tool calls. */
export type GrokServerTool = { type: 'web_search' | 'x_search' };

export type GrokClientOptions = {
  apiKey: string;
  model: string;
  enabled: boolean;
  mode: GrokMode;
  timeoutMs?: number;
  /** Extra attempts after the first failure. Default 2. */
  retries?: number;
  retryDelayMs?: number;
  fetchImpl?: typeof fetch;
};

type ResponseBody = {
  output_text?: string;
  output?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
};

export class GrokHttpError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`xAI responses HTTP ${status}`);
    this.name = 'GrokHttpError';
    this.status = status;
  }
}

/**
 * xAI Responses API client. When enabled is false, no method calls fetch.
 */
export class GrokClient {
  readonly mode: GrokMode;
  readonly model: string;
  private readonly apiKey: string;
  private readonly enabled: boolean;
  private readonly timeoutMs: number;
  private readonly retries: number;
  private readonly retryDelayMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: GrokClientOptions) {
    this.apiKey = options.apiKey;
    this.model = options.model;
    this.enabled = options.enabled;
    this.mode = options.mode;
    this.timeoutMs = options.timeoutMs ?? 20_000;
    this.retries = options.retries ?? 2;
    this.retryDelayMs = options.retryDelayMs ?? 200;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  /** Structured probability. Returns null when GROK_ENABLED is false. */
  probabilityEstimate(
    input: string,
    tools?: readonly GrokServerTool[],
  ): Promise<ProbabilityEstimate | null> {
    return this.completeStructured({
      input,
      schemaName: 'ProbabilityEstimate',
      schema: probabilityEstimateJsonSchema as unknown as JsonSchema,
      parse: parseProbabilityEstimate,
      tools,
    });
  }

  /**
   * POST /v1/responses with text.format json_schema.
   * Returns null without touching the network when the client is disabled.
   */
  async completeStructured<T>(args: {
    input: string;
    schemaName: string;
    schema: JsonSchema;
    parse: (value: unknown) => T;
    tools?: readonly GrokServerTool[];
  }): Promise<T | null> {
    if (!this.enabled) return null;
    if (!this.apiKey) throw new Error('XAI_API_KEY missing');

    let lastError: unknown;
    for (let attempt = 0; attempt <= this.retries; attempt++) {
      try {
        const text = await this.postOnce(args.input, args.schemaName, args.schema, args.tools);
        return args.parse(JSON.parse(text) as unknown);
      } catch (err) {
        lastError = err;
        const retry = isRetryable(err) && attempt < this.retries;
        if (!retry) break;
        if (this.retryDelayMs > 0) await delay(this.retryDelayMs);
      }
    }
    throw lastError;
  }

  private async postOnce(
    input: string,
    schemaName: string,
    schema: JsonSchema,
    tools?: readonly GrokServerTool[],
  ): Promise<string> {
    const response = await this.fetchImpl(RESPONSES_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        input,
        tools: tools && tools.length > 0 ? tools : undefined,
        text: {
          format: {
            type: 'json_schema',
            name: schemaName,
            schema,
            strict: true,
          },
        },
      }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!response.ok) throw new GrokHttpError(response.status);
    const body = (await response.json()) as ResponseBody;
    const text = extractOutputText(body);
    if (!text) throw new GrokHttpError(502);
    return text;
  }
}

export function grokClientFromEnv(fetchImpl?: typeof fetch): GrokClient {
  return new GrokClient({
    apiKey: env.XAI_API_KEY,
    model: env.GROK_MODEL,
    enabled: env.GROK_ENABLED,
    mode: env.GROK_MODE,
    fetchImpl,
  });
}

function extractOutputText(body: ResponseBody): string {
  if (typeof body.output_text === 'string' && body.output_text.length > 0) {
    return body.output_text;
  }
  for (const item of body.output ?? []) {
    if (item.type !== 'message') continue;
    for (const part of item.content ?? []) {
      if (part.type === 'output_text' && part.text) return part.text;
    }
  }
  return '';
}

function isRetryable(err: unknown): boolean {
  if (err instanceof GrokHttpError) return err.status === 429 || err.status >= 500;
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: string }).name;
  return name === 'AbortError' || name === 'TimeoutError' || err instanceof TypeError;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
