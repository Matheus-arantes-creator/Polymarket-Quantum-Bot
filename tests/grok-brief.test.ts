import test from 'node:test';
import assert from 'node:assert/strict';
import { explainMarket, parseMarketBrief } from '../src/ai/grok/market-brief.ts';
import { GrokClient } from '../src/ai/grok/client.ts';

test('brief desligado não chama a rede', async () => {
  let calls = 0;
  const client = new GrokClient({
    apiKey: '',
    model: 'grok-4.7',
    enabled: false,
    mode: 'shadow',
    fetchImpl: async () => {
      calls += 1;
      throw new Error('nao devia chamar');
    },
  });
  const brief = await explainMarket(client, 'will-it-rain');
  assert.equal(brief, null);
  assert.equal(calls, 0);
});

test('brief mockado devolve resumo, riscos e fontes', async () => {
  const payload = {
    resumo: 'O mercado discute a chuva de amanhã.',
    fatos: ['Frente fria no litoral'],
    riscos: ['Modelo erra a hora'],
    entrada: 'A entrada só faria sentido com edge líquido. Este texto não é ordem.',
    fontes: ['https://x.com/exemplo/status/1'],
  };
  const client = new GrokClient({
    apiKey: 'teste',
    model: 'grok-4.7',
    enabled: true,
    mode: 'shadow',
    retries: 0,
    fetchImpl: async () =>
      new Response(JSON.stringify({ output_text: JSON.stringify(payload) }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
  });
  const brief = await explainMarket(client, 'chuva-sp');
  assert.equal(brief?.resumo, payload.resumo);
  assert.equal(brief?.fontes[0], payload.fontes[0]);
  assert.equal(parseMarketBrief(payload).riscos.length, 1);
});
