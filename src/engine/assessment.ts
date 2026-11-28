import type { Config, Content, Finding, GameState, NcType } from '../types';
import { findingState, totalTime } from './game';
import { scoreBreakdown, wrongAttempts } from './scoring';

export interface Metrics {
  /** Знайдені самостійно ÷ усі знахідки */
  completeness: number;
  /** Класифіковані правильно з першої спроби ÷ усі знахідки */
  classification: number;
  /** Правильно вказані фрагменти ÷ (правильні + хибні знахідки) */
  precision: number;
  /** 1 − використані підказки ÷ (2 × усі знахідки) */
  independence: number;
}

export type HeatStatus = 'green' | 'yellow' | 'red' | 'grey';

export interface HeatCell {
  hits: number;
  n: number;
  /** Частка успіху 0–100 або null, якщо знахідок у темі немає */
  value: number | null;
  status: HeatStatus;
}

export interface HeatRow {
  topic: string;
  title: string;
  n: number;
  detection: HeatCell;
  clause: HeatCell;
  type: HeatCell;
  average: number | null;
  status: HeatStatus;
}

export type VerdictKind = 'independent' | 'supervised' | 'needs-work';

export type ReviewResult = 'first' | 'later' | 'revealed' | 'open';

export interface ReviewRow {
  finding: Finding;
  roomTitle: string;
  docTitle: string;
  docNumber: string;
  quote: string;
  result: ReviewResult;
  attempts: number;
  rationale: string;
  usedSectionHint: boolean;
  firstAnswer: { clause: string; type: NcType } | null;
}

export interface Stats {
  total: number;
  found: number;
  revealed: number;
  open: number;
  wrongAttempts: number;
  falseFindings: number;
  whereHints: number;
  sectionHints: number;
  cleanHints: number;
  totalSeconds: number;
  roomSeconds: { roomId: string; title: string; seconds: number }[];
  score: number;
}

export interface Assessment {
  metrics: Metrics;
  level: number;
  heatmap: HeatRow[];
  red: HeatRow[];
  yellow: HeatRow[];
  verdict: { kind: VerdictKind; text: string };
  stats: Stats;
  review: ReviewRow[];
}

export function heatStatus(value: number | null, cfg: Config['heatmap']): HeatStatus {
  if (value === null) return 'grey';
  if (value >= cfg.green) return 'green';
  if (value >= cfg.yellow) return 'yellow';
  return 'red';
}

