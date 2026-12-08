import { useEffect, useRef } from 'react';
import type { PlayerObservation } from '../application/session.ts';
import {
  compareEquipment,
  RARITY_LABELS,
  type ItemInstance,
} from '../engine/index.ts';

interface InventoryModalProps {
  readonly observation: PlayerObservation;
  readonly selectedItemId?: string | undefined;
  readonly onSelectItem: (itemId: string) => void;
  readonly onUseOrEquip: (item: ItemInstance) => void;
  readonly onDrop: (item: ItemInstance) => void;
  readonly onClose: () => void;
}

const KIND_LABELS: Record<ItemInstance['kind'], string> = {
  consumable: '소모품',
  weapon: '무기',
  armor: '방어구',
};

function formatDelta(label: string, diff: number): string | null {
  if (diff === 0) return null;
  return `${label} ${diff > 0 ? `+${diff}` : diff}`;
}

function formatItemComparison(
  item: ItemInstance,
  observation: PlayerObservation,
): string {
  if (item.kind === 'weapon' || item.kind === 'armor') {
    const equipped =
      item.kind === 'weapon'
        ? observation.player.equippedWeapon
        : observation.player.equippedArmor;
    const cmp = compareEquipment(item, equipped);
    const diffs = [
      formatDelta('근접위력', cmp.meleePowerDiff),
      formatDelta('원거리위력', cmp.rangedPowerDiff),
      formatDelta('주문위력', cmp.spellPowerDiff),
      formatDelta('힘', cmp.strDiff),
      formatDelta('민첩', cmp.dexDiff),
      formatDelta('지능', cmp.intDiff),
      formatDelta('방어', cmp.defenseDiff),
      formatDelta('최대HP', cmp.maxHpDiff),
      formatDelta('최대MP', cmp.maxManaDiff),
      formatDelta('최대ST', cmp.maxStaminaDiff),
      formatDelta('독저항', cmp.poisonResistDiff),
      formatDelta('화염저항', cmp.fireResistDiff),
      ...cmp.specialNotes,
    ].filter((s): s is string => s !== null);
    const cmpText = diffs.length > 0 ? diffs.join(', ') : '현재 장비와 동일';
    return `${item.description} · 비교: ${cmpText}`;
  }
  if (item.healAmount && item.healAmount > 0) {
    return `체력 +${item.healAmount} 회복`;
  }
  return item.description;
}

export function InventoryModal({
  observation,
  selectedItemId,
  onSelectItem,
  onUseOrEquip,
  onDrop,
  onClose,
}: InventoryModalProps) {
  const modalCardRef = useRef<HTMLDivElement | null>(null);
  const selectedRowRef = useRef<HTMLLIElement | null>(null);
  const items = observation.player.inventory;
  const activeItem =
    items.find((i) => i.id === selectedItemId) ?? items[0] ?? null;

  useEffect(() => {
    modalCardRef.current?.focus();
  }, []);

  useEffect(() => {
    selectedRowRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [activeItem?.id]);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="inventory-modal-title"
      onClick={onClose}
    >
      <div
        ref={modalCardRef}
        tabIndex={-1}
        className="modal-card inventory-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="inventory-modal-title">
            가방 ({items.length}/{observation.unlimitedInventory ? '∞' : 12}) · [I / Esc 닫기]
          </h2>
          <button type="button" onClick={onClose}>
            닫기 (Esc)
          </button>
        </div>

        <div className="equipped-summary">
          <div>
            <span className="muted">장착 무기:</span>{' '}
            <strong>
              {observation.player.equippedWeapon
                ? `${observation.player.equippedWeapon.name} (${observation.player.equippedWeapon.description})`
                : '없음'}
            </strong>
          </div>
          <div>
            <span className="muted">장착 방어구:</span>{' '}
            <strong>
              {observation.player.equippedArmor
                ? `${observation.player.equippedArmor.name} (방어 +${observation.player.equippedArmor.defenseBonus ?? 0})`
                : '없음'}
            </strong>
          </div>
        </div>

        {items.length === 0 ? (
          <p className="muted" style={{ padding: '12px 0' }}>
            가방이 비어 있습니다. 바닥의 아이템 위에서 [G] 키로 주울 수 있습니다.
          </p>
        ) : (
          <ul
            className="modal-item-list"
            role="listbox"
            aria-label="가방 아이템"
            aria-activedescendant={
              activeItem ? `inventory-item-${activeItem.id}` : undefined
            }
          >
            {items.map((item, idx) => {
              const letter = String.fromCharCode(97 + idx);
              const isSelected = activeItem?.id === item.id;
              return (
                <li
                  key={item.id}
                  id={`inventory-item-${item.id}`}
                  ref={isSelected ? selectedRowRef : undefined}
                  role="option"
                  aria-selected={isSelected}
                  className={`modal-item-row ${isSelected ? 'selected' : ''}`}
                  onClick={() => onSelectItem(item.id)}
                  onDoubleClick={() => {
                    if (observation.status === 'playing') {
                      onUseOrEquip(item);
                    }
                  }}
                >
                  <div className="modal-item-main">
                    <span className="slot-letter">[{letter}]</span>
                    <strong>{item.name}</strong>
                    {item.kind !== 'consumable' && (
                      <span className="kind-badge">
                        {RARITY_LABELS[item.rarity ?? 'common']}
                      </span>
                    )}
                    <span className="kind-badge">{KIND_LABELS[item.kind]}</span>
                  </div>
                  <div className="muted" style={{ fontSize: '0.82rem' }}>
                    {formatItemComparison(item, observation)}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {activeItem && (
          <div className="modal-action-bar">
            <div className="muted" style={{ fontSize: '0.82rem' }}>
              {activeItem.description}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                disabled={observation.status !== 'playing'}
                onClick={() => onUseOrEquip(activeItem)}
              >
                {activeItem.kind === 'consumable'
                  ? '사용 (Enter)'
                  : '장착 (Enter)'}
              </button>
              <button
                type="button"
                disabled={observation.status !== 'playing'}
                onClick={() => onDrop(activeItem)}
              >
                버리기 (Del)
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
