import pino from 'pino';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { env } from '../config/env.js';

const logDir = path.join(env.DATA_DIR, 'logs');
try {
  fs.mkdirSync(logDir, { recursive: true });
} catch {
  // ignore
}

const isProd = env.NODE_ENV === 'production';

export const logger = pino(
  {
    level: env.LOG_LEVEL,
  },
  isProd
    ? pino.destination({
        dest: path.join(logDir, 'bot.log'),
        sync: false,
        mkdir: true,
      })
    : pino.transport({
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:standard',
          ignore: 'pid,hostname',
        },
      }),
);

export function childLogger(name: string) {
  return logger.child({ module: name });
}
