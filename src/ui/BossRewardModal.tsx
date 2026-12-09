import { useEffect, useRef } from 'react';
import type { PlayerObservation } from '../application/session.ts';
import { itemPerformanceSignature, type ItemInstance } from '../engine/index.ts';
import { ItemPresentation } from './ItemPresentation.tsx';

interface BossRewardModalProps {
  readonly observation: PlayerObservation;
  readonly onClaimReward: (itemId: string) => void;
  readonly onClaimShards: () => void;
  readonly onClose: () => void;
}

export function BossRewardModal({
  observation,
  onClaimReward,
  onClaimShards,
  onClose,
}: BossRewardModalProps) {
  const modalCardRef = useRef<HTMLDivElement | null>(null);
  const reward = observation.pendingBossReward;

  useEffect(() => {
    modalCardRef.current?.focus();
  }, []);

  if (!reward) return null;

  const previewByItemId = new Map(
    observation.equipmentPreviews.map((preview) => [preview.itemId, preview]),
  );
  const ownedEquipment = [
    observation.player.equippedWeapon,
    observation.player.equippedArmor,
    ...observation.player.inventory,
  ].filter((item): item is ItemInstance => item !== null && item.kind !== 'consumable');

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="boss-reward-title"
      onClick={onClose}
    >
      <div
        ref={modalCardRef}
        tabIndex={-1}
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="boss-reward-title">
            보스 처치 보상 · {reward.bossName}
          </h2>
          <button type="button" onClick={onClose}>
            나중에 (Esc)
          </button>
        </div>

        <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
          아래 장비 중 하나를 선택해 가방에 획득하세요 (0턴).
        </p>

        <ul className="modal-item-list">
          {reward.choices.map((item) => {
            const alreadyOwned = item.kind !== 'consumable' && ownedEquipment.some(
              (owned) => itemPerformanceSignature(owned) === itemPerformanceSignature(item),
            );
            return (
              <li key={item.id} className="modal-item-row">
                <div className="modal-item-main" style={{ justifyContent: 'space-between' }}>
                  <strong>{item.name}</strong>
                  <button
                    type="button"
                    disabled={observation.status !== 'playing'}
                    onClick={() => onClaimReward(item.id)}
                  >
                    선택 획득
                  </button>
                </div>
                <ItemPresentation
                  item={item}
                  classId={observation.classId}
                  preview={previewByItemId.get(item.id)}
                />
                {alreadyOwned && (
                  <small className="muted">이미 보유한 장비와 같은 효과·옵션입니다.</small>
                )}
              </li>
            );
          })}
        </ul>
        {observation.reforgeEnabled && reward.shardAlternative !== undefined && (
          <div className="modal-action-bar">
            <p>
              장비를 고르지 않고 재련 조각 {reward.shardAlternative}개를 받을 수 있습니다.
              가방 공간을 사용하지 않으며, 이 보상은 한 번만 선택할 수 있습니다.
            </p>
            <button
              type="button"
              disabled={observation.status !== 'playing'}
              onClick={onClaimShards}
            >
              장비 대신 조각 {reward.shardAlternative}개 수령
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
