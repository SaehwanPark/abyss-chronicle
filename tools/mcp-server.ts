import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { GameActionSchema, GameSession } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { isPlayerTrailEvent } from '../src/engine/index.ts';

const sessions = new Map<string, GameSession>();
let nextSessionCounter = 1;

function getOrFail(sessionId: string): GameSession | null {
  return sessions.get(sessionId) ?? null;
}

function compactObservation(obs: ReturnType<GameSession['observe']>) {
  return {
    version: obs.version,
    seed: obs.seed,
    turn: obs.turn,
    status: obs.status,
    floor: `${obs.currentFloor}/${obs.totalFloors}`,
    currentNodeId: obs.currentNodeId,
    isHub: obs.isHub,
    gateSealed: obs.gateSealed,
    collectedSeals: obs.collectedSeals,
    visitedNodeIds: obs.visitedNodeIds,
    visiblePortals: obs.visiblePortals,
    portalHere: obs.portalHere,
    maxFloorReached: obs.maxFloorReached,
    defeatedBossIds: obs.defeatedBossIds,
    deathCause: obs.deathCause,
    observedBoss: obs.observedBoss,
    runSummary: obs.runSummary,
    equipmentPreviews: obs.equipmentPreviews,
    visibleShop: obs.visibleShop,
    shopHere: obs.shopHere,
    pendingBossReward: obs.pendingBossReward,
    gold: obs.gold,
    reforgeEnabled: obs.reforgeEnabled,
    reforgeShards: obs.reforgeShards,
    visibleForge: obs.visibleForge,
    forgeHere: obs.forgeHere,
    visibleEncounters: obs.visibleEncounters,
    encounterHere: obs.encounterHere,
    encounterChoicesHere: obs.encounterChoicesHere,
    visibleTelegraphs: obs.visibleTelegraphs,
    skills: obs.skills,
    mapSize: { width: obs.mapWidth, height: obs.mapHeight },
    player: {
      ...obs.player,
      stats: obs.stats,
      effectiveAttack: obs.effectiveAttack,
      effectiveMeleePower: obs.effectiveMeleePower,
      effectiveRangedPower: obs.effectiveRangedPower,
      effectiveSpellPower: obs.effectiveSpellPower,
      effectiveDefense: obs.effectiveDefense,
      effectiveFireResist: obs.effectiveFireResist,
      effectivePoisonResist: obs.effectivePoisonResist,
      canShoot: obs.canShoot,
      shootRange: obs.shootRange,
    },
    visibleEnemies: obs.visibleEnemies,
    visibleGroundItems: obs.visibleGroundItems,
    onStairs: obs.onStairs,
    onExit: obs.onExit,
    recentEvents: obs.recentEvents,
    legalActions: obs.legalActions,
    asciiMap: obs.tiles
      .map((row, y) =>
        row
          .map((tile, x) => {
            if (obs.player.pos.x === x && obs.player.pos.y === y) return '@';
            if (obs.visibleEnemies.some((e) => e.pos.x === x && e.pos.y === y)) {
              return 'g';
            }
            if (
              obs.visibleGroundItems.some((g) => g.pos.x === x && g.pos.y === y)
            ) {
              return '!';
            }
            if (tile === 'unknown') return ' ';
            if (tile === 'wall') return '#';
            if (tile === 'stairs_exit' || tile === 'stairs_down') return '>';
            if (tile === 'stairs_up') return '<';
            return obs.visible[y]?.[x] ? '.' : ',';
          })
          .join(''),
      )
      .join('\n'),
  };
}

export function createGulmasilMcpServer(): McpServer {
  const server = new McpServer({
    name: 'gulmasil',
    version: '0.1.0',
  });

  server.tool(
    'new_run',
    '지정한 시드, 시나리오, 직업으로 새로운 굴마실 던전 런 세션을 생성합니다.',
    {
      seed: z.string().min(1).default('abyss-0'),
      scenarioId: z.string().min(1).default('deep_campaign'),
      classId: z.string().min(1).default('warrior'),
    },
    async ({ seed, scenarioId, classId }) => {
      const sessionId = `session-${nextSessionCounter}`;
      nextSessionCounter += 1;
      const session = new GameSession(
        seed,
        getNodeContentPack(),
        undefined,
        scenarioId,
        classId,
      );
      sessions.set(sessionId, session);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              { sessionId, observation: compactObservation(session.observe()) },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.tool(
    'observe',
    '플레이어 시점의 현재 던전 관찰 상태를 반환합니다 (숨겨진 정보 제외).',
    {
      sessionId: z.string().min(1),
    },
    async ({ sessionId }) => {
      const session = getOrFail(sessionId);
      if (!session) {
        return {
          isError: true,
          content: [{ type: 'text', text: `세션을 찾을 수 없습니다: ${sessionId}` }],
        };
      }
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(compactObservation(session.observe()), null, 2),
          },
        ],
      };
    },
  );

  server.tool(
    'legal_actions',
    '현재 턴에 실행 가능한 행동 목록을 반환합니다.',
    {
      sessionId: z.string().min(1),
    },
    async ({ sessionId }) => {
      const session = getOrFail(sessionId);
      if (!session) {
        return {
          isError: true,
          content: [{ type: 'text', text: `세션을 찾을 수 없습니다: ${sessionId}` }],
        };
      }
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(session.legalActions(), null, 2),
          },
        ],
      };
    },
  );

  server.tool(
    'act',
    '세션에 단일 플레이어 행동을 전달하고 결과 및 갱신된 관찰을 반환합니다.',
    {
      sessionId: z.string().min(1),
      action: GameActionSchema,
    },
    async ({ sessionId, action }) => {
      const session = getOrFail(sessionId);
      if (!session) {
        return {
          isError: true,
          content: [{ type: 'text', text: `세션을 찾을 수 없습니다: ${sessionId}` }],
        };
      }
      const res = session.act(action);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                ok: res.ok,
                ...(res.ok
                  ? { events: res.events.filter(isPlayerTrailEvent) }
                  : { reason: res.reason, message: res.message }),
                observation: compactObservation(res.observation),
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.tool(
    'get_events',
    '커서 이후 발생한 도메인 이벤트 목록을 조회합니다.',
    {
      sessionId: z.string().min(1),
      cursor: z.number().int().min(0).default(0),
    },
    async ({ sessionId, cursor }) => {
      const session = getOrFail(sessionId);
      if (!session) {
        return {
          isError: true,
          content: [{ type: 'text', text: `세션을 찾을 수 없습니다: ${sessionId}` }],
        };
      }
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(session.getPlayerEvents(cursor), null, 2),
          },
        ],
      };
    },
  );

  server.tool(
    'end_run',
    '세션을 종료하고 메모리에서 정리합니다.',
    {
      sessionId: z.string().min(1),
    },
    async ({ sessionId }) => {
      const deleted = sessions.delete(sessionId);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ sessionId, ended: deleted }),
          },
        ],
      };
    },
  );

  return server;
}

async function main(): Promise<void> {
  const server = createGulmasilMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

const isEntryPoint =
  typeof process !== 'undefined' &&
  process.argv[1]?.endsWith('mcp-server.ts');

if (isEntryPoint) {
  main().catch((err: unknown) => {
    process.stderr.write(`MCP 서버 오류: ${String(err)}\n`);
    process.exit(1);
  });
}
