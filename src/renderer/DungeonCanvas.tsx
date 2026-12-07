import { Application, Container, Graphics } from 'pixi.js';
import { useEffect, useRef, useState } from 'react';
import type { PlayerObservation } from '../application/session.ts';
import type { Coord } from '../engine/index.ts';

import type { GameEvent } from '../engine/index.ts';

export type AnimationSpeed = 'normal' | 'fast' | 'instant';

export const ANIMATION_DURATION_MS: Record<AnimationSpeed, number> = {
  normal: 85,
  fast: 35,
  instant: 0,
};

export const AUTO_STEP_DURATION_MS: Record<AnimationSpeed, number> = {
  normal: 60,
  fast: 24,
  instant: 0,
};

export interface TurnTransition {
  readonly seq: number;
  readonly sceneKey: string;
  readonly before: PlayerObservation;
  readonly events: readonly GameEvent[];
  readonly after: PlayerObservation;
}

export type RendererStatus =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly sceneVersion: number }
  | { readonly status: 'error'; readonly message: string };

interface DungeonCanvasProps {
  readonly observation: PlayerObservation;
  readonly sceneKey?: string;
  readonly transitionSeq?: number;
  readonly isAutoStepping?: boolean;
  readonly reducedMotion?: boolean;
  readonly previewPath: readonly Coord[];
  readonly hoverTile: Coord | null;
  readonly animationSpeed: AnimationSpeed;
  readonly onTileClick: (coord: Coord) => void;
  readonly onTileHover: (coord: Coord | null) => void;
  readonly onPresentationComplete?: (seq: number) => void;
}

const TILE_SIZE = 28;

interface SpriteTween {
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  startTime: number;
  durationMs: number;
  linear: boolean;
}

