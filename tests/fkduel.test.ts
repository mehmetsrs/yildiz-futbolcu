import { describe, it, expect } from 'vitest';
import { generateWorld } from '../src/engine/worldGen';
import { pendingMatch, createLiveMatch } from '../src/engine/pending';
import { createMoment } from '../src/match/moment';

const mk = () => generateWorld({ fn: 'Can', ln: 'Yıldız', nat: 'TR', pos: 'ST', archetype: 'bitirici', clubId: 'galatasaray', seed: 11, difficulty: 'normal', scenario: 'tecrubeli' });

describe('frikik düellosu (hızlı mod)', () => {
  it('frikik düellosu kurulur, barajlı atışlarla biter ve bir kazanan çıkar', () => {
    const w = mk();
    const lm = createLiveMatch(w, pendingMatch(w)!);
    lm.quickShootout(true);
    expect(lm.fkDuel).toBe(true);
    expect(lm.shootout).not.toBeNull();
    const wall = lm.shootoutWall('home');
    expect(wall.length).toBeGreaterThanOrEqual(4);
    const st = createMoment('freekick', 'ST', { ...lm.momentSkills('freekick') }, 9, 'Yıldız', [], wall, lm.shootoutKeeper('home'), 5);
    expect(st.defs.length).toBeGreaterThanOrEqual(4); // baraj kuruldu
    lm.simulateShootout(0.3);
    const so = lm.shootout!;
    expect(so.done).toBe(true);
    expect(so.score[0]).not.toBe(so.score[1]);
  });
  it('YZ frikik isabet oranı penaltıdan belirgin düşük', () => {
    const w = mk();
    const lm = createLiveMatch(w, pendingMatch(w)!);
    const pen = lm.aiKickProb('home', lm.hl.xi[9]);
    lm.quickShootout(true);
    const fk = lm.aiKickProb('home', lm.hl.xi[9]);
    expect(fk).toBeLessThan(pen - 0.25);
  });
});
