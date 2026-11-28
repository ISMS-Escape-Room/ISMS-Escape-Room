import { describe, expect, it } from 'vitest';
import {
  collectedCode,
  findingState,
  isRoomComplete,
  submitAnswer,
  tryDoor,
  useSectionHint,
  useWhereHint,
} from '../src/engine/game';
import { totalScore } from '../src/engine/scoring';
import { cleanFragment, content, fragmentOf, freshState, solveAll, wrongClause, wrongType } from './helpers';

const room1 = content.rooms[0];
const target = room1.findings[0];
const frag = fragmentOf(target.id);

describe('Перевірка відповіді (FR-04)', () => {
  it('правильні пункт і тип — знахідку зараховано', () => {
    const { state, result } = submitAnswer(freshState(), content, frag, target.acceptedClauses[0], target.type, '');
    expect(result.kind).toBe('correct');
    expect(findingState(state, target.id).status).toBe('found');
  });

  it('будь-який пункт з acceptedClauses підходить', () => {
    const f = [...content.findingById.values()].find((x) => x.acceptedClauses.length > 1)!;
    const { result } = submitAnswer(freshState(), content, fragmentOf(f.id), f.acceptedClauses[1], f.type, '');
    expect(result.kind).toBe('correct');
  });

  it('повідомляє, яке саме поле хибне', () => {
    const s0 = freshState();
    const a = submitAnswer(s0, content, frag, target.acceptedClauses[0], wrongType(target.type), '').result;
    expect(a).toEqual({ kind: 'wrong', clauseOk: true, typeOk: false, attemptsLeft: 2 });
    const b = submitAnswer(s0, content, frag, wrongClause(target.id), target.type, '').result;
    expect(b).toEqual({ kind: 'wrong', clauseOk: false, typeOk: true, attemptsLeft: 2 });
  });

  it('після 3 хибних спроб знахідку розкрито й вона дає символ коду', () => {
    let s = freshState();
    for (let i = 0; i < 2; i++) s = submitAnswer(s, content, frag, wrongClause(target.id), target.type, '').state;
    const last = submitAnswer(s, content, frag, wrongClause(target.id), target.type, '');
    expect(last.result.kind).toBe('revealed');
    expect(findingState(last.state, target.id).status).toBe('revealed');
    expect(collectedCode(last.state, room1)[target.code.position - 1]).toBe(target.code.symbol);
    expect(totalScore(last.state, content.config.scoring)).toBe(0);
  });

  it('закриту знахідку не можна «перездати»', () => {
    const s = submitAnswer(freshState(), content, frag, target.acceptedClauses[0], target.type, '').state;
    const again = submitAnswer(s, content, frag, target.acceptedClauses[0], target.type, '');
    expect(again.result.kind).toBe('closed');
    expect(again.state).toBe(s);
  });

  it('фрагмент без невідповідності — хибна знахідка зі штрафом, лише один раз', () => {
    const clean = cleanFragment();
    const first = submitAnswer(freshState(), content, clean, '5.2', 'minor', '');
    expect(first.result).toEqual({ kind: 'false-finding', penalty: 3 });
    expect(first.state.falseFindings).toHaveLength(1);
    const second = submitAnswer(first.state, content, clean, '5.2', 'minor', '');
    expect(second.result.kind).toBe('already-checked');
    expect(second.state.falseFindings).toHaveLength(1);
  });

  it('обґрунтування обрізається до 300 символів і зберігається', () => {
    const long = 'а'.repeat(400);
    const s = submitAnswer(freshState(), content, frag, target.acceptedClauses[0], target.type, long).state;
    expect(findingState(s, target.id).rationale).toHaveLength(300);
  });
});

describe('Підказки (FR-07)', () => {
  it('«Який розділ стандарту» називає розділ і знімає 3 бали зі знахідки', () => {
    const hint = useSectionHint(freshState(), content, frag);
    expect(hint.result).toEqual({ kind: 'section', sectionId: target.hints.section });
    const s = submitAnswer(hint.state, content, frag, target.acceptedClauses[0], target.type, '').state;
    expect(totalScore(s, content.config.scoring)).toBe(7);
  });

  it('повторне використання тієї самої підказки не списує бали вдруге', () => {
    const once = useSectionHint(freshState(), content, frag).state;
    const twice = useSectionHint(once, content, frag).state;
    expect(twice).toBe(once);
  });

  it('на фрагменті без невідповідності підказка повідомляє про це', () => {
    const { state, result } = useSectionHint(freshState(), content, cleanFragment());
    expect(result.kind).toBe('clean');
    expect(state.cleanHints).toHaveLength(1);
    expect(totalScore(state, content.config.scoring)).toBe(0);
  });

  it('«Де шукати» спершу вказує на знахідку в поточному документі', () => {
    const doc = room1.documents[1];
    const { state, target: t } = useWhereHint(freshState(), content, room1.id, doc.id);
    expect(t?.docId).toBe(doc.id);
    expect(state.whereHints[room1.id]).toBe(1);
  });

  it('«Де шукати» переходить до іншого документа, якщо в поточному все знайдено', () => {
    let s = freshState();
    const doc = room1.documents[0];
    for (const f of room1.findings) {
      const loc = content.findingLocation.get(f.id)!;
      if (loc.docId === doc.id) s = submitAnswer(s, content, loc.fragmentId, f.acceptedClauses[0], f.type, '').state;
    }
    const { target: t } = useWhereHint(s, content, room1.id, doc.id);
    expect(t?.docId).not.toBe(doc.id);
  });
});

describe('Двері (FR-08)', () => {
  it('зачинені, доки не закрито всі знахідки кімнати', () => {
    const { result } = tryDoor(freshState(), content, room1.id, room1.doorCode, 0);
    expect(result).toBe('locked');
  });

  it('хибний код — без штрафу, правильний — перехід далі', () => {
    const solved = solveAll(freshState());
    expect(isRoomComplete(solved, room1)).toBe(true);
    const wrong = tryDoor(solved, content, room1.id, 'XXXX', 0);
    expect(wrong.result).toBe('wrong');
    expect(totalScore(wrong.state, content.config.scoring)).toBe(totalScore(solved, content.config.scoring));
    const right = tryDoor(solved, content, room1.id, room1.doorCode.toLowerCase(), 0);
    expect(right.result).toBe('opened');
    expect(right.state.roomIndex).toBe(1);
  });

  it('символи коду складаються в код дверей', () => {
    const solved = solveAll(freshState());
    for (const room of content.rooms) expect(collectedCode(solved, room).join('')).toBe(room.doorCode);
  });

  it('остання кімната завершує гру', () => {
    let s = solveAll(freshState());
    for (const room of content.rooms) s = tryDoor(s, content, room.id, room.doorCode, 42).state;
    expect(s.finishedAt).toBe(42);
  });
});
