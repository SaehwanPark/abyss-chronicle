import { decodeAdventure } from '../application/adventureSave.ts';
import { getBrowserContentPack } from '../content/browserPack.ts';
import { adventureSlot } from '../platform/adventureStorage.ts';
import type { Launch } from '../application/launch.ts';
import { useEffect, useRef, useState } from 'react';
import { connect, type Hud } from './controller.ts';
import { Casting } from './Casting.tsx';
import { ThreatHud } from './ThreatHud.tsx';
import { dangerTiles } from './threats.ts';
import { Pack } from './Pack.tsx';
import { Lab } from './Lab.tsx';
import './adventure.css';

const compass = ['북', '북동', '동', '남동', '남', '남서', '서', '북서'];
function MapPanel({ view, facing }: Hud) {
  const { x, y } = view.player.pos;
  return <svg viewBox={`${x - 6} ${y - 6} 13 13`} role="img" aria-label={`지도 ${x}, ${y} · ${compass[facing]}쪽`}>
    {view.tiles.map((row, j) => row.map((tile, i) => {
      if (tile === 'unknown' || Math.abs(i - x) > 6 || Math.abs(j - y) > 6) return null;
      const fill = tile === 'wall' ? '#46404b' : tile.startsWith('stairs') ? '#62e6df' : tile === 'floor' ? '#ab9779' : '#e87c35';
      return <rect key={i} x={i} y={j} width=".96" height=".96" fill={fill} opacity={view.visible[j]?.[i] ? 1 : 0.48}/>;
    }))}
    {view.encounters.map(({x, y}) => <rect key={x + ':' + y} x={x + .2} y={y + .2} width=".6" height=".6" fill="#cf8fff"/>)}
    {view.shop && <rect x={view.shop.x + .15} y={view.shop.y + .15} width=".7" height=".7" fill="#ffd36c"/>}
    {view.loot.map(({pos}, index) => <circle key={index} cx={pos.x + .5} cy={pos.y + .5} r=".21" fill="white"/>)}
    {dangerTiles(view).map(({x, y}) => <path key={x + ',' + y} d={`M${x} ${y}l1 1m-1 0l1 -1`} stroke="#ff5b45" strokeWidth=".21"/>)}
    {view.visibleEnemies.map(e => <circle key={e.id} cx={e.pos.x + 0.5} cy={e.pos.y + 0.5} r=".38" fill="#ff4331"/>)}
    <path transform={`translate(${x + 0.5} ${y + 0.5}) rotate(${45 * facing})`} d="M0 -.83 L.58 .6 L0 .3 L-.58 .6Z" fill="#ffed92" stroke="#211524" strokeWidth=".12"/>
  </svg>;
}

const controls = [
  ['ArrowLeft', '↶'], ['KeyA', 'A 좌'], ['KeyW', 'W 전진'], ['KeyS', 'S 후진'], ['KeyD', 'D 우'], ['ArrowRight', '↷'],
  ['KeyO', 'O 탐색'], ['KeyR', 'R 휴식'], ['KeyI', 'I 가방·기술'], ['KeyE', 'E 조사'], ['KeyF', 'F 근접'], ['KeyP', 'P 정지'],
];

