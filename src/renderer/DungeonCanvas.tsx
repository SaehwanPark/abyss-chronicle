import {
  Application,
  Assets,
  Container,
  Graphics,
  Sprite,
  Texture,
} from 'pixi.js';
import { useEffect, useRef, useState } from 'react';
import type { PlayerObservation } from '../application/session.ts';
import type { Coord, GameEvent } from '../engine/index.ts';
import {
  DCSS_TEXTURE_PATHS,
  resolveActorTextureKey,
  resolveFeatureTextureKey,
  resolveFloorTextureKey,
  resolveItemTextureKey,
  resolveWallTextureKey,
  type TextureKey,
} from './visualRegistry.ts';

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

export const TILE_SIZE = 32;

interface SpriteTween {
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  startTime: number;
  durationMs: number;
  linear: boolean;
}

interface PooledTileCell {
  bg: Sprite;
  feature: Sprite;
}

async function preloadDcssTextures(): Promise<Map<TextureKey, Texture>> {
  const entries = Object.entries(DCSS_TEXTURE_PATHS) as [TextureKey, string][];
  const loaded = await Promise.all(
    entries.map(async ([key, path]) => {
      try {
        const tex = await Assets.load<Texture>(path);
        tex.source.scaleMode = 'nearest';
        return [key, tex] as const;
      } catch {
        return [key, Texture.EMPTY] as const;
      }
    }),
  );
  return new Map(loaded);
}

