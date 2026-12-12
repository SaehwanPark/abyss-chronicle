# 이동과 시전 가독성 감사

2026-12-12 · v2.0.0 b2deda9 · npm run quality 통과. 브라우저 표시 경로를 검사했다. 전투 밸런스와 외부 애셋은 범위 밖이다.

1. [#181](https://github.com/SaehwanPark/gulmasil/issues/181) P1. 모험 travel-1에서 이동을 유지하면 controller.draw의 120ms 보간 후 300ms 주기 중 180ms가 정지한다. crypt.update는 매번 적의 최종 좌표를 쓴다. 클래식 DungeonCanvas의 수동 이동은 매 칸 끝에서 속도가 0에 수렴한다. 예측 이동은 거부된 칸을 보여줄 수 있어 확정된 인접 좌표만 일정 속도로 잇는다. 층 전환, 시야 이탈, 동작 감소에서 잔상을 남기지 않는다.
2. [#182](https://github.com/SaehwanPark/gulmasil/issues/182) P1. 자기 대상이나 빈 바닥 시전에서 rig.particles는 hits가 없어 사라지고 crypt에는 발동 광원이 없다. 클래식도 skill_used를 그리지 않는다. 화면 전체 섬광은 조준을 방해하므로 공개된 시전과 성공 지점에 국소 빛과 도형을 넣고 중단과 구별한다.
