# 코드 품질 기준선 감사

- 기준일 2026-12-09 미국 동부 시간
- 기준 리비전 `518c50c1677a4f7992a7a2d6f1f07dfe200a85ab`, 버전 1.8.3
- [총괄 이슈 #127](https://github.com/SaehwanPark/gulmasil/issues/127) · [기준선 이슈 #128](https://github.com/SaehwanPark/gulmasil/issues/128)
- 적용 계약 [코드 품질 규범](../engineering/CODE_QUALITY.md) · [검증 워크플로](../../.github/workflows/ci.yml)

## 조사 범위

TypeScript 소스, CLI·MCP 및 QA 도구, 계약·브라우저 테스트, 컴파일러·빌드·CI 설정, 콘텐츠 파일을 애플리케이션에서 읽는 경계를 조사한다. 컴파일러의 유효 설정에서 타입 검사 대상 파일을 확인하고, AST와 타입 정보를 사용해 후보를 찾은 뒤 각 계약에서 실제로 허용하는 값을 확인한다.

빌드 산출물 `dist/`, Playwright 결과물, 설치된 패키지의 구현과 선언 파일, 원본 에셋은 제외했다. 실제 브라우저 검증은 Chromium과 기존 테스트가 다루는 화면·동선 범위다. YAML 6종은 작성 규칙과 참조 검증 코드를 추적했고 게임 밸런스를 새로 판단하지 않았다.

## 기준선 검사

| 명령 | 결과 |
| --- | --- |
| `npm exec -- tsc --showConfig` | 소스 42, 도구 4, 계약 테스트·fixture 44, 브라우저 테스트 5, 루트 설정 3개. `strict` 및 파생 하위 옵션, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` 활성화 |
| `npm run typecheck` | 통과. 로컬 Node 26.14.0 |
| `npm run build` | 통과. Zod의 Rollup 주석 경고와 500 kB 초과 청크 경고가 남음 |
| `npm test` | 41개 파일, 194개 테스트 통과 |
| `npm run test:e2e` | Chromium 31개 통과. 포커스, 자동 동작, 장비, 기록, 저장 복원 포함 |
| `npm run playtest -- --scenario crypt_relic --seeds 1 --prefix quality-audit --max-steps 100` | 5직업 × 4정책 실행. 승리 7, 패배 12, 실행 한도 1 |

CI의 설치 및 검사 순서는 [CI 워크플로](../../.github/workflows/ci.yml), Node 22의 실제 이력은 [기준선 PR 검사](https://github.com/SaehwanPark/gulmasil/pull/132/checks)에 기록된다. 로컬은 기존 잠금 파일 설치 환경을 사용했다. 린트 도구는 기준선에 없고, 독립 성능 프로파일링과 장기 캠페인 전 구간 밸런스 검증은 이번 감사 범위에서 실행하지 않았다.

## 결정론적 재현 기준선

콘텐츠 버전 `1.1.1.1.1.1`. `golden_abyss`, `warrior`, 시드 `qa-p-direct-ga-warrior-1`에서 `e, e, use_exit, ne, ne, wait`를 두 독립 세션과 MCP 클라이언트에서 실행했다. CLI JSON 경로는 `npm run cli -- --seed qa-p-direct-ga-warrior-1 --scenario golden_abyss --class warrior --commands e,e,descend,ne,ne,wait --json`으로 비교했다. 이 위치에서 두 명령 모두 `not_on_exit`를 반환했다.

| 명령 | 결과 턴 | 엔진 원본 이벤트 순서 |
| --- | --- | --- |
| e | 1 | 플레이어 moved |
| e | 2 | 플레이어 moved |
| use_exit | 2 | 거부, 이전 저장 JSON과 동일 |
| ne | 3 | 플레이어 moved |
| ne | 4 | 플레이어 moved → 적 moved 4개 |
| wait | 5 | 플레이어 waited → 적 moved 4개 |

- 모든 단계에서 RNG 상태는 `169269237`이었다. 거부 직후 저장·복원한 세션의 나머지 전이, 원본 이벤트, 공개 관찰과 최종 상태를 JSON으로 비교해 일치했다. MCP 공개 이벤트의 커서 4 이후에는 플레이어 이동과 대기가 순서대로 반환됐고 다음 커서는 6이었다.
- `seven_citadels`, `warrior`, 시드 `mcp-route-contract`에서 `(21,8) → (20,8) → travel_portal:sc_hub-portal-1-sc_steel_1`로 실행했다. 최종 2턴, `sc_steel_1`, RNG 상태 `3284334176`이며 저장 복원 전후 공개 관찰이 JSON으로 일치했다.
- 객체 키 정렬, 직렬화되지 않는 `undefined` 및 엔진 버전 표시 제외 후 SHA-256. 전체 황금의 심연 최종 상태 `b3b471487545c9326ad49c3d4961cfba920e5aa3b30cdaaaa058d30fbacb3dad`, CLI JSON `d3f17b940e02dfc90681a692f5643a2c687a272edc5d18a5fa37079ccde1cf60`, MCP의 여섯 `act` 응답 배열 `412a618de9ed2fd8a1f6c2d548781021e002e188374963ab9d4e3ee07e7ae4d4`, 성채 최종 상태 `e9eaee77ea56a8667819c945a408e984d22554bb44584306ca59f7f1e3b550d9`.
- 재현에 쓰는 기존 계약은 [Phase 0](../../tests/phase0.contract.test.ts), [공개 MCP 이벤트](../../tests/mcpPlayerEvents.contract.test.ts), [비선형 그래프](../../tests/c3NonlinearGraph.contract.test.ts), [대장간 저장 호환](../../tests/forgeEconomy.contract.test.ts)에 있다. 원본 이벤트와 RNG는 회귀 진단에 사용했다. 플레이테스트 정책 선택에는 공개 관찰과 행동만 사용한다.

## 확인된 발견과 후속 작업

위치의 줄 번호는 기준 SHA에 해당한다.

| 우선순위와 규범 | 원인과 근거 | 완료 기준 |
| --- | --- | --- |
| P1 · T1 · #129 | [save.ts](../../src/engine/save.ts) 361, 416과 [records.ts](../../src/engine/records.ts) 169, 476에서 이벤트를 임의 속성 객체로 읽고 전체 결과를 이중 단언한다. 정상 세션 저장의 이벤트를 좌표 없는 `moved`로, 정상 종료 기록의 이벤트를 필드 없는 `attacked`로 바꾸면 각각 현재 로더가 성공을 반환한다. 사망 원인·상태 출처·보스 스냅샷 스키마도 양쪽에 중복된다. | 공통 이벤트 검증과 타입 추론으로 페이로드 계약을 연결한다. 깨진 이벤트는 읽기 경계에서 거부하고 v6/v7 저장 및 v1 기록·유효한 이벤트 순서는 보존한다. |
| P1 · T1 · #129 | [save.ts](../../src/engine/save.ts) 285–361에서 타일, 탐색, 가시성 격자를 필드별로만 검사한다. 정상 저장의 `visible`을 빈 배열로 바꿔도 로더가 성공한다. 플레이어와 적의 가시성에 같은 맵 크기가 사용되는 [projectObservation](../../src/application/session.ts) 351–359에서 가시 정보의 일관성이 깨진다. | 지도와 탐색 그리드가 층 치수와 일치하고 가시 그리드는 현재 층 치수와 일치하는지 복원 전에 검사한다. 정상 선형·비선형 복원을 확인한다. |
| P2 · T1 · #129 | [loot-qa.ts](../../tools/loot-qa.ts) 630에서 명령행의 시나리오 이름을 검증 없이 리터럴 유니온에 단언한다. 지원 목록 밖의 이름도 선택된 시나리오로 통과한다. [smoke.spec.ts](../../e2e/smoke.spec.ts) 161, 228, 418, 516, 590과 [mcpEquipmentPreview.contract.test.ts](../../tests/mcpEquipmentPreview.contract.test.ts) 92에서 파싱 결과가 타입 검증 없이 fixture와 검증식에 퍼진다. | QA 열거형을 입력 경계에서 확인한다. 대표 저장 테스트는 검증한 스냅샷과 의도적 손상 fixture를 구분하고, 공개 MCP 부재 검증에서도 원본을 `unknown`으로 다룬다. |
| P1 · T1/T2 · #130 | [session.ts](../../src/application/session.ts) 824는 원본 최근 14개를 자른 후 숨은 적 이동을 제거한다. 공개 이벤트가 같아도 숨은 이동 수에 따라 최근 목록의 길이·내용이 달라질 수 있다. [records.ts](../../src/engine/records.ts) 320의 기록도 같은 순서를 사용한다. MCP 커서는 이미 공개 이벤트 기준이다. | 관찰과 기록의 최근 목록을 공통 공개 필터 이후의 한도로 계산한다. 숨은 이동만 다른 상태의 공개 목록을 비교하고 원본 이벤트, 턴과 RNG를 보존한다. |
| P2 · T1/T2 · #130 | [mcp-server.ts](../../tools/mcp-server.ts) 8–13의 모듈 전역 저장소와 카운터는 분리해 만든 서버 사이에 세션을 공유한다. 실제 stdio는 프로세스당 서버 하나지만 테스트·내장 서버의 수명 경계는 인스턴스 단위다. [CLI](../../tools/cli.ts) 9–47와 [MCP](../../tools/mcp-server.ts) 71–89의 ASCII 지도는 공통 관찰을 별도 순회하고, 지도 칸마다 대상 배열을 검색한다. CLI의 장비 기호가 다르다. | 서버별로 세션 소유권을 분리하고 독립 연결의 상태와 종료를 검증한다. 지도 투영을 공유할 때 기존 기호와 좌표 우선순위를 유지한다. |
| P2 · T1 · #131 | [CI](../../.github/workflows/ci.yml)에는 엄격한 타입 검사가 있지만 `as`, `!` 및 검사 억제는 컴파일러가 허용한다. 외부 `any` 흐름과 결측 대체에 대한 의미 구분도 컴파일러 설정만으로 수행되지 않는다. | TypeScript 검사 범위를 유지하는 좁은 가드레일을 도입한다. 남는 기존 후보를 구체적으로 기록하고 신규 위반과 정상 패턴의 양쪽 사례를 검사한다. |

## 조사 판정과 한계

- Compiler API의 실제 프로젝트에서 `AnyKeyword`, 타입·비널 단언, 타입 억제 지시문, `||`/할당 및 같은 값으로 되돌아가는 조건식, `Any` 타입 표현식을 조사했다. 명시적 `any`와 타입 억제 지시문은 발견되지 않았다. 타입 전용 위치에서 검사기가 반환하는 내부 `any`, Vitest matcher 결과와 바로 `unknown` 스키마로 들어가는 YAML/JSON 결과를 후보 수로 결함 판정하지 않았다.
- `as const`, `satisfies`, 비교식의 논리 OR, 빈 표시 문자열을 의도적으로 대체하는 `||`, 시드 해시 0을 의도적으로 대체하는 `rng.ts` 24는 위반에서 제외했다. 인덱스 루프·정렬 결과 단언은 생성 경계/길이 검사/동일 배열 내 동기 조회를 확인했다. 근거가 국소적으로 표현되지 않은 단언은 #131의 개별 현황 및 제거 기준 대상이다. 이번 문서로 코드 예외를 승인하지 않는다.
- [tactics.ts](../../src/engine/tactics.ts)와 [equipmentPreview.ts](../../src/engine/equipmentPreview.ts)는 실제 장착과 가상 장착에 `equipEquipmentOnActor`와 같은 전투·자원 계산을 사용한다. 별도의 규칙 구현을 확인하지 않았다. `stepGame`의 턴별 지역 배열/맵, 브라우저 콘텐츠 캐시, Pixi 가변 객체는 각각 전이, 로딩, 렌더러 수명에 속한다. 엔진에서 전역 RNG나 실시간 시계 호출은 확인되지 않았다.
- 모듈 크기와 테스트 수는 T3 조사 단서다. Vite의 번들 경고만으로 성능 문제를 단정하지 않았다. 문서화된 외부 소비자와 동적 진입점을 포함해 삭제를 정당화할 증거가 부족한 API·의존성은 유지 대상으로 두었다. 대표 트레이스는 이동, 거부, 지연 생성, 저장 복원에 한정되므로 RNG를 소비하는 전투와 전리품은 기존 계약 및 정책 비교로 보완한다.
- 관찰 감사는 위에서 재현한 사건 목록·커서와 기존 시야 계약 범위다. 모든 이벤트에 과거 시점 가시성 메타데이터를 도입하는 광범위한 동작 개편은 이 발견의 해결 범위에 포함하지 않았다. P0는 조사에서 재현되지 않았다.

## 의존 순서

1. #129에서 로더가 보장하는 타입을 고정하고 경계 fixture를 보강한다.
2. #130에서 공개 이벤트 투영과 MCP 수명 경계, 텍스트 지도를 정비한다. 이벤트 목록 변경은 의도된 관찰 버그 수정으로 분리해 검증한다.
3. #131에서 현재 strict/CI를 유지하는 가드레일을 추가하고 기준선과 최종 상태를 비교한다. 타입 검사, 빌드, 전체 계약·Chromium 테스트, 위의 시드 및 정책 배치를 재실행한다. 결과와 잔여 근거를 #127에 연결한다.

## A2 경계 정비

[PR #133](https://github.com/SaehwanPark/gulmasil/pull/133)에서 이벤트 판별자와 필수 페이로드를 저장·기록의 공통 스키마로 옮겼다. 엔진 타입과 로더 결과가 컴파일 시 연결된다. 실제 세션의 유효한 로드와 잘못된 데이터 거부를 검증했다. 현재 층의 가시성 크기 및 저장된 모든 층의 지도·탐색 격자 크기가 일치해야 한다. 공개 스키마 번호는 저장 v7(이전 v6 호환), 탐험 기록 v1을 유지한다.

기존 콘텐츠 정의에서 직접 추론되는 장비 종류와 적 식별자 단언을 제거했다. `qa:loot -- --scenario`는 지원하는 이름만 허용하며, 다섯 브라우저 저장 fixture는 실제 로더의 타입을 사용한다. MCP 테스트는 원본 JSON을 `unknown`으로 받아 금지 필드 부재도 검증한다.

황금의 심연·일곱 성채의 대표 재생은 엔진 버전 표기 제외 후 기준선과 전체 일치했다. 잘못된 QA 시나리오는 종료 코드 2, 지원 시나리오의 축소 검증은 성공했다. 타입 검사, 빌드, 계약 199개, Chromium 31개를 로컬에서 검사했다. Node 22 결과는 [PR 검사](https://github.com/SaehwanPark/gulmasil/pull/133/checks)에 있다.

## A3 상태 소유권과 공개 관찰

[PR #134](https://github.com/SaehwanPark/gulmasil/pull/134)은 공개 사건의 한도를 숨은 적 이동과 분리한다. 공개 사건이 같은 두 상태 중 한쪽에만 숨은 이동 15개를 삽입하면 변경 전 테스트가 실패했다. 변경 후 두 상태의 플레이어 관찰이 같고, 최근 관찰 14개와 종료 기록 15개가 각각 공개 사건으로 채워진다. 내부 원본 로그와 MCP 공개 커서에는 변경이 없다.

세션과 식별자 발급 카운터는 MCP 서버 인스턴스가 소유한다. 두 실제 SDK 인메모리 연결 사이에서 세션 조회와 종료가 격리됨을 확인했다. ASCII 지도 출력은 공개 관찰에서 공유하고 장비 기호는 CLI `/`, MCP `!`를 유지한다. 세 대표 관찰을 반복 렌더링했을 때 좌표 문자열 인덱스를 새로 만드는 후보가 느려 기존 배열 조회 방식으로 통합했다. CLI 표준 출력과 MCP JSON 지도는 기준선과 일치했다.

v1.8.5에서 타입 검사, 빌드, 계약 201개, Chromium 31개가 통과했다. 황금의 심연·일곱 성채 재생 결과는 엔진 버전 표시 제외 후 기준선과 일치했다. `quality-audit-1`의 정책 배치 표준 출력도 기준선과 동일했다. 관찰의 차이는 위 합성 재현 범위에 있으며 게임 상태·턴·RNG·원본 이벤트에 영향이 없다. Node 22 결과는 [PR 검사](https://github.com/SaehwanPark/gulmasil/pull/134/checks)에 있다.

## A4 자동 검사 및 최종 회귀

[PR #135](https://github.com/SaehwanPark/gulmasil/pull/135)은 저장소에 설치된 TypeScript Compiler API로 기존 프로젝트 파일과 유효 타입을 검사한다. `npm run quality`를 로컬 개발 안내와 CI에 연결했다. 기존 strict 옵션과 테스트·도구 포함 범위를 유지하며 가드레일과 문서 작업의 버전은 1.8.5다.

| 확인 범위 | 결과 |
| --- | --- |
| 신규 위반 감지 | 임시 TypeScript 파일로 명시적 `any`, 파싱 결과의 직접 할당·멤버 접근·호출·인수 전달, 타입 축소 단언, 비널 단언, `@ts-nocheck`, 0/false/빈 문자열을 버리는 `\|\|`·`\|\|=` 및 조건식이 실패하는 것을 확인했다. |
| 허용 패턴 | `unknown`에서 스키마 검증, `as const`, `satisfies`, 논리 조건의 OR, `??`, 지시문처럼 보이는 문자열 및 이유가 적힌 테스트의 `@ts-expect-error`가 통과했다. |
| 설정 및 기존 항목 | 임시로 strict 하위 옵션을 끄거나 테스트 파일을 제외하면 실패했다. 존재하지 않는 항목을 기준표에 넣어도 실패했다. 검증 뒤 원본 설정과 기준표를 복원했다. |
| 실제 제품 검증 | `npm run quality`, `npm run typecheck`, `npm test` 201개, `npm run build`, `npm run test:e2e` Chromium 31개가 통과했다. Node 22 결과는 [PR 검사](https://github.com/SaehwanPark/gulmasil/pull/135/checks)에 있다. |
| 대표 재생 | 황금의 심연과 일곱 성채의 상태 해시, RNG/턴, 원본 이벤트, 거부, 복원, CLI/MCP 공개 관찰은 위의 기준선과 일치했다. 숨은 이동만 다른 쌍에서 공개 목록이 같아지는 수정은 별도 계약으로 검증했다. |
| 헤드리스 정책 | `npm run playtest -- --scenario crypt_relic --seeds 1 --prefix quality-audit --max-steps 100`의 출력이 기준선과 같았다. 20회 중 승리 7, 패배 12, 한도 1이며 장기 캠페인 밸런스 전체를 대표하지 않는다. |

### RNG를 소비하는 전투 재생

`golden_abyss`·`warrior`·`qa-p-direct-ga-warrior-1`에서 `e, e, ne, ne, wait, wait, shield_bash:(20,13)`를 실행했다. 스킬 직전 저장을 복원한 세션과 연속 세션의 관찰·이벤트·최종 저장을 비교했다. 기준 SHA와 최종 버전 모두 7턴에 RNG가 `169269237 → 2000835050`으로 변했고, 원본 이벤트는 `skill_used → attacked ×4 → moved` 순서였다. 버전 표시를 제외한 최종 상태 SHA-256은 `74823ba14bc0cb9e629bee024954f802c9a1609f803fe750be185ec6ee6ca2ab`로 같았다.

### 기준표에 남긴 범위

[기준표](code-quality-baseline.tsv)는 파일·규칙·선언/테스트·구문으로 식별하는 위치별 임시 목록이다. 같은 구문의 중복 발생도 횟수로 관리한다. 초기 항목은 비널 단언 460건, 축소 단언 26건, 결측 대체 후보 2건이다. 검사를 건너뛰는 파일이나 디렉터리는 없으며 항목을 고치면 해당 행을 같은 변경에서 제거해야 한다.

| 잔여 항목 | 근거와 제거 조건 |
| --- | --- |
| 반복 또는 인덱스 조회의 비널 단언 | 기존 순차 범위, 검증된 참조, fixture의 처음/마지막 항목 같은 전제를 후보별로 처음 고정했다. 호출부를 바꿀 때 범위가 타입에 드러나는 반복이나 명시적 invariant 검사를 두고 대응 행을 제거한다. |
| 테스트 입력과 타입 축소 단언 | 콘텐츠 저작 계약 테스트의 YAML 편집, 오래된 저장 변형 fixture, UI/도구의 고정 키 테이블과 브라우저 API 경계가 대부분이다. fixture의 실제 생산자를 좁히거나 로더·표준 API로 좁힐 때 해당 행을 제거한다. 남은 단언을 신규 예외로 승인하지 않는다. |
| 표시상 빈 값 대체 | `schema.ts`의 빈 YAML 경로 표시와 `visualRegistry.ts`의 기본 클래스 텍스처 지정은 기존 표시 동작을 보존한다. 표시 계약을 손볼 때 빈 값 처리 의도를 분기에서 드러내고 해당 행을 제거한다. |

자동 검사 범위는 해당 TypeScript 프로젝트의 구문 및 직접적인 타입 흐름이다. 모든 제네릭 내부의 대입 안전성과 임의 타입 가드의 올바름은 별도 리뷰 대상이다. Chromium 외 브라우저, 장기 캠페인 완주 성능, 배포 프로파일링은 이번 수정의 검증 범위 밖이다. Zod 주석과 큰 청크에 대한 기존 빌드 경고는 여전히 표시된다.
