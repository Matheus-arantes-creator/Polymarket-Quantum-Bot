/** Planos do painel. 1 dia libera os 5 primeiros. 7, 30 e 90 liberam os 10. */

export type PlanId = '1d' | '7d' | '30d' | '90d';
export type MinPlan = '1d' | 'full';

export interface RobotCatalogEntry {
  id: string;
  minPlan: MinPlan;
  name: string;
}

export const ROBOT_CATALOG: readonly RobotCatalogEntry[] = [
  { id: 'arbitrage', minPlan: '1d', name: 'Dutch Book' },
  { id: 'dump_hedge', minPlan: '1d', name: 'Caça-Queda' },
  { id: 'market_making', minPlan: '1d', name: 'Maker Spread' },
  { id: 'convergence', minPlan: '1d', name: 'Reta Final' },
  { id: 'whale_copy', minPlan: '1d', name: 'Copy Baleia' },
  { id: 'risk_exit', minPlan: 'full', name: 'Escudo' },
  { id: 'crypto_short', minPlan: 'full', name: 'Cripto Curto' },
  { id: 'oscillation', minPlan: 'full', name: 'Oscilação' },
  { id: 'weather_city', minPlan: 'full', name: 'Clima por Cidade' },
  { id: 'wallet_consensus', minPlan: 'full', name: 'Consenso de Carteiras' },
];

const FULL_PLANS = new Set<PlanId>(['7d', '30d', '90d']);

export function isPlanId(value: string): value is PlanId {
  return value === '1d' || value === '7d' || value === '30d' || value === '90d';
}

export function robotsForPlan(plan: PlanId | null | undefined): readonly string[] {
  if (!plan) return [];
  if (plan === '1d') {
    return ROBOT_CATALOG.filter((robot) => robot.minPlan === '1d').map((robot) => robot.id);
  }
  if (FULL_PLANS.has(plan)) return ROBOT_CATALOG.map((robot) => robot.id);
  return [];
}

export function planAllows(plan: PlanId | null | undefined, robotId: string): boolean {
  return robotsForPlan(plan).includes(robotId);
}
