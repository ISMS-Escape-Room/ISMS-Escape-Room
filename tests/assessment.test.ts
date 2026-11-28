import { describe, expect, it } from 'vitest';
import {
  computeAssessment,
  computeLevel,
  computeMetrics,
  computeVerdict,
  heatStatus,
  type HeatRow,
} from '../src/engine/assessment';
import { submitAnswer, useSectionHint, useWhereHint } from '../src/engine/game';
import { cleanFragment, content, fragmentOf, freshState, solveAll, wrongClause, wrongType } from './helpers';

const cfg = content.config;
const N = content.findingById.size;

describe('Метрики (розділ 5.1)', () => {
  it('ідеальне проходження — 100 %', () => {
    const a = computeAssessment(solveAll(freshState()), content);
    expect(a.metrics).toEqual({ completeness: 1, classification: 1, precision: 1, independence: 1 });
    expect(a.level).toBe(100);
    expect(a.verdict.kind).toBe('independent');
  });

  it('формула рівня використовує ваги з конфігурації', () => {
    const m = { completeness: 0.5, classification: 1, precision: 0, independence: 1 };
    expect(computeLevel(m, cfg.weights)).toBe(Math.round(100 * (0.4 * 0.5 + 0.3 * 1 + 0 + 0.1 * 1)));
    expect(computeLevel(m, { completeness: 1, classification: 0, precision: 0, independence: 0 })).toBe(50);
  });

  it('розкриті знахідки не входять у повноту', () => {
    const f = [...content.findingById.values()][0];
    let s = freshState();
    for (let i = 0; i < 3; i++) s = submitAnswer(s, content, fragmentOf(f.id), wrongClause(f.id), f.type, '').state;
    const m = computeMetrics(s, content);
    expect(m.completeness).toBe(0);
  });

  it('класифікація рахується лише за першою спробою', () => {
    const f = [...content.findingById.values()][0];
    let s = submitAnswer(freshState(), content, fragmentOf(f.id), f.acceptedClauses[0], wrongType(f.type), '').state;
    s = submitAnswer(s, content, fragmentOf(f.id), f.acceptedClauses[0], f.type, '').state;
    const m = computeMetrics(s, content);
    expect(m.completeness).toBeCloseTo(1 / N);
    expect(m.classification).toBe(0);
  });

  it('точність суджень = правильні ÷ (правильні + хибні знахідки)', () => {
    let s = solveAll(freshState());
    s = submitAnswer(s, content, cleanFragment(), '5.2', 'minor', '').state;
    expect(computeMetrics(s, content).precision).toBeCloseTo(N / (N + 1));
  });

  it('самостійність = 1 − підказки ÷ (2 × усі знахідки)', () => {
    const room = content.rooms[0];
    let s = useWhereHint(freshState(), content, room.id, null).state;
    s = useSectionHint(s, content, fragmentOf(room.findings[0].id)).state;
    s = solveAll(s);
    expect(computeMetrics(s, content).independence).toBeCloseTo(1 - 2 / (2 * N));
  });
});

describe('Теплова карта (розділ 5.2)', () => {
  it('пороги кольорів: ≥80 зелений, 50–79 жовтий, <50 червоний, без знахідок сірий', () => {
    expect(heatStatus(80, cfg.heatmap)).toBe('green');
    expect(heatStatus(79, cfg.heatmap)).toBe('yellow');
    expect(heatStatus(50, cfg.heatmap)).toBe('yellow');
    expect(heatStatus(49, cfg.heatmap)).toBe('red');
    expect(heatStatus(null, cfg.heatmap)).toBe('grey');
  });

  it('містить усі теми з конфігурації, а кожна знахідка належить одній темі', () => {
    const rows = computeAssessment(freshState(), content).heatmap;
    expect(rows.map((r) => r.topic)).toEqual(cfg.sections.map((s) => s.id));
    expect(rows.reduce((n, r) => n + r.n, 0)).toBe(N);
  });

  it('помилка в типі робить червоною лише колонку «Тип»', () => {
    const topic = [...content.findingById.values()][0].topic;
    let s = freshState();
    for (const f of content.findingById.values()) {
      const t = f.topic === topic ? wrongType(f.type) : f.type;
      s = submitAnswer(s, content, fragmentOf(f.id), f.acceptedClauses[0], t, '').state;
      if (t !== f.type) s = submitAnswer(s, content, fragmentOf(f.id), f.acceptedClauses[0], f.type, '').state;
    }
    const row = computeAssessment(s, content).heatmap.find((r) => r.topic === topic)!;
    expect(row.detection.status).toBe('green');
    expect(row.clause.status).toBe('green');
    expect(row.type.status).toBe('red');
  });
});

describe('Вердикт (розділ 5.5)', () => {
  const row = (topic: string, average: number | null): HeatRow => {
    const status = heatStatus(average, cfg.heatmap);
    const cell = { hits: 0, n: 1, value: average, status };
    return { topic, title: topic, n: 1, detection: cell, clause: cell, type: cell, average, status };
  };

  it('≥85 % і жодної червоної теми — самостійний аудит', () => {
    expect(computeVerdict(90, [row('4', 100), row('5', 60)], cfg.verdict).kind).toBe('independent');
  });

  it('≥85 %, але є червона тема — під керівництвом', () => {
    expect(computeVerdict(90, [row('4', 100), row('5', 30)], cfg.verdict).kind).toBe('supervised');
  });

  it('65–84 % — під керівництвом', () => {
    expect(computeVerdict(65, [row('4', 100)], cfg.verdict).kind).toBe('supervised');
    expect(computeVerdict(84, [row('4', 100)], cfg.verdict).kind).toBe('supervised');
  });

  it('<65 % — перелік розділів для опрацювання', () => {
    const v = computeVerdict(64, [row('4', 100), row('9', 40), row('A.8', 70)], cfg.verdict);
    expect(v.kind).toBe('needs-work');
    expect(v.text).toContain('9.');
    expect(v.text).toContain('A.8');
    expect(v.text).not.toContain('4.');
  });
});

describe('Розбір знахідок (розділ 5.4)', () => {
  it('позначає результат кожної знахідки', () => {
    const [first, second] = content.rooms[0].findings;
    let s = submitAnswer(freshState(), content, fragmentOf(first.id), first.acceptedClauses[0], first.type, 'бо так').state;
    s = submitAnswer(s, content, fragmentOf(second.id), wrongClause(second.id), second.type, '').state;
    s = submitAnswer(s, content, fragmentOf(second.id), second.acceptedClauses[0], second.type, '').state;
    const review = computeAssessment(s, content).review;
    expect(review).toHaveLength(N);
    const r1 = review.find((r) => r.finding.id === first.id)!;
    const r2 = review.find((r) => r.finding.id === second.id)!;
    expect(r1).toMatchObject({ result: 'first', rationale: 'бо так' });
    expect(r2).toMatchObject({ result: 'later', attempts: 2 });
  });
});