export function DungeonCanvas({
  observation,
  sceneKey = 'default',
  transitionSeq = 0,
  isAutoStepping = false,
  reducedMotion = false,
  previewPath,
  hoverTile,
  animationSpeed,
  onTileClick,
  onTileHover,
  onPresentationComplete,
}: DungeonCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const appRef = useRef<Application | null>(null);
  const mapLayerRef = useRef<Graphics | null>(null);
  const itemLayerRef = useRef<Graphics | null>(null);
  const pathLayerRef = useRef<Graphics | null>(null);
  const actorLayerRef = useRef<Container | null>(null);
  const actorGraphicsRef = useRef<Map<string, Graphics>>(new Map());
  const actorTweensRef = useRef<Map<string, SpriteTween>>(new Map());
  const lastSceneKeyRef = useRef<string>(sceneKey);
  const animSpeedRef = useRef<AnimationSpeed>(animationSpeed);
  const reducedMotionRef = useRef<boolean>(reducedMotion);
  const pendingPresentationRef = useRef<{
    seq: number;
    timerId: number | null;
  } | null>(null);
  const onCompleteRef = useRef(onPresentationComplete);

  const [rendererState, setRendererState] = useState<RendererStatus>({
    status: 'loading',
  });

  animSpeedRef.current = animationSpeed;
  reducedMotionRef.current = reducedMotion;
  onCompleteRef.current = onPresentationComplete;

  function flushPresentation(seq: number): void {
    const pending = pendingPresentationRef.current;
    if (!pending || pending.seq !== seq) return;
    if (pending.timerId !== null) {
      window.clearTimeout(pending.timerId);
    }
    pendingPresentationRef.current = null;
    onCompleteRef.current?.(seq);
  }

  const widthPx = observation.mapWidth * TILE_SIZE;
  const heightPx = observation.mapHeight * TILE_SIZE;
  const sizeRef = useRef({ width: widthPx, height: heightPx });
  sizeRef.current = { width: widthPx, height: heightPx };

  const readyVersion =
    rendererState.status === 'ready' ? rendererState.sceneVersion : 0;

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;

    let destroyed = false;
    const app = new Application();
    setRendererState({ status: 'loading' });

    void app
      .init({
        width: sizeRef.current.width,
        height: sizeRef.current.height,
        backgroundColor: 0x0b0e14,
        antialias: false,
        resolution: window.devicePixelRatio || 1,
        autoDensity: true,
      })
      .then(() => {
        if (destroyed) {
          app.destroy(true, { children: true });
          return;
        }
        app.renderer.resize(sizeRef.current.width, sizeRef.current.height);
        host.replaceChildren(app.canvas);
        app.canvas.style.display = 'block';
        app.canvas.style.cursor = 'pointer';

        const mapLayer = new Graphics();
        const itemLayer = new Graphics();
        const pathLayer = new Graphics();
        const actorLayer = new Container();

        app.stage.addChild(mapLayer);
        app.stage.addChild(itemLayer);
        app.stage.addChild(pathLayer);
        app.stage.addChild(actorLayer);

        appRef.current = app;
        mapLayerRef.current = mapLayer;
        itemLayerRef.current = itemLayer;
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
            const progress = Math.min(
              1,
              (now - tween.startTime) / tween.durationMs,
            );
            const eased = tween.linear
              ? progress
              : 1 - Math.pow(1 - progress, 2);
            gfx.x = tween.startX + (tween.targetX - tween.startX) * eased;
            gfx.y = tween.startY + (tween.targetY - tween.startY) * eased;
            if (progress >= 1) {
              actorTweensRef.current.delete(id);
            }
          }
          if (
            actorTweensRef.current.size === 0 &&
            pendingPresentationRef.current !== null
          ) {
            flushPresentation(pendingPresentationRef.current.seq);
          }
        });

        setRendererState((prev) => ({
          status: 'ready',
          sceneVersion: prev.status === 'ready' ? prev.sceneVersion + 1 : 1,
        }));
      })
      .catch((error: unknown) => {
        if (destroyed) return;
        const message =
          error instanceof Error ? error.message : '알 수 없는 렌더러 오류';
        setRendererState({ status: 'error', message });
      });

    return () => {
      destroyed = true;
      if (pendingPresentationRef.current?.timerId != null) {
        window.clearTimeout(pendingPresentationRef.current.timerId);
      }
      pendingPresentationRef.current = null;
      mapLayerRef.current = null;
      itemLayerRef.current = null;
      pathLayerRef.current = null;
      actorLayerRef.current = null;
      actorGraphicsRef.current.clear();
      actorTweensRef.current.clear();
      if (appRef.current) {
        appRef.current.destroy(true, { children: true });
        appRef.current = null;
      }
      host.replaceChildren();
    };
  }, []);

  useEffect(() => {
    const app = appRef.current;
    if (!app || readyVersion === 0) return;
    app.renderer.resize(widthPx, heightPx);
  }, [widthPx, heightPx, readyVersion]);

  // 맵 & 바닥 아이템 렌더링
  useEffect(() => {
    const mapLayer = mapLayerRef.current;
    const itemLayer = itemLayerRef.current;
    if (readyVersion === 0 || !mapLayer || !itemLayer) return;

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

        const biomePalette =
          observation.biome === 'fungal_cavern'
            ? { wall: 0x2d4039, wallVis: 0x3b574c, floor: 0x16201c, floorVis: 0x202e28 }
            : observation.biome === 'obsidian_sanctum'
              ? { wall: 0x2c243b, wallVis: 0x43355c, floor: 0x15111c, floorVis: 0x211b2e }
              : { wall: 0x1e222a, wallVis: 0x3b4252, floor: 0x12151c, floorVis: 0x1f2530 };

        if (tile === 'wall') {
          mapLayer
            .rect(px, py, TILE_SIZE, TILE_SIZE)
            .fill(isVisible ? biomePalette.wallVis : biomePalette.wall);
          mapLayer
            .rect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 8)
            .fill(isVisible ? 0x4c566a : 0x262b35);
        } else if (tile === 'stairs_exit') {
          mapLayer
            .rect(px, py, TILE_SIZE, TILE_SIZE)
            .fill(isVisible ? 0x243447 : 0x151c26);
          for (let step = 0; step < 4; step += 1) {
            mapLayer
              .rect(
                px + 4 + step * 3,
                py + 5 + step * 4,
                TILE_SIZE - 8 - step * 3,
                3,
              )
              .fill(isVisible ? 0xebcb8b : 0x8b7738);
          }
        } else if (tile === 'stairs_down') {
          mapLayer
            .rect(px, py, TILE_SIZE, TILE_SIZE)
            .fill(isVisible ? 0x1e2736 : 0x121620);
          for (let step = 0; step < 3; step += 1) {
            mapLayer
              .rect(px + 5 + step * 3, py + 6 + step * 5, TILE_SIZE - 10 - step * 3, 3)
              .fill(isVisible ? 0x81a1c1 : 0x4c5d70);
          }
        } else if (tile === 'stairs_up') {
          mapLayer
            .rect(px, py, TILE_SIZE, TILE_SIZE)
            .fill(isVisible ? 0x252d24 : 0x151914);
          for (let step = 0; step < 3; step += 1) {
            mapLayer
              .rect(px + 5, py + 6 + step * 5, 8 + step * 4, 3)
              .fill(isVisible ? 0xa3be8c : 0x5c6e4e);
          }
        } else if (tile === 'fire_trap') {
          mapLayer
            .rect(px, py, TILE_SIZE, TILE_SIZE)
            .fill(isVisible ? 0x3b1f1c : 0x211210);
          mapLayer
            .circle(px + TILE_SIZE / 2, py + TILE_SIZE / 2, 7)
            .fill(isVisible ? 0xd08770 : 0x73493c);
        } else if (tile === 'poison_cloud') {
          mapLayer
            .rect(px, py, TILE_SIZE, TILE_SIZE)
            .fill(isVisible ? 0x1d2e22 : 0x111a14);
          mapLayer
            .circle(px + TILE_SIZE / 2 - 3, py + TILE_SIZE / 2, 6)
            .fill({ color: 0xa3be8c, alpha: isVisible ? 0.65 : 0.35 });
          mapLayer
            .circle(px + TILE_SIZE / 2 + 4, py + TILE_SIZE / 2 + 2, 5)
            .fill({ color: 0x8fbcbb, alpha: isVisible ? 0.55 : 0.3 });
        } else if (tile === 'spike_trap') {
          mapLayer
            .rect(px, py, TILE_SIZE, TILE_SIZE)
            .fill(isVisible ? 0x2a242c : 0x181519);
          mapLayer
            .rect(px + 7, py + 7, 4, 4)
            .fill(isVisible ? 0xd8dee9 : 0x6b707a);
          mapLayer
            .rect(px + 17, py + 7, 4, 4)
            .fill(isVisible ? 0xd8dee9 : 0x6b707a);
          mapLayer
            .rect(px + 12, py + 16, 4, 4)
            .fill(isVisible ? 0xd8dee9 : 0x6b707a);
        } else {
          mapLayer
            .rect(px, py, TILE_SIZE, TILE_SIZE)
            .fill(isVisible ? biomePalette.floorVis : biomePalette.floor);
          mapLayer
            .rect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2)
            .stroke({ width: 1, color: isVisible ? 0x2b3240 : 0x181c24 });
        }
      }
    }

    itemLayer.clear();
    for (const g of observation.visibleGroundItems) {
      const px = g.pos.x * TILE_SIZE;
      const py = g.pos.y * TILE_SIZE;
      const isVisible = Boolean(observation.visible[g.pos.y]?.[g.pos.x]);
      const alpha = isVisible ? 1 : 0.55;
      if (g.item.kind === 'consumable') {
        itemLayer
          .circle(px + TILE_SIZE / 2, py + TILE_SIZE / 2 + 2, 5)
          .fill({ color: 0xd08770, alpha });
        itemLayer
          .rect(px + TILE_SIZE / 2 - 2, py + 6, 4, 4)
          .fill({ color: 0xeceff4, alpha });
      } else if (g.item.kind === 'weapon') {
        itemLayer
          .rect(px + TILE_SIZE / 2 - 2, py + 6, 4, 14)
          .fill({ color: 0x88c0d0, alpha });
        itemLayer
          .rect(px + 8, py + 16, 12, 3)
          .fill({ color: 0xebcb8b, alpha });
      } else {
        itemLayer
          .roundRect(px + 7, py + 7, 14, 14, 3)
          .fill({ color: 0xb48ead, alpha });
      }
    }

    // 선택적 조우 마커 (청록색 사각형 테두리)
    for (const enc of observation.visibleEncounters) {
      const px = enc.pos.x * TILE_SIZE;
      const py = enc.pos.y * TILE_SIZE;
      const isVisible = Boolean(observation.visible[enc.pos.y]?.[enc.pos.x]);
      itemLayer
        .roundRect(px + 5, py + 5, TILE_SIZE - 10, TILE_SIZE - 10, 4)
        .stroke({ width: 2, color: 0x8fbcbb, alpha: isVisible ? 1 : 0.5 });
      itemLayer
        .circle(px + TILE_SIZE / 2, py + TILE_SIZE / 2, 4)
        .fill({ color: 0x8fbcbb, alpha: isVisible ? 1 : 0.5 });
    }

    // 시나리오 유물 마커 (황금빛 다이아몬드)
    if (observation.visibleRelicPos) {
      const rx = observation.visibleRelicPos.x * TILE_SIZE + TILE_SIZE / 2;
      const ry = observation.visibleRelicPos.y * TILE_SIZE + TILE_SIZE / 2;
      const isVisible = Boolean(
        observation.visible[observation.visibleRelicPos.y]?.[
          observation.visibleRelicPos.x
        ],
      );
      itemLayer
        .poly([rx, ry - 8, rx + 8, ry, rx, ry + 8, rx - 8, ry])
        .fill({ color: 0xebcb8b, alpha: isVisible ? 1 : 0.6 });
    }
  }, [observation, readyVersion]);

  // 경로 미리보기 & 호버 하이라이트
  useEffect(() => {
    const pathLayer = pathLayerRef.current;
    if (readyVersion === 0 || !pathLayer) return;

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
  }, [previewPath, hoverTile, readyVersion]);

  // 액터 렌더링 및 보간
  useEffect(() => {
    const actorLayer = actorLayerRef.current;
    if (readyVersion === 0 || !actorLayer) return;

    const sceneChanged = lastSceneKeyRef.current !== sceneKey;
    if (sceneChanged) {
      lastSceneKeyRef.current = sceneKey;
      actorTweensRef.current.clear();
      for (const [id, gfx] of actorGraphicsRef.current.entries()) {
        actorLayer.removeChild(gfx);
        gfx.destroy();
        actorGraphicsRef.current.delete(id);
      }
      if (pendingPresentationRef.current?.timerId != null) {
        window.clearTimeout(pendingPresentationRef.current.timerId);
      }
      pendingPresentationRef.current = null;
    }

    const activeIds = new Set<string>();
    const actors = [observation.player, ...observation.visibleEnemies];
    const baseDuration = isAutoStepping
      ? AUTO_STEP_DURATION_MS[animSpeedRef.current]
      : ANIMATION_DURATION_MS[animSpeedRef.current];
    const durationMs =
      reducedMotionRef.current || sceneChanged ? 0 : baseDuration;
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
        } else if (actor.kind === 'orc') {
          gfx.roundRect(4, 4, TILE_SIZE - 8, TILE_SIZE - 8, 4).fill(0xa3be8c);
          gfx.roundRect(4, 4, TILE_SIZE - 8, TILE_SIZE - 8, 4).stroke({
            width: 2,
            color: 0xbf616a,
          });
          gfx.circle(10, 11, 2).fill(0xbf616a);
          gfx.circle(18, 11, 2).fill(0xbf616a);
        } else if (actor.kind === 'skeleton' || actor.kind === 'skeleton_mage') {
          gfx.circle(TILE_SIZE / 2, TILE_SIZE / 2, 9).fill(0xd8dee9);
          gfx.circle(TILE_SIZE / 2, TILE_SIZE / 2, 9).stroke({
            width: 1.5,
            color: actor.kind === 'skeleton_mage' ? 0xb48ead : 0x4c566a,
          });
          gfx.circle(11, 12, 2).fill(
            actor.kind === 'skeleton_mage' ? 0xd08770 : 0x0b0e14,
          );
          gfx.circle(17, 12, 2).fill(
            actor.kind === 'skeleton_mage' ? 0xd08770 : 0x0b0e14,
          );
        } else if (actor.kind === 'abyss_warden') {
          gfx.roundRect(3, 3, TILE_SIZE - 6, TILE_SIZE - 6, 4).fill(0x5e35b1);
          gfx.roundRect(3, 3, TILE_SIZE - 6, TILE_SIZE - 6, 4).stroke({
            width: 2.5,
            color: 0xebcb8b,
          });
          gfx.circle(10, 11, 2.5).fill(0xebcb8b);
          gfx.circle(18, 11, 2.5).fill(0xebcb8b);
        } else if (actor.kind === 'goblin_archer') {
          gfx.roundRect(5, 6, TILE_SIZE - 10, TILE_SIZE - 10, 5).fill(0xd08770);
          gfx.roundRect(5, 6, TILE_SIZE - 10, TILE_SIZE - 10, 5).stroke({
            width: 1.5,
            color: 0xa3be8c,
          });
          gfx.circle(10, 12, 2).fill(0xeceff4);
          gfx.circle(18, 12, 2).fill(0xeceff4);
        } else {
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
      } else {
        const existingTween = actorTweensRef.current.get(actor.id);
        const alreadyAtTarget =
          existingTween !== undefined
            ? existingTween.targetX === targetX &&
              existingTween.targetY === targetY
            : gfx.x === targetX && gfx.y === targetY;

        if (!alreadyAtTarget) {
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
              linear: isAutoStepping,
            });
          }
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

    if (transitionSeq > 0 && onCompleteRef.current) {
      if (pendingPresentationRef.current?.timerId != null) {
        window.clearTimeout(pendingPresentationRef.current.timerId);
      }
      if (durationMs <= 0) {
        pendingPresentationRef.current = { seq: transitionSeq, timerId: null };
        queueMicrotask(() => flushPresentation(transitionSeq));
      } else if (actorTweensRef.current.size === 0) {
        // 이동 없는 턴(휴식/대기 등)도 자동 진행 시 짧은 케이던스 후 완료, 단 deadlock 방지
        const cadence = isAutoStepping ? Math.min(35, durationMs) : 0;
        const timerId = window.setTimeout(
          () => flushPresentation(transitionSeq),
          cadence,
        );
        pendingPresentationRef.current = { seq: transitionSeq, timerId };
      } else {
        // 백그라운드 탭 등에서 rAF가 멈춰도 교착되지 않도록 안전 타이머 병행
        const timerId = window.setTimeout(
          () => flushPresentation(transitionSeq),
          durationMs + 45,
        );
        pendingPresentationRef.current = { seq: transitionSeq, timerId };
      }
    }
  }, [observation, sceneKey, transitionSeq, isAutoStepping, readyVersion]);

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
      className="dungeon-viewport-frame"
      style={{ width: widthPx, height: heightPx }}
      data-renderer-status={rendererState.status}
      data-rendered-turn={
        rendererState.status === 'ready' ? observation.turn : undefined
      }
      data-actor-count={
        rendererState.status === 'ready'
          ? 1 + observation.visibleEnemies.length
          : undefined
      }
    >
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
      {rendererState.status === 'loading' ? (
        <div className="dungeon-canvas-overlay" role="status">
          던전 화면을 초기화하는 중...
        </div>
      ) : null}
      {rendererState.status === 'error' ? (
        <div className="dungeon-canvas-overlay error" role="alert">
          렌더러 초기화 실패: {rendererState.message}
        </div>
      ) : null}
    </div>
  );
}
