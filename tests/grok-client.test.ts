import test from 'node:test';
import assert from 'node:assert/strict';
import { GrokClient, GrokHttpError } from '../src/ai/grok/client.ts';
import { parseProbabilityEstimate } from '../src/ai/grok/schemas.ts';

const ESTIMATE = {
  probability: 0.62,
  confidence: 0.4,
  reasoning: 'asks sum below the target after fees',
  sources: ['gamma'],
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function okBody(estimate: unknown = ESTIMATE): unknown {
  return {
    output: [
      {
        type: 'message',
        content: [{ type: 'output_text', text: JSON.stringify(estimate) }],
      },
    ],
  };
}

function client(fetchImpl: typeof fetch, extra: { enabled?: boolean; timeoutMs?: number } = {}) {
  return new GrokClient({
    apiKey: 'test-key',
    model: 'grok-4.7',
    enabled: extra.enabled ?? true,
    mode: 'shadow',
    timeoutMs: extra.timeoutMs ?? 20_000,
    retryDelayMs: 0,
    fetchImpl,
  });
}

test('GROK_ENABLED=false does not call fetch', async () => {
  let calls = 0;
  const fetchImpl: typeof fetch = async () => {
    calls += 1;
    throw new Error('network must not be used');
  };
  const grok = client(fetchImpl, { enabled: false });
  const result = await grok.probabilityEstimate('estimate this market');
  assert.equal(result, null);
  assert.equal(calls, 0);
});

test('posts Responses API json_schema and parses the estimate', async () => {
  const seen: Array<{ url: string; body: Record<string, unknown>; auth: string }> = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    seen.push({
      url: String(url),
      body: JSON.parse(String(init?.body)) as Record<string, unknown>,
      auth: String((init?.headers as Record<string, string>).Authorization),
    });
    return jsonResponse(okBody());
  };

  const result = await client(fetchImpl).probabilityEstimate('YES ask 0.42');
  assert.deepEqual(result, ESTIMATE);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].url, 'https://api.x.ai/v1/responses');
  assert.equal(seen[0].auth, 'Bearer test-key');
  assert.equal(seen[0].body.model, 'grok-4.7');
  const text = seen[0].body.text as { format: { type: string; name: string; strict: boolean } };
  assert.equal(text.format.type, 'json_schema');
  assert.equal(text.format.name, 'ProbabilityEstimate');
  assert.equal(text.format.strict, true);
});

test('retries twice then accepts the third response', async () => {
  let calls = 0;
  const fetchImpl: typeof fetch = async () => {
    calls += 1;
    if (calls < 3) return jsonResponse({ error: 'busy' }, 503);
    return jsonResponse(okBody());
  };
  const result = await client(fetchImpl).probabilityEstimate('retry me');
  assert.equal(calls, 3);
  assert.equal(result?.probability, 0.62);
});

test('does not retry a 400', async () => {
  let calls = 0;
  const fetchImpl: typeof fetch = async () => {
    calls += 1;
    return jsonResponse({ error: 'bad schema' }, 400);
  };
  await assert.rejects(
    () => client(fetchImpl).probabilityEstimate('bad'),
    (err: unknown) => err instanceof GrokHttpError && err.status === 400,
  );
  assert.equal(calls, 1);
});

test('times out and stops after two retries', async () => {
  let calls = 0;
  const fetchImpl: typeof fetch = (_url, init) => {
    calls += 1;
    return new Promise((_resolve, reject) => {
      const signal = init?.signal;
      const fail = () => reject(Object.assign(new Error('timed out'), { name: 'TimeoutError' }));
      if (signal?.aborted) fail();
      else signal?.addEventListener('abort', fail, { once: true });
    });
  };
  await assert.rejects(() => client(fetchImpl, { timeoutMs: 30 }).probabilityEstimate('slow'));
  assert.equal(calls, 3);
});

test('parseProbabilityEstimate rejects values outside 0-1', () => {
  assert.throws(() => parseProbabilityEstimate({ ...ESTIMATE, probability: 1.2 }));
  assert.throws(() => parseProbabilityEstimate({ ...ESTIMATE, confidence: -0.1 }));
  assert.throws(() => parseProbabilityEstimate({ ...ESTIMATE, reasoning: '' }));
  assert.throws(() => parseProbabilityEstimate({ ...ESTIMATE, sources: [1] }));
});
