import type {
  AffixDefinition,
  ContentItemDefinition,
  ContentPack,
  MajorRewardOption,
} from '../content/schema.ts';
import { nextFloat, nextInt, type RngState } from './rng.ts';
import type { ItemInstance, ItemRarity } from './types.ts';

export const RARITY_LABELS: Record<ItemRarity, string> = {
  common: '일반',
  magic: '마법',
  rare: '희귀',
  unique: '고유',
};

export interface EquipmentComparison {
  readonly attackDiff: number;
  readonly meleePowerDiff: number;
  readonly rangedPowerDiff: number;
  readonly spellPowerDiff: number;
  readonly strDiff: number;
  readonly dexDiff: number;
  readonly intDiff: number;
  readonly defenseDiff: number;
  readonly maxHpDiff: number;
  readonly maxManaDiff: number;
  readonly maxStaminaDiff: number;
  readonly poisonResistDiff: number;
  readonly fireResistDiff: number;
  readonly specialNotes: readonly string[];
}

/** 기본 정의에서 일반(common) 아이템 인스턴스를 생성합니다. */
export function createBaseItemInstance(
  def: ContentItemDefinition,
  instanceId: string,
): ItemInstance {
  return {
    id: instanceId,
    defId: def.id,
    name: def.name,
    kind: def.kind,
    weaponType: def.weaponType,
    armorWeight: def.armorWeight,
    range: def.range,
    rarity: def.isUnique ? 'unique' : 'common',
    healAmount: def.healAmount,
    manaAmount: def.manaAmount,
    cleansesStatuses: def.cleansesStatuses,
    attackBonus: def.attackBonus,
    meleePowerBonus: def.meleePowerBonus,
    rangedPowerBonus: def.rangedPowerBonus,
    spellPowerBonus: def.spellPowerBonus,
    strBonus: def.strBonus,
    dexBonus: def.dexBonus,
    intBonus: def.intBonus,
    defenseBonus: def.defenseBonus,
    maxHpBonus: def.maxHpBonus,
    maxManaBonus: def.maxManaBonus,
    maxStaminaBonus: def.maxStaminaBonus,
    onHitStatusId: def.onHitStatusId,
    onHitStatusDuration: def.onHitStatusDuration,
    onHitStatusChance: def.onHitStatusChance,
    onKillHealHp: def.onKillHealHp,
    onKillGainMana: def.onKillGainMana,
    poisonResist: def.poisonResist,
    fireResist: def.fireResist,
    extraMeleeHit: def.extraMeleeHit,
    shootPierceCount: def.shootPierceCount,
    aoeRadiusBonus: def.aoeRadiusBonus,
    description: def.description,
  };
}

function pickWeightedAffix(
  initialRng: RngState,
  candidates: readonly AffixDefinition[],
): { readonly affix: AffixDefinition | null; readonly nextRng: RngState } {
  if (candidates.length === 0) {
    return { affix: null, nextRng: initialRng };
  }
  const totalWeight = candidates.reduce((acc, a) => acc + a.weight, 0);
  if (totalWeight <= 0) {
    return { affix: null, nextRng: initialRng };
  }
  const roll = nextInt(initialRng, 1, totalWeight);
  let cursor = 0;
  for (const cand of candidates) {
    cursor += cand.weight;
    if (roll.value <= cursor) {
      return { affix: cand, nextRng: roll.next };
    }
  }
  return { affix: candidates[candidates.length - 1]!, nextRng: roll.next };
}

function rollRangeOrFlat(
  initialRng: RngState,
  flat: number | undefined,
  range: readonly [number, number] | undefined,
): { readonly value: number; readonly nextRng: RngState } {
  if (range) {
    const res = nextInt(initialRng, range[0], range[1]);
    return { value: res.value, nextRng: res.next };
  }
  return { value: flat ?? 0, nextRng: initialRng };
}

interface WeaponPowerContributions {
  readonly melee: number;
  readonly ranged: number;
  readonly spell: number;
}

