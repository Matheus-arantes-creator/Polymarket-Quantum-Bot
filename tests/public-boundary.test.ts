import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (path.endsWith('.ts') || path.endsWith('.js')) out.push(path);
  }
  return out;
}

test('a arvore publica nao importa o servidor nem os robos privados', () => {
  const files = walk(join(process.cwd(), 'src'));
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    assert.equal(/from\s+['"][^'"]*tradyn-server/.test(text), false, file);
  }
  const strategies = readdirSync(join(process.cwd(), 'src', 'strategies'));
  assert.deepEqual(strategies.sort(), ['arbitrage.ts', 'base.ts', 'dutch-book.ts', 'index.ts']);
});
