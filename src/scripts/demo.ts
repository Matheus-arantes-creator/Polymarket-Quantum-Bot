import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { env } from '../config/env.js';
import { calibrate, renderTerminal } from '../ai/grok/calibration.js';
import { GrokClient } from '../ai/grok/client.js';
import { GrokGuard } from '../ai/grok/guard.js';
import { ProbabilityEstimator } from '../ai/grok/probability-estimator.js';
import { TradeExplainer } from '../ai/grok/trade-explainer.js';
import { Geoblock } from '../core/geoblock.js';
import { TradingEngine } from '../core/engine.js';
import { buildStrategies } from '../strategies/index.js';

/** Local stand-in so the client can build a request. It is never sent: fetch is replaced. */
const DEMO_STAND_IN = 'demo-not-a-key';

type GrokFixture = {
  question: string;
  probability: number;
  confidence: number;
  reasoning: string;
  sources: string[];
};

type BookFixture = {
  bids?: Array<{ price: string; size: string }>;
  asks?: Array<{ price: string; size: string }>;
  tick_size?: string;
  min_order_size?: string;
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const fixtureDir = path.join(root, 'fixtures');

function readJson<T>(name: string): T {
  return JSON.parse(fs.readFileSync(path.join(fixtureDir, name), 'utf8')) as T;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/**
 * Answers Gamma, CLOB books, geoblock, and the Responses API from fixtures.
 * Any other URL throws. The original fetch is not called.
 */
export function offlineFetch(fixtures = loadFixtures()): typeof fetch {
  const data = fixtures;
  return async (input, init) => {
    const url = requestUrl(input);
    const parsed = new URL(url);
    const gammaHost = new URL(env.GAMMA_HOST).hostname;
    const clobHost = new URL(env.CLOB_HOST).hostname;
    if (parsed.hostname === 'polymarket.com' && parsed.pathname === '/api/geoblock') {
      return jsonResponse(data.geoblock);
    }
    if (parsed.hostname === clobHost && parsed.pathname === '/book') {
      const tokenId = parsed.searchParams.get('token_id') ?? '';
      const book = data.books[tokenId];
      if (!book) throw new Error(`demo offline: no book fixture for ${tokenId}`);
      return jsonResponse(book);
    }
    if (parsed.hostname === gammaHost && parsed.pathname === '/markets' && parsed.searchParams.has('id')) {
      const id = parsed.searchParams.get('id') ?? '';
      const resolved = data.resolutions[id];
      if (!resolved) throw new Error(`demo offline: no resolution fixture for ${id}`);
      return jsonResponse([resolved]);
    }
    if (parsed.hostname === gammaHost && parsed.pathname === '/markets') {
      return jsonResponse(data.markets);
    }
    if (parsed.hostname === 'api.x.ai' && parsed.pathname === '/v1/responses') {
      const body = JSON.parse(String(init?.body ?? '{}')) as { input?: string };
      const prompt = String(body.input ?? '');
      const hit = data.grok.find((row) => prompt.includes(row.question));
      if (!hit) throw new Error('demo offline: no Grok fixture for this prompt');
      return jsonResponse({
        output_text: JSON.stringify({
          probability: hit.probability,
          confidence: hit.confidence,
          reasoning: hit.reasoning,
          sources: hit.sources,
        }),
      });
    }
    throw new Error(`demo offline: refused ${parsed.hostname}${parsed.pathname}`);
  };
}

function loadFixtures() {
  return {
    geoblock: readJson<Record<string, unknown>>('geoblock.json'),
    markets: readJson<unknown[]>('gamma-markets.json'),
    books: readJson<Record<string, BookFixture>>('books.json'),
    grok: readJson<GrokFixture[]>('grok-responses.json'),
    resolutions: readJson<Record<string, unknown>>('resolutions.json'),
  };
}

function requestUrl(input: Parameters<typeof fetch>[0]): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

/**
 * Two hot-loop ticks in shadow mode, paper only, then the calibration table.
 * Does not read XAI_API_KEY and does not call the network.
 */
export async function runDemo(): Promise<string> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quantum-demo-'));
  const previousDataDir = env.DATA_DIR;
  const previousDryRun = env.DRY_RUN;
  const previousLive = env.LIVE_ARMED;
  const previousFetch = globalThis.fetch;
  const fetchImpl = offlineFetch();
  env.DATA_DIR = dir;
  env.DRY_RUN = true;
  env.LIVE_ARMED = false;
  globalThis.fetch = fetchImpl;

  const client = new GrokClient({
    apiKey: DEMO_STAND_IN,
    model: 'grok-4.7',
    enabled: true,
    mode: 'shadow',
    timeoutMs: 5_000,
    retries: 0,
    retryDelayMs: 0,
    fetchImpl,
  });
  const estimator = new ProbabilityEstimator({
    client,
    enabled: true,
    mode: 'shadow',
    maxCallsPerHour: 30,
    dataDir: dir,
  });
  const guard = new GrokGuard({
    estimator,
    enabled: true,
    mode: 'shadow',
    vetoThreshold: env.GROK_VETO_THRESHOLD,
    minConfidence: env.GROK_MIN_CONFIDENCE,
    weight: env.GROK_WEIGHT,
    dataDir: dir,
  });
  const explainer = new TradeExplainer({
    client,
    estimator,
    enabled: false,
    dataDir: dir,
  });
  const engine = new TradingEngine(estimator, guard, Geoblock.fromEnv(fetchImpl), explainer);

  try {
    await engine.geoblock.refresh();
    if (!engine.geoblock.allowsNewOrders()) {
      throw new Error(`demo geoblock blocked new orders: ${engine.geoblock.reason()}`);
    }
    engine.strategies = buildStrategies(engine.scanner, engine.state, engine.signalGen);

    let orders = 0;
    const ticks = 2;
    for (let i = 0; i < ticks; i++) {
      await engine.tick();
      orders += engine.lastExecuted;
      await engine.grokShadow.whenIdle();
    }

    const shadowPath = path.join(dir, 'grok-shadow.jsonl');
    const shadowText = fs.existsSync(shadowPath) ? fs.readFileSync(shadowPath, 'utf8') : '';
    if (!shadowText.trim()) throw new Error('demo produced no shadow log');
    const shadowLines = shadowText.trim().split(/\r?\n/).length;

    const report = await calibrate({
      shadowText,
      guardText: '',
      gammaHost: env.GAMMA_HOST,
      grokWeight: env.GROK_WEIGHT,
      fetchImpl,
    });
    if (report.resolvedMarkets < 1) throw new Error('demo calibration resolved no markets');

    const simulated =
      'Dados e respostas do Grok simulados, só para mostrar o funcionamento. Não são resultado real.';
    return [
      'Demo offline. Modo shadow. Sem chave e sem rede.',
      simulated,
      `Ticks: ${ticks}`,
      `Ordens paper: ${orders}`,
      `Linhas no shadow: ${shadowLines}`,
      '',
      renderTerminal(report).trimEnd(),
      '',
      simulated,
      '',
    ].join('\n');
  } finally {
    engine.geoblock.stop();
    engine.state.close();
    globalThis.fetch = previousFetch;
    env.DATA_DIR = previousDataDir;
    env.DRY_RUN = previousDryRun;
    env.LIVE_ARMED = previousLive;
  }
}

function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  return pathToFileURL(path.resolve(entry)).href === import.meta.url;
}

if (isDirectRun()) {
  runDemo()
    .then((text) => {
      console.log(text);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
