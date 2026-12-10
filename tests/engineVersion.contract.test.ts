import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, ENGINE_VERSION } from '../src/engine/index.ts';

describe('런타임 버전 계약', () => {
  it('패키지 및 잠금 파일과 일치하는 버전을 새 런에 기록한다', () => {
    const content = getNodeContentPack();
    const run = createNewRun(
      'runtime-version-contract',
      content,
      undefined,
      'crypt_relic',
      'warrior',
    );

    const manifest: unknown = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    const lockfile: unknown = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
    expect(manifest).toMatchObject({ version: ENGINE_VERSION });
    expect(lockfile).toMatchObject({
      version: ENGINE_VERSION,
      packages: { '': { version: ENGINE_VERSION } },
    });
    expect(run.version).toBe(ENGINE_VERSION);
  });
});
