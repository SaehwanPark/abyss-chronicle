import { useState } from 'react';
import { channels, type Mix } from './feel.ts';
import type { connect, Hud } from './controller.ts';

const labels = { stop: '정지', recoil: '반동', shake: '시점', sparks: '파편', sound: '소리', flinch: '피격' };

export function Lab({ hud, driver }: { hud: Hud; driver: ReturnType<typeof connect> }) {
  const [mix, set] = useState<Mix>(() => matchMedia('(prefers-reduced-motion: reduce)').matches
    ? { level: 0.35, off: ['shake', 'sparks', 'stop'] } : { level: 1, off: [] });
  function change(next: Mix) {
    set(next);
    driver.setMix(next);
  }
  return <div className="feel-lab">
    <b>Combat Feel Lab · {hud.view.seed} · {hud.timeMs} ms</b>
    <div>{['warrior', 'rogue', 'paladin', 'ranger', 'pyromancer'].map((hero, index) =>
      <a href={`?mode=adventure&lab=1&hero=${hero}`} key={hero}>{['검', '단검', '둔기', '활', '마법'][index]}</a>)}</div>
    <label>강도 <select value={mix.level} onChange={e => change({ ...mix, level: Number(e.target.value) })}>
      <option value="0.35">최소</option><option value="1">중간</option>
      <option value="1.35">높음</option><option value="2.5">극단</option>
    </select></label>
    {channels.map(key => <label key={key}><input type="checkbox" checked={!mix.off.includes(key)}
      onChange={e => change({ ...mix, off: e.target.checked ? mix.off.filter(k => k !== key) : [...mix.off, key] })}/>
      {labels[key]}</label>)}
    <div><button onClick={() => driver.replay(false)}>재현</button>
      <button onClick={() => driver.replay(true)}>명중 +55ms</button> {hud.note}</div>
  </div>;
}
