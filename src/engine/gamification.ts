// Ігровий шар: звання, серії, зірки за кімнати й досягнення.
// На бали з таблиці FR-06 і на оцінку навичок не впливає — лише мотивація.
import type { Config, Content, GameState, Room } from '../types';
import { computeLevel, computeMetrics } from './assessment';
import { findingState } from './game';
import { findingPoints } from './scoring';

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export function maxScore(content: Content): number {
  return content.findingById.size * content.config.scoring.base;
}

export interface RankInfo {
  index: number;
  title: string;
  next: string | null;
  /** Прогрес до наступного звання, 0–1 */
  progress: number;
  pointsToNext: number;
}

export function rankFor(score: number, max: number, ranks: Config['gamification']['ranks']): RankInfo {
  const share = max > 0 ? score / max : 0;
  let index = 0;
  ranks.forEach((r, i) => {
    if (share >= r.min) index = i;
  });
  const cur = ranks[index];
  const next = ranks[index + 1];
  return {
    index,
    title: cur.title,
    next: next?.title ?? null,
    progress: next ? clamp01((share - cur.min) / (next.min - cur.min)) : 1,
    pointsToNext: next ? Math.max(0, Math.ceil(next.min * max - score)) : 0,
  };
}

export interface RoomResult {
  points: number;
  max: number;
  /** 1–3 після відчинення дверей, до того null */
  stars: number | null;
  complete: boolean;
  firstTry: number;
  revealed: number;
  hints: number;
  falseFindings: number;
}

/** Бали кімнати: знахідки мінус штрафи, що сталися саме в цій кімнаті. */
export function roomResult(state: GameState, content: Content, room: Room): RoomResult {
  const s = content.config.scoring;
  let pts = 0;
  let firstTry = 0;
  let revealed = 0;
  let sectionHints = 0;
  for (const f of room.findings) {
    const fs = findingState(state, f.id);
    pts += findingPoints(fs, s);
    if (fs.status === 'found' && fs.attempts.length === 1) firstTry++;
    if (fs.status === 'revealed') revealed++;
    if (fs.sectionHint) sectionHints++;
  }
  const where = state.whereHints[room.id] ?? 0;
  const falseFindings = state.falseFindings.filter((f) => f.roomId === room.id).length;
  const cleanHints = state.cleanHints.filter((id) => content.fragmentById.get(id)?.roomId === room.id).length;
  const points = Math.max(
    0,
    pts - where * s.whereHintCost - falseFindings * s.falseFindingPenalty - cleanHints * s.cleanFragmentHintPenalty,
  );
  const max = room.findings.length * s.base;
  const complete = state.openedDoors.includes(room.id);
  const [two, three] = content.config.gamification.stars;
  const share = max ? points / max : 0;
  return {
    points,
    max,
    stars: complete ? (share >= three ? 3 : share >= two ? 2 : 1) : null,
    complete,
    firstTry,
    revealed,
    hints: where + sectionHints + cleanHints,
    falseFindings,
  };
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  earned: boolean;
}

export function achievements(state: GameState, content: Content): Achievement[] {
  const cfg = content.config;
  const best = state.bestStreak ?? 0;
  const anyFound = [...content.findingById.keys()].some((id) => findingState(state, id).status === 'found');
  const headerFound = [...content.findingLocation].some(
    ([id, loc]) => loc.sectionKey === 'meta' && findingState(state, id).status === 'found',
  );
  const done = content.rooms
    .map((room) => ({ room, r: roomResult(state, content, room) }))
    .filter((x) => x.r.complete);
  const noHints = done.some((x) => x.r.hints === 0);
  const flawless = done.some((x) => x.r.firstTry === x.room.findings.length && x.r.hints === 0 && x.r.falseFindings === 0);
  const fast = done.some((x) => x.r.revealed === 0 && (state.roomTime[x.room.id] ?? 0) <= cfg.gamification.fastRoomSeconds);
  const level = state.finishedAt ? computeLevel(computeMetrics(state, content), cfg.weights) : 0;
  const minutes = Math.round(cfg.gamification.fastRoomSeconds / 60);

  const a = (id: string, title: string, description: string, earned: boolean): Achievement => ({ id, title, description, earned });
  return [
    a('first', 'Перша знахідка', 'Зафіксувати першу невідповідність', anyFound),
    a('header', 'Читаю шапку', 'Знайти невідповідність у реквізитах документа', headerFound),
    a('streak3', 'Влучно', '3 знахідки поспіль з першої спроби', best >= 3),
    a('streak5', 'Снайпер', '5 знахідок поспіль з першої спроби', best >= 5),
    a('nohints', 'Сам собі аудитор', 'Пройти кімнату без жодної підказки', noHints),
    a('flawless', 'Чиста робота', 'Пройти кімнату без помилок і підказок', flawless),
    a('fast', 'Експрес-аудит', `Пройти кімнату за ${minutes} хв без розкритих знахідок`, fast),
    a('lead', 'Готовий до аудиту', `Завершити гру з рівнем навичок від ${cfg.verdict.independent} %`, level >= cfg.verdict.independent),
  ];
}

export function earnedIds(state: GameState, content: Content): Set<string> {
  return new Set(achievements(state, content).filter((x) => x.earned).map((x) => x.id));
}

export const starsText = (n: number, of = 3) => '★'.repeat(n) + '☆'.repeat(Math.max(0, of - n));
