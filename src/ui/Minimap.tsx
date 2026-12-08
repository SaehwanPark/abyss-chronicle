import { useEffect, useRef } from 'react';
import type { PlayerObservation } from '../application/session.ts';

import type { CameraTileBounds } from '../renderer/camera.ts';

interface MinimapProps {
  readonly observation: PlayerObservation;
  readonly cameraBounds?: CameraTileBounds | null;
}

const CELL = 6;

/** 알려진(explored) 타일과 현재 카메라 뷰포트 범위를 표시하는 미니맵 컴포넌트입니다. */
export function Minimap({ observation, cameraBounds = null }: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const width = observation.mapWidth * CELL;
  const height = observation.mapHeight * CELL;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#07090d';
    ctx.fillRect(0, 0, width, height);

    for (let y = 0; y < observation.mapHeight; y += 1) {
      for (let x = 0; x < observation.mapWidth; x += 1) {
        const tile = observation.tiles[y]?.[x];
        if (!tile || tile === 'unknown') continue;

        if (tile === 'wall') {
          ctx.fillStyle = '#3b4252';
        } else if (tile === 'stairs_exit' || tile === 'stairs_down') {
          ctx.fillStyle = '#ebcb8b';
        } else if (tile === 'stairs_up') {
          ctx.fillStyle = '#a3be8c';
        } else {
          ctx.fillStyle = observation.visible[y]?.[x] ? '#2e3440' : '#1b2029';
        }
        ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
      }
    }

    if (observation.visibleRelicPos) {
      ctx.fillStyle = '#ebcb8b';
      ctx.fillRect(
        observation.visibleRelicPos.x * CELL,
        observation.visibleRelicPos.y * CELL,
        CELL,
        CELL,
      );
    }

    for (const enemy of observation.visibleEnemies) {
      ctx.fillStyle = '#bf616a';
      ctx.fillRect(enemy.pos.x * CELL, enemy.pos.y * CELL, CELL, CELL);
    }

    ctx.fillStyle = '#88c0d0';
    ctx.fillRect(
      observation.player.pos.x * CELL,
      observation.player.pos.y * CELL,
      CELL,
      CELL,
    );

    if (cameraBounds) {
      const rx = cameraBounds.minX * CELL + 0.5;
      const ry = cameraBounds.minY * CELL + 0.5;
      const rw = Math.max(CELL, (cameraBounds.maxX - cameraBounds.minX + 1) * CELL - 1);
      const rh = Math.max(CELL, (cameraBounds.maxY - cameraBounds.minY + 1) * CELL - 1);
      ctx.strokeStyle = 'rgba(236, 239, 244, 0.72)';
      ctx.lineWidth = 1;
      ctx.strokeRect(rx, ry, rw, rh);
    }
  }, [observation, cameraBounds, width, height]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className="minimap-canvas"
      aria-label="던전 미니맵"
    />
  );
}
