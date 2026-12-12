import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { checkAgents } from '../tools/check-agents';

const registration = '[demo](.agents/skills/demo/SKILL.md)';
const skill = '---\nname: demo\ndescription: Test skill\n---\n';

it.each([
  ['', skill, 'register exactly once'],
  [registration, skill.replace('demo', 'other'), 'invalid name'],
  [registration, skill + 'npm run obsolete', 'unknown npm script'],
  [registration, skill + '[guide](../../../missing.md)', 'missing link'],
  [registration, skill + '[guide](../../../AGENTS.md#obsolete)', 'missing heading'],
])('rejects stale agent contracts (%s, %s)', (guide, body, reason) => {
  const root = mkdtempSync(join(tmpdir(), 'gulmasil-guide-'));
  try {
    mkdirSync(join(root, '.agents/skills/demo'), { recursive: true });
    writeFileSync(join(root, 'package.json'), '{"scripts":{}}');
    writeFileSync(join(root, 'AGENTS.md'), guide);
    writeFileSync(join(root, '.agents/skills/demo/SKILL.md'), body);
    expect(() => checkAgents(root)).toThrow(reason);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
