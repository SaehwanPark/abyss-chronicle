import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createGulmasilMcpServer } from '../tools/mcp-server.ts';

const ItemSchema = z.object({ id: z.string() });
const EquipmentPreviewObservationSchema = z.object({
  equipmentPreviews: z.array(z.object({ itemId: z.string() })),
  player: z.object({ inventory: z.array(ItemSchema) }),
  visibleGroundItems: z.array(z.object({ item: ItemSchema })),
  visibleShop: z
    .object({
      stock: z.array(z.object({ item: ItemSchema, sold: z.boolean() })),
    })
    .nullable(),
  shopHere: z
    .object({
      stock: z.array(z.object({ item: ItemSchema, sold: z.boolean() })),
    })
    .nullable(),
  pendingBossReward: z
    .object({ choices: z.array(ItemSchema) })
    .nullable(),
});
const McpToolResultSchema = z.object({
  content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
});

describe('MCP equipment preview observation', () => {
  it('returns previews alongside only player-visible equipment candidates', async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const server = createGulmasilMcpServer();
    const client = new Client({ name: 'equipment-preview-contract', version: '1.0.0' });

    await server.connect(serverTransport);
    await client.connect(clientTransport);
    try {
      const result = await client.callTool({
        name: 'new_run',
        arguments: {
          seed: 'mcp-equipment-preview-contract',
          scenarioId: 'crypt_relic',
          classId: 'warrior',
        },
      });
      const parsedResult = McpToolResultSchema.safeParse(result);
      expect(parsedResult.success).toBe(true);
      if (!parsedResult.success) return;
      const responseText = parsedResult.data.content.find(
        (block) => block.type === 'text',
      );
      if (!responseText?.text) {
        throw new Error('MCP new_run did not return its observation as text.');
      }

      const parsed = z
        .object({ observation: EquipmentPreviewObservationSchema })
        .safeParse(JSON.parse(responseText.text));
      expect(parsed.success).toBe(true);
      if (!parsed.success) return;

      const observation = parsed.data.observation;
      const visibleCandidateIds = new Set([
        ...observation.player.inventory.map((item) => item.id),
        ...observation.visibleGroundItems.map((ground) => ground.item.id),
        ...(observation.visibleShop?.stock.map((entry) => entry.item.id) ?? []),
        ...(observation.pendingBossReward?.choices.map((item) => item.id) ?? []),
      ]);
      expect(
        observation.equipmentPreviews.every((preview) =>
          visibleCandidateIds.has(preview.itemId),
        ),
      ).toBe(true);
    } finally {
      await Promise.all([client.close(), server.close()]);
    }
  });
});
