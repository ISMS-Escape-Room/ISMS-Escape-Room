import type {
  BaseContent,
  Content,
  DocumentData,
  FindingState,
  FragmentLocation,
  GameState,
  NcType,
  Room,
} from '../types';
import { findingPoints } from './scoring';
import { pickAllActive } from './variants';

/** Нова гра: для кожної кімнати випадково обирається набір знахідок з пулу. */
export function newGame(base: BaseContent, playerName: string, now: number, rng: () => number = Math.random): GameState {
  return {
    contentVersion: base.config.contentVersion,
    active: pickAllActive(base, rng),
    playerName: playerName.trim(),
    startedAt: now,
    finishedAt: null,
    roomIndex: 0,
    findings: {},
    falseFindings: [],
    cleanHints: [],
    whereHints: {},
    roomTime: {},
    openedDoors: [],
    currentDoc: {},
    streak: 0,
    bestStreak: 0,
  };
}

const EMPTY: FindingState = { status: 'open', attempts: [], sectionHint: false, whereHints: 0, rationale: '' };

export function findingState(state: GameState, findingId: string): FindingState {
  return state.findings[findingId] ?? EMPTY;
}

function draft(state: GameState): GameState {
  return structuredClone(state);
}

function ensureFinding(s: GameState, findingId: string): FindingState {
  if (!s.findings[findingId]) s.findings[findingId] = structuredClone(EMPTY);
  return s.findings[findingId];
}

/** Фрагмент без невідповідності, який гравець уже перевіряв (хибна знахідка або підказка). */
export function isCheckedClean(state: GameState, fragmentId: string): boolean {
  return state.cleanHints.includes(fragmentId) || state.falseFindings.some((f) => f.fragmentId === fragmentId);
}

export type SubmitResult =
  | { kind: 'false-finding'; penalty: number }
  | { kind: 'already-checked' }
  | { kind: 'closed'; findingId: string }
  | { kind: 'correct'; findingId: string; points: number }
  | { kind: 'wrong'; clauseOk: boolean; typeOk: boolean; attemptsLeft: number }
  | { kind: 'revealed'; findingId: string };

export function submitAnswer(
  state: GameState,
  content: Content,
  fragmentId: string,
  clause: string,
  type: NcType,
  rationale: string,
): { state: GameState; result: SubmitResult } {
  const frag = content.fragmentById.get(fragmentId);
  if (!frag) throw new Error(`Невідомий фрагмент ${fragmentId}`);
  const cfg = content.config;
  const text = rationale.trim().slice(0, cfg.rationaleMaxLength);

  if (!frag.findingId) {
    if (isCheckedClean(state, fragmentId)) return { state, result: { kind: 'already-checked' } };
    const s = draft(state);
    s.falseFindings.push({ fragmentId, roomId: frag.roomId, clause, type, rationale: text });
    s.streak = 0;
    return { state: s, result: { kind: 'false-finding', penalty: cfg.scoring.falseFindingPenalty } };
  }

  const findingId = frag.findingId;
  const finding = content.findingById.get(findingId)!;
  if (findingState(state, findingId).status !== 'open') return { state, result: { kind: 'closed', findingId } };

  const s = draft(state);
  const fs = ensureFinding(s, findingId);
  const clauseOk = finding.acceptedClauses.includes(clause);
  const typeOk = finding.type === type;
  fs.attempts.push({ clause, type, clauseOk, typeOk });
  if (text) fs.rationale = text;

  if (clauseOk && typeOk) {
    fs.status = 'found';
    if (fs.attempts.length === 1) {
      s.streak = (s.streak ?? 0) + 1;
      s.bestStreak = Math.max(s.bestStreak ?? 0, s.streak);
    }
    return { state: s, result: { kind: 'correct', findingId, points: findingPoints(fs, cfg.scoring) } };
  }
  s.streak = 0;
  const wrong = fs.attempts.length;
  if (wrong >= cfg.scoring.maxAttempts) {
    fs.status = 'revealed';
    return { state: s, result: { kind: 'revealed', findingId } };
  }
  return { state: s, result: { kind: 'wrong', clauseOk, typeOk, attemptsLeft: cfg.scoring.maxAttempts - wrong } };
}

export type SectionHintResult =
  | { kind: 'section'; sectionId: string }
  | { kind: 'clean' }
  | { kind: 'unavailable' };