export default function Adventure({ launch }: { launch: Launch }) {
  const query = new URLSearchParams(location.search);
  const resume = query.get('resume') === '1';
  const lab = !resume && query.get('lab') === '1';
  const [saved] = useState(() => resume ? decodeAdventure(adventureSlot() ?? '', getBrowserContentPack()) : undefined);
  const game = saved?.state.game;
  const retry = game ? '?' + new URLSearchParams({ mode: 'adventure', hero: game.classId, scenario: game.scenarioId, seed: game.seed }) : location.search;
  const canvas = useRef<HTMLCanvasElement>(null);
  const driver = useRef<ReturnType<typeof connect> | null>(null);
  const [hud, setHud] = useState<Hud>();
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!canvas.current) return;
    if (!canvas.current.getContext('webgl2')) { setError(true); return; }
    const session = connect(canvas.current, setHud, launch, saved);
    driver.current = session;
    return () => { session.dispose(); driver.current = null; };
  }, [launch, saved]);
  if (resume && !saved) return <main className="crypt"><section role="alert">
    저장된 모험이 없거나 현재 규칙으로 읽을 수 없습니다. <a href="?">시작 화면</a>
  </section></main>;
  const view = hud?.view;
  const player = view?.player;
  const biome = view && {crypt: '납골당', fungal_cavern: '포자 동굴', obsidian_sanctum: '흑요석 성소'}[view.biome];
  return <main className="crypt">
    <canvas ref={canvas} tabIndex={0} aria-label="납골당 시점"/>
    {error && <section>WebGL 2를 사용할 수 없습니다. <a href="?">시작 화면</a></section>}
    {hud && view && player && <>
      <aside>
        <b>{view.className} Lv.{view.level}</b>　HP {player.hp} / {player.maxHp}
        <div><div style={{ width: `${100 * player.hp / player.maxHp}%` }}/></div>
        <span>MP {player.mana}</span>　<em>ST {player.stamina}</em>
      </aside>
      <header className={view.visibleBoss ? "compact" : ""}>{biome}　{view.currentFloor}층 · {compass[hud.facing]}<br/>
        <small>{(hud.timeMs / 1000).toFixed(1)} s</small>
      </header>
      {hud.fixture && <small className="fixture">시각 실험 · 저장 제외</small>}
      <MapPanel {...hud}/>
      <ThreatHud {...hud}/>
      {hud.damage && <div className="incoming">{hud.damage}</div>}
      {!hud.paused && (hud.focus || hud.phase) && <div className="aim">{hud.focus || hud.phase}</div>}
      <strong aria-hidden="true">＋</strong>
      {lab && driver.current ? <Lab hud={hud} driver={driver.current}/> : (view.pendingBossReward || hud.packOpen) && driver.current
        ? <Pack hud={hud} driver={driver.current}/> : view.status !== 'playing' ? <section><h2>{view.status === 'victory' ? '탈출 성공' : '탐험 종료'}</h2><p>{hud.note}</p><a href={retry}>다시 탐험</a>　<a href="?">시작 화면</a></section>
      : hud.aiming && driver.current ? <Casting hud={hud} driver={driver.current}/>
      : hud.paused ? <section>
        <b>G U L M A S I L　 /　 모험 실험판</b>
        <h1>{biome}</h1>
        <p>{hud.note}</p>
        <p>WASD 이동 · 방향키 시점 · 화면 클릭으로 마우스 잠금<br/>F 근접 · T 활 · 숫자 기술 · 조준 중 Tab 지도 · E 줍기 / 계단 · O 자동 탐색·줍기 · R 휴식 · P 또는 Space 정지</p>
        <p>{view.scenarioName} · {view.totalFloors}층 · 시드 {view.seed}</p>
        {hud.timeMs > 0 && <div>{view.skills.map((skill, index) => skill.aoe &&
          <button key={skill.id} onClick={() => driver.current?.command('Digit' + (index + 1))}>{skill.name} 예약</button>)}</div>}
        <button onClick={() => driver.current?.command('KeyI')}>I 가방·기술</button>
        {!hud.fixture && <button onClick={() => driver.current?.save()}>모험 저장</button>}
        <button autoFocus onClick={() => driver.current?.command('KeyP')}>탐험 {hud.timeMs ? '계속' : '시작'}</button>　{(hud.timeMs === 0 || hud.saved) && <a href="?">시작 화면</a>}
      </section> : <footer>
        <p>{view.pendingSkillChoices.length > 0 && 'I 기술 학습 가능 · '}{hud.note || (view.onStairs ? 'E 계단 이용' : view.relicCollected || !view.relicRequired ? '출구 찾기' : view.relicName + ' 찾기')}</p>
        {view.shootRange > 0 && <button onClick={() => driver.current?.command('KeyT')}>T 사격</button>}
        {view.skills.map((skill, index) => <button key={skill.id} disabled={!skill.usableNow}
          onClick={() => driver.current?.command('Digit' + (index + 1))}>
          {index + 1} {skill.name} · {skill.cooldownRemaining || (skill.manaCost ? 'MP ' + skill.manaCost : 'ST ' + skill.staminaCost)}
        </button>)}
        {view.skills.length > 0 && <br/>}
        {controls.map(([code, label]) => <button key={code} onClick={() => { canvas.current?.focus(); if (code) driver.current?.command(code); }}>{label}</button>)}
      </footer>}
    </>}
  </main>;
}
