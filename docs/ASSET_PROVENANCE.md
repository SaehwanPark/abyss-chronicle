# 애셋 출처 및 라이선스 기록 (Asset Provenance)

본 문서는 심연록(Abyss Chronicle)에서 사용하는 그래픽 및 오디오 애셋의 출처와 라이선스를 기록합니다.

## 현재 런타임 애셋

| 애셋 ID | 경로 | 생성/출처 | 원저작자 | SPDX 라이선스 | 비고 |
| --- | --- | --- | --- | --- | --- |
| `dcss-cc0-tileset` | `public/assets/dcss/` (36 PNG + `CREDITS.txt`) | [crawl/tiles](https://github.com/crawl/tiles) (`releases/Nov-2015`, commit `a6ea1655db5c044829d9eea19a232fa6fcac87b0`) | DCSS / rltiles Contributors (`ARTISTS.md`) | CC0-1.0 | `TILES_UNDER_UNKNOWN_LICENSE.md` 미포함 검증 완료, 무수정 32×32 PNG |
| `procedural-ui-overlays` | `src/renderer/DungeonCanvas.tsx` | PixiJS Graphics 프로시저럴 2D 오버레이 | Abyss Chronicle Authors | MIT | 경로 미리보기, 호버, 미탐색 영역 |
| `procedural-minimap` | `src/ui/Minimap.tsx` | HTML5 Canvas 2D 프로시저럴 렌더링 | Abyss Chronicle Authors | MIT | 외부 이미지 미사용 |
| `procedural-web-audio` | `src/platform/audio.ts` | Web Audio API 실시간 파형 합성 | Abyss Chronicle Authors | MIT | 외부 오디오 미사용 |

### `dcss-cc0-tileset` 파일 매핑 및 검증

모든 파일은 `crawl/tiles` `releases/Nov-2015`에서 가져왔으며, `TILES_UNDER_UNKNOWN_LICENSE.md`에 포함되지 않은 파일만 선별했습니다.

- **Crypt 바이옴**: `floor/crypt_0.png` (`dngn/floor/crypt10.png`), `floor/crypt_1.png` (`dngn/floor/crypt11.png`), `wall/crypt.png` (`dngn/wall/catacombs0.png`)
- **Fungal Cavern 바이옴**: `floor/fungal_0.png` (`dngn/floor/moss0.png`), `floor/fungal_1.png` (`dngn/floor/moss1.png`), `wall/fungal.png` (`dngn/wall/lair0.png`)
- **Obsidian Sanctum 바이옴**: `floor/obsidian_0.png` (`dngn/floor/crystal_floor0.png`), `floor/obsidian_1.png` (`dngn/floor/crystal_floor1.png`), `wall/obsidian.png` (`dngn/wall/cobalt_stone01.png`)
- **계단·함정·조우·유물**: `dngn/stairs_down.png` (`dngn/gateways/sealed_stairs_down.png`), `dngn/stairs_up.png` (`dngn/gateways/sealed_stairs_up.png`), `dngn/stairs_exit.png` (`dngn/gateways/abyssal_stair.png`), `dngn/fire_trap.png` (`effect/flame0.png`), `dngn/poison_cloud.png` (`effect/cloud_poison0.png`), `dngn/spike_trap.png` (`dngn/traps/spear.png`), `dngn/encounter.png` (`dngn/altars/generic.png`), `item/relic.png` (`item/misc/runes/rune_abyss.png`)
- **플레이어 직업 (4종)**: `actor/warrior.png` (`mon/human.png`), `actor/pyromancer.png` (`mon/deep_elf_mage.png`), `actor/rogue.png` (`mon/deep_elf_master_archer.png`), `actor/paladin.png` (`mon/deep_elf_knight.png`)
- **적·보스 (6종)**: `actor/goblin.png` (`mon/goblin.png`), `actor/goblin_archer.png` (`mon/hobgoblin.png`), `actor/orc.png` (`mon/orc_warrior.png`), `actor/skeleton.png` (`mon/undead/skeletons/skeleton_humanoid_small.png`), `actor/skeleton_mage.png` (`mon/undead/lich.png`), `actor/abyss_warden.png` (`mon/vault_warden.png`)
- **아이템 (9종)**: `item/healing_potion.png` (`item/potion/ruby.png`), `item/greater_healing_potion.png` (`item/potion/i-curing.png`), `item/mana_potion.png` (`item/potion/brilliant_blue.png`), `item/antidote_herb.png` (`item/potion/i-cure-mutation.png`), `item/rusty_dagger.png` (`item/weapon/dagger.png`), `item/iron_sword.png` (`item/weapon/long_sword1.png`), `item/battle_axe.png` (`item/weapon/hand_axe1.png`), `item/leather_armor.png` (`item/armour/leather_armour1.png`), `item/chain_mail.png` (`item/armour/ring_mail1.png`)

## 향후 외부 애셋 도입 원칙

외부 타일셋, 스프라이트, 사운드를 추가할 때는 반드시 아래 항목을 기록한 후 병합합니다.
- 안정적인 애셋 ID, 저장소 경로, 원본 URL 및 리비전/해시, 원저작자, SPDX 라이선스(`CC0-1.0` 또는 `CC-BY-4.0` 권장), 저작자 표시 문구, 수정 여부.
- NC/ND 조건이나 불명확한 라이선스, GPL 코드/독점 상용 게임 리소스는 포함하지 않습니다.
