import { z } from 'zod';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import {
  advanceExperimentalClock,
  createExperimentalClock,
  observeExperimentalClock,
  submitExperimentalMove,
} from '../src/application/experimentalClock.ts';

const schema = z.object({
  seed: z.string().min(1).default('clock-demo'),
  advance: z.coerce.number().int().min(0).max(60_000).default(1200),
  move: z.enum(['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']).optional(),
});
const args = process.argv.slice(2);
const raw: Record<string, string> = {};
for (let index = 0; index < args.length; index += 2) {
  const key = args[index];
  const value = args[index + 1];
  if (!key || !value || !['--seed', '--advance', '--move'].includes(key)) {
    throw new Error('사용법: npm run experiment:clock -- [--seed SEED] [--advance MS] [--move DIR]');
  }
  raw[key.slice(2)] = value;
}
const options = schema.parse(raw);
const content = getNodeContentPack();
let state = createExperimentalClock(createNewRun(options.seed, content, 1, 'crypt_relic', 'warrior'));
if (options.move) {
  const move = submitExperimentalMove(state, options.move, content);
  if (!move.ok) throw new Error(`이동 거부: ${move.reason}`);
  state = move.state;
}
const advanced = advanceExperimentalClock(state, options.advance, content);
if (!advanced.ok) throw new Error(`시간 진행 거부: ${advanced.reason}`);
process.stdout.write(`${JSON.stringify(observeExperimentalClock(advanced.state, content), null, 2)}\n`);
