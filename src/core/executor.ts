import { createWalletClient, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { polygon } from 'viem/chains';
import { env, isLiveTrading, liveReadiness } from '../config/env.js';
import { childLogger } from '../utils/logger.js';
import { id, n, roundToTick } from '../utils/math.js';
import type { Fill, OrderIntent, Side as BotSide } from '../types/index.js';
import type { StateManager } from './state.js';
import type { MarketScanner } from './market-scanner.js';

const log = childLogger('executor');

type ClobMod = typeof import('@polymarket/clob-client-v2');

/**
 * Order executor — Polymarket CLOB v2 (official path).
 * Paper: realistic book-aware fills.
 * Live: viem signer + L2 API creds + createAndPostOrder / createAndPostMarketOrder.
 * Docs: https://github.com/Polymarket/clob-client-v2
 */
export class OrderExecutor {
  private client: InstanceType<ClobMod['ClobClient']> | null = null;
  private mod: ClobMod | null = null;
  private ready = false;
  private walletAddress: string | null = null;
  private lastOrderLatencyMs = 0;
  private liveInitError: string | null = null;

  constructor(
    private state: StateManager,
    private scanner: MarketScanner,
  ) {}

  getStatus() {
    const r = liveReadiness();
    return {
      ready: this.ready,
      mode: isLiveTrading() && this.client ? 'LIVE' : 'PAPER',
      wallet: this.walletAddress,
      lastOrderLatencyMs: this.lastOrderLatencyMs,
      liveInitError: this.liveInitError,
      readiness: r,
    };
  }

  async init(): Promise<void> {
    this.liveInitError = null;
    if (!isLiveTrading()) {
      log.info({ readiness: liveReadiness() }, 'Executor PAPER — set DRY_RUN=false LIVE_ARMED=true + key for live');
      this.ready = true;
      return;
    }

    try {
      this.mod = await import('@polymarket/clob-client-v2');
      const { ClobClient, Chain, Side, OrderType, SignatureTypeV2 } = this.mod;

      const pk = env.PRIVATE_KEY.startsWith('0x') ? env.PRIVATE_KEY : `0x${env.PRIVATE_KEY}`;
      const account = privateKeyToAccount(pk as `0x${string}`);
      this.walletAddress = account.address;

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const walletClient: any = createWalletClient({
        account,
        chain: polygon,
        transport: http(env.RPC_URL),
      });

      const chain = env.CHAIN_ID === 80002 ? Chain.AMOY : Chain.POLYGON;
      const funder = env.FUNDER_ADDRESS || env.PROXY_WALLET || undefined;
      const signatureType =
        env.SIGNATURE_TYPE === 2
          ? SignatureTypeV2.POLY_GNOSIS_SAFE
          : env.SIGNATURE_TYPE === 1
            ? SignatureTypeV2.POLY_PROXY
            : SignatureTypeV2.EOA;

      const builderConfig = env.BUILDER_CODE
        ? { builderCode: env.BUILDER_CODE.startsWith('0x') ? env.BUILDER_CODE : env.BUILDER_CODE }
        : undefined;

      // L1 client to derive L2 API keys if not provided
      let creds =
        env.CLOB_API_KEY && env.CLOB_API_SECRET && env.CLOB_API_PASSPHRASE
          ? {
              key: env.CLOB_API_KEY,
              secret: env.CLOB_API_SECRET,
              passphrase: env.CLOB_API_PASSPHRASE,
            }
          : undefined;

      const l1 = new ClobClient({
        host: env.CLOB_HOST,
        chain,
        signer: walletClient,
        signatureType,
        funderAddress: funder,
        useServerTime: true,
        builderConfig,
        throwOnError: true,
      });

      if (!creds) {
        log.info('Deriving CLOB L2 API key via createOrDeriveApiKey…');
        creds = await l1.createOrDeriveApiKey();
        log.info({ keyPrefix: creds.key?.slice(0, 8) }, 'L2 API key ready');
      }

      this.client = new ClobClient({
        host: env.CLOB_HOST,
        chain,
        signer: walletClient,
        creds,
        signatureType,
        funderAddress: funder,
        useServerTime: true,
        builderConfig,
        throwOnError: true,
        retryOnError: true,
      });

      // Connectivity check
      await this.client.getOk();
      this.ready = true;
      // stash enums for order path
      (this as unknown as { _Side: typeof Side; _OrderType: typeof OrderType })._Side = Side;
      (this as unknown as { _OrderType: typeof OrderType })._OrderType = OrderType;

      log.info(
        {
          wallet: this.walletAddress,
          funder,
          signatureType: env.SIGNATURE_TYPE,
          builder: Boolean(builderConfig),
        },
        'LIVE CLOB client ready (Polymarket clob-client-v2)',
      );
      this.state.addAlert('info', `LIVE CLOB ready wallet=${this.walletAddress?.slice(0, 10)}…`);
    } catch (e) {
      this.liveInitError = String(e);
      this.client = null;
      this.ready = true; // allow paper fallback only if we re-check isLiveTrading
      log.error({ err: this.liveInitError }, 'LIVE CLOB init failed — orders will not post');
      this.state.addAlert('critical', `LIVE init failed: ${this.liveInitError.slice(0, 300)}`);
    }
  }

  async execute(intent: OrderIntent): Promise<Fill | null> {
    if (!this.ready) await this.init();

    if (env.KILL_SWITCH) {
      log.warn('Kill switch — drop order');
      return null;
    }

    const live = isLiveTrading() && this.client != null;
    if (!live) {
      if (isLiveTrading() && !this.client) {
        log.error({ err: this.liveInitError }, 'Wanted LIVE but client down — blocking order (no silent paper)');
        this.state.addAlert('error', 'LIVE client down — order blocked');
        return null;
      }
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
        if (intent.orderType === 'GTC' && intent.price < ask) {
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
      fillPrice = intent.side === 'BUY' ? intent.price * (1 + slip) : intent.price * (1 - slip);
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
      { strategy: intent.strategyId, side: intent.side, price: fillPrice, size, edge: intent.edge },
      'PAPER FILL',
    );
    return fill;
  }

  private async liveFill(intent: OrderIntent): Promise<Fill | null> {
    const client = this.client!;
    const Side = (this as unknown as { _Side: ClobMod['Side'] })._Side;
    const OrderType = (this as unknown as { _OrderType: ClobMod['OrderType'] })._OrderType;
    const t0 = Date.now();

    try {
      const book = this.scanner.getBook(intent.tokenId);
      const tickSize = String(book?.tickSize ?? 0.01) as '0.1' | '0.01' | '0.001' | '0.0001';
      const negRisk = Boolean((book as { negRisk?: boolean } | undefined)?.negRisk);
      const price = roundToTick(intent.price, book?.tickSize ?? 0.01);
      const size = intent.sizeShares;
      const side = intent.side === 'BUY' ? Side.BUY : Side.SELL;

      // Prefer maker GTC when strategy says so; aggressive FOK/FAK for arb/dump
      let orderType = OrderType.GTC;
      if (intent.orderType === 'FOK') orderType = OrderType.FOK;
      else if (intent.orderType === 'FAK') orderType = OrderType.FAK;
      else if (intent.orderType === 'GTD') orderType = OrderType.GTD;

      let resp: {
        success?: boolean;
        errorMsg?: string;
        orderID?: string;
        status?: string;
        takingAmount?: string;
        makingAmount?: string;
      };

      // Market-style aggressive: use market order helper when FOK/FAK buy with USDC amount
      if ((orderType === OrderType.FOK || orderType === OrderType.FAK) && intent.side === 'BUY' && !intent.preferMaker) {
        resp = await client.createAndPostMarketOrder(
          {
            tokenID: intent.tokenId,
            amount: intent.sizeUsd,
            side,
            orderType,
          },
          { tickSize, negRisk },
          orderType,
        );
      } else {
        resp = await client.createAndPostOrder(
          {
            tokenID: intent.tokenId,
            price,
            size,
            side,
          },
          { tickSize, negRisk },
          orderType === OrderType.FOK || orderType === OrderType.FAK ? OrderType.GTC : orderType,
          Boolean(intent.preferMaker), // postOnly when prefer maker
        );
      }

      this.lastOrderLatencyMs = Date.now() - t0;

      if (resp && resp.success === false) {
        throw new Error(resp.errorMsg || 'order rejected by CLOB');
      }

      const fillPrice = price;
      const fillSize = size;
      const fill: Fill = {
        id: id('fill'),
        strategyId: intent.strategyId,
        marketId: intent.marketId,
        tokenId: intent.tokenId,
        side: intent.side as BotSide,
        price: fillPrice,
        size: fillSize,
        feeUsd: env.GAS_COST_USD_EST,
        dryRun: false,
        ts: Date.now(),
        reason: intent.reason,
        orderId: String(resp?.orderID ?? intent.clientOrderId),
      };

      this.state.logFill(fill);
      this.state.logTrade({
        id: id('trade'),
        strategyId: intent.strategyId,
        marketId: intent.marketId,
        side: intent.side,
        price: fillPrice,
        size: fillSize,
        edge: intent.edge,
        reason: intent.reason,
        result: 'open',
        dryRun: false,
        ts: fill.ts,
        meta: {
          resp,
          latencyMs: this.lastOrderLatencyMs,
          orderType: intent.orderType,
          wallet: this.walletAddress,
        },
      });

      log.info(
        {
          orderID: fill.orderId,
          side: fill.side,
          price: fill.price,
          size: fill.size,
          latencyMs: this.lastOrderLatencyMs,
          strategy: intent.strategyId,
        },
        'LIVE ORDER POSTED',
      );
      return fill;
    } catch (e) {
      this.lastOrderLatencyMs = Date.now() - t0;
      log.error({ err: String(e), intent: { ...intent, meta: undefined }, latencyMs: this.lastOrderLatencyMs }, 'Live order failed');
      this.state.addAlert('error', `Live order failed (${this.lastOrderLatencyMs}ms): ${String(e).slice(0, 200)}`);
      return null;
    }
  }

  static sharesFromUsd(usd: number, price: number): number {
    if (price <= 0) return 0;
    return n(usd / price);
  }
}
