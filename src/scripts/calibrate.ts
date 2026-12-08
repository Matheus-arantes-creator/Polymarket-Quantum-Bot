import * as fs from 'node:fs';
import * as path from 'node:path';
import { env } from '../config/env.js';
import { calibrate, readJsonlFile, renderMarkdown, renderTerminal } from '../ai/grok/calibration.js';

async function main(): Promise<void> {
  const report = await calibrate({
    shadowText: readJsonlFile(path.join(env.DATA_DIR, 'grok-shadow.jsonl')),
    guardText: readJsonlFile(path.join(env.DATA_DIR, 'grok-guard.jsonl')),
    gammaHost: env.GAMMA_HOST,
    grokWeight: env.GROK_WEIGHT,
    now: new Date(),
  });
  console.log(renderTerminal(report));
  const out = path.resolve('docs/calibration.md');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, renderMarkdown(report), 'utf8');
  console.log(`Relatório gravado em ${out}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
