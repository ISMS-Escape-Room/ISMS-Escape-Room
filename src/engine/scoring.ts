import type { Config, FindingState, GameState } from '../types';

type Scoring = Config['scoring'];

export function wrongAttempts(fs: FindingState): number {
  return fs.attempts.filter((a) => !(a.clauseOk && a.typeOk)).length;
}

/**
 * Бали за одну знахідку (FR-06): база мінус штрафи за хибні спроби
 * й підказку «Який розділ стандарту». Розкрита або незакрита знахідка — 0.
 */
export function findingPoints(fs: FindingState | undefined, s: Scoring): number {
  if (!fs || fs.status !== 'found') return 0;
  const raw = s.base - wrongAttempts(fs) * s.wrongAttemptPenalty - (fs.sectionHint ? s.sectionHintPenalty : 0);
  return Math.max(0, raw);
}

export interface ScoreBreakdown {
  findings: number;
  whereHints: number;
  falseFindings: number;
  cleanHints: number;
  total: number;
}

/**
 * Загальний рахунок рахується щоразу з нуля за всією історією
 * й не опускається нижче 0.
 */
export function scoreBreakdown(state: GameState, s: Scoring): ScoreBreakdown {
  const findings = Object.values(state.findings).reduce((sum, fs) => sum + findingPoints(fs, s), 0);
  const whereCount = Object.values(state.whereHints).reduce((a, b) => a + b, 0);
  const whereHints = whereCount * s.whereHintCost;
  const falseFindings = state.falseFindings.length * s.falseFindingPenalty;
  const cleanHints = state.cleanHints.length * s.cleanFragmentHintPenalty;
  const total = Math.max(0, findings - whereHints - falseFindings - cleanHints);
  return { findings, whereHints, falseFindings, cleanHints, total };
}

export function totalScore(state: GameState, s: Scoring): number {
  return scoreBreakdown(state, s).total;
}
