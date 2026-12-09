# B0 황금의 심연 대표 4층 구역(황금 광산) 검증 기록 (#78)

- 대상: `tests/fixtures/goldenAbyssB0.ts` (`golden_abyss_b0`, 4층 대표 구역 fixture)
- 계약 테스트: `tests/goldenAbyssB0.contract.test.ts` (3개 테스트 통과)
- 정책: 현재 코어만으로 구성(C1~C3 미사용), 기존 CC0 타일/스프라이트(`crypt` 바이옴, `goblin`, `goblin_archer`, `skeleton`, `shield_bearer`, `crypt_guardian`) 및 기존 조우/상점/보스 관문 재사용.

## 1. 헤드리스 시뮬레이션 결과 (`b0-1..5`, `maxSteps=600`)

`tools/playtest.ts`의 `simulateRun`에 선택적 `contentPack` 인자를 추가해 5직업 × 4정책 × 5시드(총 100런)를 실행했다.

| 직업 | `aggressive` | `defensive` | `exploration_focused` | `resource_conserving` |
| --- | --- | --- | --- | --- |
| `warrior` | 4승 0패 1제한 (515턴, Lv 5.6) | 4승 0패 1제한 (557턴, Lv 5.6) | 4승 0패 1제한 (515턴, Lv 5.6) | 3승 1패 1제한 (516턴, Lv 5.4) |
| `ranger` | 4승 0패 1제한 (552턴, Lv 5.8) | 4승 0패 1제한 (573턴, Lv 5.8) | 4승 0패 1제한 (552턴, Lv 5.8) | 4승 0패 1제한 (570턴, Lv 5.8) |
| `pyromancer` | 4승 0패 1제한 (554턴, Lv 5.8) | 4승 0패 1제한 (575턴, Lv 5.6) | 4승 0패 1제한 (554턴, Lv 5.8) | 0승 5패 (22턴, 스킬 미사용 정책 한계) |
| `rogue` | 4승 0패 1제한 (561턴, Lv 5.8) | 4승 0패 1제한 (575턴, Lv 5.8) | 4승 0패 1제한 (561턴, Lv 5.8) | 1승 3패 1제한 (460턴, Lv 4.6) |
| `paladin` | 4승 0패 1제한 (509턴, Lv 5.6) | 4승 0패 1제한 (534턴, Lv 5.6) | 4승 0패 1제한 (509턴, Lv 5.6) | 3승 1패 1제한 (514턴, Lv 5.4) |

- **초기 재미와 성장 체감**: 1층 `b0_lucky_vault`(무상 보상) → 2층 상점 및 약한 군집 전투 → 3층 `b0_greed_cache`(선택 위험) → 4층 보스(`crypt_guardian`) 구도가 현재 코어만으로도 정상 작동하며, `resource_conserving` 외 모든 정책에서 5직업 모두 0패(4승 1제한)로 완주 가능함을 확인했다.
- **고위험 스킵 가능성**: `b0_greed_cache`에서 `ignore` 선택 시 비용/상태 이상 없이 4층 보스 및 탈출까지 진행 가능함을 계약 테스트로 검증했다.
- **GUI/애셋**: B0는 기존 `crypt` 바이옴·캐릭터·아이템·상점·보스 HUD 애셋을 재사용하며, 기존 E2E 브라우저 게이트(`12 passed`)에서 렌더링·조작 정합성이 검증되었다.

## 2. C1·C2·C3로 환류할 최소 코어 요구사항

1. **C1 (#75) — 조우 배치 안전성 및 변주**:
   - 현재 `mapgen.ts`는 조우를 고정 좌표 `(room.x + 2, room.y + 1)`에 배치하고 `startPos`/`targetPos`/`relicPos`와 겹치면 조용히 누락한다. 빈 타일 탐색·공간 예약 및 `floorRange`/가중치/최대 횟수/도전 제단 적 출현 지원이 필요하다.
2. **C2 (#76) — 직업 적합 주요 보상 선택 및 고유 효과**:
   - 현재 1층 `b0_lucky_vault`는 `iron_sword`만 고정 지급해 `ranger`/`pyromancer`에게 즉시 체감이 약하다. 주요 보상의 2~3후보 선택(직업 적합/범용 포함)과 `extraMeleeHit`/`pierceCount`/`aoeRadiusBonus` 같은 한 문장 고유 효과가 B1 완결에 필요하다.
3. **C3 (#77) — 비선형 공간 연결**:
   - 황금의 심연(B1)은 선형 하강을 그대로 재사용할 수 있으며, C3의 선형 어댑터로 기존 호환을 유지한다.
