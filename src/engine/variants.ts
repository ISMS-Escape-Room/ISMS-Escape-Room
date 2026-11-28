// Варіанти проходження: кожна кімната має пул знахідок, гра обирає з нього doorCode.length штук.
// Невибрані фрагменти показуються «чистими» (cleanText / cleanCells / metaClean).
import { buildContent } from '../content';
import type { BaseContent, Content, DocumentData, Finding, MetaKey, Room, RoomData } from '../types';

/** Скільки знахідок максимум потрапляє в один документ (ТЗ: 1–3). */
export const MAX_PER_DOC = 3;

/** Детермінований генератор випадкових чисел (mulberry32). */
export function seededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Знахідки кожного документа в порядку появи (спершу шапка, потім текст). */
export function findingsByDocument(room: RoomData | Room): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const doc of room.documents) map.set(doc.id, documentFindingIds(doc));
  return map;
}

function documentFindingIds(doc: DocumentData): string[] {
  const ids: string[] = [];
  for (const id of Object.values(doc.metaFindings ?? {})) if (id) ids.push(id);
  for (const s of doc.sections) for (const f of s.fragments) if (f.findingId) ids.push(f.findingId);
  return ids;
}

/**
 * Обирає doorCode.length знахідок кімнати: щонайменше одну й не більше трьох на документ.
 * Порядок результату — порядок у документах, щоб символи коду йшли так, як гравець читає.
 */
export function pickActive(room: RoomData, rng: () => number): string[] {
  const need = room.doorCode.length;
  const byDoc = findingsByDocument(room);
  const chosen = new Set<string>();
  const perDoc = new Map<string, number>();

  for (const [docId, ids] of byDoc) {
    if (!ids.length || chosen.size >= need) continue;
    chosen.add(shuffle(ids, rng)[0]);
    perDoc.set(docId, 1);
  }
  const docOf = new Map<string, string>();
  for (const [docId, ids] of byDoc) for (const id of ids) docOf.set(id, docId);
  const rest = shuffle(room.findings.map((f) => f.id).filter((id) => !chosen.has(id)), rng);
  for (const id of rest) {
    if (chosen.size >= need) break;
    const doc = docOf.get(id)!;
    if ((perDoc.get(doc) ?? 0) >= MAX_PER_DOC) continue;
    chosen.add(id);
    perDoc.set(doc, (perDoc.get(doc) ?? 0) + 1);
  }
  // Запасний хід: якщо обмеження не дали набрати потрібну кількість
  for (const id of rest) {
    if (chosen.size >= need) break;
    chosen.add(id);
  }
  const order = [...byDoc.values()].flat();
  return order.filter((id) => chosen.has(id));
}

export function pickAllActive(base: BaseContent, rng: () => number): Record<string, string[]> {
  return Object.fromEntries(base.rooms.map((r) => [r.id, pickActive(r, rng)]));
}

/** Чи підходить збережений вибір до поточного контенту. */
export function isValidActive(base: BaseContent, active: unknown): active is Record<string, string[]> {
  if (!active || typeof active !== 'object') return false;
  const a = active as Record<string, unknown>;
  return base.rooms.every((r) => {
    const ids = a[r.id];
    if (!Array.isArray(ids) || ids.length !== r.doorCode.length) return false;
    const pool = new Set(r.findings.map((f) => f.id));
    return new Set(ids).size === ids.length && ids.every((id) => typeof id === 'string' && pool.has(id));
  });
}

/** Будує контент варіанта гравця: лише обрані знахідки, символи коду за порядком у документах. */
export function gameContent(base: BaseContent, active: Record<string, string[]>): Content {
  const rooms: Room[] = base.rooms.map((room) => {
    const act = new Set(active[room.id] ?? []);
    const documents: DocumentData[] = room.documents.map((doc) => {
      const meta = { ...doc.meta };
      const metaFindings: Partial<Record<MetaKey, string>> = {};
      for (const [key, fid] of Object.entries(doc.metaFindings ?? {}) as [MetaKey, string][]) {
        if (act.has(fid)) metaFindings[key] = fid;
        else if (doc.metaClean && key in doc.metaClean) (meta as Record<string, unknown>)[key] = doc.metaClean[key];
      }
      return {
        id: doc.id,
        title: doc.title,
        kind: doc.kind,
        meta,
        metaFindings,
        sections: doc.sections.map((s) => ({
          ...s,
          fragments: s.fragments.map((f) => {
            if (!f.findingId || act.has(f.findingId)) return { id: f.id, text: f.text, cells: f.cells, findingId: f.findingId };
            return f.cells
              ? { id: f.id, cells: f.cleanCells ?? f.cells, findingId: null }
              : { id: f.id, text: f.cleanText ?? f.text, findingId: null };
          }),
        })),
      };
    });
    const order = [...findingsByDocument(room).values()].flat().filter((id) => act.has(id));
    const byId = new Map(room.findings.map((f) => [f.id, f]));
    const findings: Finding[] = order.map((id, i) => ({
      ...byId.get(id)!,
      code: { position: i + 1, symbol: room.doorCode[i] ?? '?' },
    }));
    return { ...room, documents, findings };
  });
  return buildContent(base.config, base.clauses, rooms);
}

/**
 * Короткий код варіанта для звіту: по кімнатах — номери обраних знахідок у пулі,
 * закодовані бітовою маскою в base36. Наприклад: 1F-3K-0V-2B7-1M.
 */
export function variantCode(base: BaseContent, active: Record<string, string[]>): string {
  return base.rooms
    .map((r) => {
      const act = new Set(active[r.id] ?? []);
      let mask = 0;
      r.findings.forEach((f, i) => {
        if (act.has(f.id)) mask += 2 ** i;
      });
      return mask.toString(36).toUpperCase();
    })
    .join('-');
}

