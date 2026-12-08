# 심층 캠페인 밸런스 및 UX 평가 보고 (2026-12-08)

- 대상: 총괄 #38 / 평가 이슈 #47
- 기준 커밋: `deep_campaign` 통합 (#46) 이후 밸런스 보정 포함
- 정책: 플레이어 동등 `PlayerObservation`만 사용 (`tools/playtest.ts` — 예고 회피, `compareEquipment` 기반 장비 교체, 상점 물약 구매, 보스 관문/보상·스킬 학습 지원)

## 1. 발견된 핵심 밸런스 문제 및 수정

1. **누적 XP 대비 선형 `nextLevelXp` 폭주 수정 (`src/engine/step.ts`)**
   - 증상: `deep_campaign` 초기 시뮬레이션에서 `updated.xp`는 누적값인 반면 `nextLevelXp: newLevel * 30`이 선형 증가해 3구역에서 1킬당 다중 레벨업이 발생, 평균 레벨이 `Lv 87~104`까지 폭주함.
   - 조치: `nextLevelXp: updated.nextLevelXp + newLevel * 30` (누적 이차 곡선: 30, 90, 180, ..., Lv 15 = 3,600)으로 수정하여 `deep_campaign` 도달 레벨을 설계 목표(`Lv 10~15`) 범위로 안정화함.
2. **독살자(`rogue`) 초반 생존력 보정 (`content/base/classes.yaml`)**
   - 증상: `deep_campaign`에서 `rogue`만 평균 2.6층(`Lv 3.8`)에서 전멸.
   - 조치: `maxHp: 25 -> 28`, `defense: 1 -> 2`로 소폭 상향해 2~3구역 진입 및 완주 가능성을 확보함.

## 2. 헤드리스 정책 시뮬레이션 결과

### 단기 기준선 (`crypt_relic`, 보류 시드 30개 `holdout-1..30`, `maxSteps=350`)

```bash
npm run playtest -- --scenario crypt_relic --seeds 30 --prefix holdout --max-steps 350
```

- `warrior`: `aggressive` 19/30(패 9, 제한 2), `defensive` 20/30(패 7, 제한 3), `resource_conserving` 20/30(패 9, 제한 1), `exploration_focused` 19/30(패 9, 제한 2), 평균 Lv 4.4~4.6, 평균 턴 188~236
- `pyromancer`: `defensive` 14/30(패 16), `exploration_focused` 11/30(패 19), `aggressive` 10/30(패 20), `resource_conserving` 1/30(패 29) — 마법사 정책 간 뚜렷한 전술 격차 확인
- `rogue`: `resource_conserving` 16/30(패 13, 제한 1), `defensive` 9/30(패 21), `aggressive` 8/30(패 22)
- `paladin`: 22~25/30 승, 평균 Lv 4.5~4.7

### 12층 심층 캠페인 (`deep_campaign`, 시드 8개 `camp-1..8`, `maxSteps=800`)

```bash
npm run playtest -- --scenario deep_campaign --seeds 8 --prefix camp --max-steps 800
```

- `warrior`: `defensive` 1/8(평균 7.8층, Lv 10.4), `resource_conserving` 1/8(평균 9.9층, Lv 13.5), `exploration_focused` 1/8(평균 6.9층, Lv 9.4)
- `pyromancer`: `aggressive` 1/8(평균 6.4층, Lv 8.5), `defensive` 0/8·제한 6(평균 10.1층, Lv 13.4), `exploration_focused` 1/8(평균 6.8층, Lv 9.1)
- `rogue`: `defensive` 1/8(평균 8.6층, Lv 11.8), `resource_conserving` 1/8(평균 8.8층, Lv 11.9)
- `paladin`: `exploration_focused` 4/8(평균 9.5층, Lv 12.9), `aggressive` 3/8(평균 9.5층, Lv 12.8), `resource_conserving` 3/8(평균 11.1층, Lv 14.9)

## 3. 자동화·브라우저 검증 요약

- `npm run typecheck`: 통과
- `npm test`: 16개 계약 테스트 파일 91개 테스트 통과 (100개 시드 3구역 생성 배치, 보스 관문, 스킬 학습/교체, 장비 옵션/비교, 상점 원자 거래, 탐험 기록/TOP 10 포함)
- `npm run build`: 정적 번들 빌드 통과
- `npm run test:e2e`: 12개 Playwright 브라우저 테스트 통과 (1280×720~4K 가로 스크롤 0, reduced-motion 동등성, `Shift+H` 0턴 탐험 기록 및 독 도트 사망 TOP 10/Morgue, `deep_campaign` 12층 대형 맵 포함)

## 4. 알려진 한계

- `paladin`이 자가 치유 스킬(`holy_smite`, `radiant_strike`) 덕분에 장기 캠페인에서 가장 높은 생존율(3~4/8)을 보이며, 봇 정책의 800스텝 상한에 걸리는 방어적 런(제한 3~6건)은 추가 턴 예산에서 완주 가능함.
- 45~90분 브라우저 실측 플레이 시간은 실제 사람 플레이 기준 목표이며 헤드리스 턴 수로 대체 환산하지 않음.
