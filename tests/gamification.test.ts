import { describe, expect, it } from 'vitest';
import { submitAnswer, tryDoor, useWhereHint } from '../src/engine/game';
import { achievements, maxScore, rankFor, roomResult, starsText } from '../src/engine/gamification';
import type { GameState } from '../src/types';
import { cleanFragment, content, fragmentOf, freshState, gameWith, solveAll, wrongClause } from './helpers';

const ranks = content.config.gamification.ranks;
const MAX = maxScore(content);
const room1 = content.rooms[0];
const earned = (s: GameState) => new Set(achievements(s, content).filter((a) => a.earned).map((a) => a.id));

function openAllDoors(s: GameState): GameState {
  for (const room of content.rooms) s = tryDoor(s, content, room.id, room.doorCode, 1).state;
  return s;
}

describe('Звання', () => {
  it('ростуть разом із балами', () => {
    expect(rankFor(0, MAX, ranks).title).toBe('Стажер');
    expect(rankFor(Math.ceil(0.2 * MAX), MAX, ranks).title).toBe('Молодший аудитор');
    expect(rankFor(MAX, MAX, ranks)).toMatchObject({ title: 'Провідний аудитор', next: null, progress: 1, pointsToNext: 0 });
  });

  it('показують, скільки балів до наступного звання', () => {
    const r = rankFor(10, MAX, ranks);
    expect(r.next).toBe('Молодший аудитор');
    expect(r.pointsToNext).toBe(Math.ceil(0.2 * MAX) - 10);
    expect(r.progress).toBeGreaterThan(0);
    expect(r.progress).toBeLessThan(1);
  });
});

describe('Серія з першої спроби', () => {
  it('росте за правильні відповіді й обнуляється після помилки', () => {
    const [a, b, c] = room1.findings;
    let s = submitAnswer(freshState(), content, fragmentOf(a.id), a.acceptedClauses[0], a.type, '').state;
    s = submitAnswer(s, content, fragmentOf(b.id), b.acceptedClauses[0], b.type, '').state;
    expect(s.streak).toBe(2);
    s = submitAnswer(s, content, fragmentOf(c.id), wrongClause(c.id), c.type, '').state;
    expect(s.streak).toBe(0);
    expect(s.bestStreak).toBe(2);
    s = submitAnswer(s, content, fragmentOf(c.id), c.acceptedClauses[0], c.type, '').state;
    expect(s.streak).toBe(0); // з другої спроби серію не продовжує
  });

  it('хибна знахідка обриває серію', () => {
    const a = room1.findings[0];
    let s = submitAnswer(freshState(), content, fragmentOf(a.id), a.acceptedClauses[0], a.type, '').state;
    s = submitAnswer(s, content, cleanFragment(), '5.2', 'minor', '').state;
    expect(s.streak).toBe(0);
  });
});

describe('Зірки за кімнату', () => {
  it('з’являються лише після відчинення дверей', () => {
    const s = solveAll(freshState());
    expect(roomResult(s, content, room1).stars).toBeNull();
    expect(roomResult(openAllDoors(s), content, room1).stars).toBe(3);
  });

  it('штрафи в кімнаті зменшують кількість зірок', () => {
    let s = freshState();
    for (let i = 0; i < 4; i++) s = useWhereHint(s, content, room1.id, null).state;
    s = openAllDoors(solveAll(s));
    const r = roomResult(s, content, room1);
    expect(r.points).toBe(r.max - 8);
    expect(r.stars).toBe(2);
  });

  it('starsText малює заповнені й порожні зірки', () => {
    expect(starsText(2)).toBe('★★☆');
  });
});

describe('Досягнення', () => {
  it('на старті жодного', () => {
    expect(earned(freshState()).size).toBe(0);
  });

  it('ідеальне проходження відкриває все', () => {
    const s = openAllDoors(solveAll(freshState()));
    expect(earned(s)).toEqual(new Set(achievements(s, content).map((a) => a.id)));
  });

  it('«Читаю шапку» — за знахідку в реквізитах документа', () => {
    const g = gameWith(['nc-1-1-a']);
    const [id, loc] = [...g.content.findingLocation].find(([, l]) => l.sectionKey === 'meta')!;
    const f = g.content.findingById.get(id)!;
    const s = submitAnswer(g.state, g.content, loc.fragmentId, f.acceptedClauses[0], f.type, '').state;
    expect(new Set(achievements(s, g.content).filter((a) => a.earned).map((a) => a.id)).has('header')).toBe(true);
  });

  it('підказка в кімнаті позбавляє «Чистої роботи» саме для неї', () => {
    let s = useWhereHint(freshState(), content, room1.id, null).state;
    s = openAllDoors(solveAll(s));
    const r1 = roomResult(s, content, room1);
    expect(r1.hints).toBe(1);
    expect(earned(s).has('flawless')).toBe(true); // інші кімнати пройдено чисто
  });
});
