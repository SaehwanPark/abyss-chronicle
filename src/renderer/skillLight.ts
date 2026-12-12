/** 양쪽 화면에서 쓰는 장식 색상. 피해 속성이나 상태 판정을 나타내지 않는다. */
export function skillTint(id: string): number {
  switch (id) {
    case 'firebolt': case 'flame_nova': case 'ember_lance': case 'cinder_storm': case 'inferno_blast':
      return 0xff6425;
    case 'poison_dart': case 'viper_fang': case 'acid_flask':
      return 0x9cf53d;
    case 'holy_smite': case 'radiant_strike': case 'sanctuary_aegis': case 'judgment_hammer': case 'divine_renewal':
      return 0xffdb54;
    case 'iron_guard': case 'arcane_barrier': case 'shield_bash': case 'shield_throw':
      return 0x57deff;
    default: return 0xcb97ff;
  }
}
