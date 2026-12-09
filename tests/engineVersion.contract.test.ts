import { describe, expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, ENGINE_VERSION } from '../src/engine/index.ts';

describe('runtime version contract', () => {
  it('matches the package release and records that version on new runs', () => {
    const content = getNodeContentPack();
    const run = createNewRun(
      'runtime-version-contract',
      content,
      undefined,
      'crypt_relic',
      'warrior',
    );

    expect(ENGINE_VERSION).toBe('1.5.0');
    expect(run.version).toBe(ENGINE_VERSION);
  });
});
