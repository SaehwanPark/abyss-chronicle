import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createGulmasilMcpServer } from '../tools/mcp-server.ts';

const ItemSchema = z.object({ id: z.string() });
const EquipmentPreviewObservationSchema = z.object({
  currentNodeId: z.string().nullable(),
  visiblePortals: z.array(z.object({ id: z.string() })),
  reforgeEnabled: z.boolean(),
  reforgeShards: z.number().nullable(),
  visibleForge: z.object({ id: z.string() }).nullable(),
  forgeHere: z.object({ id: z.string() }).nullable(),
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
      expect(observation).toMatchObject({
        currentNodeId: null, visiblePortals: [], reforgeEnabled: false,
        reforgeShards: null, visibleForge: null, forgeHere: null,
      });

      const hubResult = McpToolResultSchema.parse(await client.callTool({
        name: 'new_run',
        arguments: { seed: 'mcp-route-contract', scenarioId: 'seven_citadels' },
      }));
      const hubText = hubResult.content[0]?.text;
      if (!hubText) throw new Error('성채 거점 관찰이 누락되었습니다.');
      const hubPayload = JSON.parse(hubText);
      const { observation: hub } = z.object({
        observation: EquipmentPreviewObservationSchema,
      }).parse(hubPayload);
      expect(hub.currentNodeId).toBe('sc_hub');
      expect(hub.reforgeShards).toBe(0);
      expect(hub.visiblePortals).toContainEqual({ id: 'sc_hub-portal-1-sc_steel_1' });
      expect(hub.forgeHere).toBeNull();
      expect(hubPayload.observation).not.toHaveProperty('rewardHistory');
      expect(hubPayload.observation).not.toHaveProperty('pendingMajorRewards');
    } finally {
      await Promise.all([client.close(), server.close()]);
    }
  });
});
