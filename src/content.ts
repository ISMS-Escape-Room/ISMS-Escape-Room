import clausesJson from '../data/clauses.json';
import configJson from '../data/config.json';
import type { BaseContent, Clause, Config, Content, FragmentLocation, MetaKey, Room, RoomData } from './types';

// Кімнати підхоплюються автоматично: достатньо додати data/rooms/room-N.json
const roomModules = import.meta.glob<RoomData>('../data/rooms/*.json', { eager: true, import: 'default' });

export const META_LABELS: Record<MetaKey, string> = {
  number: 'Номер',
  version: 'Версія',
  date: 'Дата',
  owner: 'Власник',
  approvedBy: 'Затверджено',
};

export function buildContent(config: Config, clauses: Clause[], roomList: Room[]): Content {
  const rooms = [...roomList].sort((a, b) => a.order - b.order);
  const clauseById = new Map(clauses.map((c) => [c.id, c]));
  const findingById = new Map<string, Room['findings'][number]>();
  const findingRoom = new Map<string, Room>();
  const fragmentById: Content['fragmentById'] = new Map();
  const findingLocation = new Map<string, FragmentLocation>();

  for (const room of rooms) {
    for (const f of room.findings) {
      findingById.set(f.id, f);
      findingRoom.set(f.id, room);
    }
    for (const doc of room.documents) {
      const metaFindings = doc.metaFindings ?? {};
      for (const key of Object.keys(META_LABELS) as MetaKey[]) {
        if (!(key in doc.meta)) continue;
        const value = doc.meta[key];
        const loc: FragmentLocation = {
          roomId: room.id,
          docId: doc.id,
          sectionKey: 'meta',
          fragmentId: metaFragmentId(doc.id, key),
          quote: `${META_LABELS[key]}: ${value ?? '—'}`,
          source: `${doc.meta.number} · Шапка документа`,
        };
        const findingId = metaFindings[key] ?? null;
        fragmentById.set(loc.fragmentId, { ...loc, findingId });
        if (findingId) findingLocation.set(findingId, loc);
      }
      for (const section of doc.sections) {
        for (const fr of section.fragments) {
          const quote = fr.text ?? rowQuote(section.columns ?? [], fr.cells ?? []);
          const loc: FragmentLocation = {
            roomId: room.id,
            docId: doc.id,
            sectionKey: section.id,
            fragmentId: fr.id,
            quote,
            source: `${doc.meta.number}${section.heading ? ' · ' + section.heading : ''}`,
          };
          fragmentById.set(fr.id, { ...loc, findingId: fr.findingId });
          if (fr.findingId) findingLocation.set(fr.findingId, loc);
        }
      }
    }
  }

  return { config, clauses, clauseById, rooms, findingById, findingRoom, fragmentById, findingLocation };
}

export function metaFragmentId(docId: string, key: MetaKey): string {
  return `${docId}--meta-${key}`;
}

function rowQuote(columns: string[], cells: string[]): string {
  return cells.map((c, i) => (columns[i] ? `${columns[i]}: ${c}` : c)).join(' · ');
}

let cached: BaseContent | null = null;

/** Контент з повними пулами знахідок. Для гри з нього будується варіант (engine/variants.ts). */
export function loadBase(): BaseContent {
  if (!cached) {
    cached = {
      config: configJson as Config,
      clauses: clausesJson as Clause[],
      rooms: [...Object.values(roomModules)].sort((a, b) => a.order - b.order),
    };
  }
  return cached;
}

export function sectionTitle(content: Content, sectionId: string): string {
  const s = content.config.sections.find((x) => x.id === sectionId);
  if (!s) return sectionId;
  return sectionId.startsWith('A.') ? `Додаток ${sectionId} — ${s.title}` : `Розділ ${sectionId} — ${s.title}`;
}

export const TYPE_LABELS: Record<'major' | 'minor' | 'ofi', string> = {
  major: 'Значна',
  minor: 'Незначна',
  ofi: 'Спостереження',
};
