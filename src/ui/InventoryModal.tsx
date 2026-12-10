import { useEffect, useRef } from 'react';
import type { PlayerObservation } from '../application/session.ts';
import { getReforgeShardValue, type ItemInstance } from '../engine/index.ts';
import {
  getInventoryDisplayItems,
  getInventoryShortcutLabel,
  ItemPresentation,
} from './ItemPresentation.tsx';

interface InventoryModalProps {
  readonly observation: PlayerObservation;
  readonly selectedItemId?: string | undefined;
  readonly onSelectItem: (itemId: string) => void;
  readonly onUseOrEquip: (item: ItemInstance) => void;
  readonly onDrop: (item: ItemInstance) => void;
  readonly salvageConfirmationItemId?: string | null | undefined;
  readonly onSalvage: (item: ItemInstance) => void;
  readonly onClose: () => void;
}

export function InventoryModal({
  observation,
  selectedItemId,
  onSelectItem,
  onUseOrEquip,
  onDrop,
  salvageConfirmationItemId,
  onSalvage,
  onClose,
}: InventoryModalProps) {
  const modalCardRef = useRef<HTMLDivElement | null>(null);
  const selectedRowRef = useRef<HTMLLIElement | null>(null);
  const items = observation.player.inventory;
  const displayItems = getInventoryDisplayItems(items);
  const previewByItemId = new Map(
    observation.equipmentPreviews.map((preview) => [preview.itemId, preview]),
  );
  const sections = [
    { label: '소모품', items: displayItems.filter((item) => item.kind === 'consumable') },
    { label: '장비', items: displayItems.filter((item) => item.kind !== 'consumable') },
  ];
  const activeItem =
    displayItems.find((i) => i.id === selectedItemId) ?? displayItems[0] ?? null;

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
            가방 ({items.length}/{observation.unlimitedInventory ? '∞' : 12}) · a–l 빠른 선택 / ↑↓ 전체 탐색
          </h2>
          <button type="button" onClick={onClose}>
            닫기 (Esc)
          </button>
        </div>

        <div className="equipped-summary">
          {observation.reforgeEnabled && (
            <div className="muted" role="status">
              재련 조각 {observation.reforgeShards ?? 0}개 · 무기/방어구 분해는 0턴
            </div>
          )}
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

        {items.length === 0 && (
          <p className="muted" style={{ padding: '8px 0' }}>
            가방이 비어 있습니다. 바닥의 아이템 위에서 [G] 키로 주울 수 있습니다.
          </p>
        )}
        <ul
          className="modal-item-list"
          role="listbox"
          tabIndex={0}
          aria-label="가방 아이템"
          aria-activedescendant={
            activeItem ? `inventory-item-${activeItem.id}` : undefined
          }
        >
          {sections.flatMap((section) => [
            <li
              key={`${section.label}-heading`}
              role="presentation"
              className="item-section-heading"
            >
              <h3>{section.label} ({section.items.length})</h3>
            </li>,
            ...(section.items.length === 0
              ? [
                  <li
                    key={`${section.label}-empty`}
                    role="presentation"
                    className="item-section-empty muted"
                  >
                    없음
                  </li>,
                ]
              : section.items.map((item) => {
                  const idx = displayItems.findIndex((candidate) => candidate.id === item.id);
                  const shortcutLabel = getInventoryShortcutLabel(idx);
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
                    >
                      <div className="modal-item-main">
                        <span className="slot-letter">{shortcutLabel}</span>
                        <strong>{item.name}</strong>
                      </div>
                      <ItemPresentation
                        item={item}
                        classId={observation.classId}
                        preview={previewByItemId.get(item.id)}
                        showDetails={false}
                      />
                    </li>
                  );
                })),
          ])}
        </ul>

        {activeItem && (
          <div className="modal-action-bar">
            <div className="modal-action-details">
              <strong>선택: {activeItem.name}</strong>
              <ItemPresentation
                item={activeItem}
                classId={observation.classId}
                preview={previewByItemId.get(activeItem.id)}
              />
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
              {observation.reforgeEnabled && activeItem.kind !== 'consumable' && (
                <button
                  type="button"
                  disabled={observation.status !== 'playing'}
                  aria-label={
                    salvageConfirmationItemId === activeItem.id
                      ? `${activeItem.name} 분해 확인`
                      : `${activeItem.name} 분해, 재련 조각 ${getReforgeShardValue(activeItem)}개`
                  }
                  onClick={() => onSalvage(activeItem)}
                >
                  {salvageConfirmationItemId === activeItem.id
                    ? `분해 확인 (+${getReforgeShardValue(activeItem)}조각)`
                    : `분해 (+${getReforgeShardValue(activeItem)}조각, S)`}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
