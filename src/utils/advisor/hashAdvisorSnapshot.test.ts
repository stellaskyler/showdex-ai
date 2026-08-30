import { describe, expect, it } from 'vitest';
import { type AdvisorSnapshot } from '@showdex/interfaces/advisor';
import { hashAdvisorSnapshot } from './hashAdvisorSnapshot';

const baseSnapshot = (): AdvisorSnapshot => ({
  battleId: 'battle-gen9ou-1',
  format: 'gen9ou',
  gen: 9,
  gameType: 'Singles',
  turn: 4,
  field: { weather: 'Sand' },

  you: {
    name: 'me',
    active: { species: 'Great Tusk', hpPercent: 100 },
    team: [{ species: 'Kingambit', hpPercent: 100 }],
    remaining: 2,
  },

  them: {
    name: 'them',
    active: { species: 'Gholdengo', hpPercent: 88 },
    team: [],
    remaining: 6,
  },

  offense: [{ move: 'Headlong Rush', damageRange: '41.2% - 48.6%', koChance: '3HKO' }],
  defense: [{ move: 'Make It Rain', damageRange: '52.1% - 61.4%', koChance: '2HKO' }],
  switches: [{ pokemon: { species: 'Kingambit', hpPercent: 100 }, index: 1 }],
  speed: { yours: 341, theirs: 268, faster: 'you' },
});

describe('hashAdvisorSnapshot()', () => {
  it('is stable for an identical snapshot', () => {
    expect(hashAdvisorSnapshot(baseSnapshot())).toBe(hashAdvisorSnapshot(baseSnapshot()));
  });

  it('changes when the turn advances', () => {
    const next = baseSnapshot();

    next.turn = 5;

    expect(hashAdvisorSnapshot(next)).not.toBe(hashAdvisorSnapshot(baseSnapshot()));
  });

  it('changes when damage numbers change', () => {
    const next = baseSnapshot();

    next.offense[0].damageRange = '88.0% - 99.9%';

    expect(hashAdvisorSnapshot(next)).not.toBe(hashAdvisorSnapshot(baseSnapshot()));
  });

  it('changes when the opposing active is swapped out', () => {
    const next = baseSnapshot();

    next.them.active = { species: 'Landorus-Therian', hpPercent: 100 };

    expect(hashAdvisorSnapshot(next)).not.toBe(hashAdvisorSnapshot(baseSnapshot()));
  });

  it('changes when a switch-in takes chip damage', () => {
    const next = baseSnapshot();

    next.switches[0].pokemon.hpPercent = 74;

    expect(hashAdvisorSnapshot(next)).not.toBe(hashAdvisorSnapshot(baseSnapshot()));
  });

  it('changes when a new opposing Pokemon is revealed', () => {
    const next = baseSnapshot();

    next.them.team = [{ species: 'Kingambit', hpPercent: 100 }];

    expect(hashAdvisorSnapshot(next)).not.toBe(hashAdvisorSnapshot(baseSnapshot()));
  });

  it('changes when a benched Pokemon gets statused', () => {
    const next = baseSnapshot();

    next.you.team[0].status = 'brn';

    expect(hashAdvisorSnapshot(next)).not.toBe(hashAdvisorSnapshot(baseSnapshot()));
  });

  it('changes when the opponent burns their Tera', () => {
    const next = baseSnapshot();

    next.them.teraUsed = true;

    expect(hashAdvisorSnapshot(next)).not.toBe(hashAdvisorSnapshot(baseSnapshot()));
  });

  it('ignores churn that cannot change the decision', () => {
    const next = baseSnapshot();

    // player names & ladder ratings have no bearing on what to click
    next.you.name = 'someone else';
    next.them.rating = 1830;

    expect(hashAdvisorSnapshot(next)).toBe(hashAdvisorSnapshot(baseSnapshot()));
  });

  it('returns null for a missing snapshot', () => {
    expect(hashAdvisorSnapshot(null)).toBeNull();
  });
});
