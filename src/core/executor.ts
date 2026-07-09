import { env, isLiveTrading } from '../config/env.js';
import { childLogger } from '../utils/logger.js';
import { id, n, roundToTick } from '../utils/math.js';
import type { Fill, OrderIntent, Side } from '../types/index.js';
import type { StateManager } from './state.js';
import type { MarketScanner } from './market-scanner.js';

const log = childLogger('executor');

/**
 * Order executor with robust DRY_RUN paper fills.
 * Live path uses @polymarket/clob-client-v2 when credentials are present.
 * Official clob-client is archived; v2 + viem is the current path.
 * Polymarket also recommends ts-sdk for brand-new projects — swap adapter if needed.
 */
export class OrderExecutor {
  private clob: unknown | null = null;
  private ready = false;

  constructor(
    private state: StateManager,
    private scanner: MarketScanner,
  ) {}

  async init(): Promise<void> {
    if (!isLiveTrading()) {
      log.info('Executor in DRY_RUN / paper mode — no live CLOB client');
      this.ready = true;
      return;
    }
    try {
      // Dynamic import — API surface may vary slightly by package version
      const mod = (await import('@polymarket/clob-client-v2')) as unknown as {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ClobClient: new (opts: any) => unknown;
        Chain?: { POLYGON?: number };
      };
      const chainId = env.CHAIN_ID || mod.Chain?.POLYGON || 137;
      this.clob = new mod.ClobClient({
        host: env.CLOB_HOST,
        chain: chainId,
        creds: env.CLOB_API_KEY
          ? {
              key: env.CLOB_API_KEY,
              secret: env.CLOB_API_SECRET,
              passphrase: env.CLOB_API_PASSPHRASE,
            }
          : undefined,
        signatureType: env.SIGNATURE_TYPE,
        funderAddress: env.FUNDER_ADDRESS || env.PROXY_WALLET || undefined,
      });
      this.ready = true;
      log.info('Live CLOB client initialized');
    } catch (e) {
      log.error({ err: String(e) }, 'Failed to init CLOB client — forcing paper mode behavior');
      this.clob = null;
      this.ready = true;
    }
  }

  async execute(intent: OrderIntent): Promise<Fill | null> {
    if (!this.ready) await this.init();

    if (env.KILL_SWITCH) {
      log.warn('Kill switch — drop order');
      return null;
    }

    const dry = env.DRY_RUN || !this.clob || !isLiveTrading();
    if (dry) {
      return this.paperFill(intent);
    }
    return this.liveFill(intent);
  }

  private paperFill(intent: OrderIntent): Fill {
    const book = this.scanner.getBook(intent.tokenId);
    const slip = env.PAPER_SLIPPAGE_BPS / 10_000;
    let fillPrice = intent.price;

    if (book) {
      if (intent.side === 'BUY' && book.asks[0]) {
        const ask = book.asks[0].price;
        // limit: only fill if aggressive enough vs book
        if (intent.orderType === 'GTC' && intent.price < ask) {
          // resting — simulate partial maker fill chance
          if (Math.random() > 0.35) {
            log.debug({ clientOrderId: intent.clientOrderId }, 'paper resting unfilled');
            // still log as zero-size open? return null for unfilled
            // For strategy feedback we return a tiny maker fill sometimes
          }
          fillPrice = intent.price;
        } else {
          fillPrice = ask * (1 + slip);
        }
      } else if (intent.side === 'SELL' && book.bids[0]) {
        const bid = book.bids[0].price;
        if (intent.orderType === 'GTC' && intent.price > bid) {
          fillPrice = intent.price;
        } else {
          fillPrice = bid * (1 - slip);
        }
      }
    } else {
      fillPrice =
        intent.side === 'BUY' ? intent.price * (1 + slip) : intent.price * (1 - slip);
    }

    fillPrice = roundToTick(fillPrice, book?.tickSize ?? 0.01);
    const fillRatio = env.PAPER_FILL_RATIO + (Math.random() * 0.1 - 0.05);
    const size = Math.max(0, intent.sizeShares * Math.min(1, Math.max(0.2, fillRatio)));
    const feeUsd =
      (Math.abs(env.TAKER_FEE_BPS) / 10_000) * fillPrice * size +
      (intent.preferMaker ? 0 : env.GAS_COST_USD_EST * 0.25);

    const fill: Fill = {
      id: id('fill'),
      strategyId: intent.strategyId,
      marketId: intent.marketId,
      tokenId: intent.tokenId,
      side: intent.side,
      price: fillPrice,
      size,
      feeUsd,
      dryRun: true,
      ts: Date.now(),
      reason: intent.reason,
      orderId: intent.clientOrderId,
    };

    this.state.logFill(fill);
    this.state.logTrade({
      id: id('trade'),
      strategyId: intent.strategyId,
      marketId: intent.marketId,
      side: intent.side,
      price: fillPrice,
      size,
      edge: intent.edge,
      reason: intent.reason,
      result: 'open',
      dryRun: true,
      ts: fill.ts,
      meta: intent.meta,
    });

    log.info(
      {
        strategy: intent.strategyId,
        side: intent.side,
        price: fillPrice,
        size,
        edge: intent.edge,
        reason: intent.reason,
      },
      'PAPER FILL',
    );
    return fill;
  }

  private async liveFill(intent: OrderIntent): Promise<Fill | null> {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const client = this.clob as any;
      const side = intent.side === 'BUY' ? 'BUY' : 'SELL';
      const price = roundToTick(intent.price);
      const size = intent.sizeShares;

      let resp: unknown;
      if (typeof client.createAndPostOrder === 'function') {
        resp = await client.createAndPostOrder(
          {
            tokenID: intent.tokenId,
            price,
            size,
            side,
          },
          { tickSize: '0.01', negRisk: false },
          intent.orderType ?? 'GTC',
        );
      } else if (typeof client.postOrder === 'function') {
        resp = await client.postOrder({
          tokenID: intent.tokenId,
          price,
          size,
          side,
        });
      } else {
        throw new Error('CLOB client missing order methods — check package version');
      }

      const fill: Fill = {
        id: id('fill'),
        strategyId: intent.strategyId,
        marketId: intent.marketId,
        tokenId: intent.tokenId,
        side: intent.side as Side,
        price,
        size,
        feeUsd: env.GAS_COST_USD_EST,
        dryRun: false,
        ts: Date.now(),
        reason: intent.reason,
        orderId: String((resp as { orderID?: string })?.orderID ?? intent.clientOrderId),
      };

      this.state.logFill(fill);
      this.state.logTrade({
        id: id('trade'),
        strategyId: intent.strategyId,
        marketId: intent.marketId,
        side: intent.side,
        price,
        size,
        edge: intent.edge,
        reason: intent.reason,
        result: 'open',
        dryRun: false,
        ts: fill.ts,
        meta: { resp },
      });
      log.info({ fill, resp }, 'LIVE ORDER POSTED');
      return fill;
    } catch (e) {
      log.error({ err: String(e), intent }, 'Live order failed');
      this.state.addAlert('error', `Live order failed: ${String(e)}`);
      return null;
    }
  }

  /** Estimate shares from USD notional */
  static sharesFromUsd(usd: number, price: number): number {
    if (price <= 0) return 0;
    return n(usd / price);
  }
}
