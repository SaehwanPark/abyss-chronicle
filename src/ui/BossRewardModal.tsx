import { useEffect, useRef } from 'react';
import type { PlayerObservation } from '../application/session.ts';
import { compareEquipment, RARITY_LABELS } from '../engine/index.ts';

interface BossRewardModalProps {
  readonly observation: PlayerObservation;
  readonly onClaimReward: (itemId: string) => void;
  readonly onClose: () => void;
}

export function BossRewardModal({
  observation,
  onClaimReward,
  onClose,
}: BossRewardModalProps) {
  const modalCardRef = useRef<HTMLDivElement | null>(null);
  const reward = observation.pendingBossReward;

  useEffect(() => {
    modalCardRef.current?.focus();
  }, []);

  if (!reward) return null;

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
          아래 고유 장비 중 하나를 선택해 가방에 획득하세요 (0턴).
        </p>

        <ul className="modal-item-list">
          {reward.choices.map((item) => {
            const equipped =
              item.kind === 'weapon'
                ? observation.player.equippedWeapon
                : item.kind === 'armor'
                  ? observation.player.equippedArmor
                  : null;
            const cmp =
              item.kind === 'weapon' || item.kind === 'armor'
                ? compareEquipment(item, equipped)
                : null;
            return (
              <li key={item.id} className="modal-item-row">
                <div className="modal-item-main" style={{ justifyContent: 'space-between' }}>
                  <div>
                    <strong>{item.name}</strong>{' '}
                    <span className="kind-badge">
                      {RARITY_LABELS[item.rarity ?? 'unique']}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={observation.status !== 'playing'}
                    onClick={() => onClaimReward(item.id)}
                  >
                    선택 획득
                  </button>
                </div>
                <div className="muted" style={{ fontSize: '0.82rem' }}>
                  {item.description}
                  {cmp && (
                    <>
                      {' · '}
                      공격 {cmp.attackDiff >= 0 ? `+${cmp.attackDiff}` : cmp.attackDiff}, 방어{' '}
                      {cmp.defenseDiff >= 0 ? `+${cmp.defenseDiff}` : cmp.defenseDiff}
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
