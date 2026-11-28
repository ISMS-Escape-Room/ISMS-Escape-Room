import type { GameState } from '../types';

export interface Store {
  /** false — браузер не дає писати в localStorage, гра працює без збереження */
  readonly persistent: boolean;
  load(): GameState | null;
  save(state: GameState): void;
  clear(): void;
}

export function storageKey(contentVersion: string): string {
  // Версія контенту в ключі: прогрес старої версії гри не ламає нову
  return `isms-escape-room/v${contentVersion}`;
}

function probe(storage: Storage | undefined): storage is Storage {
  if (!storage) return false;
  try {
    const k = '__isms_probe__';
    storage.setItem(k, '1');
    storage.removeItem(k);
    return true;
  } catch {
    return false;
  }
}

export function isGameState(x: unknown, contentVersion: string): x is GameState {
  if (!x || typeof x !== 'object') return false;
  const s = x as Partial<GameState>;
  return (
    s.contentVersion === contentVersion &&
    typeof s.playerName === 'string' &&
    typeof s.startedAt === 'number' &&
    typeof s.roomIndex === 'number' &&
    typeof s.findings === 'object' &&
    typeof s.active === 'object' &&
    s.active !== null &&
    Array.isArray(s.falseFindings) &&
    Array.isArray(s.cleanHints) &&
    Array.isArray(s.openedDoors) &&
    typeof s.whereHints === 'object' &&
    typeof s.roomTime === 'object' &&
    typeof s.currentDoc === 'object'
  );
}

export function createStore(contentVersion: string, storage?: Storage): Store {
  const key = storageKey(contentVersion);
  let backend: Storage | undefined;
  try {
    backend = storage ?? globalThis.localStorage;
  } catch {
    backend = undefined;
  }
  const persistent = probe(backend);
  let memory: GameState | null = null;

  return {
    persistent,
    load() {
      if (!persistent) return memory;
      try {
        const raw = backend!.getItem(key);
        if (!raw) return null;
        const parsed: unknown = JSON.parse(raw);
        return isGameState(parsed, contentVersion) ? parsed : null;
      } catch {
        return null;
      }
    },
    save(state) {
      memory = state;
      if (!persistent) return;
      try {
        backend!.setItem(key, JSON.stringify(state));
      } catch {
        // Квота вичерпана або доступ заборонили посеред гри — граємо далі без збереження
      }
    },
    clear() {
      memory = null;
      if (!persistent) return;
      try {
        backend!.removeItem(key);
      } catch {
        /* ігноруємо */
      }
    },
  };
}

/** Особистий рекорд — переживає «Почати знову». */
export interface BestResult {
  score: number;
  level: number;
  rank: string;
  startedAt: number;
  finishedAt: number;
}

export interface BestStore {
  load(): BestResult | null;
  save(best: BestResult): void;
}

export function bestKey(contentVersion: string): string {
  return `isms-escape-room/best/v${contentVersion}`;
}

export function createBestStore(contentVersion: string, storage?: Storage): BestStore {
  const key = bestKey(contentVersion);
  let backend: Storage | undefined;
  try {
    backend = storage ?? globalThis.localStorage;
  } catch {
    backend = undefined;
  }
  const persistent = probe(backend);
  let memory: BestResult | null = null;
  return {
    load() {
      if (!persistent) return memory;
      try {
        const raw = backend!.getItem(key);
        const x: unknown = raw ? JSON.parse(raw) : null;
        if (!x || typeof x !== 'object') return null;
        const b = x as Partial<BestResult>;
        return typeof b.score === 'number' && typeof b.startedAt === 'number' ? (b as BestResult) : null;
      } catch {
        return null;
      }
    },
    save(best) {
      memory = best;
      if (!persistent) return;
      try {
        backend!.setItem(key, JSON.stringify(best));
      } catch {
        /* ігноруємо */
      }
    },
  };
}

/**
 * Оновлює рекорд, якщо поточне проходження краще.
 * Повертає попередній рекорд і чи тримає рекорд саме це проходження.
 */
export function recordBest(store: BestStore, run: BestResult): { previous: BestResult | null; isRecord: boolean } {
  const previous = store.load();
  if (previous && previous.startedAt === run.startedAt) return { previous, isRecord: true };
  if (!previous || run.score > previous.score) {
    store.save(run);
    return { previous, isRecord: true };
  }
  return { previous, isRecord: false };
}
