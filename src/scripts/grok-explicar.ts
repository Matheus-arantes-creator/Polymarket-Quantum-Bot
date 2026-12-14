import { env } from '../config/env.js';
import { explainMarketFromEnv } from '../ai/grok/market-brief.js';

/**
 * npm run grok:explicar -- <slug>
 * Sem chave, ou com GROK_ENABLED=false, não chama a rede.
 */
const slug = process.argv.slice(2).find((arg) => !arg.startsWith('-')) ?? '';

if (!slug) {
  console.error('Uso: npm run grok:explicar -- <slug>');
  process.exit(1);
}

if (!env.GROK_ENABLED || !env.XAI_API_KEY) {
  console.log('Grok desligado. Defina GROK_ENABLED=true e XAI_API_KEY no .env para explicar um mercado. Nenhuma ordem foi enviada.');
  process.exit(0);
}

const brief = await explainMarketFromEnv(slug);
if (!brief) {
  console.log('Sem resposta. Nenhuma ordem foi enviada.');
  process.exit(0);
}

console.log(brief.resumo);
console.log('Fatos:');
for (const fato of brief.fatos) console.log(`- ${fato}`);
console.log('Riscos:');
for (const risco of brief.riscos) console.log(`- ${risco}`);
console.log(`Entrada: ${brief.entrada}`);
console.log('Fontes:');
for (const fonte of brief.fontes) console.log(`- ${fonte}`);
console.log('Nenhuma ordem foi enviada.');