function weaponPowerContributions(
  item:
    | Pick<
        ItemInstance,
        | 'weaponType'
        | 'attackBonus'
        | 'meleePowerBonus'
        | 'rangedPowerBonus'
        | 'spellPowerBonus'
      >
    | null,
): WeaponPowerContributions {
  if (!item) return { melee: 0, ranged: 0, spell: 0 };
  return {
    melee:
      item.weaponType === 'bow' || item.weaponType === 'staff'
        ? (item.meleePowerBonus ?? 0)
        : (item.meleePowerBonus ?? item.attackBonus ?? 0),
    ranged:
      item.weaponType === 'bow'
        ? (item.rangedPowerBonus ?? item.attackBonus ?? 0)
        : (item.rangedPowerBonus ?? 0),
    spell:
      item.weaponType === 'staff'
        ? (item.spellPowerBonus ?? item.attackBonus ?? 0)
        : (item.spellPowerBonus ?? 0),
  };
}

function primaryWeaponPower(item: ItemInstance | null): number {
  const powers = weaponPowerContributions(item);
  if (item?.weaponType === 'bow') return powers.ranged;
  if (item?.weaponType === 'staff') return powers.spell;
  return powers.melee;
}

function formatItemDescription(
  item: Omit<ItemInstance, 'description'>,
  content: ContentPack,
): string {
  const parts: string[] = [];
  const powers = weaponPowerContributions(item);
  if (item.weaponType === 'bow') {
    if (powers.ranged) parts.push(`원거리 위력 +${powers.ranged}`);
    if (item.range) parts.push(`사거리 ${item.range}`);
  } else if (item.weaponType === 'staff') {
    if (powers.spell) parts.push(`주문 위력 +${powers.spell}`);
  } else {
    if (powers.melee) parts.push(`근접 위력 +${powers.melee}`);
  }
  if (item.strBonus) parts.push(`힘 +${item.strBonus}`);
  if (item.dexBonus) parts.push(`민첩 +${item.dexBonus}`);
  if (item.intBonus) parts.push(`지능 +${item.intBonus}`);
  if (item.defenseBonus) parts.push(`방어 +${item.defenseBonus}`);
  if (item.maxHpBonus) parts.push(`최대 HP +${item.maxHpBonus}`);
  if (item.maxManaBonus) parts.push(`최대 MP +${item.maxManaBonus}`);
  if (item.maxStaminaBonus) parts.push(`최대 ST +${item.maxStaminaBonus}`);
  if (item.poisonResist) parts.push(`독 저항 +${item.poisonResist}`);
  if (item.fireResist) parts.push(`화염 저항 +${item.fireResist}`);
  if (item.onHitStatusId) {
    const statusName =
      content.statuses.get(item.onHitStatusId)?.name ?? item.onHitStatusId;
    const pct = Math.round((item.onHitStatusChance ?? 1) * 100);
    parts.push(
      `적중 시 ${pct}% ${statusName}(${item.onHitStatusDuration ?? 2}턴)`,
    );
  }
  if (item.onKillHealHp) parts.push(`처치 시 HP +${item.onKillHealHp}`);
  if (item.onKillGainMana) parts.push(`처치 시 MP +${item.onKillGainMana}`);
  if (item.extraMeleeHit) parts.push(`근접 부가 타격 +${item.extraMeleeHit}회`);
  if (item.shootPierceCount) parts.push(`사격 관통 +${item.shootPierceCount}`);
  if (item.aoeRadiusBonus) parts.push(`광역 반경 +${item.aoeRadiusBonus}`);
  return parts.length > 0 ? parts.join(', ') : '기본 장비';
}

/**
 * 시드 기반 RNG로 장비 인스턴스(희귀도·접두/접미 옵션·수치)를 확정 생성합니다.
 * 소비 아이템은 기본 인스턴스로 생성됩니다.
 */
