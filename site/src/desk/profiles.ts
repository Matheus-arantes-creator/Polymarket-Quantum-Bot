export type DeskPreset = "conservador" | "moderado" | "arrojado";

export const DEFAULT_PRESET: DeskPreset = "moderado";

export const PROFILE_LIMITS: Record<DeskPreset, { stop_daily: number; max_order: number; max_position: number }> = {
  conservador: { stop_daily: 10, max_order: 5, max_position: 15 },
  moderado: { stop_daily: 25, max_order: 15, max_position: 40 },
  arrojado: { stop_daily: 50, max_order: 25, max_position: 80 },
};

export function shortWallet(address: string | null | undefined): string | null {
  if (!address || !/^0x[a-fA-F0-9]{40}$/.test(address)) return null;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}
