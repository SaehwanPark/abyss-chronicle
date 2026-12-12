# 굴마실 · Gulmasil

전통적 로그라이크의 전술적 깊이와 현대적인 조작 경험, 데이터 주도형 콘텐츠를 결합하는 오픈소스 브라우저 던전 탐색 RPG.

[English README](README.en.md) · [바로 플레이 (GitHub Pages)](https://saehwanpark.github.io/gulmasil/) · [릴리스](https://github.com/SaehwanPark/gulmasil/releases) · [프로젝트 제안서](docs/PROJECT_PROPOSAL.md) · [개발 지침](AGENTS.md) · [변경 이력](CHANGELOG.md) · [콘텐츠 저작 가이드](docs/CONTENT_AUTHORING.md) · [애셋 출처](docs/ASSET_PROVENANCE.md)

**바로 플레이:** 별도 설치 없이 [GitHub Pages](https://saehwanpark.github.io/gulmasil/)에서 브라우저로 즉시 실행할 수 있습니다. (오프라인 정적 번들은 [Releases](https://github.com/SaehwanPark/gulmasil/releases)에서 내려받을 수 있습니다.)

**현재 상태: v1.31.0 (모험 전술 지도 경계·위험 경고와 다중 사격 확인 개선).** 모달을 닫으면 게임 화면으로 포커스를 돌리고, Tab/Shift+Tab은 열린 모달 안에서 순환합니다. 보스와 주요 장비 조우의 보상 후보는 캠페인 진행 단계와 희귀도를 명시하며, 다섯 직업에 선호 장비 선택지를 제공합니다. 황금의 심연·잊힌 왕국·일곱 성채의 고유 보상은 출처별로 나뉘고, 세 폭풍 활은 관통·장거리·기절 보조 역할로 구분됩니다. 이 보상도 현재 장비 및 런 내 획득·제시 이력을 반영해 시드 결정론적으로 제시하며, 위험 조우 보상은 소환된 적을 모두 쓰러뜨린 뒤 공개합니다. 보류 보상과 이력은 저장·로드를 거쳐 보존됩니다. 현재 장착 상태로 계산한 교체 후 능력치·자원·효과를 확인할 수 있고, 같은 장비 보상은 소지 안내를 표시합니다. 가방과 상점은 소모품·장비 두 섹션으로 정리됩니다. 세 장기 캠페인에서는 명시적으로 장비를 분해하고, 주요 보상을 조각으로 바꾸거나 고정 후보 대장간에서 장비를 제작할 수 있습니다. 검증된 DCSS 32×32 CC0 타일셋(52 PNG), 기본 3구역 12층 캠페인(`deep_campaign`) 및 단기 시나리오와 함께 독립 3대 캠페인(**황금의 심연** `golden_abyss` 20층, **잊힌 왕국** `forgotten_kingdom` 14노드 분기·합류 그래프, **마왕의 일곱 성채** `seven_citadels` 17노드 4/7인장 정복)을 해금 없이 즉시 선택·플레이할 수 있습니다. 5직업, 활 기본 사격(`T`)·광역 타겟팅, 조우 주요 보상 후보·고유 장비 효과, 던전 내 상점·탐험 기록, 헤드리스 CLI/MCP/정책 시뮬레이터를 제공합니다.

탐험 기록(`Shift+H`)은 현재 런과 같은 규칙의 TOP 10을 표시합니다. 이전 규칙의 기록은 목록의 순위 규칙을 바꿔 열 수 있습니다.

**실험판** — 브라우저 주소에 `?mode=adventure`를 붙이면 WebGL 2에서 `travel-1` 전사로 시작합니다. 기본 주소에서는 모드·직업·시나리오·시드를 고릅니다. 모험은 기본 캠페인과 두 단기 시나리오를 지원하며 장기 세 캠페인은 클래식 전용입니다. WASD 이동, 방향키 시점, E 조사, F 근접, T 사격, 숫자 기술, P 정지. [광역 조준](docs/v2/EXPERIENCE.md#casting) 중 Tab으로 전술 지도를 열고 Enter로 확정하거나 Esc로 취소합니다. O 자동 탐색·줍기, R 휴식, Esc 중단. 위협 또는 피해를 감지하면 정지합니다. I로 가방과 기술을 열고 E로 상점·조우를 살핍니다. 정지 중에는 거래·학습·교체가 가능하고, 물약·장착·버리기·조우는 예약 후 P로 재개해 실행합니다. 정지 화면의 도움말·설정에서 키·시야각·감도·동작 감소·타격 효과·음량을 변경할 수 있습니다. 정지 화면이나 보상 선택에서 모험을 저장하고 첫 화면에서 정지 상태로 이어갑니다. 모험 기록은 첫 화면에서 규칙별로 확인합니다. [위험 표시와 비교 화면](docs/audit/v2-signals.md) · [타격 실험실](docs/audit/v2-feel.md) · [화면과 검증](docs/v2/EXPERIENCE.md#crypt) · [v2 모험 모드 확장 제안](docs/v2/README.md) — 기존 클래식 턴제와 공유 코어를 사용하는 1인칭 복셀 실시간 RPG. 첫 공개 모험 MVP에서 v2.0.0.

[모험 정책·지연 감사](docs/audit/v2-clock.md)에서 15개 조합의 완주와 반응 시간에 따른 차이를 확인할 수 있습니다.

## 실행 및 테스트

```bash
npm install
npm run dev        # 브라우저 개발 서버 실행 (Vite)
npm run typecheck  # TypeScript 엄격 타입 검사
npm run quality    # 타입 우회와 안전하지 않은 흐름 검사
npm test           # Vitest 계약 테스트 실행
npm run test:e2e   # Playwright 브라우저 스모크 테스트 실행
npm run build      # 프로덕션 정적 빌드 (dist/)
npm run cli -- --seed abyss-0 --commands "e,e,wait"
npm run experiment:clock -- --seed v2-clock-cli --move e --advance 1200  # 실험: 이동·독립 적 시계
npm run experiment:clock -- --seed v2-melee-13 --before 5000 --target f1-goblin-4 --advance 5200  # 실험: 근접 공격
npm run experiment:clock -- --seed v2-clock-cli --advance 400 --trace '[{"at":0,"command":"submit","intent":{"kind":"move","dir":"e"}},{"at":160,"command":"queue","intent":{"kind":"move","dir":"w"}}]'
npm run experiment:clock -- --scenario crypt_relic --class warrior --seed v2-clock-cli --advance 1200
npm run experiment:clock -- --scenario deep_gauntlet --seed travel-1 --advance 26000 --trace "$(cat tests/fixtures/clock-travel.json)"
npm run mcp        # stdio MCP 서버 실행
npm run qa:loot -- --include-l0-content # 보상/재련 평가 비교
npm run playtest   # 시드 기반 4종 정책 헤드리스 밸런스 시뮬레이션
```

[MCP 가상 시간과 저장](docs/v2/ENGINE.md#experimental-mcp) · `new_run`에서 `mode: "adventure"`를 선택합니다.

## 지향점

DCSS의 그래픽 타일판과 디자인 철학, 디아블로의 직관적인 포인팅 디바이스 조작에서 영감을 얻는다. 게임의 깊이가 아니라 플레이의 불필요한 마찰을 줄이는 것이 목표다.

- 턴제 전술 전투, 절차적 던전 생성, 영구적 죽음, 다양한 캐릭터 빌드.
- 키보드와 포인팅 디바이스의 동등한 지원, 상황별 행동, 안전한 자동 탐색.
- 이산적인 타일 기반 시뮬레이션과 부드러운 스프라이트 이동 및 가벼운 애니메이션.
- 직업, 몬스터, 장비, 능력, 미션, 시나리오 등을 엔진과 분리한 데이터 중심 설계.
- 출처와 라이선스가 명확한 CC0 및 CC-BY 그래픽·사운드 애셋의 적극적 재사용.
- 브라우저 기반 로컬 싱글플레이, 재현 가능한 헤드리스 및 MCP 기반 테스트 플레이.

## 개발 참여

첫 목표는 범용 게임 엔진이 아니라 작더라도 완결된 던전 탐색 경험이다. 개발은 검증 가능한 수직 슬라이스 단위로 진행한다.

- [프로젝트 제안서](docs/PROJECT_PROPOSAL.md): 컨셉, 디자인, 아키텍처, 기술 스택, 로드맵, 평가 기준.
- [AGENTS.md](AGENTS.md): 개발 계약, 테스트 및 자율 개발 워크플로.
- [GitHub Issues](https://github.com/SaehwanPark/gulmasil/issues): 버그 제보 및 기능 제안.
- [Pull requests](https://github.com/SaehwanPark/gulmasil/pulls): 구현 및 의사결정 기록.

## 라이선스

프로젝트 자체 코드와 문서는 별도 명시가 없는 한 [MIT License](LICENSE)를 따른다. 외부 애셋과 의존성에는 각각의 라이선스가 적용되며, 사용 전에 출처 및 저작자 표시를 기록한다. DCSS 및 디아블로는 디자인 참고 대상이며 본 프로젝트는 독립적인 개발 프로젝트다.
