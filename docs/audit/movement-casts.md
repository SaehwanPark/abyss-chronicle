# 3D 모험 이동과 시전 가독성 감사

2026-12-12 · v2.0.0 b2deda9 · npm run quality 통과. 모험의 브라우저 표시 경로를 검사했다. 전투 밸런스와 외부 애셋은 범위 밖이다.

1. [#181](https://github.com/SaehwanPark/gulmasil/issues/181) P1. 모험 travel-1에서 이동을 유지하면 controller.draw의 120ms 보간 후 300ms 주기 중 180ms가 정지한다. crypt.update는 매번 적의 최종 좌표를 쓴다. 예측 이동은 거부된 칸을 보여줄 수 있어 확정된 인접 좌표만 일정 속도로 잇는다. 층 전환, 시야 이탈, 동작 감소에서 잔상을 남기지 않는다.
2. [#182](https://github.com/SaehwanPark/gulmasil/issues/182) P1. 자기 대상이나 빈 바닥 시전에서 rig.particles는 hits가 없어 사라지고 crypt에는 발동 광원이 없다. 화면 전체 섬광은 조준을 방해하므로 공개된 시전과 성공 지점에 국소 빛과 도형을 넣고 중단과 구별한다.

## 확인 결과

[PR #183](https://github.com/SaehwanPark/gulmasil/pull/183)에서 3D 모험만 변경했다. Chromium 960×540에서 travel-1의 W 입력 후 220·300·380ms에 바닥과 벽이 계속 이동하고 crypt-370의 2200·2400·2600ms에 적이 화면 오른쪽에서 다가오는 것을 확인했다. crypt-1728 화염술사 1번 기술은 240ms에 준비 입자, 380ms에 적 앞면과 바닥을 비추는 주황색 빛과 8 피해가 보였다. 동작 감소에서는 새 광원을 생략한다. 기기별 프레임률과 체감 평가는 별도 측정하지 않았다.
