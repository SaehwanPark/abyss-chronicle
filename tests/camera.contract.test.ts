import { describe, expect, it } from 'vitest';
import {
  computeCameraOffset,
  getCameraTileBounds,
  screenToTile,
} from '../src/renderer/camera.ts';

describe('카메라 및 좌표 변환 계약 (#24)', () => {
  it('맵이 뷰포트보다 작으면 양 축 모두 중앙에 배치한다', () => {
    const offset = computeCameraOffset({
      focusTile: { x: 2, y: 2 },
      mapWidth: 10,
      mapHeight: 8,
      viewportWidth: 640,
      viewportHeight: 480,
      tileSize: 32,
    });
    expect(offset).toEqual({
      x: (640 - 320) / 2,
      y: (480 - 256) / 2,
    });
  });

  it('맵이 뷰포트보다 크면 경계 클램프를 적용하고 screenToTile 역변환이 일치한다', () => {
    const offset = computeCameraOffset({
      focusTile: { x: 0, y: 0 },
      mapWidth: 60,
      mapHeight: 40,
      viewportWidth: 640,
      viewportHeight: 480,
      tileSize: 32,
    });
    expect(offset).toEqual({ x: 0, y: 0 });

    const farOffset = computeCameraOffset({
      focusTile: { x: 59, y: 39 },
      mapWidth: 60,
      mapHeight: 40,
      viewportWidth: 640,
      viewportHeight: 480,
      tileSize: 32,
    });
    expect(farOffset).toEqual({
      x: 640 - 60 * 32,
      y: 480 - 40 * 32,
    });

    const picked = screenToTile(16, 16, farOffset, 1, 32, 60, 40);
    expect(picked).toEqual({
      x: Math.floor((16 - farOffset.x) / 32),
      y: Math.floor((16 - farOffset.y) / 32),
    });

    const bounds = getCameraTileBounds(farOffset, 640, 480, 1, 32, 60, 40);
    expect(bounds.maxX).toBe(59);
    expect(bounds.maxY).toBe(39);
  });

  it('데드존 내 이동에서는 카메라 오프셋이 흔들리지 않는다', () => {
    const initial = computeCameraOffset({
      focusTile: { x: 30, y: 20 },
      mapWidth: 60,
      mapHeight: 40,
      viewportWidth: 640,
      viewportHeight: 480,
      tileSize: 32,
    });
    const nudged = computeCameraOffset({
      focusTile: { x: 31, y: 20 },
      mapWidth: 60,
      mapHeight: 40,
      viewportWidth: 640,
      viewportHeight: 480,
      tileSize: 32,
      currentOffset: initial,
      deadzoneTiles: 1.5,
    });
    expect(nudged).toEqual(initial);
  });
});
