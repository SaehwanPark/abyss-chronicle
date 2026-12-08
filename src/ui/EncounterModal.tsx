import { useEffect, useRef } from 'react';
import type { PlayerObservation } from '../application/session.ts';

interface EncounterModalProps {
  readonly observation: PlayerObservation;
  readonly selectedChoiceId?: string | undefined;
  readonly onSelectChoice: (choiceId: string) => void;
  readonly onConfirmChoice: (choiceId: string) => void;
  readonly onClose: () => void;
}

export function EncounterModal({
  observation,
  selectedChoiceId,
  onSelectChoice,
  onConfirmChoice,
  onClose,
}: EncounterModalProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const enc = observation.encounterHere;

  useEffect(() => {
    closeBtnRef.current?.focus();
  }, []);

  if (!enc) return null;

  const choices = observation.encounterChoicesHere;
  const activeChoice =
    choices.find((c) => c.id === selectedChoiceId) ?? choices[0] ?? null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="encounter-modal-title"
      onClick={onClose}
    >
      <div
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="encounter-modal-title">조우: {enc.name}</h2>
          <button ref={closeBtnRef} type="button" onClick={onClose}>
            닫기 (Esc)
          </button>
        </div>
        <p className="muted" style={{ marginTop: 0 }}>
          {enc.description}
        </p>
        <ul className="modal-item-list" role="listbox" aria-label="조우 선택지">
          {choices.map((ch, idx) => {
            const isSelected = activeChoice?.id === ch.id;
            return (
              <li
                key={ch.id}
                role="option"
                aria-selected={isSelected}
                className={`modal-item-row ${isSelected ? 'selected' : ''}`}
                onClick={() => onSelectChoice(ch.id)}
              >
                <div className="modal-item-main">
                  <span className="slot-letter">[{idx + 1}]</span>
                  <strong>{ch.label}</strong>
                </div>
              </li>
            );
          })}
        </ul>
        {activeChoice && (
          <div className="modal-action-bar">
            <span className="muted" style={{ fontSize: '0.82rem' }}>
              선택지를 확인만 해서는 턴을 소비하지 않습니다.
            </span>
            <button
              type="button"
              disabled={observation.status !== 'playing'}
              onClick={() => onConfirmChoice(activeChoice.id)}
            >
              선택 확정 (Enter)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