/** Підказка «Який розділ стандарту» у модальному вікні. */
export function useSectionHint(
  state: GameState,
  content: Content,
  fragmentId: string,
): { state: GameState; result: SectionHintResult } {
  const frag = content.fragmentById.get(fragmentId);
  if (!frag) throw new Error(`Невідомий фрагмент ${fragmentId}`);
  if (!frag.findingId) {
    if (isCheckedClean(state, fragmentId)) return { state, result: { kind: 'unavailable' } };
    const s = draft(state);
    s.cleanHints.push(fragmentId);
    return { state: s, result: { kind: 'clean' } };
  }
  const finding = content.findingById.get(frag.findingId)!;
  const fs = findingState(state, frag.findingId);
  if (fs.status !== 'open') return { state, result: { kind: 'unavailable' } };
  if (fs.sectionHint) return { state, result: { kind: 'section', sectionId: finding.hints.section } };
  const s = draft(state);
  ensureFinding(s, frag.findingId).sectionHint = true;
  return { state: s, result: { kind: 'section', sectionId: finding.hints.section } };
}

export interface WhereHintTarget extends FragmentLocation {
  findingId: string;
  where: string;
}

/**
 * Підказка «Де шукати»: обирає невиявлену знахідку — спершу в поточному
 * документі, потім у решті документів кімнати.
 */
export function useWhereHint(
  state: GameState,
  content: Content,
  roomId: string,
  preferDocId: string | null,
): { state: GameState; target: WhereHintTarget | null } {
  const room = content.rooms.find((r) => r.id === roomId);
  if (!room) return { state, target: null };
  const open = room.findings.filter((f) => findingState(state, f.id).status === 'open');
  if (open.length === 0) return { state, target: null };
  const inDoc = open.filter((f) => content.findingLocation.get(f.id)?.docId === preferDocId);
  // Якщо підказку вже брали — показуємо ту саму знахідку, поки її не закрито
  const pool = inDoc.length ? inDoc : open;
  const chosen = [...pool].sort((a, b) => findingState(state, b.id).whereHints - findingState(state, a.id).whereHints)[0];
  const s = draft(state);
  s.whereHints[roomId] = (s.whereHints[roomId] ?? 0) + 1;
  ensureFinding(s, chosen.id).whereHints += 1;
  const loc = content.findingLocation.get(chosen.id)!;
  return { state: s, target: { ...loc, findingId: chosen.id, where: chosen.hints.where } };
}

export interface Progress {
  found: number;
  revealed: number;
  closed: number;
  total: number;
}

export function roomProgress(state: GameState, room: Room): Progress {
  let found = 0;
  let revealed = 0;
  for (const f of room.findings) {
    const st = findingState(state, f.id).status;
    if (st === 'found') found++;
    else if (st === 'revealed') revealed++;
  }
  return { found, revealed, closed: found + revealed, total: room.findings.length };
}

export function docFindingIds(content: Content, doc: DocumentData): string[] {
  const ids: string[] = [];
  for (const [findingId, loc] of content.findingLocation) if (loc.docId === doc.id) ids.push(findingId);
  return ids;
}

export function docProgress(state: GameState, content: Content, doc: DocumentData): Progress {
  let found = 0;
  let revealed = 0;
  const ids = docFindingIds(content, doc);
  for (const id of ids) {
    const st = findingState(state, id).status;
    if (st === 'found') found++;
    else if (st === 'revealed') revealed++;
  }
  return { found, revealed, closed: found + revealed, total: ids.length };
}

export function isRoomComplete(state: GameState, room: Room): boolean {
  const p = roomProgress(state, room);
  return p.closed === p.total;
}

/** Символи коду, зібрані в кімнаті: масив довжини коду, null — порожній слот. */
export function collectedCode(state: GameState, room: Room): (string | null)[] {
  const slots: (string | null)[] = Array.from({ length: room.doorCode.length }, () => null);
  for (const f of room.findings) {
    if (findingState(state, f.id).status !== 'open') slots[f.code.position - 1] = f.code.symbol;
  }
  return slots;
}

export type DoorResult = 'locked' | 'wrong' | 'opened' | 'finished';

export function tryDoor(
  state: GameState,
  content: Content,
  roomId: string,
  code: string,
  now: number,
): { state: GameState; result: DoorResult } {
  const index = content.rooms.findIndex((r) => r.id === roomId);
  const room = content.rooms[index];
  if (!room || !isRoomComplete(state, room)) return { state, result: 'locked' };
  if (code.trim().toUpperCase() !== room.doorCode.toUpperCase()) return { state, result: 'wrong' };
  const s = draft(state);
  if (!s.openedDoors.includes(roomId)) s.openedDoors.push(roomId);
  if (index === content.rooms.length - 1) {
    s.finishedAt = now;
    return { state: s, result: 'finished' };
  }
  s.roomIndex = index + 1;
  return { state: s, result: 'opened' };
}

export function addTime(state: GameState, roomId: string, seconds: number): GameState {
  return { ...state, roomTime: { ...state.roomTime, [roomId]: (state.roomTime[roomId] ?? 0) + seconds } };
}

export function totalTime(state: GameState): number {
  return Object.values(state.roomTime).reduce((a, b) => a + b, 0);
}

export function setCurrentDoc(state: GameState, roomId: string, docId: string): GameState {
  return { ...state, currentDoc: { ...state.currentDoc, [roomId]: docId } };
}
