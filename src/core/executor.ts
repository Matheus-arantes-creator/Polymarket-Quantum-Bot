import { privateKeyToAccount } from 'viem/accounts';
import { env, isLiveTrading, liveReadiness } from '../config/env.js';
import { childLogger } from '../utils/logger.js';
import { id, n, roundToTick } from '../utils/math.js';
import type { Fill, OrderIntent, Side as BotSide } from '../types/index.js';
import type { StateManager } from './state.js';
import type { MarketScanner } from './market-scanner.js';
import { feeUsd } from './fees.js';
import { exitPriceFor } from './risk-rules.js';
import { PaperVenue, type PaperOrder } from './paper-venue.js';
import { HeartbeatLoop } from './heartbeat.js';

const log = childLogger('executor');

/**
 * Cliente autenticado do @polymarket/client.
 * O papel fica no PaperVenue. O real usa createSecureClient, placeLimitOrder,
 * placeMarketOrder, cancelOrder, cancelAll e sendOrderHeartbeat.
 * Nenhuma ordem passa por @polymarket/clob-client-v2.
 * https://docs.polymarket.com/api-reference/trade/send-heartbeat
 */
type LiveClient = {
  placeLimitOrder: (req: Record<string, unknown>) => Promise<unknown>;
  placeMarketOrder: (req: Record<string, unknown>) => Promise<unknown>;
  cancelOrder: (req: { orderId: string }) => Promise<unknown>;
  cancelAll: () => Promise<unknown>;
  sendOrderHeartbeat: (req?: { heartbeatId?: string }) => Promise<{ heartbeatId: string }>;
};

export class OrderExecutor {
  private secure: LiveClient | null = null;
  private orderSide: { BUY: string; SELL: string } | null = null;
  private orderType: { FOK: string; FAK: string } | null = null;
  private ready = false;
  private walletAddress: string | null = null;
  private lastOrderLatencyMs = 0;
  private liveInitError: string | null = null;
  private readonly paperVenue = new PaperVenue();
  private heartbeat: HeartbeatLoop | null = null;
  private heartbeatSend: ((heartbeatId: string) => Promise<string>) | null = null;

  constructor(
    private state: StateManager,
    private scanner: MarketScanner,
  ) {}

  getStatus() {
    const r = liveReadiness();
    return {
      ready: this.ready,
      mode: isLiveTrading() && this.secure ? 'LIVE' : 'PAPER',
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
      const sdk = await import('@polymarket/client');
      const pk = env.PRIVATE_KEY.startsWith('0x') ? env.PRIVATE_KEY : `0x${env.PRIVATE_KEY}`;
      const account = privateKeyToAccount(pk as `0x${string}`);
      this.walletAddress = account.address;
      const funder = env.FUNDER_ADDRESS || env.PROXY_WALLET || account.address;

      // O SDK pede um Signer próprio. O viem assina. Envio on-chain não sai daqui:
      // a carteira do cliente autoriza a session key, e este processo só assina ordem.
      const signer = {
        getAddress: async () => account.address,
        signTypedData: async (payload: unknown) => account.signTypedData(payload as never),
        signMessage: async (message: `0x${string}`) => account.signMessage({ message: { raw: message } }),
        sendTransaction: async () => {
          throw new Error('envio on-chain fica fora deste processo');
        },
      };

      const hasCreds = Boolean(env.CLOB_API_KEY && env.CLOB_API_SECRET && env.CLOB_API_PASSPHRASE);
      const client = await sdk.createSecureClient({
        signer,
        wallet: funder,
        ...(hasCreds
          ? {
              credentials: {
                apiKey: env.CLOB_API_KEY,
                key: env.CLOB_API_KEY,
                secret: env.CLOB_API_SECRET,
                passphrase: env.CLOB_API_PASSPHRASE,
              },
            }
          : { nonce: 0 }),
      } as never);

      this.secure = client as unknown as LiveClient;
      this.orderSide = sdk.OrderSide as unknown as { BUY: string; SELL: string };
      this.orderType = sdk.OrderType as unknown as { FOK: string; FAK: string };
      this.ready = true;
      this.attachHeartbeat(async (heartbeatId) => {
        const next = await this.secure!.sendOrderHeartbeat(heartbeatId ? { heartbeatId } : undefined);
        return next.heartbeatId;
      });

      log.info(
        { wallet: this.walletAddress, funder, builder: Boolean(env.BUILDER_CODE) },
        'LIVE client pronto (@polymarket/client)',
      );
      this.state.addAlert('info', `LIVE CLOB ready wallet=${this.walletAddress?.slice(0, 10)}…`);
    } catch (e) {
      this.liveInitError = String(e);
      this.secure = null;
      this.ready = true;
      log.error({ err: this.liveInitError }, 'LIVE init falhou. Nenhuma ordem real sai.');
      this.state.addAlert('critical', `LIVE init failed: ${this.liveInitError.slice(0, 300)}`);
    }
  }

