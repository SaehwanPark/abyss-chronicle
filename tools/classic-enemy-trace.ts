import { createHash } from 'node:crypto';
import { GameSession } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { chooseActionForPolicy, type PolicyName } from './playtest.ts';

const content = getNodeContentPack();
const policies: readonly PolicyName[] = [
  'aggressive', 'defensive', 'resource_conserving', 'exploration_focused',
];
for (const policy of policies) {
  for (const seed of ['v2-single-a', 'v2-single-b', 'v2-single-c']) {
    const session = new GameSession(seed, content, undefined, 'crypt_relic', 'warrior', seed);
    const hash = createHash('sha256');
    let steps = 0;
    while (steps < 300 && session.observe().status === 'playing') {
      const outcome = chooseActionForPolicy(session.observe(), policy, session);
      const state = session.exportState();
      const observation = session.observe();
      hash.update(JSON.stringify({
        outcome,
        state: { ...state, version: 'ignored' },
        observation: {
          ...observation,
          version: 'ignored',
          runSummary: observation.runSummary
            ? { ...observation.runSummary, engineVersion: 'ignored' }
            : undefined,
        },
      }));
      steps += 1;
      if (outcome === 'done') break;
    }
    console.log(JSON.stringify({
      policy, seed, steps, turn: session.observe().turn,
      status: session.observe().status, hash: hash.digest('hex'),
    }));
  }
}
