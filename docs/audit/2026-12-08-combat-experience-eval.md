# 전투 정체성·광역 전투·몬스터 생태계 개편 평가 보고 (2026-12-08)

- 대상: 총괄 #58 / 슬라이스 A~F (#59~#64)
- 버전: `v1.3.0` (`SAVE_SCHEMA_VERSION = 6`, 랭킹 그룹 `:combat-v2`)
- 기준 설계: [전투 경험 개편 설계](../COMBAT_EXPERIENCE_DESIGN.md)
- 정책: 플레이어 동등 `PlayerObservation`만 사용하는 `tools/playtest.ts` (사격, 광역 다중 적중 우선, 아키타입별 `compareEquipment` 장비 교체, 예고 회피, 상점 구매, 보스 보상 선택)

## 1. 구현된 시스템 요약

1. **능력치·피해 모델·기본 사격 (#59)**: `STR`/`DEX`/`INT`와 직업별 `statGrowth`, `effectiveMeleePower`/`effectiveRangedPower`/`effectiveSpellPower`, `computeDerivedResourceCaps` 순수 계산을 도입하고, `melee`/`ranged`/`spell` 전달과 `physical`/`fire`/`poison` 속성을 분리했다. 활/쇠뇌 0 STA 1턴 기본 사격(`shoot`)을 추가했다.
2. **순수 3직업·혼합 2직업·장비·보상 (#60)**: `warrior`·`ranger`(신규)·`pyromancer`와 `rogue`(중독 대상 추가 피해)·`paladin`을 정립하고, 중갑(`heavy`)의 원거리/주문 위력 `-2` 페널티, `weaponTypes` 접두사 필터링, 전 구역 상점·3보스 고유 보상의 3아키타입 공급을 반영했다. 검증된 DCSS CC0 32×32 타일 52종(`ASSET_PROVENANCE.md`)을 동기화했다.
3. **광역 전투 엔진·조준 UX (#61)**: `around_self`, `cleave`, `line_pierce`, `burst`, `visible_multi` 기하 모델과 `resolveSkillAreaAndTargets`를 엔진·관찰·프리뷰에 공유하고, 빈 바닥 타일 조준·청색 범위 프리뷰·집계 로그를 구현했다.
4. **무리 배치·정예 위계·보스 개편 (#62)**: `deep_campaign` 구역별 적 예산을 `16`/`22`/`28`(무리 2~4/3~6/4~8)로 확장하고 잡졸 XP를 보정했다. `ActorTier`와 보스 연속 기절 방지(`stunCooldown`), 반경 2+ 예고 2턴 대응창, 3보스 Phase 2 고유 기믹을 추가했다.
5. **유한 잡졸 재출현 (#63)**: `deep_campaign` 일반 비보스 층에서 60턴 주기로 FOV 밖 기탐색 안전 방에 2~4마리를 재출현하되, 누적 상한(초기 예산의 60%)과 재출현 적 보상 축소(XP 35%, 골드 0, 처치 회복/드롭 제외)로 파밍 악용을 차단했다.

## 2. 헤드리스 정책 시뮬레이션 결과

### 단기 시나리오 (`crypt_relic`, 개발 시드 15개 & 보류 시드 15개, `maxSteps=300`)

```bash
npm run playtest -- --scenario crypt_relic --seeds 15 --prefix holdout --max-steps 300
```

보류 시드(`holdout-1..15`, `warrior` `defense=3` 보정 후):
- `warrior`: `aggressive` 9/15, `defensive` 9/15, `resource_conserving` 13/15, `exploration_focused` 9/15 (평균 Lv 4.3~4.7, 평균 턴 193~234)
- `ranger`: 4종 정책 모두 **14/15** (제한 1, 평균 Lv 4.8~4.9, 평균 턴 194~214)
- `pyromancer`: `aggressive` 10/15, `defensive` 12/15, `exploration_focused` 10/15 vs `resource_conserving` **0/15** (스킬 미사용 시 마법사 급락 — 주문 의존도 검증)
- `rogue`: `aggressive`/`defensive`/`exploration_focused` 10/15, `resource_conserving` 8/15 (평균 Lv 3.9~4.5)
- `paladin`: 12~13/15 (평균 Lv 4.6~4.9)

### 12층 심층 캠페인 (`deep_campaign`, 시드 10개 `dev-1..10`, `maxSteps=1000`)

```bash
npm run playtest -- --scenario deep_campaign --seeds 10 --prefix dev --max-steps 1000
```

- `ranger`: `aggressive` 1/10(평균 8.1층, Lv 11.7), `defensive` 1/10·제한 4(평균 8.1층, Lv 12.0), `exploration_focused` 1/10·제한 2(평균 8.4층, Lv 12.0)
- `pyromancer`: `defensive` 1/10(평균 4.9층, Lv 7.8), `aggressive` 0/10·제한 2(평균 6.4층, Lv 9.9), `resource_conserving` 0/10(평균 1.1층)
- `paladin`: `aggressive` 0/10·제한 4(평균 5.3층, Lv 8.1), `defensive` 0/10·제한 2(평균 5.4층, Lv 7.9)
- `warrior`: `defensive` 0/10·제한 4(평균 3.9층, Lv 6.4), `aggressive` 0/10·제한 2(평균 2.9층, Lv 4.4)
- `rogue`: `defensive` 0/10·제한 3(평균 3.5층, Lv 5.6), `exploration_focused` 0/10·제한 2(평균 3.2층, Lv 4.7)

## 3. 자동화·브라우저 검증 요약

- `npm run typecheck`: 통과
- `npm test`: 21개 테스트 파일 113개 계약 테스트 통과 (능력치/사격, 5직업/장비/상점/보스 보상, 광역 기하/다중 처치, 100시드 무리/정예/보스 Phase 2, 유한 재출현/오프층 동결/파밍 억제, 저장 v6, 탐험 기록/TOP 10 포함)
- `npm run build`: 정적 번들 빌드 통과
- Playwright E2E (`e2e/smoke.spec.ts`, `e2e/ui-ux-gate.spec.ts` — `vite preview` 기동 상태에서 실행): 12개 통과
- `npm run cli -- --seed abyss-0 --scenario deep_campaign --class ranger --commands "e,e,wait" --json`: 정상 동작 확인

## 4. 알려진 한계 및 후속 과제

- **근접 직업 심층 캠페인 무리 생존율**: 봇 정책은 통로 유인·집단 포위 회피 같은 고수준 위치 선정이 단순해, 1구역 무리(2~4마리)를 정면 돌파하는 `warrior`/`rogue`가 `ranger`보다 일찍 소모되는 경향이 있다.
- **인간 실측 미실시**: 실제 브라우저에서의 45~90분 심층 캠페인 인간 플레이타임·조작감은 본 자동화 평가에서 실측하지 않았으며, 헤드리스 턴 수로 대체 환산하지 않는다.
