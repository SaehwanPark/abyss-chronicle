# QA-G: 실제 브라우저 GUI 및 시각적 정합성 검증 보고 (#85)

- 대상 커밋: `a4e90d2` (통합 UX #84 병합 후 `main`)
- 검증 환경: `vite preview --host 127.0.0.1 --port 4174` 프로덕션 빌드 + Playwright Chromium

## 1. 실제 렌더링 화면 시각 검토 결과

| 화면/시나리오 | 해상도 | 시드 | 확인 항목 | 판정 |
| --- | --- | --- | --- | --- |
| `GameMenuModal` + `golden_abyss` 선택 | 1280×720 | `abyss-0` | 시나리오 선택·1문장 정체성·규모(`선형 20층`) 안내, 클리핑/겹침 없음 | 통과 |
| `golden_abyss` Turn 0 | 1280×720 | `abyss-0` | 검은 화면 없이 즉시 맵/플레이어 스프라이트/미니맵/스킬/액션바 렌더, `1구역: 황금 광산 · 지하 1 / 20층` | 통과 |
| `forgotten_kingdom` Turn 0 | 1920×1080 | `abyss-0` | `왕국 입구 · 탐방 1지역` 배지, 좌측 맵·우측 HUD 정렬, 가로 스크롤 0 | 통과 |
| `seven_citadels` 거점 + `PortalModal` | 2560×1440 | `abyss-0` | `결사대 거점 · 탐방 1지역 · 인장 0/4`, 7성채+마왕의 성 단서/인장 잠금(`인장 4개 필요`) 표시, 클리핑 없음 | 통과 |

## 2. Playwright E2E 회귀 게이트 (`e2e/smoke.spec.ts`, `e2e/ui-ux-gate.spec.ts`)

- 실행 명령: `NO_PROXY=127.0.0.1,localhost PLAYWRIGHT_PORT=4174 npm run test:e2e`
- 결과: **13개 테스트 전체 통과** (`1280×720`, `1920×1080`, `2560×1440`, `3840×2160` 해상도 가로 스크롤 0, 키보드 전용 통합 동선, `reduced-motion` 동등성, 신규 3캠페인 선택·초기 렌더·거점 관문 이동 포함)

## 3. 애셋/라이선스 정합성

- 신규 3캠페인(`golden_abyss`, `forgotten_kingdom`, `seven_citadels`)의 모든 적·보스·고유 장비는 `src/renderer/visualRegistry.ts`에서 기존 검증된 CC0-1.0 DCSS 32×32 PNG(`public/assets/dcss/`)로 매핑되어 누락/깨진 타일이 없음을 확인했다.