export function rollEquipmentInstance(
  initialRng: RngState,
  content: ContentPack,
  def: ContentItemDefinition,
  depth: number,
  instanceId: string,
  forcedRarity?: ItemRarity,
): { readonly item: ItemInstance; readonly nextRng: RngState } {
  if (def.kind === 'consumable') {
    return {
      item: createBaseItemInstance(def, instanceId),
      nextRng: initialRng,
    };
  }

  let rng = initialRng;
  let rarity: ItemRarity = forcedRarity ?? 'common';
  if (!forcedRarity) {
    const roll = nextFloat(rng);
    rng = roll.next;
    if (roll.value < 0.1) {
      rarity = 'rare';
    } else if (roll.value < 0.45) {
      rarity = 'magic';
    } else {
      rarity = 'common';
    }
  }

  const compatible = [...content.affixes.values()].filter(
    (a) =>
      a.minDepth <= depth &&
      a.appliesTo.includes(def.kind as 'weapon' | 'armor') &&
      (!a.weaponTypes || (def.weaponType && a.weaponTypes.includes(def.weaponType))),
  );
  const prefixes = compatible.filter((a) => a.slot === 'prefix');
  const suffixes = compatible.filter((a) => a.slot === 'suffix');

  const chosen: AffixDefinition[] = [];
  if (rarity === 'magic') {
    const pickPrefixFirst = nextFloat(rng);
    rng = pickPrefixFirst.next;
    const primaryPool =
      pickPrefixFirst.value < 0.5 && prefixes.length > 0
        ? prefixes
        : suffixes.length > 0
          ? suffixes
          : prefixes;
    const picked = pickWeightedAffix(rng, primaryPool);
    rng = picked.nextRng;
    if (picked.affix) chosen.push(picked.affix);
  } else if (rarity === 'rare') {
    const pickedPrefix = pickWeightedAffix(rng, prefixes);
    rng = pickedPrefix.nextRng;
    if (pickedPrefix.affix) chosen.push(pickedPrefix.affix);

    const eligibleSuffixes = suffixes.filter(
      (s) =>
        !pickedPrefix.affix?.exclusiveGroup ||
        s.exclusiveGroup !== pickedPrefix.affix.exclusiveGroup,
    );
    const pickedSuffix = pickWeightedAffix(rng, eligibleSuffixes);
    rng = pickedSuffix.nextRng;
    if (pickedSuffix.affix) chosen.push(pickedSuffix.affix);
  }

  if (chosen.length === 0 && rarity !== 'unique') {
    rarity = 'common';
  }

  let attackBonus = def.attackBonus ?? 0;
  let meleePowerBonus =
    def.meleePowerBonus ??
    (def.weaponType === 'melee' || def.weaponType === 'dagger'
      ? attackBonus
      : 0);
  let rangedPowerBonus =
    def.rangedPowerBonus ?? (def.weaponType === 'bow' ? attackBonus : 0);
  let spellPowerBonus =
    def.spellPowerBonus ?? (def.weaponType === 'staff' ? attackBonus : 0);
  let affixLegacyPowerBonus = 0;
  let strBonus = def.strBonus ?? 0;
  let dexBonus = def.dexBonus ?? 0;
  let intBonus = def.intBonus ?? 0;
  let defenseBonus = def.defenseBonus ?? 0;
  let maxHpBonus = def.maxHpBonus ?? 0;
  let maxManaBonus = def.maxManaBonus ?? 0;
  let maxStaminaBonus = def.maxStaminaBonus ?? 0;
  let poisonResist = def.poisonResist ?? 0;
  let fireResist = def.fireResist ?? 0;
  let onKillHealHp = def.onKillHealHp ?? 0;
  let onKillGainMana = def.onKillGainMana ?? 0;
  let onHitStatusId: string | undefined = def.onHitStatusId;
  let onHitStatusDuration: number | undefined = def.onHitStatusDuration;
  let onHitStatusChance: number | undefined = def.onHitStatusChance;

  for (const affix of chosen) {
    const atkRoll = rollRangeOrFlat(rng, affix.attackBonus, affix.attackBonusRange);
    rng = atkRoll.nextRng;
    attackBonus += atkRoll.value;
    affixLegacyPowerBonus += atkRoll.value;

    meleePowerBonus += affix.meleePowerBonus ?? 0;
    rangedPowerBonus += affix.rangedPowerBonus ?? 0;
    spellPowerBonus += affix.spellPowerBonus ?? 0;
    strBonus += affix.strBonus ?? 0;
    dexBonus += affix.dexBonus ?? 0;
    intBonus += affix.intBonus ?? 0;

    const defRoll = rollRangeOrFlat(
      rng,
      affix.defenseBonus,
      affix.defenseBonusRange,
    );
    rng = defRoll.nextRng;
    defenseBonus += defRoll.value;

    const hpRoll = rollRangeOrFlat(rng, affix.maxHpBonus, affix.maxHpBonusRange);
    rng = hpRoll.nextRng;
    maxHpBonus += hpRoll.value;

    maxManaBonus += affix.maxManaBonus ?? 0;
    maxStaminaBonus += affix.maxStaminaBonus ?? 0;
    poisonResist += affix.poisonResist ?? 0;
    fireResist += affix.fireResist ?? 0;
    onKillHealHp += affix.onKillHealHp ?? 0;
    onKillGainMana += affix.onKillGainMana ?? 0;

    if (affix.onHitStatusId && !onHitStatusId) {
      onHitStatusId = affix.onHitStatusId;
      onHitStatusDuration = affix.onHitStatusDuration;
      onHitStatusChance = affix.onHitStatusChance;
    }
  }

  if (def.kind === 'weapon' && affixLegacyPowerBonus > 0) {
    if (def.weaponType === 'bow') rangedPowerBonus += affixLegacyPowerBonus;
    else if (def.weaponType === 'staff') spellPowerBonus += affixLegacyPowerBonus;
    else meleePowerBonus += affixLegacyPowerBonus;
  }

  const prefixName = chosen.find((a) => a.slot === 'prefix')?.name;
  const suffixName = chosen.find((a) => a.slot === 'suffix')?.name;
  let displayName = def.name;
  if (prefixName) displayName = `${prefixName} ${displayName}`;
  if (suffixName) displayName = `${displayName} (${suffixName})`;

  const baseObj: Omit<ItemInstance, 'description'> = {
    id: instanceId,
    defId: def.id,
    name: displayName,
    kind: def.kind,
    weaponType: def.weaponType,
    armorWeight: def.armorWeight,
    range: def.range,
    rarity,
    affixIds: chosen.map((a) => a.id),
    attackBonus: attackBonus > 0 ? attackBonus : undefined,
    meleePowerBonus: meleePowerBonus > 0 ? meleePowerBonus : undefined,
    rangedPowerBonus: rangedPowerBonus > 0 ? rangedPowerBonus : undefined,
    spellPowerBonus: spellPowerBonus > 0 ? spellPowerBonus : undefined,
    strBonus: strBonus > 0 ? strBonus : undefined,
    dexBonus: dexBonus > 0 ? dexBonus : undefined,
    intBonus: intBonus > 0 ? intBonus : undefined,
    defenseBonus: defenseBonus > 0 ? defenseBonus : undefined,
    maxHpBonus: maxHpBonus > 0 ? maxHpBonus : undefined,
    maxManaBonus: maxManaBonus > 0 ? maxManaBonus : undefined,
    maxStaminaBonus: maxStaminaBonus > 0 ? maxStaminaBonus : undefined,
    poisonResist: poisonResist > 0 ? poisonResist : undefined,
    fireResist: fireResist > 0 ? fireResist : undefined,
    onKillHealHp: onKillHealHp > 0 ? onKillHealHp : undefined,
    onKillGainMana: onKillGainMana > 0 ? onKillGainMana : undefined,
    onHitStatusId,
    onHitStatusDuration,
    onHitStatusChance,
  };

  return {
    item: {
      ...baseObj,
      description: formatItemDescription(baseObj, content),
    },
    nextRng: rng,
  };
}

