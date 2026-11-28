import { loadBase } from '../src/content';
import { newGame, submitAnswer } from '../src/engine/game';
import { gameContent, seededRng } from '../src/engine/variants';
import type { Content, GameState, NcType } from '../src/types';

export const base = loadBase();

// Фіксований варіант, щоб тести були відтворюваними
const state0 = newGame(base, 'Тест Тестович', 1_000, seededRng(7));
export const content: Content = gameContent(base, state0.active);

export function freshState(): GameState {
  return structuredClone(state0);
}

/** Гра, у варіант якої гарантовано потрапили вказані знахідки. */
export function gameWith(findingIds: string[]): { state: GameState; content: Content } {
  const state = freshState();
  for (const id of findingIds) {
    const room = base.rooms.find((r) => r.findings.some((f) => f.id === id))!;
    const list = state.active[room.id];
    if (!list.includes(id)) list[list.length - 1] = id;
  }
  return { state, content: gameContent(base, state.active) };
}

export function fragmentOf(findingId: string, c: Content = content): string {
  return c.findingLocation.get(findingId)!.fragmentId;
}

export function cleanFragment(): string {
  for (const [id, f] of content.fragmentById) if (!f.findingId) return id;
  throw new Error('немає чистих фрагментів');
}

export function wrongType(t: NcType): NcType {
  return t === 'major' ? 'minor' : 'major';
}

export function wrongClause(findingId: string): string {
  const f = content.findingById.get(findingId)!;
  return content.clauses.find((c) => !f.acceptedClauses.includes(c.id))!.id;
}

/** Відповідає правильно на всі знахідки з першої спроби. */
export function solveAll(state: GameState, c: Content = content): GameState {
  let s = state;
  for (const f of c.findingById.values()) {
    s = submitAnswer(s, c, fragmentOf(f.id, c), f.acceptedClauses[0], f.type, '').state;
  }
  return s;
}
