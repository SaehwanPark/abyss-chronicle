import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { createGulmasilMcpServer } from '../tools/mcp-server.ts';

const response = z.object({ content: z.array(z.object({ text: z.string() })) });
const event = z.object({ type: z.string(), actorId: z.string().optional() });
const observed = z.object({
  visibleEnemies: z.array(z.object({ id: z.string() })),
  recentEvents: z.array(event),
});

it('MCP 행동과 이벤트 커서는 적의 시야 밖 이동 좌표를 제공하지 않는다', async () => {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createGulmasilMcpServer();
  const client = new Client({ name: 'player-event-contract', version: '1.0.0' });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  const call = async (name: string, args: Record<string, unknown>): Promise<unknown> => {
    const result = response.parse(await client.callTool({ name, arguments: args }));
    const text = result.content[0]?.text;
    if (!text) throw new Error('MCP 응답에 관찰이 없습니다.');
    return JSON.parse(text);
  };
  try {
    const { sessionId } = z.object({ sessionId: z.string() }).parse(await call('new_run', {
      seed: 'qa-p-direct-ga-warrior-1',
      scenarioId: 'golden_abyss',
      classId: 'warrior',
    }));
    for (const dir of ['e', 'e', 'ne', 'ne']) {
      const step = z.object({ ok: z.boolean(), events: z.array(event) }).parse(
        await call('act', { sessionId, action: { type: 'move', dir } }),
      );
      expect(step.ok).toBe(true);
      expect(step.events).toEqual([{ type: 'moved', actorId: 'player' }]);
    }
    const observation = observed.parse(await call('observe', { sessionId }));
    expect(observation.visibleEnemies.length).toBeGreaterThan(0);
    expect(observation.recentEvents.filter((item) => item.type === 'moved')).toHaveLength(4);

    const stream = z.object({ events: z.array(event), nextCursor: z.number() }).parse(
      await call('get_events', { sessionId, cursor: 4 }),
    );
    expect(stream).toEqual({ events: [{ type: 'moved', actorId: 'player' }], nextCursor: 5 });
  } finally {
    await Promise.all([client.close(), server.close()]);
  }
});
