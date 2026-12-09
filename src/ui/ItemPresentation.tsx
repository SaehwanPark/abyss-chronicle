import type { SkillAoe } from '../content/schema.ts';
import {
  RARITY_LABELS,
  type EquipmentChangePreview,
  type EquipmentPreviewSnapshot,
  type ItemInstance,
} from '../engine/index.ts';

interface ItemPresentationProps {
  readonly item: ItemInstance;
  readonly classId: string;
  readonly preview?: EquipmentChangePreview | undefined;
  readonly showDetails?: boolean | undefined;
}

type EquipmentMetric =
  | 'meleePower'
  | 'rangedPower'
  | 'spellPower'
  | 'defense'
  | 'maxHp'
  | 'maxMana'
  | 'maxStamina'
  | 'poisonResist'
  | 'fireResist';

const METRIC_LABELS: Record<EquipmentMetric, string> = {
  meleePower: '근접 위력',
  rangedPower: '원거리 위력',
  spellPower: '주문 위력',
  defense: '물리 방어',
  maxHp: '최대 HP',
  maxMana: '최대 MP',
  maxStamina: '최대 ST',
  poisonResist: '독 저항',
  fireResist: '화염 저항',
};

const DEFAULT_METRIC_ORDER: readonly EquipmentMetric[] = [
  'meleePower',
  'defense',
  'maxHp',
  'maxStamina',
  'maxMana',
  'rangedPower',
  'spellPower',
  'poisonResist',
  'fireResist',
];

const METRIC_ORDER_BY_CLASS: Readonly<Record<string, readonly EquipmentMetric[]>> = {
  warrior: DEFAULT_METRIC_ORDER,
  rogue: ['meleePower', 'rangedPower', 'defense', 'maxStamina', 'maxHp', 'spellPower', 'maxMana', 'poisonResist', 'fireResist'],
  ranger: ['rangedPower', 'maxStamina', 'defense', 'maxHp', 'meleePower', 'spellPower', 'maxMana', 'poisonResist', 'fireResist'],
  pyromancer: ['spellPower', 'maxMana', 'defense', 'maxHp', 'rangedPower', 'meleePower', 'maxStamina', 'poisonResist', 'fireResist'],
  paladin: ['meleePower', 'defense', 'maxHp', 'spellPower', 'maxMana', 'maxStamina', 'rangedPower', 'poisonResist', 'fireResist'],
};

const ITEM_KIND_LABELS: Record<ItemInstance['kind'], string> = {
  consumable: '소모품',
  weapon: '무기',
  armor: '방어구',
};

