/**
 * Rajada de ordens rejeitadas. O estado mora no store (banco), então um processo novo
 * não zera o contador. Padrão: 20 rejeições em 60 s desligam a sessão do tenant.
 */

export interface BurstState {
  count: number;
  windowStart: number;
  tripped: boolean;
}

export const EMPTY_BURST: BurstState = { count: 0, windowStart: 0, tripped: false };

export class RejectionBurst {
  constructor(
    private readonly load: () => BurstState,
    private readonly save: (state: BurstState) => void,
    private readonly limit = 20,
    private readonly windowMs = 60_000,
  ) {}

  record(now: number): BurstState {
    const current = this.load() ?? EMPTY_BURST;
    if (current.tripped) {
      this.save(current);
      return current;
    }
    let next = current;
    if (current.windowStart === 0 || now - current.windowStart > this.windowMs) {
      next = { count: 0, windowStart: now, tripped: false };
    }
    next = { ...next, count: next.count + 1 };
    if (next.count >= this.limit) next = { ...next, tripped: true };
    this.save(next);
    return next;
  }
}