function itemMeleeContrib(item: ItemInstance | null): number {
  if (!item) return 0;
  return weaponPowerContributions(item).melee + Math.floor((item.strBonus ?? 0) / 2);
}

function itemRangedContrib(item: ItemInstance | null): number {
  if (!item) return 0;
  const heavyPenalty = item.armorWeight === 'heavy' ? 2 : 0;
  return (
    weaponPowerContributions(item).ranged +
    Math.floor((item.dexBonus ?? 0) / 2) -
    heavyPenalty
  );
}

function itemSpellContrib(item: ItemInstance | null): number {
  if (!item) return 0;
  const heavyPenalty = item.armorWeight === 'heavy' ? 2 : 0;
  return (
    weaponPowerContributions(item).spell +
    Math.floor((item.intBonus ?? 0) / 2) -
    heavyPenalty
  );
}

/** 후보 장비를 현재 장착 장비와 비교해 수치 차이와 특수 효과 요약을 반환합니다. */
export function compareEquipment(
  candidate: ItemInstance,
  equipped: ItemInstance | null,
): EquipmentComparison {
  const attackDiff = primaryWeaponPower(candidate) - primaryWeaponPower(equipped);
  const meleePowerDiff = itemMeleeContrib(candidate) - itemMeleeContrib(equipped);
  const rangedPowerDiff = itemRangedContrib(candidate) - itemRangedContrib(equipped);
  const spellPowerDiff = itemSpellContrib(candidate) - itemSpellContrib(equipped);
  const strDiff = (candidate.strBonus ?? 0) - (equipped?.strBonus ?? 0);
  const dexDiff = (candidate.dexBonus ?? 0) - (equipped?.dexBonus ?? 0);
  const intDiff = (candidate.intBonus ?? 0) - (equipped?.intBonus ?? 0);
  const defenseDiff =
    (candidate.defenseBonus ?? 0) - (equipped?.defenseBonus ?? 0);
  const maxHpDiff = (candidate.maxHpBonus ?? 0) - (equipped?.maxHpBonus ?? 0);
  const maxManaDiff =
    (candidate.maxManaBonus ?? 0) - (equipped?.maxManaBonus ?? 0);
  const maxStaminaDiff =
    (candidate.maxStaminaBonus ?? 0) - (equipped?.maxStaminaBonus ?? 0);
  const poisonResistDiff =
    (candidate.poisonResist ?? 0) - (equipped?.poisonResist ?? 0);
  const fireResistDiff =
    (candidate.fireResist ?? 0) - (equipped?.fireResist ?? 0);

  const specialNotes: string[] = [];
  if (candidate.weaponType && candidate.weaponType !== equipped?.weaponType) {
    const label =
      candidate.weaponType === 'bow'
        ? `원거리 활(사거리 ${candidate.range ?? 5})`
        : candidate.weaponType === 'staff'
          ? '주문 지팡이'
          : candidate.weaponType === 'dagger'
            ? '경량 단검(STR/DEX)'
            : '근접 무기';
    specialNotes.push(`무기 유형: ${label}`);
  }
  if (candidate.armorWeight === 'heavy' && equipped?.armorWeight !== 'heavy') {
    specialNotes.push('중갑 페널티: 원거리/주문 위력 -2');
  } else if (
    candidate.armorWeight &&
    candidate.armorWeight !== 'heavy' &&
    equipped?.armorWeight === 'heavy'
  ) {
    specialNotes.push('중갑 페널티 해제: 원거리/주문 위력 +2');
  }
  if (candidate.onHitStatusId && candidate.onHitStatusId !== equipped?.onHitStatusId) {
    specialNotes.push(`적중 효과 추가: ${candidate.onHitStatusId}`);
  } else if (!candidate.onHitStatusId && equipped?.onHitStatusId) {
    specialNotes.push(`적중 효과 상실: ${equipped.onHitStatusId}`);
  }
  if ((candidate.onKillHealHp ?? 0) !== (equipped?.onKillHealHp ?? 0)) {
    const d = (candidate.onKillHealHp ?? 0) - (equipped?.onKillHealHp ?? 0);
    specialNotes.push(`처치 시 HP ${d > 0 ? `+${d}` : d}`);
  }
  if ((candidate.onKillGainMana ?? 0) !== (equipped?.onKillGainMana ?? 0)) {
    const d = (candidate.onKillGainMana ?? 0) - (equipped?.onKillGainMana ?? 0);
    specialNotes.push(`처치 시 MP ${d > 0 ? `+${d}` : d}`);
  }
  if ((candidate.extraMeleeHit ?? 0) !== (equipped?.extraMeleeHit ?? 0)) {
    const d = (candidate.extraMeleeHit ?? 0) - (equipped?.extraMeleeHit ?? 0);
    specialNotes.push(`근접 부가 타격 ${d > 0 ? `+${d}` : d}`);
  }
  if ((candidate.shootPierceCount ?? 0) !== (equipped?.shootPierceCount ?? 0)) {
    const d = (candidate.shootPierceCount ?? 0) - (equipped?.shootPierceCount ?? 0);
    specialNotes.push(`사격 관통 ${d > 0 ? `+${d}` : d}`);
  }
  if ((candidate.aoeRadiusBonus ?? 0) !== (equipped?.aoeRadiusBonus ?? 0)) {
    const d = (candidate.aoeRadiusBonus ?? 0) - (equipped?.aoeRadiusBonus ?? 0);
    specialNotes.push(`광역 반경 ${d > 0 ? `+${d}` : d}`);
  }

  return {
    attackDiff,
    meleePowerDiff,
    rangedPowerDiff,
    spellPowerDiff,
    strDiff,
    dexDiff,
    intDiff,
    defenseDiff,
    maxHpDiff,
    maxManaDiff,
    maxStaminaDiff,
    poisonResistDiff,
    fireResistDiff,
    specialNotes,
  };
}

