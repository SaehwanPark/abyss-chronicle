# 변경 이력 (Changelog)

이 프로젝트의 모든 주요 변경 사항은 이 문서에 기록합니다.

## 버전 관리 규칙 (MAJOR.MINOR.PATCH)

본 프로젝트는 [유의적 버전(Semantic Versioning)](https://semver.org/lang/ko/)에 기반한 `MAJOR.MINOR.PATCH` 형식을 따릅니다. 향후 모든 릴리스와 마일스톤에서도 아래 규칙을 일관되게 적용합니다.

- **MAJOR (주 버전)**: 하위 호환성이 깨지는 대규모 아키텍처 변경, 저장 데이터/콘텐츠 스키마의 비호환 변경, 또는 공개 MVP(1.0.0) 정식 출시 시 증가합니다.
- **MINOR (부 버전)**: 하위 호환성을 유지하면서 새로운 게임플레이 시스템, 시나리오, 콘텐츠, 조작 기능 등 로드맵의 수직 슬라이스가 추가될 때 증가합니다. (`0.x.y` 초기 개발 단계에서는 마일스톤 Phase 단위로 증가합니다.)
- **PATCH (수 버전)**: 기존 기능의 버그 수정, 밸런스 미세 조정, 성능 개선, 호환 리팩토링 등 런타임/콘텐츠에 영향을 주는 호환 패치 시 증가합니다. (런타임·콘텐츠 변경 없는 단독 문서·계획·감사·에이전트 하네스 정비는 버전을 올리지 않습니다.)

새로운 변경 사항은 작업 중 `[Unreleased]` 섹션에 누적하고, 슬라이스 완료 및 병합 시 해당 버전과 날짜(`YYYY-MM-DD`)로 확정합니다.

---

## [Unreleased]

## [1.8.0] - 2026-12-09

### 추가 및 변경
- **장비 분해·재련·선택적 대장간 (L5, #108)**: 세 장기 캠페인에만 런별 조각을 노출하고, 명시적 분해·주요 보상 대체 수령·고정 후보 제작을 추가했다. 황금의 심연은 초·중·후반에 세 곳, 잊힌 왕국은 도시와 필수 합류부, 일곱 성채는 거점과 4인장 관문에서 이용할 수 있다.
- 마법/희귀/고유 제작 비용은 5/10/18조각, 대장간당 한 번이며, 저장 스키마 v6 런은 대장간 비활성·0조각으로 v7에 복원한다. 대장간 활성 런 기록은 기존 `:rewards-v2` 순위 그룹과 비교하지 않도록 `:forge-v1`을 덧붙인다.

## [1.7.0] - 2026-12-09

### 추가 및 변경
- **캠페인 단계별 주요 보상 개편 (L4, #107)**: 세 독립 캠페인의 보스와 장비 주요 조우 후보를 희귀도·첫 공급 단계로 정의하고, 각 공급 시점에 다섯 직업이 선호 장비를 받을 수 있게 구성했다. 일곱 성채 군주는 각자의 고유 보상을 제공하고, 캠페인별 희귀 후보는 진행에 따라 해금한다.
- 최종 보스 셋의 승리 후 장비 후보를 없애고, 빠진 고유 보상은 전투 기회가 남아 있는 위험 조우/대성당 보스 한 곳으로 각각 옮겼다.
- **고유 활 전술 역할 구분**: 폭풍 장궁은 직선 관통, 은빛 장궁은 사거리 7, 폭풍 기사의 장궁은 사거리 6과 적중 시 20% 확률로 1턴 기절을 제공한다. 기절은 기존 상태 이상 실행·프리뷰 경로를 사용한다.
- **기록 비교 그룹 분리**: 새 캠페인 보상 규칙을 `:rewards-v2`로 구분하고 기존 기록을 보존한다.
- **주요 보상 저작·전투 계약**: 출처별 단계/직업 후보 및 고유 장비 전투 효과, 장착 프리뷰 정합성을 검증한다.

## [1.6.0] - 2026-12-09

### 추가 및 변경
- **이력 기반 주요 보상 선택 공통화 (L3, #106)**: 보스와 위험 조우가 현재 장비·가방 및 런 내 획득/제시 이력을 반영해 2~3개 주요 보상 후보를 시드 결정론적으로 선택한다. 반복·동일 성능·엄격한 열등 후보는 공급원 강도에 따라 확률을 낮추고, 후보 역할을 분산한다.
- **위험 조우 보상 지급 및 저장 이력**: 조우 보상 후보를 선택 시 확정하고 소환된 적이 모두 쓰러진 뒤 공개한다. 보류 중인 주요 보상은 큐에 보존하며, 저장된 후보와 이력은 로드 뒤에도 유지한다. 기존 v6 저장은 빈 과거 이력으로 마이그레이션한다.
- **기록 비교 그룹 분리**: 보상 규칙 변경 전후 기록을 별도 랭킹 그룹으로 나누고 과거 기록은 보존한다.

## [1.5.0] - 2026-12-09

### 추가 및 변경됨 (Added & Changed)
- **실효 장비 프리뷰 및 아이템 인터페이스 정돈 (L1, #104)**: 실제 장착과 공유하는 순수 프리뷰를 관찰/API에 제공하고, 가방·상점·보상에 직업별 실효 수치·자원 clamp·특수 효과·희귀도를 공통 표시. 가방/상점 목록을 소모품과 장비로 분류하고 표시 순서·단축키·포커스를 일치시킴.

### 수정됨 (Fixed)
- 저장 왕복 시 고유 장비의 추가 근접 타격·사격 관통·광역 반경 보너스가 보존되지 않던 문제를 해결.

## [1.4.1] - 2026-12-09

### 수정됨 (Fixed)
- **대칭 시선(LOS) 판정 적용 (`src/engine/fov.ts`)**: `hasLineOfSight`가 단방향 Bresenham만 검사해 벽 모서리 부근에서 포착된 적이 접근 중 일시적으로 시야에서 사라졌다가 인접 시 다시 나타나던 비대칭 사각지대를 해소함
- **전리품 공급 단계 및 장비 위력 정합성 (L2, #105)**: 정예·바닥·상점 장비를 진행 단계에 맞게 제한하고 성채의 잠금 단계를 저장하며, 주요 보상의 희귀도 정의와 legacy 공격 위력 affix 계산을 반영

## [1.4.0] - 2026-12-09

### 추가 및 변경됨 (Added & Changed)
- **공통 코어 확장 (C1·C2·C3, #75~#77)**:
  - **C1 관계형 조우·가변 배치·자발적 위험**: `floorRange`, `zoneIds`, `weight`, `maxOccurrences`, `roomRole`, `riskHint`/`rewardCategory`, 구역별 `encounterBudget`/`shopPlacement`(`seeded_non_boss`) 지원 및 도전 제단 `spawnEnemyIds` 퇴로 보존 소환·1회성 보장
  - **C2 주요 보상·고유 장비 효과·장기 성장**: 조우 2~3후보(`rewardPoolIds`) 시드 확정·직업 적합성 보장, 고유 효과(`extraMeleeHit`, `shootPierceCount`, `aoeRadiusBonus` 및 프리뷰 공유), 시나리오별 `xpMultiplier`/`goldMultiplier`
  - **C3 비선형 공간 연결·진행 조건·저장/기록**: `ScenarioGraphSchema` 및 `(nodeId, seals, bosses)` 도달 가능성 BFS 검증, 결정론적 노드 지연 생성, `travel_portal`, 일방향 확인, 인장/보스 관문, 성채 진입 단계 확정(`citadelStages`), `SAVE_SCHEMA_VERSION = 6` 하위 호환 유지 및 `RunRecord.conquestTier`
- **독립 3캠페인 완결 (B0·B1·A0·A1·D0·D1, #78~#83)**:
  - **황금의 심연 (`golden_abyss`)**: 5구역 20층, 5보스, 고유 장비 8종, 탐욕 루프 조우 5종
  - **잊힌 왕국 (`forgotten_kingdom`)**: 14노드 17간선 분기·합류·왕복 곁길(침수된 사원/비밀 금고), 희귀 사건(왕의 사냥개), 6보스 및 고유 장비 6종
  - **마왕의 일곱 성채 (`seven_citadels`)**: 결사대 거점 + 7성채(각 2노드·7군주·7고유 장비) + 4인장 관문 + 마왕의 성 및 선택 강화 마왕 도전(`sc_enhanced_demon_shrine`)
- **통합 UX 및 검증 수렴 (E0·UX·QA-G·QA-P·R, #74, #84~#87)**:
  - `PortalModal` 키보드/포인터 관문 선택, `GameMenuModal` 시나리오 정체성/규모 안내, HUD 탐방 지역·인장 진행 배지, `RunHistoryModal` 정복 단계 배지
  - 프로덕션 브라우저 시각 검증(`docs/audit/2026-12-09-qa-g-report.md`) 및 헤드리스/AI 플레이테스트(`docs/audit/2026-12-09-qa-p-report.md`) 수행

## [1.3.0] - 2026-12-08

### 추가 및 변경됨 (Added & Changed)
- **전투 정체성 기반·능력치·피해 모델·기본 사격 계약 (#59, Slice A)**
  - `STR`/`DEX`/`INT` 기본 능력치 및 레벨당 직업별 `statGrowth`, 파생 위력(`effectiveMeleePower`/`effectiveRangedPower`/`effectiveSpellPower`), 파생 자원 상한(`computeDerivedResourceCaps`) 순수 계산 도입(이중 계산 및 장착 회복 악용 방지)
  - 공격 전달 방식(`melee`/`ranged`/`spell`)과 피해 속성(`physical`/`fire`/`poison`) 분리: 화염/독 주문 피해는 물리 방어력에 막히지 않고 속성 저항으로 경감되며 지능 및 지팡이(`weaponType: staff`)로 스케일링
  - 활/쇠뇌 기본 사격(`shoot`) 계약 및 최소 활(`hunting_bow`) 콘텐츠 추가: 0 STA, 1턴, 탄약 없음, 시야/사거리/벽·앞선 적 차단 판정 공유, 무효 시 0턴/0자원/0RNG
  - 브라우저 `T` 키·HUD `[T] 사격` 타겟팅, 캐릭터 상세(`V`) 능력치·위력 표시, 가방(`I`) 장비 비교 개선, CLI(`shoot:x,y`, `--class`)·MCP·관찰 동등성 반영
  - 저장 스키마 v6(`SAVE_SCHEMA_VERSION = 6`) 상향 및 랭킹 그룹(`:combat-v2`) 분리(기존 탐험 기록 보존)
- **순수 3직업·혼합 직업·장비 전문화·보스 보상 개편 (#60, Slice B)**
  - 순수 3직업(`warrior`, 신규 `ranger`, `pyromancer`) 및 혼합 2직업(`rogue` 중독 시너지, `paladin` 비용 기반 치유/근접) 정립
  - `heavy` 방어구 원거리/주문 위력 -2 페널티, 무기 유형별 접두/접미 옵션 필터링(`weaponTypes`), 전 구역 상점·3보스 고유 보상의 근접/활/지팡이 3아키타입 공급
  - 검증된 CC0 DCSS 32×32 `ranger`/`rogue`/`bow`/`crossbow` 타일 도입 및 `ASSET_PROVENANCE.md`·`CREDITS.txt` 동기화, 5직업 플레이테스트 지원
- **광역 전투 엔진·스킬 및 조준/다중 피격 UX (#61, Slice C)**
  - `SkillAoeSchema`(`around_self`, `cleave`, `line_pierce`, `burst`, `visible_multi`) 및 공유 기하 함수 `resolveSkillAreaAndTargets` 도입
  - `cleave_strike`(전방 3칸), `whirlwind`(주변 8칸), `flame_nova`/`cinder_storm`/`acid_flask`(3×3), `inferno_blast`(5×5), `piercing_shot`(직선 관통), `multi_shot`(가시 다중) 광역 개편
  - 스킬당 1회 비용/쿨다운/자가효과, 스냅샷 대상 순서 처리, 빈 바닥 타일 조준·청색 범위 프리뷰(`DungeonCanvas`)·집계 로그(`formatTurnEventsForLog`) 반영
- **몬스터 무리 배치·정예 위계·구역 보스 개편 (#62, Slice D)**
  - `deep_campaign` 구역별 적 예산(`16`/`22`/`28`) 및 방 단위 무리(`2~4`/`3~6`/`4~8`) 배치, 빈 방/상점 안전 공간 유지, 무리당 원거리 적 상한(2)·층별 정예 예산 제한·잡졸 XP 보정
  - 명시적 `ActorTier`(`minion`/`elite`/`boss`) 및 `getActorTier` 도입, 보스 연속 기절 방지(`stunCooldown`), 반경 2+ 예고 공격 2턴 대응창 부여
  - 3대 구역 보스 Phase 2 차별화(납골당 파수꾼 갑옷 파괴, 균사의 여왕 반경 2 포자 폭발 및 제한 재생, 심연의 지배자 방벽·화염·소환)
- **유한한 잡졸 재출현·파밍 경제·자동 행동 안전 (#63, Slice E)**
  - `deep_campaign` 일반 비보스 층 한정 60턴 주기 유한 재출현(`maybeRespawnMinions`, 오프층 동결, 재진입 즉시 생성 금지, 단기 시나리오 비활성)
  - FOV 밖 기탐색 안전 방에 2~4마리 생성(플레이어/상점/계단/조우/보스 주변 제외, 최초 예산 및 누적 상한 60% 준수, 탐색 마스크 유지, 숨은 생성 비누출)
  - 재출현 적(`isRespawned`) XP 35%·골드 0·처치 회복/장비 드롭 제외로 무한 파밍 방지, `FloorState` 시계·예산·카운터 저장 영속화

## [1.2.0] - 2026-12-08

### 추가됨 (Added)
- **심층 캠페인 확장 (Campaign A~I, #38~#47)**
  - **탐험 기록·사망 원인·TOP 10 및 Morgue** (#39): 구조화된 `DeathCause`(직접 공격, 상태 이상 최초 출처, 함정/지형, 조우 대가), `runId` 멱등 기록, 추이적 TOP 10 랭킹, `Shift+H` 0턴 열람 및 상세 Morgue 모달
  - **구역 기반 진행·대형 지도·생성 계약** (#40): `ScenarioZoneSchema`, 48×36~56×40 대형 맵, 유한 재생성 및 도달 가능성 검증, 구역 보스 관문 봉인(`gate_sealed`)
  - **레벨별 스킬 학습·4슬롯 장착** (#41): `learnedSkills`/`pendingSkillChoices` 분리, 0턴 `learn_skill`/`equip_skill`, 교전/쿨다운 교체 방지, `Shift+S` 스킬 관리 모달
  - **장비 인스턴스·랜덤 옵션·전리품 비교** (#42): `rollEquipmentInstance` 시드 확정 희귀도/접두/접미 옵션, 적중 상태/처치 회복/저항 효과, `compareEquipment` 비교 UI
  - **애셋 확보·라이선스 검증** (#43): `crawl/tiles` 고정 리비전 CC0-1.0 32×32 PNG 13종 추가(총 49 PNG) 및 출처/해시 기록
  - **몬스터 역할·정예·구역 보스·고유 보상·HP HUD** (#44): 정예 특성 4종, 소환수 파밍 방지, 예고 공격(1턴 대응 기회), 시야 내 보스 상단 중앙 HP HUD, 보스 고유 보상 선택 모달
  - **골드 경제·던전 내 상점·거래 UX** (#45): 단일 골드, 유한 시드 재고 상점, 0턴 원자적 `buy_item`/`sell_item`, `ShopModal`
  - **3구역 12층 콘텐츠 통합 및 평가** (#46, #47): 20종 적/보스, 23종 스킬, 14종 옵션, 9종 고유 보상, 10종 조우, `deep_campaign` 통합 및 `docs/audit/2026-12-08-deep-campaign-eval.md` 밸런스 평가
- **무제한 인벤토리 옵션 및 기본 시나리오 전환**
  - 게임 메뉴(`M`)에서 0턴으로 **무제한 인벤토리** 켜기/끄기 지원(현재 런 및 새 런 반영)
  - 브라우저·CLI·MCP 기본 시나리오를 `deep_campaign`으로 전환
- **UI/UX 개편 및 키보드 완결 조작**
  - 명시적 `InteractionMode` 상태 머신과 키보드 전용 타겟팅(`1~4`, 방향키, `Tab` 순환, `Enter` 확정, `Esc` 0턴 취소) 및 상황별 도움말(`?`) (#23, #30)
  - 고정 뷰포트·자동 추적 카메라(`camera.ts`), `x` 타일 관찰 모드, `Shift+X` 전체 지도 모달 및 안전 경로 이동 (#24, #31)
  - 정보 우선순위에 맞춘 우측 HUD 재구성 및 키보드 중심 가방(`I`), 조우(`F`), 캐릭터 상세(`V`), 게임 메뉴(`M`) 모달 (#25, #32)
  - 플레이어 메시지 로그(`P`), 발견 이벤트 기록, FOV 기반 주변 시야 요약 (`messageLog.ts`) (#26, #33)
  - 다해상도(1280×720~3840×2160) 레이아웃, 키보드 전용 통합 동선, `reduced-motion` 동등성 Playwright E2E 게이트 (`e2e/ui-ux-gate.spec.ts`) 및 콘텐츠 스트레스 계약 테스트 (`tests/uiStress.contract.test.ts`) (#27, #34)

### 변경됨 (Changed)
- 누적 XP 대비 선형 `nextLevelXp` 폭주를 누적 이차 곡선으로 수정해 12층 캠페인 도달 레벨을 `Lv 10~15` 범위로 조정, 독살자(`rogue`) 초반 체력/방어 보정 (#47)
- 프로젝트 공식 명칭을 **굴마실 (Gulmasil)**로 리브랜딩하고 핵심 문서를 한국어로 정비 (#28, #29)
- UI/UX 디자인 지침(`docs/UI_UX_DESIGN.md`) 및 브라우저 상호작용 스킬 지침 정합성 강화
- 조우 타일 진입 시(`executeSingleAction`, `advanceAutoAction`) 자동으로 조우 다이얼로그를 표시하고, `stepAutoAction` 자동 탐색 중 조우를 만나면 `encounter_spotted` 사유로 중단하도록 개선 (#35, #36)

### 수정됨 (Fixed)
- `EncounterModal`과 `InventoryModal` 열기 시 초기 포커스를 닫기 버튼이 아닌 모달 카드(`tabIndex={-1}`)에 두어 방향키/`a~l` 선택 후 `Enter` 확정이 정상 동작하도록 수정, 조우 `1~9` 숫자 핫키 즉시 확정 및 애니메이션 중 대기 액션 실행 보장 (#35, #36)
- `InventoryModal` 및 `EncounterModal`에서 키보드로 선택 항목을 이동할 때 `scrollIntoView({ block: 'nearest' })`로 스크롤이 선택 항목을 따라오도록 수정 (#37)

## [1.1.0] - 2026-12-07

### 추가됨 (Added)
- **Post-MVP Polish — DCSS 32×32 타일셋 및 연속적 턴 표현** (#15)
  - 검증된 DCSS 32×32 CC0 타일셋 36종 도입 (`public/assets/dcss/`, `CREDITS.txt`) 및 타입드 시각 레지스트리 (`src/renderer/visualRegistry.ts`) (#13)
  - 턴별 연속 이동 프레젠테이션, 공통 단일 턴 자동 진행 계약 (`stepAutoAction`), 1슬롯 입력 버퍼, `Esc`/수동 입력 취소 및 경계 스냅 (#12)
  - 이벤트 기반 전투/환경 애니메이션(근접 돌진, 원거리 투사체, 피격 플래시, 피해/회복 수치, 사망 페이드, 레벨업 링 버스트) 및 사운드 쿨다운 통합 (#14)
  - Playwright 브라우저 스모크 테스트 (`e2e/smoke.spec.ts`) 및 CI 연동 (#10)

### 변경됨 (Changed)
- 레벨업 시 MP·STA와 함께 HP도 새 최대치로 완전 회복 (`awardXp`) 및 이벤트 기반 자동 행동 안전성 강화 (`didPlayerTakeDamage`, 위협 시 원거리 자동 이동 차단) (#11)

### 수정됨 (Fixed)
- `DungeonCanvas`의 비동기 `app.init()` 완료와 최신 `observation` 동기화를 연결해 첫 프레임 블랙 스크린 수정 및 로딩/실패 UI 제공 (#10)
- `vitest` 및 `zod` 의존성 업그레이드로 `npm audit` 보안 취약점 해결 (#8)

## [1.0.0] - 2026-12-07

### 추가됨 (Added)
- **Phase 5 — 공개 MVP (Public MVP)**
  - Web Audio 기반 프로시저럴 사운드 효과 및 음소거(Mute) 설정 저장 (`src/platform/audio.ts`)
  - 미니맵 표시, 타격/스킬 시각 피드백 이펙트, 온보딩 도움말 모달(`?` 버튼 / `Shift+?`, `Escape` 포커스 복원)
  - GitHub Actions CI 워크플로 (`.github/workflows/ci.yml`: typecheck, test, build)
  - 한국어 콘텐츠 저작 가이드 (`docs/CONTENT_AUTHORING.md`) 및 애셋 출처·라이선스 기록 (`docs/ASSET_PROVENANCE.md`)
  - 엔진/런타임 버전 `1.0.0` 정식 릴리스 및 전체 문서 동기화

## [0.5.0] - 2026-12-07

### 추가됨 (Added)
- **Phase 4 — 콘텐츠 및 밸런스 (Content & Balance)**
  - 데이터 정의 직업 시스템 (`content/base/classes.yaml`: 전사, 화염 술사, 도적, 성기사)
  - 층별 바이옴(납골당, 포자 동굴, 흑요석 성소) 및 심연의 감시자(보스) 추가
  - 추가 스킬(돌진 베기, 화염 파동, 연막 회피, 신성한 일격), 장비, 시나리오(`abyss_warden_hunt`)
  - 플레이어-동등 정책 봇 4종 기반 시드 배치 밸런스 시뮬레이터 (`tools/playtest.ts`)
  - 브라우저 직업/시나리오 선택 UI 및 바이옴 타일 팔레트

## [0.4.0] - 2026-12-07

### 추가됨 (Added)
- **Phase 3 — 시나리오 및 미션 (Scenarios & Missions)**
  - 데이터 정의 시나리오 및 선택적 지역 조우 스키마 (`content/base/scenarios.yaml`)
  - 첫 번째 완전 시나리오 `crypt_relic` (지하 납골당의 고대 유물 회수 후 탈출)
  - 목표(Objectives) 추적 및 필수 목표 미달성 시 탈출 거부 계약
  - 트레이드오프가 있는 선택적 지역 조우(`captive_alchemist` 구출, `blood_shrine` 축복 제단, `cursed_cache` 저주받은 보관함) 및 `interact` 액션
  - 시나리오/조우 도달 가능성 보장 및 미션 요약 HUD

## [0.3.0] - 2026-12-07

### 추가됨 (Added)
- **Phase 2 — 전술적 깊이 (Tactical Depth)**
  - YAML 기반 콘텐츠 정의 및 Zod 스키마/참조 무결성 검증기 (`content/base/`, `src/content/`)
  - 데이터 정의 액티브 스킬 시스템(방패 밀치기/넉백, 화염구/광역 화염, 독침 사격, 그림자 도약 등) 및 스태미나/마나/쿨다운 자원
  - 상태 이상 시스템(`stunned` 기절, `poisoned` 중독, `burning` 화상, `shielded` 철벽)
  - 시선(LOS) 및 사거리 기반 원거리/타겟팅 전투 (`use_skill`)
  - 전술적 지형 효과(화염 함정, 독가스 구름, 가시 함정) 및 넉백 연동
  - 차별화된 적(고블린 궁수, 오크 광전사, 해골 마법사 등) 및 브라우저 타겟팅/퀵슬롯 UI

## [0.2.0] - 2026-12-07

### 추가됨 (Added)
- **Phase 1 — 던전 루프 (Dungeon Loop)**
  - 다층 던전 생성(기본 3층) 및 층간 이동(`stairs_down`, `stairs_up`, 최종 `stairs_exit`)
  - 아이템 및 장비 시스템(체력 물약, 무기/방어구, 줍기/사용/장착/버리기)
  - 경험치(XP) 및 레벨업 성장 시스템
  - 안전 자동 탐색(`auto_explore`) 및 안전 휴식(`rest`) — 위협 감지·피해·상태 변화 시 즉시 중단
  - 결정적 저장/복원 계약(`serializeSave`/`deserializeSave`) 및 브라우저 로컬 저장소 어댑터(`src/platform/storage.ts`)
  - 적 AI 개선(마지막 목격 위치 추적 및 층별 적 다양화: 고블린, 오크 전사, 해골 병사)

## [0.1.0] - 2026-12-07

### 추가됨 (Added)
- **Phase 0 — 플레이 가능한 기반 (Playable Foundation)**
  - 엄격한 TypeScript(`strict: true`) 및 Vite + React + PixiJS 기반 프로젝트 초기화
  - 시드 기반 결정적 PRNG 및 1층 던전(방/복도) 생성기 (`src/engine/`)
  - 시야(FOV), 타일 이동, 턴 루프, 근접 전투, 적 1종(고블린), 사망 및 계단 탈출 승리 조건
  - 공유 애플리케이션 세션/커맨드/관찰(Observation) 경계 (`src/application/`)
  - 키보드 및 포인팅 디바이스(클릭 이동/공격/상호작용) 동등 조작, 부드러운 스프라이트 보간 및 애니메이션 속도 설정 (`src/renderer/`, `src/ui/`)
  - 헤드리스 CLI 및 MCP 서버 어댑터 (`tools/cli.ts`, `tools/mcp-server.ts`)
  - 엔진 계약, 결정론, 정보 비누출(FOV), CLI/MCP 동등성 테스트 (`tests/`)
