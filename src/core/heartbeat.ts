/**
 * Heartbeat de ordens abertas em modo real.
 * A primeira chamada aceita arma o cancelamento se o processo cair.
 * Enviar de novo a cada 5 s. Sem envio por 10 s a exchange tenta cancelar as ordens da chave.
 * https://docs.polymarket.com/api-reference/trade/send-heartbeat
 * O caminho moderno é POST /v1/heartbeats; o legado POST /heartbeats divide o mesmo registro.
 */

export class HeartbeatLoop {
  private timer: ReturnType<typeof setInterval> | null = null;
  private heartbeatId = '';
  sends = 0;

  constructor(
    private readonly send: (heartbeatId: string) => Promise<string>,
    private readonly everyMs = 5_000,
  ) {}

  async pulse(): Promise<string> {
    this.heartbeatId = await this.send(this.heartbeatId);
    this.sends += 1;
    return this.heartbeatId;
  }

  start(): void {
    if (this.timer) return;
    void this.pulse();
    this.timer = setInterval(() => {
      void this.pulse();
    }, this.everyMs);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  get running(): boolean {
    return this.timer != null;
  }
}
