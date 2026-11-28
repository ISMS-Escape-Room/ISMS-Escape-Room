import { describe, expect, it } from 'vitest';
import { newGame } from '../src/engine/game';
import { findingsByDocument, gameContent, isValidActive, MAX_PER_DOC, pickActive, pickAllActive, seededRng, variantCode } from '../src/engine/variants';
import { base } from './helpers';

describe('Варіанти проходження', () => {
  it('у кожній кімнаті обирається стільки знахідок, скільки символів у коді', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const active = pickAllActive(base, seededRng(seed));
      for (const room of base.rooms) expect(active[room.id]).toHaveLength(room.doorCode.length);
      expect(isValidActive(base, active)).toBe(true);
    }
  });

  it('у кожному документі від 1 до 3 знахідок', () => {
    for (let seed = 1; seed <= 200; seed++) {
      for (const room of base.rooms) {
        const picked = new Set(pickActive(room, seededRng(seed)));
        for (const ids of findingsByDocument(room).values()) {
          const n = ids.filter((id) => picked.has(id)).length;
          expect(n).toBeGreaterThanOrEqual(1);
          expect(n).toBeLessThanOrEqual(MAX_PER_DOC);
        }
      }
    }
  });

  it('різні гравці отримують різні набори, а кожна знахідка з пулу колись трапляється', () => {
    const codes = new Set<string>();
    const seen = new Set<string>();
    for (let seed = 1; seed <= 300; seed++) {
      const active = pickAllActive(base, seededRng(seed));
      codes.add(variantCode(base, active));
      for (const ids of Object.values(active)) ids.forEach((id) => seen.add(id));
    }
    expect(codes.size).toBeGreaterThan(250);
    const pool = base.rooms.flatMap((r) => r.findings.map((f) => f.id));
    expect([...seen].sort()).toEqual([...pool].sort());
  });

  it('той самий генератор дає той самий варіант', () => {
    expect(pickAllActive(base, seededRng(42))).toEqual(pickAllActive(base, seededRng(42)));
  });

  it('невибрані фрагменти показуються без невідповідності, а символи складають код дверей', () => {
    const state = newGame(base, 'Тест', 1, seededRng(3));
    const c = gameContent(base, state.active);
    for (const room of base.rooms) {
      const active = new Set(state.active[room.id]);
      const derived = c.rooms.find((r) => r.id === room.id)!;
      expect(derived.findings.map((f) => f.code.symbol).join('')).toBe(room.doorCode);
      for (const doc of room.documents) {
        for (const section of doc.sections) {
          for (const fr of section.fragments) {
            if (!fr.findingId) continue;
            const shown = c.fragmentById.get(fr.id)!;
            if (active.has(fr.findingId)) {
              expect(shown.findingId).toBe(fr.findingId);
            } else {
              expect(shown.findingId).toBeNull();
              expect(shown.quote).not.toContain(fr.text ?? fr.cells![fr.cells!.length - 1]);
            }
          }
        }
      }
    }
  });

  it('пошкоджений вибір не приймається', () => {
    const active = pickAllActive(base, seededRng(1));
    const room = base.rooms[0];
    expect(isValidActive(base, { ...active, [room.id]: active[room.id].slice(1) })).toBe(false);
    expect(isValidActive(base, { ...active, [room.id]: [...active[room.id].slice(1), 'nc-нема'] })).toBe(false);
    expect(isValidActive(base, null)).toBe(false);
  });
});