  async execute(intent: OrderIntent): Promise<Fill | null> {
    if (!this.ready) await this.init();

    if (env.KILL_SWITCH) {
      log.warn('Kill switch — drop order');
      return null;
    }

    const live = isLiveTrading() && this.secure != null;
    if (!live) {
      if (isLiveTrading() && !this.secure) {
        log.error({ err: this.liveInitError }, 'Queria LIVE e o cliente caiu. A ordem não vira paper.');
        this.state.addAlert('error', 'LIVE client down. Ordem bloqueada.');
        return null;
      }
      return this.paperFill(intent);
    }
    return this.liveFill(intent);
  }

  private paperFill(intent: OrderIntent): Fill | null {
    const book = this.scanner.getBook(intent.tokenId);
    const snap = {
      bids: book?.bids ?? [],
      asks: book?.asks ?? [],
    };
    if (intent.preferMaker) {
      const resting: PaperOrder = {
        id: intent.clientOrderId,
        marketId: intent.marketId,
        tokenId: intent.tokenId,
        side: intent.side,
        price: intent.price,
        remaining: intent.sizeShares,
        queueAhead: snap.bids[0]?.size ?? 0,
        preferMaker: true,
        strategyId: intent.strategyId,
        placedAt: Date.now(),
      };
      const makerFill = this.paperVenue.submit({ order: resting, book: snap, schedule: null });
      if (!makerFill) {
        log.info({ orderId: intent.clientOrderId, price: intent.price }, 'PAPER maker descansando');
        return null;
      }
      return this.recordPaper(intent, makerFill.price, makerFill.exitPrice, makerFill.size, makerFill.feeUsd);
    }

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
    const bid = book?.bids[0]?.price ?? null;
    const ask = book?.asks[0]?.price ?? null;
    const exitPrice = exitPriceFor(intent.side, bid, ask) ?? fillPrice;
    const takerFee = feeUsd({
      shares: size,
      price: fillPrice,
      schedule: null,
      role: 'taker',
    });

    return this.recordPaper(intent, fillPrice, exitPrice, size, takerFee);
  }

