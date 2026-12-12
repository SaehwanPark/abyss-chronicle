import { keyName } from './options.ts';
import type { connect, Hud } from './controller.ts';
import { threatened } from './threats.ts';
import { sameCoord } from '../engine/types.ts';

export function Casting({ hud, driver }: { hud: Hud; driver: ReturnType<typeof connect> }) {
  const { preview, view, tactical, paused } = hud;
  if (!preview) return null;
  const { center, skill } = preview;
  const point = center ? `(${center.x}, ${center.y})` : '';
  const radius = Math.max(5, skill.range);
  const { x: px, y: py } = view.player.pos;
  const left = Math.max(0, px - radius);
  const columns = Math.min(view.tiles[0]?.length ?? 0, px + radius + 1) - left;
  return <>
    {tactical && <div className="tactical" style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}>
      {view.tiles.map((row, y) => row.map((tile, x) => {
        if (Math.max(Math.abs(x - px), Math.abs(y - py)) > radius) return null;
        const pos = { x, y };
        const player = sameCoord(view.player.pos, pos);
        const target = view.visibleEnemies.some(e => sameCoord(e.pos, pos));
        const covered = preview.tiles.some(t => sameCoord(t, pos));
        return <button key={x} aria-label={`지도 ${x}, ${y}`} disabled={tile === 'unknown'} tabIndex={-1}
          className={tile === 'wall' ? 'wall' : tile === 'unknown' ? '' : [covered ? 'covered' : '', threatened(view, pos) ? 'danger' : ''].join(' ')}
          aria-pressed={Boolean(center && sameCoord(center, pos))}
          onClick={() => driver.selectTile(pos)}>{player ? '▲' : target ? '◆' : ''}</button>;
      }))}
    </div>}
    <footer className="casting">
      <p>{skill.name} · MP {skill.manaCost} · ST {skill.staminaCost} · {point}　{preview.error ||
        `${preview.tiles.length}칸 · 보이는 적 ${preview.targets.length}명${preview.uncertain ? ' · 미확인 구역' : ''}`}</p>
      <button onClick={() => driver.command('Tab')}>{tactical ? '시점' : '전술 지도'} Tab</button>
      <button onClick={() => driver.command('KeyR')}>적 선택 {keyName(hud.settings, 'KeyR')}</button>
      <button disabled={Boolean(preview.error)} onClick={() => driver.command('Enter')}>{paused ? '예약' : '확정'} Enter</button>
      <button onClick={() => driver.command('Escape')}>취소 Esc</button>
      <button onClick={() => driver.command('KeyP')}>{paused ? '재개' : '정지'} {keyName(hud.settings, 'KeyP')}</button>
    </footer>
  </>;
}
