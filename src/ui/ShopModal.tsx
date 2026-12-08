import { useEffect, useRef } from 'react';
import type { PlayerObservation } from '../application/session.ts';
import {
  compareEquipment,
  getItemSellPrice,
  MAX_INVENTORY_SIZE,
  RARITY_LABELS,
} from '../engine/index.ts';

interface ShopModalProps {
  readonly observation: PlayerObservation;
  readonly onBuyItem: (itemId: string) => void;
  readonly onSellItem: (itemId: string) => void;
  readonly onClose: () => void;
}

export function ShopModal({
  observation,
  onBuyItem,
  onSellItem,
  onClose,
}: ShopModalProps) {
  const modalCardRef = useRef<HTMLDivElement | null>(null);
  const shop = observation.shopHere;

  useEffect(() => {
    modalCardRef.current?.focus();
  }, []);

  if (!shop) return null;

  const canTrade =
    observation.status === 'playing' && observation.visibleEnemies.length === 0;
  const bagFull =
    !observation.unlimitedInventory &&
    observation.player.inventory.length >= MAX_INVENTORY_SIZE;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shop-modal-title"
      onClick={onClose}
    >
      <div
        ref={modalCardRef}
        tabIndex={-1}
        className="modal-card run-history-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="shop-modal-title">
            {shop.name} · 보유 골드: {observation.gold}G
          </h2>
          <button type="button" onClick={onClose}>
            닫기 (Esc)
          </button>
        </div>

        {!canTrade && (
          <div className="history-error-banner" role="alert">
            적이 시야에 있을 때는 상점 거래를 할 수 없습니다.
          </div>
        )}

        <div className="morgue-grid">
          <div className="morgue-card">
            <h3>판매 상품</h3>
            <ul className="modal-item-list">
              {shop.stock.map((entry) => {
                const equipped =
                  entry.item.kind === 'weapon'
                    ? observation.player.equippedWeapon
                    : entry.item.kind === 'armor'
                      ? observation.player.equippedArmor
                      : null;
                const cmp =
                  entry.item.kind === 'weapon' || entry.item.kind === 'armor'
                    ? compareEquipment(entry.item, equipped)
                    : null;
                const affordable = observation.gold >= entry.price;
                return (
                  <li key={entry.item.id} className="modal-item-row">
                    <div
                      className="modal-item-main"
                      style={{ justifyContent: 'space-between' }}
                    >
                      <div>
                        <strong>{entry.item.name}</strong>{' '}
                        {entry.item.kind !== 'consumable' && (
                          <span className="kind-badge">
                            {RARITY_LABELS[entry.item.rarity ?? 'common']}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={!canTrade || entry.sold || !affordable || bagFull}
                        onClick={() => onBuyItem(entry.item.id)}
                      >
                        {entry.sold
                          ? '품절'
                          : !affordable
                            ? `${entry.price}G (부족)`
                            : bagFull
                              ? `${entry.price}G (가득)`
                              : `구매 (${entry.price}G)`}
                      </button>
                    </div>
                    <div className="muted" style={{ fontSize: '0.8rem' }}>
                      {entry.item.description}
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

          <div className="morgue-card">
            <h3>
              내 가방 ({observation.player.inventory.length}/
              {observation.unlimitedInventory ? '∞' : MAX_INVENTORY_SIZE})
            </h3>
            {observation.player.inventory.length === 0 ? (
              <p className="muted">판매할 아이템이 없습니다.</p>
            ) : (
              <ul className="modal-item-list">
                {observation.player.inventory.map((item) => {
                  const sellPrice = getItemSellPrice(item);
                  return (
                    <li key={item.id} className="modal-item-row">
                      <div
                        className="modal-item-main"
                        style={{ justifyContent: 'space-between' }}
                      >
                        <strong>{item.name}</strong>
                        <button
                          type="button"
                          disabled={!canTrade}
                          onClick={() => onSellItem(item.id)}
                        >
                          판매 (+{sellPrice}G)
                        </button>
                      </div>
                      <div className="muted" style={{ fontSize: '0.8rem' }}>
                        {item.description}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
