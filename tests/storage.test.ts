import { describe, expect, it } from 'vitest';
import { createBestStore, createStore, recordBest, storageKey } from '../src/engine/storage';
import { content, freshState } from './helpers';

const V = content.config.contentVersion;

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  clear() {
    this.data.clear();
  }
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  key(i: number) {
    return [...this.data.keys()][i] ?? null;
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
}

class BrokenStorage extends MemoryStorage {
  setItem(): void {
    throw new DOMException('denied', 'SecurityError');
  }
}

describe('Збереження прогресу (FR-09)', () => {
  it('зберігає й відновлює стан', () => {
    const storage = new MemoryStorage();
    const store = createStore(V, storage);
    const state = freshState();
    store.save(state);
    expect(createStore(V, storage).load()).toEqual(state);
  });

  it('ключ містить версію контенту, стара версія не підхоплюється', () => {
    const storage = new MemoryStorage();
    expect(storageKey('2.0.0')).toContain('2.0.0');
    createStore(V, storage).save(freshState());
    expect(createStore('99.0.0', storage).load()).toBeNull();
  });

  it('пошкоджені дані ігноруються', () => {
    const storage = new MemoryStorage();
    storage.setItem(storageKey('1.0.0'), '{не json');
    expect(createStore('1.0.0', storage).load()).toBeNull();
  });

  it('без доступу до localStorage гра працює в пам’яті й не падає', () => {
    const store = createStore(V, new BrokenStorage());
    expect(store.persistent).toBe(false);
    const state = freshState();
    expect(() => store.save(state)).not.toThrow();
    expect(store.load()).toEqual(state);
    store.clear();
    expect(store.load()).toBeNull();
  });
});

describe('Особистий рекорд', () => {
  const run = (score: number, startedAt: number) => ({ score, level: 50, rank: 'Аудитор', startedAt, finishedAt: startedAt + 1 });

  it('перше проходження стає рекордом', () => {
    const store = createBestStore('1.0.0', new MemoryStorage());
    expect(recordBest(store, run(100, 1))).toEqual({ previous: null, isRecord: true });
    expect(store.load()?.score).toBe(100);
  });

  it('гірший результат рекорд не перезаписує', () => {
    const store = createBestStore('1.0.0', new MemoryStorage());
    recordBest(store, run(100, 1));
    expect(recordBest(store, run(80, 2)).isRecord).toBe(false);
    expect(store.load()?.score).toBe(100);
    expect(recordBest(store, run(120, 3)).isRecord).toBe(true);
    expect(store.load()?.score).toBe(120);
  });

  it('повторне відкриття звіту того самого проходження лишає його рекордом', () => {
    const store = createBestStore('1.0.0', new MemoryStorage());
    recordBest(store, run(100, 1));
    expect(recordBest(store, run(100, 1))).toMatchObject({ isRecord: true });
  });
});