/** 아이템의 정수 구매 가격을 계산합니다. */
export function getItemBuyPrice(item: ItemInstance): number {
  if (item.kind === 'consumable') {
    if (item.defId === 'greater_healing_potion') return 45;
    if (item.defId === 'antidote_herb') return 20;
    return 25;
  }
  const powers = weaponPowerContributions(item);
  const baseValue =
    60 +
    (powers.melee + powers.ranged + powers.spell) * 12 +
    (item.defenseBonus ?? 0) * 15 +
    (item.maxHpBonus ?? 0) * 4 +
    (item.maxManaBonus ?? 0) * 4 +
    (item.maxStaminaBonus ?? 0) * 4 +
    (item.onKillHealHp ?? 0) * 10 +
    (item.onKillGainMana ?? 0) * 10 +
    (item.poisonResist ?? 0) * 10 +
    (item.fireResist ?? 0) * 10 +
    (item.onHitStatusId ? 25 : 0);
  const mult =
    item.rarity === 'unique'
      ? 2.0
      : item.rarity === 'rare'
        ? 1.5
        : item.rarity === 'magic'
          ? 1.25
          : 1.0;
  return Math.max(15, Math.round(baseValue * mult));
}

/** 아이템의 정수 판매 가격을 계산합니다 (항상 구매가보다 낮음). */
export function getItemSellPrice(item: ItemInstance): number {
  const buy = getItemBuyPrice(item);
  return Math.max(1, Math.min(buy - 1, Math.floor(buy * 0.4)));
}

