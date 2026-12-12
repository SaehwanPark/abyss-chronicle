import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { createGulmasilMcpServer } from '../tools/mcp-server.ts';

it('모험 MCP는 진행 중인 이동을 정지 복원하고 CLI와 같은 시각에 같은 결과를 낸다', async () => {
  const seed = 'v2-clock-cli';
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createGulmasilMcpServer();
  const client = new Client({ name: 'classic-adapter-contract', version: '1.0.0' });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  const response = z.object({ content: z.array(z.object({ text: z.string() })) });
  const call = async (name: string, args: Record<string, unknown>): Promise<unknown> => {
    const result = response.parse(await client.callTool({ name, arguments: args }));
    const text = result.content[0]?.text;
    if (!text) throw new Error('MCP 응답이 비어 있습니다');
    return JSON.parse(text);
  };
  try {
    const session = z.object({ sessionId: z.string(), observation: z.unknown() });
    const { sessionId } = session.parse(await call('new_run', { mode: 'adventure', seed, scenarioId: 'crypt_relic' }));
    const inputs = [{ at: 0, command: 'submit', intent: { kind: 'move', dir: 'e' } }];
    const pending = await call('advance_time', { sessionId, inputs, targetMs: 50 });
    expect(pending).toMatchObject({ pendingMove: true, timeMs: 50 });
    const save = await call('export_replay', { sessionId });
    const restored = session.parse(await call('restore_replay', { save: JSON.stringify(save) }));
    expect(restored.observation).toMatchObject({ paused: true, pendingMove: true, timeMs: 50 });
    expect(await call('advance_time', { sessionId: restored.sessionId, targetMs: 500 })).toEqual(restored.observation);
    const resumed = await call('advance_time', { sessionId: restored.sessionId, targetMs: 1200,
      inputs: [{ command: 'resume', at: 50 }] });
    const original = await call('advance_time', { sessionId, targetMs: 1200 });
    expect(resumed).toEqual(original);
    const cli = execFileSync(process.execPath, ['--import', 'tsx', 'tools/virtual-clock.ts',
      '--seed', seed, '--scenario', 'crypt_relic', '--trace', JSON.stringify(inputs), '--advance', '1200'], { encoding: 'utf8' });
    expect(original).toEqual(JSON.parse(cli));
    expect(await call('get_events', { sessionId, cursor: 0 }))
      .toEqual(await call('get_events', { sessionId: restored.sessionId, cursor: 0 }));
    expect(await call('restore_replay', { save: JSON.stringify({ ...z.object({}).passthrough().parse(save), version: 'bad' }) }))
      .toEqual({ reason: 'invalid_save' });
    expect(await call('advance_time', { sessionId, targetMs: 1500,
      inputs: [{ at: 1300, command: 'pause' }, { at: 1400, command: 'resume' }] }))
      .toMatchObject({ reason: 'clock_stopped' });
    expect(await call('observe', { sessionId })).toEqual(original);
    expect(await call('end_run', { sessionId })).toMatchObject({ ended: true });
    expect(await call('export_replay', { sessionId })).toEqual({ reason: 'no_clock' });

    const exposed = session.parse(await call('new_run', {
      mode: 'adventure', seed: 'crypt-1728', scenarioId: 'deep_gauntlet', classId: 'pyromancer',
    }));
    expect(await call('advance_time', { sessionId: exposed.sessionId, targetMs: 20000 }))
      .toMatchObject({ timeMs: 14600, observation: { status: 'defeat' } });

    const trace = readFileSync('tests/fixtures/clock-travel.json', 'utf8');
    const run = session.parse(await call('new_run', { mode: 'adventure', seed: 'travel-1', scenarioId: 'deep_gauntlet' }));
    const victory = await call('advance_time', { sessionId: run.sessionId, inputs: JSON.parse(trace), targetMs: 26000 });
    expect(victory).toMatchObject({ timeMs: 25000, observation: {
      status: 'victory', currentFloor: 2, relicCollected: true, turn: 78,
    } });
    const cliVictory = execFileSync(process.execPath, ['--import', 'tsx', 'tools/virtual-clock.ts',
      '--seed', 'travel-1', '--scenario', 'deep_gauntlet', '--trace', trace, '--advance', '26000'], { encoding: 'utf8' });
    expect(victory).toEqual(JSON.parse(cliVictory));
  } finally {
    await client.close();
    await server.close();
  }
});
