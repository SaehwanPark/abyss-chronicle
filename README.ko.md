# 심연록 · Abyss Chronicle

전통적 로그라이크의 전술적 깊이와 현대적인 조작 경험, 데이터 주도형 콘텐츠를 결합하는 오픈소스 브라우저 던전 탐색 RPG.

[English README](README.md) · [프로젝트 제안서](docs/PROJECT_PROPOSAL.md) · [개발 지침](AGENTS.md) · [변경 이력](CHANGELOG.md) · [콘텐츠 저작 가이드](docs/CONTENT_AUTHORING.md) · [애셋 출처](docs/ASSET_PROVENANCE.md)

**현재 상태: v1.1.0 (Post-MVP Polish).** 검증된 DCSS 32×32 CC0 타일셋, 턴별 연속 이동 및 전투 애니메이션, 레벨업 HP/MP/STA 완전 회복, 4종 직업, 3종 바이옴, YAML 기반 스킬/상태 이상/시나리오/선택적 조우, Web Audio 효과음, 미니맵, 브라우저 저장/불러오기 및 헤드리스 CLI/MCP/정책 시뮬레이터를 제공합니다.

## 실행 및 테스트

```bash
npm install
npm run dev        # 브라우저 개발 서버 실행 (Vite)
npm run typecheck  # TypeScript 엄격 타입 검사
npm test           # Vitest 계약 테스트 실행
npm run test:e2e   # Playwright 브라우저 스모크 테스트 실행
npm run build      # 프로덕션 정적 빌드 (dist/)
npm run cli -- --seed abyss-0 --commands "e,e,wait"
npm run mcp        # stdio MCP 서버 실행
npm run playtest   # 시드 기반 4종 정책 헤드리스 밸런스 시뮬레이션
```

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
- [GitHub Issues](https://github.com/SaehwanPark/abyss-chronicle/issues): 버그 제보 및 기능 제안.
- [Pull requests](https://github.com/SaehwanPark/abyss-chronicle/pulls): 구현 및 의사결정 기록.

## 라이선스

프로젝트 자체 코드와 문서는 별도 명시가 없는 한 [MIT License](LICENSE)를 따른다. 외부 애셋과 의존성에는 각각의 라이선스가 적용되며, 사용 전에 출처 및 저작자 표시를 기록한다. DCSS 및 디아블로는 디자인 참고 대상이며 본 프로젝트는 독립적인 개발 프로젝트다.
