import test from 'node:test';
import assert from 'node:assert/strict';
import { offlineFetch, runDemo } from '../src/scripts/demo.ts';

test('offline demo refuses any host that is not a fixture', async () => {
  const fetchImpl = offlineFetch();
  await assert.rejects(
    () => fetchImpl('https://example.com/markets'),
    /demo offline: refused/,
  );
});

test('demo runs the shadow loop offline and prints calibration', { timeout: 20_000 }, async () => {
  const text = await runDemo();
  assert.match(text, /Sem chave e sem rede/);
  assert.equal(text.match(/Não são resultado real/g)?.length, 2);
  assert.match(text, /Ordens paper: [1-9]/);
  assert.match(text, /Calibração/);
  assert.match(text, /Brier/);
  assert.match(text, /Grok/);
  assert.match(text, /Mercados resolvidos: [1-9]/);
  assert.match(text, /Aviso: amostra pequena/);
  assert.match(text, /Ordens canceladas: 0/);
});
