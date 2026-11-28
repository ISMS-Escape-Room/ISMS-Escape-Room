import { describe, expect, it } from 'vitest';
import { findingPoints, scoreBreakdown, totalScore } from '../src/engine/scoring';
import type { Attempt, Config, FindingState, GameState } from '../src/types';
import { content, freshState } from './helpers';

const S = content.config.scoring;
const ok: Attempt = { clause: '9.2.2', type: 'minor', clauseOk: true, typeOk: true };
const bad: Attempt = { clause: '9.1', type: 'minor', clauseOk: false, typeOk: true };

const fs = (status: FindingState['status'], attempts: Attempt[], sectionHint = false): FindingState => ({
  status,
  attempts,
  sectionHint,
  whereHints: 0,
  rationale: '',
});

describe('Бали за знахідку (таблиця FR-06)', () => {
  it('правильна знахідка з першої спроби — +10', () => {
    expect(findingPoints(fs('found', [ok]), S)).toBe(10);
  });

  it('кожна хибна спроба знімає 3 бали з базових 10', () => {
    expect(findingPoints(fs('found', [bad, ok]), S)).toBe(7);
    expect(findingPoints(fs('found', [bad, bad, ok]), S)).toBe(4);
  });

  it('підказка «Який розділ стандарту» знімає 3 бали з базових 10', () => {
    expect(findingPoints(fs('found', [ok], true), S)).toBe(7);
    expect(findingPoints(fs('found', [bad, bad, ok], true), S)).toBe(1);
  });

  it('розкриття після 3 хибних спроб — 0', () => {
    expect(findingPoints(fs('revealed', [bad, bad, bad]), S)).toBe(0);
    expect(findingPoints(fs('revealed', [bad, bad, bad], true), S)).toBe(0);
  });

  it('незакрита знахідка — 0', () => {
    expect(findingPoints(fs('open', [bad]), S)).toBe(0);
    expect(findingPoints(undefined, S)).toBe(0);
  });

  it('бали за знахідку не опускаються нижче 0', () => {
    const harsh: Config['scoring'] = { ...S, wrongAttemptPenalty: 5 };
    expect(findingPoints(fs('found', [bad, bad, ok], true), harsh)).toBe(0);
  });
});

describe('Загальний рахунок', () => {
  const withFindings = (findings: GameState['findings']): GameState => ({ ...freshState(), findings });

  it('підказка «Де шукати» коштує 2 бали', () => {
    const s = { ...withFindings({ a: fs('found', [ok]), b: fs('found', [ok]) }), whereHints: { 'room-1': 2 } };
    expect(totalScore(s, S)).toBe(20 - 4);
  });

  it('хибна знахідка коштує 3 бали', () => {
    const s: GameState = {
      ...withFindings({ a: fs('found', [ok]) }),
      falseFindings: [{ fragmentId: 'x', roomId: 'room-1', clause: '5.2', type: 'minor', rationale: '' }],
    };
    expect(totalScore(s, S)).toBe(7);
  });

  it('підказка на фрагменті без невідповідності коштує 3 бали', () => {
    const s: GameState = { ...withFindings({ a: fs('found', [ok]) }), cleanHints: ['x'] };
    expect(totalScore(s, S)).toBe(7);
  });

  it('загальний рахунок не буває від’ємним', () => {
    const s: GameState = {
      ...withFindings({}),
      whereHints: { 'room-1': 3 },
      falseFindings: [{ fragmentId: 'x', roomId: 'room-1', clause: '5.2', type: 'minor', rationale: '' }],
    };
    expect(totalScore(s, S)).toBe(0);
    expect(scoreBreakdown(s, S)).toMatchObject({ findings: 0, whereHints: 6, falseFindings: 3, total: 0 });
  });
});