function signed(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

function metricChange(
  before: EquipmentPreviewSnapshot,
  after: EquipmentPreviewSnapshot,
  metric: EquipmentMetric,
): string | null {
  const beforeValue = before[metric];
  const afterValue = after[metric];
  if (beforeValue === afterValue) return null;
  return `${METRIC_LABELS[metric]} ${beforeValue}→${afterValue} (${signed(afterValue - beforeValue)})`;
}

function formatAoe(aoe: SkillAoe | undefined): string {
  if (!aoe) return '단일 대상';
  switch (aoe.shape) {
    case 'around_self':
      return `주변 반경 ${aoe.radius}`;
    case 'burst':
      return `폭발 반경 ${aoe.radius}`;
    case 'cleave':
      return `가르기 폭 ${aoe.width}`;
    case 'line_pierce':
      return `직선 관통${aoe.maxTargets ? ` ${aoe.maxTargets}명` : ''}`;
    case 'visible_multi':
      return `시야 내 ${aoe.maxTargets}명`;
  }
}

function skillChanges(
  before: EquipmentPreviewSnapshot,
  after: EquipmentPreviewSnapshot,
): string[] {
  const beforeById = new Map(before.skills.map((skill) => [skill.id, skill]));
  const changes: string[] = [];
  for (const skill of after.skills) {
    const previous = beforeById.get(skill.id);
    if (!previous) continue;
    if (JSON.stringify(previous.aoe) !== JSON.stringify(skill.aoe)) {
      changes.push(
        `${skill.name} 범위 ${formatAoe(previous.aoe)}→${formatAoe(skill.aoe)}`,
      );
    }
    if (previous.hasResources !== skill.hasResources) {
      changes.push(
        `${skill.name} ${skill.hasResources ? '사용 가능' : '자원 부족'}`,
      );
    }
  }
  return changes;
}

function functionalChanges(
  before: EquipmentPreviewSnapshot,
  after: EquipmentPreviewSnapshot,
): string[] {
  const changes: string[] = [];
  if (before.canShoot !== after.canShoot) {
    changes.push(`기본 사격 ${after.canShoot ? '가능' : '불가'}`);
  }
  if (before.shootRange !== after.shootRange && (before.canShoot || after.canShoot)) {
    changes.push(`사거리 ${before.shootRange}→${after.shootRange}`);
  }
  if (before.hp !== after.hp) {
    changes.push(`현재 HP ${before.hp}→${after.hp} (상한 적용)`);
  }
  if (before.mana !== after.mana) {
    changes.push(`현재 MP ${before.mana}→${after.mana} (상한 적용)`);
  }
  if (before.stamina !== after.stamina) {
    changes.push(`현재 ST ${before.stamina}→${after.stamina} (상한 적용)`);
  }
  return [...changes, ...skillChanges(before, after)];
}

function equipmentSummary(preview: EquipmentChangePreview, classId: string): string {
  const order = METRIC_ORDER_BY_CLASS[classId] ?? DEFAULT_METRIC_ORDER;
  const changes = order
    .map((metric) => metricChange(preview.before, preview.after, metric))
    .filter((value): value is string => value !== null)
    .slice(0, 2);
  const functional = functionalChanges(preview.before, preview.after);
  const firstEffect = preview.effectChanges[0];
  if (changes.length > 0) {
    const firstFunctionalChange = functional[0];
    if (firstFunctionalChange) changes.push(firstFunctionalChange);
    else if (firstEffect) changes.push(`${firstEffect.label} ${firstEffect.kind === 'gained' ? '획득' : firstEffect.kind === 'lost' ? '상실' : '변경'}`);
    return changes.join(' · ');
  }
  if (functional.length > 0) return functional.slice(0, 2).join(' · ');
  if (firstEffect) {
    return `${firstEffect.label} ${firstEffect.kind === 'gained' ? '획득' : firstEffect.kind === 'lost' ? '상실' : '변경'}`;
  }
  return '실효 변화 없음';
}

function consumableSummary(item: ItemInstance): string {
  const effects: string[] = [];
  if ((item.healAmount ?? 0) > 0) effects.push(`HP +${item.healAmount} 회복`);
  if ((item.manaAmount ?? 0) > 0) effects.push(`MP +${item.manaAmount} 회복`);
  if (item.cleansesStatuses) effects.push('상태 이상 해제');
  return effects.length > 0 ? effects.join(' · ') : item.description;
}

function EquipmentPreviewDetails({ preview }: { readonly preview: EquipmentChangePreview }) {
  const metrics = (Object.keys(METRIC_LABELS) as EquipmentMetric[])
    .map((metric) => metricChange(preview.before, preview.after, metric))
    .filter((value): value is string => value !== null);
  const functional = functionalChanges(preview.before, preview.after);
  const statChanges = (['str', 'dex', 'int'] as const)
    .flatMap((stat) => {
      const before = preview.before.stats[stat];
      const after = preview.after.stats[stat];
      return before === after
        ? []
        : [`${stat.toUpperCase()} ${before}→${after} (${signed(after - before)})`];
    });

  return (
    <details className="item-preview-details">
      <summary>장착 결과 전체 보기</summary>
      {metrics.length > 0 || functional.length > 0 ? (
        <ul className="item-preview-list">
          {[...metrics, ...functional].map((change, index) => (
            <li key={`${change}-${index}`}>{change}</li>
          ))}
        </ul>
      ) : (
        <p className="muted">실효 수치 변화가 없습니다.</p>
      )}
      {preview.effectChanges.length > 0 && (
        <ul className="item-preview-list" aria-label="특수 효과 변화">
          {preview.effectChanges.map((effect) => (
            <li key={effect.key}>
              <strong>
                {effect.kind === 'gained'
                  ? '효과 획득'
                  : effect.kind === 'lost'
                    ? '효과 상실'
                    : '효과 변경'}:
              </strong>{' '}
              {effect.label}{' '}
              {effect.beforeValue && `${effect.beforeValue} → `}
              {effect.afterValue ?? ''}
            </li>
          ))}
        </ul>
      )}
      {statChanges.length > 0 && (
        <details className="item-raw-details">
          <summary>최종 능력치 상세</summary>
          <ul className="item-preview-list">
            {statChanges.map((change) => <li key={change}>{change}</li>)}
          </ul>
        </details>
      )}
    </details>
  );
}

export function ItemPresentation({
  item,
  classId,
  preview,
  showDetails = true,
}: ItemPresentationProps) {
  const isEquipment = item.kind === 'weapon' || item.kind === 'armor';

  return (
    <div className="item-presentation" data-item-id={item.id}>
      <div className="item-presentation-badges">
        <span className="kind-badge">{ITEM_KIND_LABELS[item.kind]}</span>
        {isEquipment && (
          <span className="kind-badge">{RARITY_LABELS[item.rarity ?? 'common']}</span>
        )}
      </div>
      <p className="item-presentation-summary">
        {isEquipment && preview
          ? equipmentSummary(preview, classId)
          : isEquipment
            ? item.description
            : consumableSummary(item)}
      </p>
      {showDetails && isEquipment && preview && (
        <EquipmentPreviewDetails preview={preview} />
      )}
      {showDetails && (
        <details className="item-raw-details">
          <summary>{isEquipment ? '상세 속성' : '아이템 효과'}</summary>
          <p>{item.description}</p>
        </details>
      )}
    </div>
  );
}

export function getInventoryDisplayItems(
  items: readonly ItemInstance[],
): ItemInstance[] {
  return [
    ...items.filter((item) => item.kind === 'consumable'),
    ...items.filter((item) => item.kind !== 'consumable'),
  ];
}

export function getInventoryShortcutLabel(index: number): string {
  return index >= 0 && index < 12
    ? `[${String.fromCharCode(97 + index)}]`
    : '[↑↓]';
}
