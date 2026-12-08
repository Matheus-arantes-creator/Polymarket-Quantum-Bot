import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  brierScore,
  calibrate,
  logLoss,
  readJsonlFile,
  renderMarkdown,
  renderTerminal,
  vetoHypotheticalPnl,
  yesOutcome,
} from '../src/ai/grok/calibration.ts';

const HOST = 'https://gamma-api.polymarket.com';
const NOW = new Date('2026-12-08T15:00:00.000Z');

function gamma(id: string, row: unknown, status = 200): Response {
  return new Response(JSON.stringify(row), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

test('brier, log loss, and hypothetical veto settlement', () => {
  assert.equal(brierScore([{ p: 0.5, y: 1 }]), 0.25);
  assert.ok(Math.abs((logLoss([{ p: 0.5, y: 1 }]) ?? 0) - Math.log(2)) < 1e-12);
  assert.equal(brierScore([]), null);
  assert.equal(vetoHypotheticalPnl(4, 0.25, true, true), 12);
  assert.equal(vetoHypotheticalPnl(2, 0.75, false, false), 6);
  assert.equal(vetoHypotheticalPnl(5, 0.25, false, true), -5);
  assert.equal(yesOutcome({ closed: true, outcomePrices: '["1","0"]' }), 1);
  assert.equal(yesOutcome({ closed: true, umaResolutionStatus: 'resolved', outcomePrices: ['0', '1'] }), 0);
  assert.equal(yesOutcome({ closed: true, outcomePrices: ['0.4', '0.6'] }), null);
  assert.equal(yesOutcome({ closed: false, outcomePrices: ['1', '0'] }), null);
});

test('scores the latest forecast, the veto counterfactual, and warns on a small sample', async () => {
  const shadow = [
    'not json',
    JSON.stringify({
      timestamp: '2026-12-01T00:00:00.000Z',
      marketId: 'mkt-a',
      price: 0.9,
      botProbability: 0,
      grokProbability: 0,
      confidence: 1,
      sources: [],
    }),
    JSON.stringify({
      timestamp: '2026-12-02T00:00:00.000Z',
      marketId: 'mkt-a',
      price: 0.25,
      botProbability: 0.75,
      grokProbability: 0.25,
      confidence: 1,
      sources: ['https://example.com/a'],
    }),
    JSON.stringify({
      timestamp: '2026-12-02T00:00:00.000Z',
      marketId: 'mkt-b',
      price: 0.75,
      botProbability: 0.25,
      grokProbability: 0.75,
      confidence: 1,
      sources: [],
    }),
  ].join('\n');
  const guard = [
    JSON.stringify({
      timestamp: '2026-12-02T01:00:00.000Z',
      marketId: 'mkt-a',
      mode: 'veto',
      action: 'veto',
      reason: 'veto',
      sizeBefore: 4,
      sizeAfter: 0,
      botProbability: 0.75,
      grokProbability: 0.25,
      confidence: 1,
      finalProbability: null,
    }),
    JSON.stringify({
      timestamp: '2026-12-02T01:00:00.000Z',
      marketId: 'mkt-b',
      mode: 'veto',
      action: 'veto',
      reason: 'veto',
      sizeBefore: 2,
      sizeAfter: 0,
      botProbability: 0.25,
      grokProbability: 0.75,
      confidence: 1,
      finalProbability: null,
    }),
    JSON.stringify({
      timestamp: '2026-12-02T01:00:00.000Z',
      marketId: 'mkt-c',
      mode: 'veto',
      action: 'veto',
      reason: 'veto',
      sizeBefore: 7,
      sizeAfter: 0,
      botProbability: 0.4,
      grokProbability: 0.4,
      confidence: 1,
      finalProbability: null,
    }),
  ].join('\n');

  const seen: string[] = [];
  const fetchImpl: typeof fetch = async (url) => {
    const id = new URL(String(url)).searchParams.get('id');
    seen.push(String(url));
    if (id === 'mkt-a') return gamma(id, [{ id, closed: true, outcomePrices: '["1","0"]' }]);
    if (id === 'mkt-b') {
      return gamma(id, { id, closed: true, umaResolutionStatus: 'resolved', outcomePrices: ['0', '1'] });
    }
    return gamma(id, [{ id, closed: false, outcomePrices: ['0.4', '0.6'] }]);
  };

  const report = await calibrate({
    shadowText: shadow,
    guardText: guard,
    gammaHost: HOST,
    grokWeight: 0.5,
    now: NOW,
    fetchImpl,
  });

  assert.equal(report.date, '2026-12-08');
  assert.equal(report.loggedMarkets, 3);
  assert.equal(report.resolvedMarkets, 2);
  assert.equal(report.smallSample, true);
  assert.deepEqual(seen.map((url) => new URL(url).searchParams.get('id')), ['mkt-a', 'mkt-b', 'mkt-c']);
  assert.ok(seen.every((url) => url.startsWith(`${HOST}/markets?id=`)));

  const byName = Object.fromEntries(report.scores.map((score) => [score.name, score]));
  assert.equal(byName['preço do mercado'].brier, 0.5625);
  assert.equal(byName['modelo do bot'].brier, 0.0625);
  assert.equal(byName['Grok'].brier, 0.5625);
  assert.equal(byName['ensemble'].brier, 0.25);
  const near = (actual: number | null, expected: number) =>
    Math.abs((actual ?? Number.NaN) - expected) < 1e-9;
  assert.equal(near(byName['preço do mercado'].logLoss, Math.log(4)), true);
  assert.equal(near(byName['modelo do bot'].logLoss, -Math.log(0.75)), true);
  assert.equal(near(byName['Grok'].logLoss, Math.log(4)), true);
  assert.equal(near(byName['ensemble'].logLoss, Math.log(2)), true);

  assert.equal(report.vetoes.cancelled, 3);
  assert.equal(report.vetoes.resolved, 2);
  assert.equal(report.vetoes.unresolved, 1);
  assert.equal(report.vetoes.hypotheticalPnlUsd, 18);

  const markdown = renderMarkdown(report);
  const terminal = renderTerminal(report);
  for (const text of [markdown, terminal]) {
    assert.match(text, /Data: 2026-12-08/);
    assert.match(text, /Mercados resolvidos: 2/);
    assert.match(text, /amostra pequena \(menos de 50 mercados resolvidos\)/);
    assert.match(text, /preço do mercado/);
    assert.match(text, /modelo do bot/);
    assert.match(text, /Grok/);
    assert.match(text, /ensemble/);
    assert.match(text, /18\.00 USD/);
    assert.equal(text.includes('lucro garantido'), false);
    assert.equal(text.includes('vai lucrar'), false);
  }
});

test('logged ensemble probability wins over a recomputed blend', async () => {
  const shadow = JSON.stringify({
    timestamp: '2026-12-02T00:00:00.000Z',
    marketId: 'mkt-d',
    price: 0.5,
    botProbability: 0.75,
    grokProbability: 0.25,
    confidence: 1,
    sources: [],
  });
  const guard = JSON.stringify({
    timestamp: '2026-12-02T01:00:00.000Z',
    marketId: 'mkt-d',
    mode: 'ensemble',
    action: 'allow',
    reason: 'ensemble',
    sizeBefore: 10,
    sizeAfter: 10,
    botProbability: 0.75,
    grokProbability: 0.25,
    confidence: 1,
    finalProbability: 1,
  });
  const report = await calibrate({
    shadowText: shadow,
    guardText: guard,
    gammaHost: HOST,
    grokWeight: 0.5,
    now: NOW,
    fetchImpl: async (url) => {
      const id = new URL(String(url)).searchParams.get('id');
      return gamma(id ?? '', [{ id, closed: true, outcomePrices: ['1', '0'] }]);
    },
  });
  const ensemble = report.scores.find((score) => score.name === 'ensemble');
  const bot = report.scores.find((score) => score.name === 'modelo do bot');
  assert.equal(ensemble?.brier, 0);
  assert.equal(bot?.brier, 0.0625);
  assert.equal(report.vetoes.cancelled, 0);
});

test('empty logs and a Gamma error do not invent scores', async () => {
  let calls = 0;
  const empty = await calibrate({
    shadowText: '\n',
    guardText: '',
    gammaHost: HOST,
    grokWeight: 0.3,
    now: NOW,
    fetchImpl: async () => {
      calls += 1;
      throw new Error('network must not be used');
    },
  });
  assert.equal(calls, 0);
  assert.equal(empty.resolvedMarkets, 0);
  assert.equal(empty.smallSample, true);
  assert.match(renderMarkdown(empty), /Nenhum mercado resolvido/);
  assert.match(renderMarkdown(empty), /amostra pequena/);

  const failed = await calibrate({
    shadowText: JSON.stringify({
      timestamp: '2026-12-02T00:00:00.000Z',
      marketId: 'mkt-z',
      price: 0.5,
      botProbability: 0.5,
      grokProbability: 0.5,
      confidence: 1,
      sources: [],
    }),
    guardText: '',
    gammaHost: HOST,
    grokWeight: 0.5,
    now: NOW,
    fetchImpl: async () => new Response('no', { status: 500 }),
  });
  assert.equal(failed.resolvedMarkets, 0);
  assert.equal(failed.scores[0].brier, null);
});

test('the small-sample warning stops at 50 resolved markets', async () => {
  const fetchImpl: typeof fetch = async (url) => {
    const id = new URL(String(url)).searchParams.get('id');
    return gamma(id ?? '', [{ id, closed: true, outcomePrices: ['1', '0'] }]);
  };
  const lines = (count: number) =>
    Array.from({ length: count }, (_, index) =>
      JSON.stringify({
        timestamp: '2026-12-02T00:00:00.000Z',
        marketId: `id-${index}`,
        price: 0.5,
        botProbability: 0.5,
        grokProbability: 0.5,
        confidence: 1,
        sources: [],
      }),
    ).join('\n');

  const below = await calibrate({
    shadowText: lines(49),
    guardText: '',
    gammaHost: HOST,
    grokWeight: 0.5,
    now: NOW,
    fetchImpl,
  });
  const enough = await calibrate({
    shadowText: lines(50),
    guardText: '',
    gammaHost: HOST,
    grokWeight: 0.5,
    now: NOW,
    fetchImpl,
  });
  assert.equal(below.resolvedMarkets, 49);
  assert.equal(below.smallSample, true);
  assert.match(renderTerminal(below), /amostra pequena/);
  assert.equal(enough.resolvedMarkets, 50);
  assert.equal(enough.smallSample, false);
  assert.equal(renderMarkdown(enough).includes('amostra pequena'), false);
  assert.equal(enough.scores[0].brier, 0.25);
});

test('readJsonlFile returns an empty string when the log is missing', () => {
  const missing = path.join(os.tmpdir(), `grok-calibration-missing-${Date.now()}.jsonl`);
  assert.equal(readJsonlFile(missing), '');
  const present = path.join(os.tmpdir(), `grok-calibration-present-${Date.now()}.jsonl`);
  fs.writeFileSync(present, '{"marketId":"x"}\n', 'utf8');
  assert.equal(readJsonlFile(present), '{"marketId":"x"}\n');
  fs.unlinkSync(present);
});
