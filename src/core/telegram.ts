import { Telegraf } from 'telegraf';
import { env } from '../config/env.js';
import { childLogger } from '../utils/logger.js';
import type { StateManager } from './state.js';
import type { RiskManager } from './risk.js';
import type { BaseStrategy } from '../strategies/base.js';
import type { SelfOptimizer } from '../ai/self-optimizer.js';

const log = childLogger('telegram');

export class TelegramNotifier {
  private bot: Telegraf | null = null;
  private strategies: BaseStrategy[] = [];
  private optimizer: SelfOptimizer | null = null;

  constructor(
    private state: StateManager,
    private risk: RiskManager,
  ) {}

  setStrategies(s: BaseStrategy[]): void {
    this.strategies = s;
  }

  setOptimizer(o: SelfOptimizer): void {
    this.optimizer = o;
  }

  async start(): Promise<void> {
    if (!env.TELEGRAM_ENABLED || !env.TELEGRAM_BOT_TOKEN) {
      log.info('Telegram disabled');
      return;
    }
    this.bot = new Telegraf(env.TELEGRAM_BOT_TOKEN);

    this.bot.command('status', async (ctx) => {
      const states = this.state.getAllStrategyStates();
      const lines = states.map(
        (s) =>
          `• ${s.strategyId}: PnL ${s.realizedPnl.toFixed(2)} (d ${s.dailyPnl.toFixed(2)}) mult=${s.sizeMultiplier.toFixed(2)} ${s.paused ? 'PAUSED' : 'ON'}`,
      );
      await ctx.reply(
        `Quantum Bot\nDRY_RUN=${env.DRY_RUN} KILL=${this.risk.isKilled()}\n` + lines.join('\n'),
      );
    });

    this.bot.command('kill', async (ctx) => {
      this.risk.setKillSwitch(true);
      this.state.addAlert('critical', 'Kill switch via Telegram');
      await ctx.reply('🛑 Kill switch ON — all new orders blocked');
    });

    this.bot.command('resume', async (ctx) => {
      this.risk.setKillSwitch(false);
      await ctx.reply('✅ Kill switch OFF');
    });

    this.bot.command('pause', async (ctx) => {
      const id = ctx.message.text.split(/\s+/)[1];
      if (!id) {
        await ctx.reply('Usage: /pause <strategyId>');
        return;
      }
      const s = this.strategies.find((x) => x.id === id);
      if (!s) {
        await ctx.reply(`Unknown strategy ${id}`);
        return;
      }
      s.setPaused(true);
      await ctx.reply(`Paused ${id}`);
    });

    this.bot.command('unpause', async (ctx) => {
      const id = ctx.message.text.split(/\s+/)[1];
      const s = this.strategies.find((x) => x.id === id);
      if (!s) {
        await ctx.reply(`Unknown strategy ${id}`);
        return;
      }
      s.setPaused(false);
      await ctx.reply(`Unpaused ${id}`);
    });

    this.bot.command('review', async (ctx) => {
      if (!this.optimizer) {
        await ctx.reply('Optimizer not attached');
        return;
      }
      await ctx.reply('Running self-review…');
      const r = await this.optimizer.runReview();
      await ctx.reply(r.summary.slice(0, 3500));
    });

    this.bot.command('help', async (ctx) => {
      await ctx.reply(
        [
          '/status — overview',
          '/kill — emergency stop',
          '/resume — clear kill switch',
          '/pause <id> — pause strategy',
          '/unpause <id>',
          '/review — force AI/heuristic review',
        ].join('\n'),
      );
    });

    this.bot.launch().then(() => log.info('Telegram bot launched')).catch((e) => {
      log.error({ err: String(e) }, 'Telegram launch failed');
    });

    // graceful
    process.once('SIGINT', () => this.bot?.stop('SIGINT'));
    process.once('SIGTERM', () => this.bot?.stop('SIGTERM'));
  }

  async notify(message: string): Promise<void> {
    if (!this.bot || !env.TELEGRAM_CHAT_ID) return;
    try {
      await this.bot.telegram.sendMessage(env.TELEGRAM_CHAT_ID, message.slice(0, 4000));
    } catch (e) {
      log.debug({ err: String(e) }, 'telegram send failed');
    }
  }
}
