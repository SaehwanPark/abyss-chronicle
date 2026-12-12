---
name: gulmasil-headless-playtest
description: 굴마실(Gulmasil)의 게임플레이 결함을 시드 트레이스·큐레이팅된 조우로 재현하거나, 플레이어 동등 CLI·MCP 플레이테스트로 전술과 밸런스를 평가할 때 사용합니다.
---

# 헤드리스 재현과 비교

[실행 예시](../../../README.md#실행-및-테스트)와 [평가 기준](../../../docs/PROJECT_PROPOSAL.md#8-평가-지표를-플레이어-경험으로-해석하기)을 참고합니다.

- 클래식은 `.agents/check.sh replay classic --seed abyss-0 --commands "e,e,wait"`, 모험은 `.agents/check.sh replay adventure --scenario deep_gauntlet --seed travel-1 --advance 26000 --trace "$(cat tests/fixtures/clock-travel.json)"`에서 시작할 수 있습니다. 같은 인자로 두 번 실행해 표준 출력이 일치할 때만 한 번 출력합니다. 내부 상태와 중간 이벤트는 별도 계약 테스트로 확인합니다.
- [모험 MCP](../../../docs/v2/ENGINE.md#모험-mcp)는 advance_time의 절대 targetMs와 실제 도달 시각을 구분합니다. get_events 커서는 공개 이벤트 수 기준이며 현재 위치·위협은 최신 관찰로 판단합니다.
- 격리된 세션에서 엔진·콘텐츠 버전, 시드·시나리오·직업·시작 fixture와 거부 포함 명령열을 보존합니다. 시간·이벤트·관찰·종료의 첫 분기를 찾아 축소·재실행하고 수정 후 원본과 인접 유효 경로를 확인합니다.
- 비교는 같은 시작 조건·시드에 정책·난수·지연·중단 조건을 고정합니다. 결정을 설명할 때는 조우, 빈도에는 제한된 시드 배치를 쓰고 미지원 결정에서 멈춥니다. 공개 관찰과 행동 유도만 사용하고 특권 진단은 분리합니다.
- 안전한 기본 경로와 고위험 최적화 경로를 구분합니다. 쌍별 결과·효과 크기·성공과 실패·정책 한계를 후퇴, 왕복, 소모품 타이밍, 지배적 선택과 기본 승리 강요 여부에 연결합니다.
- [확장 캠페인](../../../docs/campaign-expansion/VALIDATION.md)의 곁길은 진입·목표 접근·귀환·입구 이후 진행을 확인합니다. 전리품은 `npm run qa:loot -- --include-l0-content`로 비교하고 `--seed-tag`로 기존 시드와 새 홀드아웃을 구분합니다.
