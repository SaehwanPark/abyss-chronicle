import { useEffect, useMemo, useRef, useState } from 'react';
import type { PlayerObservation } from '../application/session.ts';
import {
  formatDeathCause,
  getTopTenForGroup,
  type RunHistoryStore,
  type RunRecord,
} from '../engine/index.ts';
import { formatPlayerEvent } from './messageLog.ts';

interface RunHistoryModalProps {
  readonly observation: PlayerObservation;
  readonly historyStore: RunHistoryStore;
  readonly historyError: string | null;
  readonly selectedRunId?: string | undefined;
  readonly showDetail: boolean;
  readonly onSelectRunId: (runId: string) => void;
  readonly onToggleDetail: (show: boolean) => void;
  readonly onStartNewRun: () => void;
  readonly onClearHistory: () => void;
  readonly onClose: () => void;
}

function outcomeBadge(outcome: RunRecord['outcome']): string {
  if (outcome === 'victory') return '승리';
  if (outcome === 'defeat') return '사망';
  return '포기';
}

export function RunHistoryModal({
  observation,
  historyStore,
  historyError,
  selectedRunId,
  showDetail,
  onSelectRunId,
  onToggleDetail,
  onStartNewRun,
  onClearHistory,
  onClose,
}: RunHistoryModalProps) {
  const modalCardRef = useRef<HTMLDivElement | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmNewRun, setConfirmNewRun] = useState(false);
  const [copiedSeed, setCopiedSeed] = useState<string | null>(null);

  useEffect(() => {
    modalCardRef.current?.focus();
  }, []);

  const rankingGroup = `${observation.scenarioId}:combat-v2:rewards-v1`;
  const topTen = useMemo(
    () => getTopTenForGroup(historyStore.records, rankingGroup),
    [historyStore.records, rankingGroup],
  );

  const abandonedRuns = useMemo(
    () =>
      historyStore.records
        .filter((r) => r.rankingGroup === rankingGroup && r.outcome === 'abandoned')
        .slice(-5)
        .reverse(),
    [historyStore.records, rankingGroup],
  );

  const currentSummary = observation.runSummary;
  const currentInTopTen = Boolean(
    currentSummary && topTen.some((r) => r.runId === currentSummary.runId),
  );

  const selectableRuns = useMemo(() => {
    const list: RunRecord[] = [...topTen];
    if (currentSummary && !list.some((r) => r.runId === currentSummary.runId)) {
      list.unshift(currentSummary);
    }
    for (const ab of abandonedRuns) {
      if (!list.some((r) => r.runId === ab.runId)) {
        list.push(ab);
      }
    }
    return list;
  }, [topTen, currentSummary, abandonedRuns]);

  const activeRecord =
    selectableRuns.find((r) => r.runId === selectedRunId) ??
    currentSummary ??
    selectableRuns[0] ??
    null;

  const handleCopySeed = async (seed: string) => {
    try {
      await navigator.clipboard.writeText(seed);
      setCopiedSeed(seed);
    } catch {
      setCopiedSeed(seed);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="run-history-title"
      onClick={onClose}
    >
      <div
        ref={modalCardRef}
        tabIndex={-1}
        className="modal-card run-history-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="run-history-title">
            {showDetail && activeRecord
              ? `상세 탐험 기록 (Morgue) · ${activeRecord.className}`
              : `탐험 기록 · ${observation.scenarioName} TOP 10`}
          </h2>
          <div style={{ display: 'flex', gap: 6 }}>
            {activeRecord && (
              <button
                type="button"
                onClick={() => onToggleDetail(!showDetail)}
              >
                {showDetail ? '목록으로 (Esc)' : '상세 보기 (Enter)'}
              </button>
            )}
            <button type="button" onClick={onClose}>
              닫기 (Esc)
            </button>
          </div>
        </div>

        {historyError && (
          <div className="history-error-banner" role="alert">
            {historyError}
          </div>
        )}

        {currentSummary && !showDetail && (
          <div
            className={`run-result-banner ${currentSummary.outcome}`}
            data-testid="current-run-summary"
          >
            <div className="run-result-headline">
              <strong>
                {currentSummary.outcome === 'victory'
                  ? currentSummary.conquestTier === 'enhanced_conquest'
                    ? '강화 마왕 정복!'
                    : currentSummary.conquestTier === 'full_conquest'
                      ? '완전 정복 달성!'
                      : '생환 성공!'
                  : currentSummary.outcome === 'defeat'
                    ? '탐험 실패 (사망)'
                    : '탐험 포기 (순위 제외)'}
              </strong>
              <span>
                {currentSummary.className} Lv.{currentSummary.level} · 최대{' '}
                {currentSummary.maxFloorReached}/{currentSummary.totalFloors}층 ·{' '}
                {currentSummary.turn}턴
                {currentSummary.collectedSealsCount !== undefined
                  ? ` · 인장 ${currentSummary.collectedSealsCount}개`
                  : ''}
              </span>
            </div>
            <div className="run-result-detail">
              {currentSummary.outcome === 'defeat' && (
                <span>사인: {formatDeathCause(currentSummary.deathCause)}</span>
              )}
              {currentSummary.observedBoss && (
                <span>
                  관측 보스 [{currentSummary.observedBoss.name}] 잔여 HP:{' '}
                  {currentSummary.observedBoss.hp}/
                  {currentSummary.observedBoss.maxHp}
                </span>
              )}
              {currentSummary.outcome !== 'abandoned' && (
                <span className="muted">
                  {currentInTopTen
                    ? 'TOP 10 순위에 진입했습니다!'
                    : '이번 탐험은 TOP 10 순위 밖입니다.'}
                </span>
              )}
            </div>
          </div>
        )}

        {observation.status === 'playing' && !showDetail && (
          <div className="in-progress-banner">
            <span>
              진행 중 (순위 미포함): {observation.className} Lv.
              {observation.player.level} · 현재 {observation.currentFloor}/
              {observation.totalFloors}층 (최대 {observation.maxFloorReached}층) ·{' '}
              {observation.turn}턴
            </span>
          </div>
        )}

        {showDetail && activeRecord ? (
          <div className="morgue-detail" data-testid="morgue-detail">
            <div className="morgue-grid">
              <div className="morgue-card">
                <h3>탐험 개요</h3>
                <p>
                  결과: <strong>{outcomeBadge(activeRecord.outcome)}</strong> ·{' '}
                  {activeRecord.className} Lv.{activeRecord.level}
                </p>
                <p>
                  시나리오: {activeRecord.scenarioName} · 최대{' '}
                  {activeRecord.maxFloorReached}/{activeRecord.totalFloors}층 (종료{' '}
                  {activeRecord.endFloor}층) · {activeRecord.turn}턴
                </p>
                {activeRecord.outcome === 'defeat' && (
                  <p className="danger-text">
                    사인: {formatDeathCause(activeRecord.deathCause)}
                  </p>
                )}
                {activeRecord.observedBoss && (
                  <p>
                    관측 보스 [{activeRecord.observedBoss.name}]: HP{' '}
                    {activeRecord.observedBoss.hp}/{activeRecord.observedBoss.maxHp}
                  </p>
                )}
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
                  <code>시드: {activeRecord.seed}</code>
                  <button
                    type="button"
                    onClick={() => handleCopySeed(activeRecord.seed)}
                  >
                    {copiedSeed === activeRecord.seed ? '복사됨' : '시드 복사'}
                  </button>
                </div>
              </div>

              <div className="morgue-card">
                <h3>최종 장비 및 스킬</h3>
                <p>
                  무기:{' '}
                  {activeRecord.finalWeapon
                    ? `${activeRecord.finalWeapon.name} (+${activeRecord.finalWeapon.attackBonus ?? 0} 공격)`
                    : '맨손'}
                </p>
                <p>
                  방어구:{' '}
                  {activeRecord.finalArmor
                    ? `${activeRecord.finalArmor.name} (+${activeRecord.finalArmor.defenseBonus ?? 0} 방어)`
                    : '없음'}
                </p>
                <p>
                  스킬:{' '}
                  {activeRecord.finalSkills.map((s) => s.name).join(', ') || '없음'}
                </p>
                {activeRecord.milestones.length > 0 && (
                  <p className="muted">
                    주요 이력: {activeRecord.milestones.slice(-5).join(' → ')}
                  </p>
                )}
              </div>
            </div>

            <div className="morgue-card" style={{ marginTop: 10 }}>
              <h3>마지막 사건 ({activeRecord.recentEvents.length})</h3>
              <ul className="morgue-events">
                {activeRecord.recentEvents.map((ev, idx) => {
                  const desc = formatPlayerEvent(ev, new Set(['player']));
                  return (
                    <li key={idx}>
                      {desc ? desc.text : ev.type}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        ) : (
          <div className="history-list-section">
            {topTen.length === 0 ? (
              <p className="muted" style={{ margin: '12px 0' }}>
                아직 기록된 완료/사망 탐험이 없습니다.
              </p>
            ) : (
              <table className="history-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>결과</th>
                    <th>직업</th>
                    <th>최대층</th>
                    <th>턴</th>
                    <th>요약</th>
                  </tr>
                </thead>
                <tbody>
                  {topTen.map((rec, idx) => {
                    const isCurrent =
                      currentSummary?.runId === rec.runId;
                    const isSelected = activeRecord?.runId === rec.runId;
                    return (
                      <tr
                        key={rec.runId}
                        className={`${isCurrent ? 'current-run-row' : ''} ${isSelected ? 'selected-run-row' : ''}`}
                        onClick={() => onSelectRunId(rec.runId)}
                        onDoubleClick={() => {
                          onSelectRunId(rec.runId);
                          onToggleDetail(true);
                        }}
                        style={{ cursor: 'pointer' }}
                      >
                        <td>{idx + 1}</td>
                        <td>{outcomeBadge(rec.outcome)}</td>
                        <td>
                          {rec.className} Lv.{rec.level}
                        </td>
                        <td>
                          {rec.maxFloorReached}/{rec.totalFloors}층
                        </td>
                        <td>{rec.turn}</td>
                        <td>
                          {rec.outcome === 'victory'
                            ? '유물 회수 생환'
                            : formatDeathCause(rec.deathCause)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {abandonedRuns.length > 0 && (
              <div className="muted" style={{ fontSize: '0.8rem', marginTop: 8 }}>
                최근 포기 기록 ({abandonedRuns.length}건, 순위 제외):{' '}
                {abandonedRuns
                  .map((r) => `${r.className} ${r.maxFloorReached}층(${r.turn}턴)`)
                  .join(' · ')}
              </div>
            )}
          </div>
        )}

        <div className="modal-footer-actions">
          <div style={{ display: 'flex', gap: 8 }}>
            {!confirmNewRun ? (
              <button
                type="button"
                className="primary-btn"
                onClick={() => setConfirmNewRun(true)}
              >
                새 탐험 시작
              </button>
            ) : (
              <button
                type="button"
                className="danger-btn"
                onClick={() => {
                  setConfirmNewRun(false);
                  onStartNewRun();
                }}
              >
                확인: 새 탐험 시작
              </button>
            )}
            {activeRecord && !showDetail && (
              <button
                type="button"
                onClick={() => onToggleDetail(true)}
              >
                상세 기록 보기
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                disabled={historyStore.records.length === 0}
              >
                기록 초기화
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="danger-btn"
                  onClick={() => {
                    setConfirmClear(false);
                    onClearHistory();
                  }}
                >
                  확인: 전체 기록 삭제
                </button>
                <button type="button" onClick={() => setConfirmClear(false)}>
                  취소
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
