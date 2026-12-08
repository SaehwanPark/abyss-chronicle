import { GameSession, type PlayerObservation } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  formatDeathCause,
  type Direction,
  type GameAction,
} from '../src/engine/index.ts';

function renderAsciiMap(obs: PlayerObservation): string {
  const lines: string[] = [];
  for (let y = 0; y < obs.mapHeight; y += 1) {
    let rowStr = '';
    for (let x = 0; x < obs.mapWidth; x += 1) {
      if (obs.player.pos.x === x && obs.player.pos.y === y) {
        rowStr += '@';
        continue;
      }
      const enemy = obs.visibleEnemies.find(
        (e) => e.pos.x === x && e.pos.y === y,
      );
      if (enemy) {
        rowStr += 'g';
        continue;
      }
      const item = obs.visibleGroundItems.find(
        (g) => g.pos.x === x && g.pos.y === y,
      );
      if (item) {
        rowStr += item.item.kind === 'consumable' ? '!' : '/';
        continue;
      }
      const tile = obs.tiles[y]?.[x];
      if (tile === 'unknown') {
        rowStr += ' ';
      } else if (tile === 'wall') {
        rowStr += '#';
      } else if (tile === 'stairs_exit' || tile === 'stairs_down') {
        rowStr += '>';
      } else if (tile === 'stairs_up') {
        rowStr += '<';
      } else {
        rowStr += obs.visible[y]?.[x] ? '.' : ',';
      }
    }
    lines.push(rowStr);
  }
  return lines.join('\n');
}

function parseCommandToken(token: string): GameAction | null {
  const t = token.trim().toLowerCase();
  const dirAliases: Record<string, Direction> = {
    n: 'n',
    ne: 'ne',
    e: 'e',
    se: 'se',
    s: 's',
    sw: 'sw',
    w: 'w',
    nw: 'nw',
    up: 'n',
    down: 's',
    left: 'w',
    right: 'e',
  };
  const dir = dirAliases[t];
  if (dir) return { type: 'move', dir };
  if (t === 'wait' || t === '.') return { type: 'wait' };
  if (t === 'exit' || t === 'use_exit' || t === '>' || t === 'descend') {
    return { type: 'descend' };
  }
  if (t === '<' || t === 'ascend') return { type: 'ascend' };
  if (t === 'pickup' || t === 'g') return { type: 'pickup' };
  const shootMatch = /^shoot:(\d+),(\d+)$/.exec(t);
  if (shootMatch) {
    return {
      type: 'shoot',
      target: { x: Number(shootMatch[1]), y: Number(shootMatch[2]) },
    };
  }
  return null;
}

function main(): void {
  const args = process.argv.slice(2);
  let seed = 'abyss-0';
  let scenarioId = 'deep_campaign';
  let classId = 'warrior';
  let commandsRaw = '';
  let jsonMode = false;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--seed' && args[i + 1]) {
      seed = args[i + 1]!;
      i += 1;
    } else if (arg === '--scenario' && args[i + 1]) {
      scenarioId = args[i + 1]!;
      i += 1;
    } else if (arg === '--class' && args[i + 1]) {
      classId = args[i + 1]!;
      i += 1;
    } else if (arg === '--commands' && args[i + 1]) {
      commandsRaw = args[i + 1]!;
      i += 1;
    } else if (arg === '--json') {
      jsonMode = true;
    }
  }

  const session = new GameSession(
    seed,
    getNodeContentPack(),
    undefined,
    scenarioId,
    classId,
  );
  const tokens = commandsRaw
    ? commandsRaw.split(',').map((s) => s.trim()).filter(Boolean)
    : [];

  const rejections: Array<{ token: string; reason: string; message: string }> = [];

  for (const token of tokens) {
    const action = parseCommandToken(token);
    if (!action) {
      rejections.push({
        token,
        reason: 'invalid_command',
        message: `알 수 없는 명령 토큰: ${token}`,
      });
      continue;
    }
    const res = session.act(action);
    if (!res.ok) {
      rejections.push({
        token,
        reason: res.reason,
        message: res.message,
      });
    }
  }

  const obs = session.observe();
  if (jsonMode) {
    process.stdout.write(
      JSON.stringify({ observation: obs, rejections }, null, 2) + '\n',
    );
    return;
  }

  process.stdout.write(
    `[굴마실 CLI] 시드=${obs.seed} | 턴=${obs.turn} | 상태=${obs.status} | HP=${obs.player.hp}/${obs.player.maxHp} | 최대층=${obs.maxFloorReached}/${obs.totalFloors}\n`,
  );
  if (obs.runSummary) {
    const causeText =
      obs.runSummary.outcome === 'defeat'
        ? ` | 사인=${formatDeathCause(obs.runSummary.deathCause)}`
        : '';
    process.stdout.write(
      `[종료 요약] 결과=${obs.runSummary.outcome} | 직업=${obs.runSummary.className} Lv.${obs.runSummary.level}${causeText}\n`,
    );
  }
  process.stdout.write(renderAsciiMap(obs) + '\n');
  if (rejections.length > 0) {
    process.stdout.write(`거부된 명령: ${JSON.stringify(rejections)}\n`);
  }
}

main();