  private recordPaper(
    intent: OrderIntent,
    fillPrice: number,
    exitPrice: number,
    size: number,
    takerFee: number,
  ): Fill {
    const fill: Fill = {
      id: id('fill'),
      strategyId: intent.strategyId,
      marketId: intent.marketId,
      tokenId: intent.tokenId,
      side: intent.side,
      price: fillPrice,
      exitPrice,
      size,
      feeUsd: takerFee,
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
    const client = this.secure!;
    const side = intent.side === 'BUY' ? this.orderSide!.BUY : this.orderSide!.SELL;
    const t0 = Date.now();

    try {
      const book = this.scanner.getBook(intent.tokenId);
      const price = roundToTick(intent.price, book?.tickSize ?? 0.01);
      const size = intent.sizeShares;
      const builderCode = env.BUILDER_CODE || undefined;
      const aggressive =
        (intent.orderType === 'FOK' || intent.orderType === 'FAK') && !intent.preferMaker;

      let resp: unknown;
      if (aggressive && intent.side === 'BUY') {
        resp = await client.placeMarketOrder({
          tokenId: intent.tokenId,
          amount: intent.sizeUsd,
          side,
          orderType: intent.orderType === 'FOK' ? this.orderType!.FOK : this.orderType!.FAK,
          builderCode,
        });
      } else if (aggressive && intent.side === 'SELL') {
        resp = await client.placeMarketOrder({
          tokenId: intent.tokenId,
          shares: size,
          side,
          minPrice: price,
          orderType: intent.orderType === 'FOK' ? this.orderType!.FOK : this.orderType!.FAK,
          builderCode,
        });
      } else {
        resp = await client.placeLimitOrder({
          tokenId: intent.tokenId,
          price,
          size,
          side,
          postOnly: Boolean(intent.preferMaker),
          expiration: intent.orderType === 'GTD' ? Math.floor(Date.now() / 1000) + 3600 : undefined,
          builderCode,
        });
      }

      this.lastOrderLatencyMs = Date.now() - t0;
      const row = resp && typeof resp === 'object' ? (resp as Record<string, unknown>) : {};
      if (row.success === false) {
        throw new Error(String(row.errorMsg || 'ordem recusada pelo CLOB'));
      }
      const postedId = String(row.orderID ?? row.orderId ?? row.id ?? intent.clientOrderId);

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
        orderId: postedId,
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

  /** Cancela uma ordem. Paper usa o livro local. Real pede o cancelamento na exchange. */
  async cancel(orderId: string): Promise<boolean> {
    if (!isLiveTrading() || !this.secure) return this.paperVenue.cancel(orderId);
    await this.secure.cancelOrder({ orderId });
    return true;
  }

  async cancelAll(marketId?: string): Promise<string[]> {
    if (!isLiveTrading() || !this.secure) return this.paperVenue.cancelAll(marketId);
    await this.secure.cancelAll();
    return [];
  }

  /** Sai da posição. No paper vende no bid. Bid 0 não vende. */
  exitPosition(input: {
    id: string;
    marketId: string;
    tokenId: string;
    strategyId: string;
    shares: number;
  }): Fill | null {
    const book = this.scanner.getBook(input.tokenId);
    const snap = { bids: book?.bids ?? [], asks: book?.asks ?? [] };
    const fill = this.paperVenue.exitPosition({
      ...input,
      book: snap,
      schedule: null,
      now: Date.now(),
    });
    if (!fill) return null;
    return this.recordPaper(
      {
        strategyId: input.strategyId,
        marketId: input.marketId,
        conditionId: '',
        tokenId: input.tokenId,
        side: 'SELL',
        price: fill.price,
        sizeUsd: fill.size * fill.price,
        sizeShares: fill.size,
        edge: 0,
        confidence: 1,
        reason: 'saida de posicao',
        orderType: 'FAK',
        preferMaker: false,
        createdAt: Date.now(),
        clientOrderId: input.id,
      },
      fill.price,
      fill.exitPrice,
      fill.size,
      fill.feeUsd,
    );
  }

  /**
   * Enquanto houver ordem aberta em real, pulsa o heartbeat.
   * O envio é injetável para o teste. No ar, o ts-sdk faz POST /v1/heartbeats.
   * https://docs.polymarket.com/api-reference/trade/send-heartbeat
   */
  attachHeartbeat(send: (heartbeatId: string) => Promise<string>): void {
    this.heartbeat?.stop();
    this.heartbeatSend = send;
    this.heartbeat = new HeartbeatLoop(send);
  }

  startHeartbeat(): void {
    if (!isLiveTrading()) return;
    this.heartbeat?.start();
  }

  stopHeartbeat(): void {
    this.heartbeat?.stop();
  }

  static sharesFromUsd(usd: number, price: number): number {
    if (price <= 0) return 0;
    return n(usd / price);
  }
}
