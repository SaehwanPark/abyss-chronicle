# 애셋 출처 및 라이선스 기록 (Asset Provenance)

본 문서는 심연록(Abyss Chronicle)에서 사용하는 그래픽 및 오디오 애셋의 출처와 라이선스를 기록합니다.

## 현재 런타임 애셋 (v1.0.0)

현재 공개 MVP 버전은 외부 바이너리 애셋을 포함하지 않으며, 모든 타일·캐릭터 그래픽과 효과음은 프로젝트 자체 코드로 프로시저럴 생성됩니다.

| 애셋 ID | 경로 | 생성 방식 | 원저작자 | SPDX 라이선스 | 비고 |
| --- | --- | --- | --- | --- | --- |
| `procedural-dungeon-tiles` | `src/renderer/DungeonCanvas.tsx` | PixiJS Graphics 프로시저럴 2D 픽셀 렌더링 | Abyss Chronicle Authors | MIT | 외부 이미지 미사용 |
| `procedural-minimap` | `src/ui/Minimap.tsx` | HTML5 Canvas 2D 프로시저럴 렌더링 | Abyss Chronicle Authors | MIT | 외부 이미지 미사용 |
| `procedural-web-audio` | `src/platform/audio.ts` | Web Audio API 실시간 파형 합성 | Abyss Chronicle Authors | MIT | 외부 오디오 미사용 |

## 향후 외부 애셋 도입 원칙

외부 타일셋, 스프라이트, 사운드를 추가할 때는 반드시 아래 항목을 기록한 후 병합합니다.
- 안정적인 애셋 ID, 저장소 경로, 원본 URL 및 리비전/해시, 원저작자, SPDX 라이선스(`CC0-1.0` 또는 `CC-BY-4.0` 권장), 저작자 표시 문구, 수정 여부.
- NC/ND 조건이나 불명확한 라이선스, GPL 코드/독점 상용 게임 리소스는 포함하지 않습니다.