function cell(hits: number, n: number, cfg: Config['heatmap']): HeatCell {
  const value = n === 0 ? null : Math.round((hits / n) * 100);
  return { hits, n, value, status: heatStatus(value, cfg) };
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export function computeMetrics(state: GameState, content: Content): Metrics {
  const all = [...content.findingById.keys()];
  const n = all.length;
  if (n === 0) return { completeness: 0, classification: 0, precision: 0, independence: 0 };

  let found = 0;
  let revealed = 0;
  let firstTry = 0;
  let sectionHints = 0;
  for (const id of all) {
    const fs = findingState(state, id);
    if (fs.status === 'found') found++;
    if (fs.status === 'revealed') revealed++;
    const a = fs.attempts[0];
    if (a && a.clauseOk && a.typeOk) firstTry++;
    if (fs.sectionHint) sectionHints++;
  }
  const whereHints = Object.values(state.whereHints).reduce((x, y) => x + y, 0);
  const hints = whereHints + sectionHints + state.cleanHints.length;
  // Розкрита знахідка теж означає, що гравець указав на правильний фрагмент
  const located = found + revealed;
  const judged = located + state.falseFindings.length;

  return {
    completeness: found / n,
    classification: firstTry / n,
    precision: judged === 0 ? 0 : located / judged,
    independence: clamp01(1 - hints / (2 * n)),
  };
}

export function computeLevel(m: Metrics, w: Config['weights']): number {
  const raw =
    w.completeness * m.completeness +
    w.classification * m.classification +
    w.precision * m.precision +
    w.independence * m.independence;
  return Math.round(100 * raw);
}

export function computeHeatmap(state: GameState, content: Content): HeatRow[] {
  const cfg = content.config;
  return cfg.sections.map((section) => {
    const findings = [...content.findingById.values()].filter((f) => f.topic === section.id);
    let detected = 0;
    let clauseHits = 0;
    let typeHits = 0;
    for (const f of findings) {
      const fs = findingState(state, f.id);
      if (fs.status === 'found') detected++;
      const a = fs.attempts[0];
      if (a?.clauseOk) clauseHits++;
      if (a?.typeOk) typeHits++;
    }
    const n = findings.length;
    // Пункт і тип оцінюємо за першою спробою; знахідки без спроб рахуємо як неуспіх
    const detection = cell(detected, n, cfg.heatmap);
    const clause = cell(clauseHits, n, cfg.heatmap);
    const type = cell(typeHits, n, cfg.heatmap);
    const values = [detection.value, clause.value, type.value].filter((v): v is number => v !== null);
    const average = values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null;
    return {
      topic: section.id,
      title: section.title,
      n,
      detection,
      clause,
      type,
      average,
      status: heatStatus(average, cfg.heatmap),
    };
  });
}

export function topicLabel(row: Pick<HeatRow, 'topic' | 'title'>): string {
  return row.topic.startsWith('A.') ? `${row.topic} ${row.title}` : `${row.topic}. ${row.title}`;
}

export function computeVerdict(
  level: number,
  heatmap: HeatRow[],
  cfg: Config['verdict'],
): { kind: VerdictKind; text: string } {
  const red = heatmap.filter((r) => r.status === 'red');
  const yellow = heatmap.filter((r) => r.status === 'yellow');
  if (level >= cfg.independent && red.length === 0) {
    return { kind: 'independent', text: 'Готовий/а самостійно проводити внутрішній аудит' };
  }
  if (level >= cfg.supervised) {
    return { kind: 'supervised', text: 'Готовий/а до участі в аудиті під керівництвом провідного аудитора' };
  }
  const weak = [...red, ...yellow];
  const list = weak.length
    ? weak.map(topicLabel).join('; ')
    : [...heatmap].filter((r) => r.average !== null).sort((a, b) => a.average! - b.average!).slice(0, 3).map(topicLabel).join('; ');
  return { kind: 'needs-work', text: `Потрібно додатково опрацювати розділи: ${list}` };
}

export function computeAssessment(state: GameState, content: Content): Assessment {
  const cfg = content.config;
  const metrics = computeMetrics(state, content);
  const level = computeLevel(metrics, cfg.weights);
  const heatmap = computeHeatmap(state, content);
  const verdict = computeVerdict(level, heatmap, cfg.verdict);

  const review: ReviewRow[] = [];
  let found = 0;
  let revealed = 0;
  let open = 0;
  let wrong = 0;
  let sectionHints = 0;
  for (const room of content.rooms) {
    for (const f of [...room.findings].sort(
      (a, b) => fragmentOrder(content, a.id) - fragmentOrder(content, b.id),
    )) {
      const fs = findingState(state, f.id);
      const loc = content.findingLocation.get(f.id)!;
      const doc = room.documents.find((d) => d.id === loc.docId)!;
      wrong += wrongAttempts(fs);
      if (fs.sectionHint) sectionHints++;
      let result: ReviewResult;
      if (fs.status === 'found') {
        found++;
        result = fs.attempts.length === 1 ? 'first' : 'later';
      } else if (fs.status === 'revealed') {
        revealed++;
        result = 'revealed';
      } else {
        open++;
        result = 'open';
      }
      review.push({
        finding: f,
        roomTitle: room.title,
        docTitle: doc.title,
        docNumber: doc.meta.number,
        quote: loc.quote,
        result,
        attempts: fs.attempts.length,
        rationale: fs.rationale,
        usedSectionHint: fs.sectionHint,
        firstAnswer: fs.attempts[0] ? { clause: fs.attempts[0].clause, type: fs.attempts[0].type } : null,
      });
    }
  }

  const stats: Stats = {
    total: review.length,
    found,
    revealed,
    open,
    wrongAttempts: wrong,
    falseFindings: state.falseFindings.length,
    whereHints: Object.values(state.whereHints).reduce((a, b) => a + b, 0),
    sectionHints,
    cleanHints: state.cleanHints.length,
    totalSeconds: totalTime(state),
    roomSeconds: content.rooms.map((r) => ({ roomId: r.id, title: r.title, seconds: state.roomTime[r.id] ?? 0 })),
    score: scoreBreakdown(state, cfg.scoring).total,
  };

  return {
    metrics,
    level,
    heatmap,
    red: heatmap.filter((r) => r.status === 'red'),
    yellow: heatmap.filter((r) => r.status === 'yellow'),
    verdict,
    stats,
    review,
  };
}

const orderCache = new WeakMap<Content, Map<string, number>>();

/** Порядок знахідки в документах кімнати — щоб розбір ішов так, як гравець читав. */
function fragmentOrder(content: Content, findingId: string): number {
  let map = orderCache.get(content);
  if (!map) {
    map = new Map();
    let i = 0;
    for (const loc of content.fragmentById.values()) {
      if (loc.findingId) map.set(loc.findingId, i);
      i++;
    }
    orderCache.set(content, map);
  }
  return map.get(findingId) ?? 0;
}
