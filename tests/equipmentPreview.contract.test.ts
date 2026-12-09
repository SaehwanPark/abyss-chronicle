import { describe, expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import * as engine from '../src/engine/index.ts';

const content = getNodeContentPack();

describe('L1 장착 결과 프리뷰 계약', () => {
  it('엔진이 실제 장착 규칙과 공유하는 순수 장비 교체 프리뷰를 제공한다', () => {
    const previewEquipmentChange = Reflect.get(
      engine,
      'previewEquipmentChange',
    );

    expect(previewEquipmentChange).toBeTypeOf('function');
  });
});
