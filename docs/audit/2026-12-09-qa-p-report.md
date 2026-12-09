# QA-P: MCP/헤드리스 AI 플레이테스트 및 밸런스 시뮬레이션 보고 (#86)

- 대상 커밋: `3399a67` (`main`)
- 시드: 평가 시드 `qa-1..3`, 미사용 Holdout 시드 `hold-1..2` (총 5시드 × 5직업 × 3정책 = 시나리오당 75런)
- 정책: `aggressive` (자발적 고위험 수락), `defensive` (예고 회피/안전 선택), `exploration_focused` (탐색 우선/안전 선택)
- 관찰 경계: 모든 배치 및 AI 세션은 특권 정보 없이 `PlayerObservation`만 사용했다.

## 1. 헤드리스 정책 배치 결과

`tools/playtest.ts`를 확장해 `pendingBossReward` 선택, `encounterHere` 선택, 가방 만석 시 하위 장비 정리, 그래프 포탈(`travel_portal`) 이동을 지원하도록 한 뒤 시뮬레이션을 실행했다.

| 시나리오 | 총 런 | 승 / 패 / 제한 | 평균 도달 층(노드) | 평균 레벨 | 비고 |
| --- | --- | --- | --- | --- | --- |
| `crypt_relic` (기존 회귀) | 75 (`maxSteps=300`) | 41 / 19 / 15 | 2.8 / 3 | 4.1 | 기존 기준선 유지 (`ranger` 12/15, `pyromancer` 11/15) |
| `golden_abyss` (신규 B1) | 75 (`maxSteps=3500`) | 9 / 61 / 5 | 11.9 / 20 | 13.0 | `pyromancer` 6/15승(평균 Lv 17.7), `warrior`/`ranger`/`rogue` 각 1승 |
| `forgotten_kingdom` (신규 A1) | 75 (`maxSteps=3500`) | 20 / 52 / 3 | 5.8 (방문 노드) | 9.5 | 5직업 중 4직업 승리 달성(`pyromancer` 8/15, `warrior`/`ranger` 각 5/15) |
| `seven_citadels` (신규 D1) | 75 (`maxSteps=3500`) | 0 / 34 / 41 | 6.7 (방문 노드) | 4.1 | 정책 봇이 군주 격파 전 `sc_hub` 귀환 포탈을 먼저 밟아 인장 0개로 왕복하는 정책 한계 확인 |

## 2. AI 주도 플레이어 동등 직접 플레이 (`GameSession` 관찰 기반)

각 신규 캠페인별로 직관적/안전 지향(`skilled=false`)과 숙련/고위험(`skilled=true`) 2회씩 총 6회 세션을 실행했다.

1. **`golden_abyss` (`warrior` `ai-ga-1`, `pyromancer` `ai-ga-2`)**:
   - `ai-ga-2`(숙련): **80턴** 만에 1층 행운의 금고에서 첫 주요 보상을 획득해 즉시 전투에 활용했고, 1·2구역 보스를 격파하며 Lv 11(8층, 1306G)까지 진행했다.
   - `ai-ga-1`(직관): 1구역 보스(`ga_mine_guardian`) 격파 후 6층(Lv 8, 876G)에서 사망. 상점 방문 없이 골드가 누적된 점이 사망 요인으로, 상점 활용 시 생존 여지가 크다.
2. **`forgotten_kingdom` (`ranger` `ai-fk-1`, `paladin` `ai-fk-2`)**:
   - 두 런 모두 5개 노드를 탐방하며 보스 1~2체를 격파(Lv 9). `ai-fk-2`는 상점 1회·조우 1회(267턴 첫 주요 보상)를 활용해 분기별 보급 루프가 작동함을 확인했다.
3. **`seven_citadels` (`warrior` `ai-sc-1`, `ranger` `ai-sc-2`)**:
   - `sc_hub` 및 `sc_*_1` 도착 타일 위의 귀환 포탈 판정으로 8개 노드를 순회했으나, 휴리스틱이 성채 성소(`*_2`)의 군주 격파를 우선 목표로 삼지 않아 인장 획득 전 조기 귀환했다(게임 난이도가 아닌 정책 한계로 분류). 계약 테스트(`tests/sevenCitadelsD1.contract.test.ts`)에서는 4인장/7인장/강화 마왕 완주 계약이 정상 검증되었다.

## 3. 종합 판단 및 권장 사항

- **기존 시나리오 회귀**: `crypt_relic` 41/75승 및 E0 기준선과 일치.
- **신규 캠페인**: `golden_abyss`와 `forgotten_kingdom`은 휴리스틱 봇으로도 완주(각 9승, 20승)가 가능하며, `pyromancer`·`ranger`·`warrior` 모두 초반 보상→중후반 성장 곡선이 정상 작동한다. `rogue`는 장거리/방어 봇 휴리스틱 부재로 생존율이 낮으나(`crypt_relic` 0/15, `golden_abyss` 1/15), 기존 `crypt_relic`과 동일한 수준이다.
- **추후 개선 여지(비차단)**: `tools/playtest.ts` 휴리스틱에 상점 자동 구매(`buy_item`) 및 성채 보스 우선 추적 로직을 보강하면 `seven_citadels` 배치 승률 측정 정확도를 더욱 높일 수 있다.
