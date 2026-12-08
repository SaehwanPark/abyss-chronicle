import { useEffect, useRef } from 'react';
import type { ObservedSkill, PlayerObservation } from '../application/session.ts';
import { MAX_EQUIPPED_SKILLS } from '../engine/index.ts';

interface SkillModalProps {
  readonly observation: PlayerObservation;
  readonly onLearnSkill: (skillId: string) => void;
  readonly onEquipSkill: (skillId: string, slotIndex: number) => void;
  readonly onClose: () => void;
}

function formatSkillCost(skill: ObservedSkill): string {
  const parts: string[] = [];
  if (skill.staminaCost > 0) parts.push(`ST ${skill.staminaCost}`);
  if (skill.manaCost > 0) parts.push(`MP ${skill.manaCost}`);
  if (skill.range > 0) parts.push(`사거리 ${skill.range}`);
  return parts.join(' · ') || '비용 없음';
}

export function SkillModal({
  observation,
  onLearnSkill,
  onEquipSkill,
  onClose,
}: SkillModalProps) {
  const modalCardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    modalCardRef.current?.focus();
  }, []);

  const pendingTier = observation.pendingSkillChoices[0] ?? null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="skill-modal-title"
      onClick={onClose}
    >
      <div
        ref={modalCardRef}
        tabIndex={-1}
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="skill-modal-title">
            스킬 학습 및 4슬롯 장착 ({observation.learnedSkills.length}종 보유)
          </h2>
          <button type="button" onClick={onClose}>
            닫기 (Esc)
          </button>
        </div>

        {pendingTier && (
          <div className="menu-section" data-testid="pending-skill-choices">
            <h3>
              레벨 {pendingTier.level} 스킬 학습 선택 (남은 기회:{' '}
              {observation.pendingSkillChoices.length}회)
            </h3>
            <ul className="modal-item-list">
              {pendingTier.choices.map((skill) => (
                <li key={skill.id} className="modal-item-row">
                  <div className="modal-item-main" style={{ justifyContent: 'space-between' }}>
                    <div>
                      <strong>{skill.name}</strong>{' '}
                      <span className="muted">({formatSkillCost(skill)})</span>
                    </div>
                    <button
                      type="button"
                      disabled={observation.status !== 'playing'}
                      onClick={() => onLearnSkill(skill.id)}
                    >
                      학습 (0턴)
                    </button>
                  </div>
                  <div className="muted" style={{ fontSize: '0.82rem' }}>
                    {skill.description}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="menu-section">
          <h3>활성 슬롯 (1~{MAX_EQUIPPED_SKILLS})</h3>
          {!observation.canSwapSkills && (
            <p className="danger-text" style={{ fontSize: '0.82rem', margin: '0 0 6px 0' }}>
              교전 중(시야 내 적 존재)에는 스킬 슬롯을 교체할 수 없습니다.
            </p>
          )}
          <div className="equipped-summary">
            {Array.from({ length: MAX_EQUIPPED_SKILLS }, (_, idx) => {
              const sk = observation.skills[idx];
              return (
                <div key={idx}>
                  <strong>[{idx + 1}]</strong>{' '}
                  {sk
                    ? `${sk.name} (${formatSkillCost(sk)}${sk.cooldownRemaining > 0 ? `, 쿨 ${sk.cooldownRemaining}턴` : ''})`
                    : '비어 있음'}
                </div>
              );
            })}
          </div>
        </div>

        <div className="menu-section">
          <h3>학습한 스킬 목록</h3>
          <ul className="modal-item-list">
            {observation.learnedSkills.map((skill) => {
              const equippedSlot = observation.skills.findIndex(
                (s) => s.id === skill.id,
              );
              return (
                <li key={skill.id} className="modal-item-row">
                  <div className="modal-item-main" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                    <div>
                      <strong>{skill.name}</strong>{' '}
                      <span className="muted">({formatSkillCost(skill)})</span>
                      {equippedSlot !== -1 && (
                        <span className="kind-badge" style={{ marginLeft: 6 }}>
                          슬롯 {equippedSlot + 1} 장착 중
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 4 }}>
                      {Array.from({ length: MAX_EQUIPPED_SKILLS }, (_, slotIdx) => {
                        const targetSkill = observation.skills[slotIdx];
                        const targetOnCd =
                          Boolean(targetSkill && targetSkill.cooldownRemaining > 0) ||
                          skill.cooldownRemaining > 0;
                        return (
                          <button
                            key={slotIdx}
                            type="button"
                            disabled={
                              !observation.canSwapSkills ||
                              targetOnCd ||
                              equippedSlot === slotIdx
                            }
                            onClick={() => onEquipSkill(skill.id, slotIdx)}
                          >
                            {slotIdx + 1}번
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="muted" style={{ fontSize: '0.82rem' }}>
                    {skill.description}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}