function isClassPreferredItem(def: ContentItemDefinition, classId: string): boolean {
  if (def.kind === 'consumable') return true;
  if (def.kind === 'weapon') {
    if (classId === 'ranger') return def.weaponType === 'bow';
    if (classId === 'pyromancer') return def.weaponType === 'staff';
    if (classId === 'rogue') return def.weaponType === 'dagger' || def.weaponType === 'bow';
    return def.weaponType === 'melee' || def.weaponType === 'dagger';
  }
  if (def.kind === 'armor') {
    if (classId === 'pyromancer') return def.armorWeight === 'robe' || def.armorWeight === 'light';
    if (classId === 'ranger' || classId === 'rogue') return def.armorWeight !== 'heavy';
    return true;
  }
  return false;
}

/** 주요 보상 정의의 희귀도와 해당 공급 단계로 최종 아이템 인스턴스를 확정합니다. */
export function createMajorRewardInstance(
  initialRng: RngState,
  content: ContentPack,
  def: ContentItemDefinition,
  progressionStage: number,
  instanceId: string,
  rarity: ItemRarity,
): { readonly item: ItemInstance; readonly nextRng: RngState } {
  if (rarity === 'unique') {
    return {
      item: createBaseItemInstance(def, instanceId),
      nextRng: initialRng,
    };
  }
  return rollEquipmentInstance(
    initialRng,
    content,
    def,
    progressionStage,
    instanceId,
    rarity,
  );
}