function createActorVisual(
  kind: string,
  classId: string | undefined,
  textures: ReadonlyMap<TextureKey, Texture>,
): Container {
  const container = new Container();

  if (kind === 'player') {
    const ring = new Graphics();
    ring
      .circle(TILE_SIZE / 2, TILE_SIZE / 2, TILE_SIZE / 2 - 2)
      .stroke({ width: 1.5, color: 0x88c0d0, alpha: 0.75 });
    container.addChild(ring);
  } else if (kind === 'abyss_warden') {
    const aura = new Graphics();
    aura
      .circle(TILE_SIZE / 2, TILE_SIZE / 2, TILE_SIZE / 2 - 1)
      .stroke({ width: 2, color: 0xebcb8b, alpha: 0.8 });
    container.addChild(aura);
  }

  const key = resolveActorTextureKey(kind, classId);
  const texture = textures.get(key) ?? Texture.EMPTY;
  if (texture !== Texture.EMPTY) {
    const sprite = new Sprite(texture);
    sprite.width = TILE_SIZE;
    sprite.height = TILE_SIZE;
    container.addChild(sprite);
  } else {
    const fallback = new Graphics();
    fallback
      .circle(TILE_SIZE / 2, TILE_SIZE / 2, 10)
      .fill(kind === 'player' ? 0x88c0d0 : 0xbf616a);
    container.addChild(fallback);
  }

  return container;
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
  const texturesRef = useRef<Map<TextureKey, Texture>>(new Map());
  const mapLayerRef = useRef<Container | null>(null);
  const tilePoolRef = useRef<PooledTileCell[]>([]);
  const poolDimsRef = useRef<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const itemLayerRef = useRef<Container | null>(null);
  const pathLayerRef = useRef<Graphics | null>(null);
  const actorLayerRef = useRef<Container | null>(null);
  const actorContainersRef = useRef<Map<string, Container>>(new Map());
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

  const widthPx = observation.mapWidth * TILE_SIZE;
  const heightPx = observation.mapHeight * TILE_SIZE;
  const sizeRef = useRef({ width: widthPx, height: heightPx });
  sizeRef.current = { width: widthPx, height: heightPx };

  const readyVersion =
    rendererState.status === 'ready' ? rendererState.sceneVersion : 0;

  function flushPresentation(seq: number): void {
    const pending = pendingPresentationRef.current;
    if (!pending || pending.seq !== seq) return;
    if (pending.timerId !== null) {
      window.clearTimeout(pending.timerId);
    }
    pendingPresentationRef.current = null;
    onCompleteRef.current?.(seq);
  }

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
        backgroundColor: 0x07090d,
        antialias: false,
        resolution: window.devicePixelRatio || 1,
        autoDensity: true,
      })
      .then(async () => {
        const textures = await preloadDcssTextures();
        if (destroyed) {
          app.destroy(true, { children: true });
          return;
        }
        texturesRef.current = textures;
        app.renderer.resize(sizeRef.current.width, sizeRef.current.height);
        host.replaceChildren(app.canvas);
        app.canvas.style.display = 'block';
        app.canvas.style.cursor = 'pointer';

        const mapLayer = new Container();
        const itemLayer = new Container();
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
          for (const [id, container] of actorContainersRef.current.entries()) {
            const tween = actorTweensRef.current.get(id);
            if (!tween) continue;
            if (tween.durationMs <= 0) {
              container.x = tween.targetX;
              container.y = tween.targetY;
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
            container.x = tween.startX + (tween.targetX - tween.startX) * eased;
            container.y = tween.startY + (tween.targetY - tween.startY) * eased;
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
      tilePoolRef.current = [];
      poolDimsRef.current = { width: 0, height: 0 };
      mapLayerRef.current = null;
      itemLayerRef.current = null;
      pathLayerRef.current = null;
      actorLayerRef.current = null;
      actorContainersRef.current.clear();
      actorTweensRef.current.clear();
      texturesRef.current.clear();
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

  // 맵 & 바닥 아이템 렌더링 (타일 풀 재사용으로 할당 최소화)
  useEffect(() => {
    const mapLayer = mapLayerRef.current;
    const itemLayer = itemLayerRef.current;
    if (readyVersion === 0 || !mapLayer || !itemLayer) return;

    const textures = texturesRef.current;
    if (
      poolDimsRef.current.width !== observation.mapWidth ||
      poolDimsRef.current.height !== observation.mapHeight
    ) {
      for (const child of mapLayer.removeChildren()) {
        child.destroy({ texture: false, textureSource: false });
      }
      const pool: PooledTileCell[] = [];
      for (let y = 0; y < observation.mapHeight; y += 1) {
        for (let x = 0; x < observation.mapWidth; x += 1) {
          const px = x * TILE_SIZE;
          const py = y * TILE_SIZE;
          const bg = new Sprite(Texture.EMPTY);
          bg.x = px;
          bg.y = py;
          bg.width = TILE_SIZE;
          bg.height = TILE_SIZE;
          bg.visible = false;

          const feature = new Sprite(Texture.EMPTY);
          feature.x = px;
          feature.y = py;
          feature.width = TILE_SIZE;
          feature.height = TILE_SIZE;
          feature.visible = false;

          mapLayer.addChild(bg);
          mapLayer.addChild(feature);
          pool.push({ bg, feature });
        }
      }
      tilePoolRef.current = pool;
      poolDimsRef.current = {
        width: observation.mapWidth,
        height: observation.mapHeight,
      };
    }

    const pool = tilePoolRef.current;
    for (let y = 0; y < observation.mapHeight; y += 1) {
      for (let x = 0; x < observation.mapWidth; x += 1) {
        const cell = pool[y * observation.mapWidth + x];
        if (!cell) continue;
        const tile = observation.tiles[y]?.[x] ?? 'unknown';
        if (tile === 'unknown') {
          cell.bg.visible = false;
          cell.feature.visible = false;
          continue;
        }

        const isVisible = Boolean(observation.visible[y]?.[x]);
        const bgKey =
          tile === 'wall'
            ? resolveWallTextureKey(observation.biome)
            : resolveFloorTextureKey(
                observation.biome,
                observation.seed,
                observation.currentFloor,
                x,
                y,
              );
        cell.bg.texture = textures.get(bgKey) ?? Texture.EMPTY;
        cell.bg.tint = isVisible ? 0xffffff : 0x525d73;
        cell.bg.visible = true;

        const featKey = resolveFeatureTextureKey(tile);
        if (featKey) {
          cell.feature.texture = textures.get(featKey) ?? Texture.EMPTY;
          cell.feature.tint = isVisible ? 0xffffff : 0x6b7488;
          cell.feature.visible = true;
        } else {
          cell.feature.visible = false;
        }
      }
    }

    for (const child of itemLayer.removeChildren()) {
      child.destroy({ texture: false, textureSource: false });
    }

    for (const g of observation.visibleGroundItems) {
      const px = g.pos.x * TILE_SIZE;
      const py = g.pos.y * TILE_SIZE;
      const isVisible = Boolean(observation.visible[g.pos.y]?.[g.pos.x]);
      const itemKey = resolveItemTextureKey(g.item.defId, g.item.kind);
      const sprite = new Sprite(textures.get(itemKey) ?? Texture.EMPTY);
      sprite.x = px;
      sprite.y = py;
      sprite.width = TILE_SIZE;
      sprite.height = TILE_SIZE;
      sprite.alpha = isVisible ? 1 : 0.55;
      itemLayer.addChild(sprite);
    }

    for (const enc of observation.visibleEncounters) {
      const px = enc.pos.x * TILE_SIZE;
      const py = enc.pos.y * TILE_SIZE;
      const isVisible = Boolean(observation.visible[enc.pos.y]?.[enc.pos.x]);
      const sprite = new Sprite(textures.get('encounter') ?? Texture.EMPTY);
      sprite.x = px;
      sprite.y = py;
      sprite.width = TILE_SIZE;
      sprite.height = TILE_SIZE;
      sprite.alpha = isVisible ? 1 : 0.55;
      itemLayer.addChild(sprite);
    }

    if (observation.visibleRelicPos) {
      const rx = observation.visibleRelicPos.x * TILE_SIZE;
      const ry = observation.visibleRelicPos.y * TILE_SIZE;
      const isVisible = Boolean(
        observation.visible[observation.visibleRelicPos.y]?.[
          observation.visibleRelicPos.x
        ],
      );
      const sprite = new Sprite(textures.get('relic') ?? Texture.EMPTY);
      sprite.x = rx;
      sprite.y = ry;
      sprite.width = TILE_SIZE;
      sprite.height = TILE_SIZE;
      sprite.alpha = isVisible ? 1 : 0.65;
      itemLayer.addChild(sprite);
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
      for (const [id, container] of actorContainersRef.current.entries()) {
        actorLayer.removeChild(container);
        container.destroy({
          children: true,
          texture: false,
          textureSource: false,
        });
        actorContainersRef.current.delete(id);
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
    const textures = texturesRef.current;

    for (const actor of actors) {
      activeIds.add(actor.id);
      let container = actorContainersRef.current.get(actor.id);
      const targetX = actor.pos.x * TILE_SIZE;
      const targetY = actor.pos.y * TILE_SIZE;

      if (!container) {
        container = createActorVisual(
          actor.kind,
          actor.kind === 'player' ? observation.classId : undefined,
          textures,
        );
        container.x = targetX;
        container.y = targetY;
        actorLayer.addChild(container);
        actorContainersRef.current.set(actor.id, container);
      } else {
        const existingTween = actorTweensRef.current.get(actor.id);
        const alreadyAtTarget =
          existingTween !== undefined
            ? existingTween.targetX === targetX &&
              existingTween.targetY === targetY
            : container.x === targetX && container.y === targetY;

        if (!alreadyAtTarget) {
          if (durationMs <= 0) {
            container.x = targetX;
            container.y = targetY;
            actorTweensRef.current.delete(actor.id);
          } else {
            actorTweensRef.current.set(actor.id, {
              startX: container.x,
              startY: container.y,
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

    for (const [id, container] of actorContainersRef.current.entries()) {
      if (!activeIds.has(id)) {
        actorLayer.removeChild(container);
        container.destroy({
          children: true,
          texture: false,
          textureSource: false,
        });
        actorContainersRef.current.delete(id);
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
        const cadence = isAutoStepping ? Math.min(35, durationMs) : 0;
        const timerId = window.setTimeout(
          () => flushPresentation(transitionSeq),
          cadence,
        );
        pendingPresentationRef.current = { seq: transitionSeq, timerId };
      } else {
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
