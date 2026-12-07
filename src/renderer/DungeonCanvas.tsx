import { Application, Container, Graphics } from 'pixi.js';
import { useEffect, useRef } from 'react';
import type { PlayerObservation } from '../application/session.ts';
import type { Coord } from '../engine/index.ts';

export type AnimationSpeed = 'normal' | 'fast' | 'instant';

export const ANIMATION_DURATION_MS: Record<AnimationSpeed, number> = {
  normal: 85,
  fast: 35,
  instant: 0,
};

interface DungeonCanvasProps {
  readonly observation: PlayerObservation;
  readonly previewPath: readonly Coord[];
  readonly hoverTile: Coord | null;
  readonly animationSpeed: AnimationSpeed;
  readonly onTileClick: (coord: Coord) => void;
  readonly onTileHover: (coord: Coord | null) => void;
}

const TILE_SIZE = 28;

interface SpriteTween {
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  startTime: number;
  durationMs: number;
}

export function DungeonCanvas({
  observation,
  previewPath,
  hoverTile,
  animationSpeed,
  onTileClick,
  onTileHover,
}: DungeonCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const appRef = useRef<Application | null>(null);
  const mapLayerRef = useRef<Graphics | null>(null);
  const pathLayerRef = useRef<Graphics | null>(null);
  const actorLayerRef = useRef<Container | null>(null);
  const actorGraphicsRef = useRef<Map<string, Graphics>>(new Map());
  const actorTweensRef = useRef<Map<string, SpriteTween>>(new Map());
  const animSpeedRef = useRef<AnimationSpeed>(animationSpeed);

  animSpeedRef.current = animationSpeed;

  const widthPx = observation.mapWidth * TILE_SIZE;
  const heightPx = observation.mapHeight * TILE_SIZE;

  // PixiJS 앱 초기화
  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;

    let destroyed = false;
    const app = new Application();

    void app
      .init({
        width: widthPx,
        height: heightPx,
        backgroundColor: 0x0b0e14,
        antialias: false,
        resolution: window.devicePixelRatio || 1,
        autoDensity: true,
      })
      .then(() => {
        if (destroyed) {
          app.destroy(true);
          return;
        }
        host.innerHTML = '';
        host.appendChild(app.canvas);
        app.canvas.style.display = 'block';
        app.canvas.style.cursor = 'pointer';

        const mapLayer = new Graphics();
        const pathLayer = new Graphics();
        const actorLayer = new Container();

        app.stage.addChild(mapLayer);
        app.stage.addChild(pathLayer);
        app.stage.addChild(actorLayer);

        appRef.current = app;
        mapLayerRef.current = mapLayer;
        pathLayerRef.current = pathLayer;
        actorLayerRef.current = actorLayer;

        app.ticker.add(() => {
          const now = performance.now();
          for (const [id, gfx] of actorGraphicsRef.current.entries()) {
            const tween = actorTweensRef.current.get(id);
            if (!tween) continue;
            if (tween.durationMs <= 0) {
              gfx.x = tween.targetX;
              gfx.y = tween.targetY;
              actorTweensRef.current.delete(id);
              continue;
            }
            const progress = Math.min(1, (now - tween.startTime) / tween.durationMs);
            const eased = 1 - Math.pow(1 - progress, 2);
            gfx.x = tween.startX + (tween.targetX - tween.startX) * eased;
            gfx.y = tween.startY + (tween.targetY - tween.startY) * eased;
            if (progress >= 1) {
              actorTweensRef.current.delete(id);
            }
          }
        });
      });

    return () => {
      destroyed = true;
      actorGraphicsRef.current.clear();
      actorTweensRef.current.clear();
      if (appRef.current) {
        appRef.current.destroy(true);
        appRef.current = null;
      }
    };
  }, [widthPx, heightPx]);

  // 맵 & 시야 렌더링
  useEffect(() => {
    const mapLayer = mapLayerRef.current;
    if (!mapLayer) return;

    mapLayer.clear();
    for (let y = 0; y < observation.mapHeight; y += 1) {
      for (let x = 0; x < observation.mapWidth; x += 1) {
        const tile = observation.tiles[y]?.[x] ?? 'unknown';
        const isVisible = Boolean(observation.visible[y]?.[x]);
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE;

        if (tile === 'unknown') {
          mapLayer.rect(px, py, TILE_SIZE, TILE_SIZE).fill(0x07090d);
          continue;
        }

        if (tile === 'wall') {
          mapLayer
            .rect(px, py, TILE_SIZE, TILE_SIZE)
            .fill(isVisible ? 0x3b4252 : 0x1e222a);
          mapLayer
            .rect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 8)
            .fill(isVisible ? 0x4c566a : 0x262b35);
        } else if (tile === 'stairs_exit') {
          mapLayer
            .rect(px, py, TILE_SIZE, TILE_SIZE)
            .fill(isVisible ? 0x243447 : 0x151c26);
          // 계단 단차 표현
          for (let step = 0; step < 4; step += 1) {
            mapLayer
              .rect(
                px + 4 + step * 3,
                py + 5 + step * 4,
                TILE_SIZE - 8 - step * 3,
                3,
              )
              .fill(isVisible ? 0xeacb6b : 0x8b7738);
          }
        } else {
          mapLayer
            .rect(px, py, TILE_SIZE, TILE_SIZE)
            .fill(isVisible ? 0x1f2530 : 0x12151c);
          mapLayer
            .rect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2)
            .stroke({ width: 1, color: isVisible ? 0x2b3240 : 0x181c24 });
        }
      }
    }
  }, [observation]);

  // 경로 미리보기 & 호버 하이라이트 렌더링
  useEffect(() => {
    const pathLayer = pathLayerRef.current;
    if (!pathLayer) return;

    pathLayer.clear();
    for (const c of previewPath) {
      const px = c.x * TILE_SIZE + TILE_SIZE / 2;
      const py = c.y * TILE_SIZE + TILE_SIZE / 2;
      pathLayer.circle(px, py, 4).fill({ color: 0x88c0d0, alpha: 0.75 });
    }

    if (hoverTile) {
      const px = hoverTile.x * TILE_SIZE;
      const py = hoverTile.y * TILE_SIZE;
      pathLayer
        .rect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2)
        .stroke({ width: 2, color: 0xebcb8b, alpha: 0.85 });
    }
  }, [previewPath, hoverTile]);

  // 액터(플레이어 & 시야 내 적) 렌더링 및 보간
  useEffect(() => {
    const actorLayer = actorLayerRef.current;
    if (!actorLayer) return;

    const activeIds = new Set<string>();
    const actors = [observation.player, ...observation.visibleEnemies];
    const durationMs = ANIMATION_DURATION_MS[animSpeedRef.current];
    const now = performance.now();

    for (const actor of actors) {
      activeIds.add(actor.id);
      let gfx = actorGraphicsRef.current.get(actor.id);
      const targetX = actor.pos.x * TILE_SIZE;
      const targetY = actor.pos.y * TILE_SIZE;

      if (!gfx) {
        gfx = new Graphics();
        if (actor.kind === 'player') {
          gfx.circle(TILE_SIZE / 2, TILE_SIZE / 2, 10).fill(0x88c0d0);
          gfx.circle(TILE_SIZE / 2, TILE_SIZE / 2, 10).stroke({
            width: 2,
            color: 0xeceff4,
          });
          gfx.circle(TILE_SIZE / 2 + 3, TILE_SIZE / 2 - 2, 2).fill(0x1f2530);
        } else {
          // 고블린 픽셀 실루엣
          gfx.roundRect(5, 6, TILE_SIZE - 10, TILE_SIZE - 10, 5).fill(0xbf616a);
          gfx.roundRect(5, 6, TILE_SIZE - 10, TILE_SIZE - 10, 5).stroke({
            width: 1.5,
            color: 0xebcb8b,
          });
          gfx.circle(10, 12, 2).fill(0xebcb8b);
          gfx.circle(18, 12, 2).fill(0xebcb8b);
        }
        gfx.x = targetX;
        gfx.y = targetY;
        actorLayer.addChild(gfx);
        actorGraphicsRef.current.set(actor.id, gfx);
      } else if (gfx.x !== targetX || gfx.y !== targetY) {
        if (durationMs <= 0) {
          gfx.x = targetX;
          gfx.y = targetY;
          actorTweensRef.current.delete(actor.id);
        } else {
          actorTweensRef.current.set(actor.id, {
            startX: gfx.x,
            startY: gfx.y,
            targetX,
            targetY,
            startTime: now,
            durationMs,
          });
        }
      }
    }

    for (const [id, gfx] of actorGraphicsRef.current.entries()) {
      if (!activeIds.has(id)) {
        actorLayer.removeChild(gfx);
        gfx.destroy();
        actorGraphicsRef.current.delete(id);
        actorTweensRef.current.delete(id);
      }
    }
  }, [observation]);

  function coordFromPointerEvent(
    e: React.MouseEvent<HTMLDivElement>,
  ): Coord | null {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.floor((e.clientX - rect.left) / TILE_SIZE);
    const y = Math.floor((e.clientY - rect.top) / TILE_SIZE);
    if (
      x < 0 ||
      x >= observation.mapWidth ||
      y < 0 ||
      y >= observation.mapHeight
    ) {
      return null;
    }
    return { x, y };
  }

  return (
    <div
      ref={containerRef}
      className="dungeon-canvas-host"
      style={{ width: widthPx, height: heightPx }}
      aria-label="던전 맵 뷰포트"
      onClick={(e) => {
        const coord = coordFromPointerEvent(e);
        if (coord) onTileClick(coord);
      }}
      onMouseMove={(e) => {
        onTileHover(coordFromPointerEvent(e));
      }}
      onMouseLeave={() => onTileHover(null)}
    />
  );
}