/**
 * 주요 보상 풀에서 시드 결정론적으로 최대 count(2~3)개 후보를 선택합니다.
 * 풀에 현재 직업에 적합한 후보가 있으면 최소 1개를 우선 보장합니다.
 */
export function selectMajorRewardCandidates(params: {
  readonly rng: RngState;
  readonly content: ContentPack;
  readonly poolIds?: readonly string[] | undefined;
  readonly majorRewardOptions?: readonly MajorRewardOption[] | undefined;
  readonly progressionStage: number;
  readonly count: number;
  readonly classId: string;
  readonly idPrefix: string;
}): { readonly choices: ItemInstance[]; readonly nextRng: RngState } {
  let nextRng = params.rng;
  const candidates: Array<{
    readonly def: ContentItemDefinition;
    readonly rarity: ItemRarity;
  }> = params.majorRewardOptions
    ? params.majorRewardOptions
        .flatMap((option) => {
          const def = params.content.items.get(option.itemId);
          if (
            option.minStage > params.progressionStage ||
            !def ||
            (!def.isUnique && def.minDepth > params.progressionStage)
          ) {
            return [];
          }
          return [{ def, rarity: option.rarity }];
        })
    : (params.poolIds ?? [])
        .flatMap((id) => {
          const def = params.content.items.get(id);
          if (!def) return [];
          return [{ def, rarity: def.isUnique ? 'unique' as const : 'common' as const }];
        });
  const uniqueCandidates = candidates.filter(
    (candidate, idx) =>
      candidates.findIndex((other) => other.def.id === candidate.def.id) === idx,
  );
  if (uniqueCandidates.length === 0) {
    return { choices: [], nextRng };
  }

  const chosenCandidates: typeof uniqueCandidates = [];
  const remaining = [...uniqueCandidates];
  const preferred = remaining.filter((candidate) =>
    isClassPreferredItem(candidate.def, params.classId),
  );
  if (preferred.length > 0 && params.count > 0) {
    const roll = nextInt(nextRng, 0, preferred.length - 1);
    nextRng = roll.next;
    const picked = preferred[roll.value]!;
    chosenCandidates.push(picked);
    const remIdx = remaining.findIndex((candidate) => candidate.def.id === picked.def.id);
    if (remIdx !== -1) remaining.splice(remIdx, 1);
  }

  while (chosenCandidates.length < params.count && remaining.length > 0) {
    const roll = nextInt(nextRng, 0, remaining.length - 1);
    nextRng = roll.next;
    chosenCandidates.push(remaining.splice(roll.value, 1)[0]!);
  }

  const choices = chosenCandidates.map((candidate) => {
    const instanceId = `${params.idPrefix}-${candidate.def.id}`;
    const reward = createMajorRewardInstance(
      nextRng,
      params.content,
      candidate.def,
      params.progressionStage,
      instanceId,
      candidate.rarity,
    );
    nextRng = reward.nextRng;
    return reward.item;
  });

  return {
    choices,
    nextRng,
  };
}
