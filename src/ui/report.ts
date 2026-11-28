import { TYPE_LABELS } from '../content';
import { computeAssessment, topicLabel, type HeatCell, type HeatRow, type ReviewRow } from '../engine/assessment';
import { achievements, maxScore, rankFor, roomResult, starsText } from '../engine/gamification';
import type { App } from './app';
import { brandLockup, brandMark } from './brand';
import { balls, formatDateTime, formatDuration, h, pct } from './dom';
import { confettiFrom, insignia, tweenNumber } from './fx';
import { recordBest } from '../engine/storage';
import { variantCode } from '../engine/variants';
import { commentCard } from './finding-dialog';

const METRIC_ROWS = [
  { key: 'completeness', name: 'Повнота виявлення', how: 'знайдені самостійно ÷ усі знахідки (розкриті не рахуються)' },
  { key: 'classification', name: 'Точність класифікації', how: 'класифіковані правильно з першої спроби ÷ усі знахідки' },
  { key: 'precision', name: 'Точність суджень', how: 'правильно вказані фрагменти ÷ (правильні + хибні знахідки)' },
  { key: 'independence', name: 'Самостійність', how: '1 − використані підказки ÷ (2 × усі знахідки)' },
] as const;

const STATUS_TEXT = { green: 'добре', yellow: 'посередньо', red: 'слабко', grey: 'немає знахідок' } as const;

export function renderReport(app: App): HTMLElement {
  const { content } = app;
  const cfg = content.config;
  const state = app.state!;
  const a = computeAssessment(state, content);
  const finished = state.finishedAt ?? Date.now();

  const levelNum = h('span', { class: 'level__num' }, String(a.level));

  // ---------- 5.1 рівень і вердикт ----------
  const weakList = (rows: HeatRow[]) => (rows.length ? rows.map(topicLabel).join('; ') : '—');
  const levelBlock = h(
    'section',
    { class: 'rsec', 'aria-labelledby': 'r-level' },
    h('h2', { id: 'r-level', class: 'rsec__title' }, '1. Загальний рівень навичок'),
    h(
      'div',
      { class: 'level' },
      h(
        'div',
        { class: 'level__score' },
        h('span', { class: 'level__value' }, levelNum, h('span', { class: 'level__unit' }, '%')),
        h(
          'div',
          { class: 'gauge', role: 'img', 'aria-label': `Рівень ${a.level}% зі 100; пороги ${cfg.verdict.supervised}% і ${cfg.verdict.independent}%` },
          h('span', { class: 'gauge__fill', style: `width:${a.level}%` }),
          h('span', { class: 'gauge__mark', style: `left:${cfg.verdict.supervised}%` }),
          h('span', { class: 'gauge__mark', style: `left:${cfg.verdict.independent}%` }),
        ),
        h('div', { class: 'gauge__labels', 'aria-hidden': 'true' }, h('span', { style: `left:${cfg.verdict.supervised}%` }, `${cfg.verdict.supervised}`), h('span', { style: `left:${cfg.verdict.independent}%` }, `${cfg.verdict.independent}`)),
      ),
      h(
        'div',
        { class: `verdict verdict--${a.verdict.kind}` },
        h('p', { class: 'verdict__label' }, 'Вердикт'),
        h('p', { class: 'verdict__text' }, a.verdict.text),
        h(
          'dl',
          { class: 'verdict__topics' },
          h('dt', null, 'Червоні теми'),
          h('dd', null, weakList(a.red)),
          h('dt', null, 'Жовті теми'),
          h('dd', null, weakList(a.yellow)),
        ),
      ),
    ),
    h(
      'table',
      { class: 'table' },
      h('caption', { class: 'sr-only' }, 'Складові рівня навичок'),
      h(
        'thead',
        null,
        h('tr', null, h('th', { scope: 'col' }, 'Метрика'), h('th', { scope: 'col' }, 'Як рахується'), h('th', { scope: 'col', class: 'num' }, 'Значення'), h('th', { scope: 'col', class: 'num' }, 'Вага'), h('th', { scope: 'col', class: 'num' }, 'Внесок')),
      ),
      h(
        'tbody',
        null,
        METRIC_ROWS.map((m) => {
          const v = a.metrics[m.key];
          const w = cfg.weights[m.key];
          return h(
            'tr',
            null,
            h('th', { scope: 'row' }, m.name),
            h('td', { class: 'muted' }, m.how),
            h('td', { class: 'num mono' }, pct(v)),
            h('td', { class: 'num mono' }, w.toLocaleString('uk-UA')),
            h('td', { class: 'num mono' }, (v * w * 100).toLocaleString('uk-UA', { maximumFractionDigits: 1 })),
          );
        }),
      ),
      h('tfoot', null, h('tr', null, h('th', { scope: 'row', colspan: 4 }, 'Рівень = 100 × Σ (вага × значення)'), h('td', { class: 'num mono strong' }, `${a.level}\u00a0%`))),
    ),
  );

  // ---------- 5.2 теплова карта ----------
  let heatIndex = 0;
  const heatCell = (c: HeatCell, column: string, topic: string) => {
    const exact = c.n ? ((c.hits / c.n) * 100).toLocaleString('uk-UA', { maximumFractionDigits: 1 }) : null;
    const tip = c.n ? `${c.hits} з ${c.n} знахідок · ${exact}\u00a0%` : 'У темі немає знахідок';
    return h(
      'td',
      {
        class: `heat heat--${c.status}`,
        style: `--d:${heatIndex++ * 22}ms`,
        tabindex: 0,
        'data-tip': tip,
        'aria-label': `${topic}, ${column}: ${c.value === null ? 'немає знахідок' : `${c.value}%, ${STATUS_TEXT[c.status]}; ${c.hits} з ${c.n}`}`,
      },
      c.value === null ? '—' : `${c.value}\u00a0%`,
    );
  };
  const heatBlock = h(
    'section',
    { class: 'rsec', 'aria-labelledby': 'r-heat' },
    h('h2', { id: 'r-heat', class: 'rsec__title' }, '2. Теплова карта за темами'),
    h('p', { class: 'rsec__lead' }, 'Частка успіху в кожній темі. «Пункт» і «Тип» оцінюються за першою спробою. Тема вважається червоною або жовтою за середнім трьох комірок.'),
    h(
      'table',
      { class: 'table heatmap' },
      h('caption', { class: 'sr-only' }, 'Теплова карта'),
      h(
        'thead',
        null,
        h('tr', null, h('th', { scope: 'col' }, 'Тема стандарту'), h('th', { scope: 'col', class: 'num' }, 'Знахідок'), h('th', { scope: 'col', class: 'heat-col' }, 'Виявлення'), h('th', { scope: 'col', class: 'heat-col' }, 'Пункт стандарту'), h('th', { scope: 'col', class: 'heat-col' }, 'Тип невідповідності'), h('th', { scope: 'col' }, 'Тема')),
      ),
      h(
        'tbody',
        null,
        a.heatmap.map((r) => {
          const label = topicLabel(r);
          return h(
            'tr',
            null,
            h('th', { scope: 'row' }, h('span', { class: 'mono' }, r.topic), ' ', r.title),
            h('td', { class: 'num mono' }, String(r.n)),
            heatCell(r.detection, 'виявлення', label),
            heatCell(r.clause, 'пункт стандарту', label),
            heatCell(r.type, 'тип невідповідності', label),
            h('td', null, h('span', { class: `topic-status topic-status--${r.status}` }, r.average === null ? 'немає знахідок' : `${STATUS_TEXT[r.status]} · ${r.average}\u00a0%`)),
          );
        }),
      ),
    ),
    h(
      'ul',
      { class: 'legend', 'aria-label': 'Легенда' },
      h('li', null, h('span', { class: 'legend__sw heat--green' }), `≥\u00a0${cfg.heatmap.green}\u00a0%`),
      h('li', null, h('span', { class: 'legend__sw heat--yellow' }), `${cfg.heatmap.yellow}–${cfg.heatmap.green - 1}\u00a0%`),
      h('li', null, h('span', { class: 'legend__sw heat--red' }), `<\u00a0${cfg.heatmap.yellow}\u00a0%`),
      h('li', null, h('span', { class: 'legend__sw heat--grey' }), 'у темі немає знахідок'),
    ),
  );

  // ---------- 5.3 статистика ----------
  const st = a.stats;
  const kv = (k: string, v: string) => h('div', { class: 'kv' }, h('dt', null, k), h('dd', null, v));
  const statsBlock = h(
    'section',
    { class: 'rsec', 'aria-labelledby': 'r-stats' },
    h('h2', { id: 'r-stats', class: 'rsec__title' }, '3. Статистика'),
    h(
      'div',
      { class: 'stats-grid' },
      h(
        'dl',
        { class: 'kvlist' },
        kv('Знайдено самостійно', `${st.found} з ${st.total}`),
        kv(`Розкрито після ${cfg.scoring.maxAttempts} спроб`, String(st.revealed)),
        kv('Хибні спроби', String(st.wrongAttempts)),
        kv('Хибні знахідки', String(st.falseFindings)),
        kv('Підказки «Де шукати»', String(st.whereHints)),
        kv('Підказки «Який розділ стандарту»', st.cleanHints ? `${st.sectionHints} (+${st.cleanHints} на фрагментах без невідповідності)` : String(st.sectionHints)),
        kv('Загальний час', formatDuration(st.totalSeconds)),
        kv('Підсумкові бали', `${st.score} з ${st.total * cfg.scoring.base}`),
      ),
      h(
        'table',
        { class: 'table table--compact' },
        h('caption', { class: 'table__caption' }, 'Час по кімнатах'),
        h('tbody', null, st.roomSeconds.map((r, i) => h('tr', null, h('th', { scope: 'row' }, `${i + 1}. ${r.title}`), h('td', { class: 'num mono' }, formatDuration(r.seconds))))),
      ),
    ),
  );

  // ---------- ігровий підсумок ----------
  const rank = rankFor(st.score, maxScore(content), cfg.gamification.ranks);
  const badges = achievements(state, content);
  const record = recordBest(app.best, { score: st.score, level: a.level, rank: rank.title, startedAt: state.startedAt, finishedAt: finished });
  const beat = record.isRecord && record.previous && record.previous.startedAt !== state.startedAt;
  const recordTag = record.isRecord
    ? h('span', { class: 'record-stamp' }, beat ? 'Новий рекорд!' : 'Ваш рекорд')
    : h('span', { class: 'record-note' }, `Рекорд: ${balls(record.previous!.score)}`);
  const gameBlock = h(
    'section',
    { class: 'rsec', 'aria-labelledby': 'r-game' },
    h('h2', { id: 'r-game', class: 'rsec__title' }, '4. Звання, зірки й досягнення'),
    h(
      'p',
      { class: 'final-rank' },
      h('span', { class: 'final-rank__badge' }, insignia(rank.index + 1)),
      h('span', { class: 'final-rank__label' }, 'Підсумкове звання'),
      h('span', { class: 'final-rank__title' }, rank.title),
      h('span', null, `${st.score} з ${maxScore(content)} балів · найдовша серія: ${state.bestStreak ?? 0}`),
      recordTag,
    ),
    h(
      'div',
      { class: 'stats-grid' },
      h(
        'table',
        { class: 'table table--compact rooms-stars' },
        h('caption', { class: 'table__caption' }, 'Зірки за кімнати'),
        h(
          'tbody',
          null,
          content.rooms.map((room, i) => {
            const r = roomResult(state, content, room);
            return h(
              'tr',
              null,
              h('th', { scope: 'row' }, `${i + 1}. ${room.title}`),
              h('td', { 'aria-label': `${r.stars ?? 0} з 3 зірок` }, h('span', { class: 'stars', 'aria-hidden': 'true' }, starsText(r.stars ?? 0))),
              h('td', { class: 'num mono' }, `${r.points}/${r.max}`),
            );
          }),
        ),
      ),
      h(
        'div',
        null,
        h('p', { class: 'table__caption' }, `Досягнення · ${badges.filter((b) => b.earned).length} з ${badges.length}`),
        h(
          'ul',
          { class: 'badges' },
          badges.map((b, i) =>
            h(
              'li',
              { class: `badge${b.earned ? ' is-earned badge--pop' : ''}`, style: `--i:${i}` },
              h('span', { class: 'badge__title' }, b.title, b.earned ? null : h('span', { class: 'sr-only' }, ' (ще не отримано)')),
              h('span', { class: 'badge__text' }, b.description),
            ),
          ),
        ),
      ),
    ),
  );

  // ---------- 5.4 розбір знахідок ----------
  const onlyErrors = h('input', { type: 'checkbox', id: 'only-errors' });
  const tbody = h('tbody', null);
  const renderReview = () => {
    const rows = a.review.filter((r) => !onlyErrors.checked || r.result !== 'first');
    tbody.replaceChildren(
      ...(rows.length
        ? rows.flatMap((r, i) => reviewRows(app, r, i))
        : [h('tr', null, h('td', { colspan: 4, class: 'muted' }, 'Помилок немає: усі знахідки класифіковано з першої спроби.'))]),
    );
  };
  onlyErrors.addEventListener('change', renderReview);
  renderReview();

  const reviewBlock = h(
    'section',
    { class: 'rsec rsec--review', 'aria-labelledby': 'r-review' },
    h(
      'div',
      { class: 'rsec__head' },
      h('h2', { id: 'r-review', class: 'rsec__title' }, '5. Розбір знахідок'),
      h('label', { class: 'check no-print', for: 'only-errors' }, onlyErrors, ' Показати лише помилки'),
    ),
    h(
      'table',
      { class: 'table review' },
      h('caption', { class: 'sr-only' }, 'Усі невідповідності та результати'),
      h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Документ і фрагмент'), h('th', { scope: 'col' }, 'Правильна відповідь'), h('th', { scope: 'col' }, 'Результат'), h('th', { scope: 'col' }, 'Ваше обґрунтування'))),
      tbody,
    ),
  );

  const printBtn = h('button', { type: 'button', class: 'btn btn--primary', onclick: () => window.print() }, 'Зберегти як PDF');
  const restartBtn = h('button', { type: 'button', class: 'btn', onclick: () => app.restart() }, 'Почати знову');

  requestAnimationFrame(() => {
    tweenNumber(levelNum, 0, a.level, 1200);
    if (beat) window.setTimeout(() => confettiFrom(document.querySelector('.record-stamp'), 90, 1.1), 900);
  });

  return h(
    'div',
    { class: 'page page--report' },
    h('header', { class: 'appbar no-print' }, h('div', { class: 'appbar__inner' }, brandLockup(cfg.companyShort, 'Аудит ISMS · Звіт'), h('div', { class: 'appbar__actions' }, restartBtn, printBtn))),
    h(
      'main',
      { class: 'report', id: 'main' },
      h(
        'header',
        { class: 'report__head' },
        h('div', { class: 'report__brand' }, brandMark(), h('span', null, 'ISMS Escape Room · ', cfg.company)),
        h('h1', { class: 'report__title', tabindex: -1, 'data-autofocus': true }, 'Оцінка навичок аудитора'),
        h('p', { class: 'report__subtitle' }, 'Auditor Skills Assessment · ISO/IEC 27001:2022'),
        h(
          'dl',
          { class: 'report__meta' },
          h('div', null, h('dt', null, 'Аудитор'), h('dd', null, state.playerName)),
          h('div', null, h('dt', null, 'Розпочато'), h('dd', null, formatDateTime(state.startedAt))),
          h('div', null, h('dt', null, 'Завершено'), h('dd', null, formatDateTime(finished))),
          h('div', null, h('dt', null, 'Версія контенту'), h('dd', { class: 'mono' }, cfg.contentVersion)),
          h('div', null, h('dt', null, 'Варіант'), h('dd', { class: 'mono' }, variantCode(app.base, state.active))),
        ),
        h('p', { class: 'report__note' }, 'Звіт оцінює навички студента як внутрішнього аудитора, а не готовність компанії до аудиту. Бали — ігрова мотивація; рівень навичок рахується окремо.'),
      ),
      levelBlock,
      heatBlock,
      statsBlock,
      gameBlock,
      reviewBlock,
      h('footer', { class: 'report__foot' }, `${cfg.company} і всі документи вигадані. Вимоги стандарту подано переказом.`),
    ),
  );
}

const RESULT_TEXT: Record<ReviewRow['result'], string> = {
  first: 'З 1-ї спроби',
  later: '',
  revealed: 'Розкрито',
  open: 'Не закрито',
};

function reviewRows(app: App, r: ReviewRow, index: number): HTMLTableRowElement[] {
  const { content } = app;
  const f = r.finding;
  const result = r.result === 'later' ? `З ${r.attempts}-ї спроби` : RESULT_TEXT[r.result];
  const firstWrong =
    r.firstAnswer && r.result !== 'first'
      ? h(
          'p',
          { class: 'muted small' },
          'Перша відповідь: ',
          h('span', { class: 'mono' }, r.firstAnswer.clause),
          `, ${TYPE_LABELS[r.firstAnswer.type].toLowerCase()}`,
        )
      : null;
  const main = h(
    'tr',
    { class: 'review__row' },
    h(
      'td',
      null,
      h('p', { class: 'review__where' }, h('span', { class: 'mono' }, `${index + 1}.`), ` ${r.roomTitle} · `, h('span', { class: 'mono' }, r.docNumber), ` ${r.docTitle}`),
      h('p', { class: 'review__quote' }, `«${r.quote}»`),
    ),
    h(
      'td',
      null,
      h('p', null, h('span', { class: 'mono' }, f.acceptedClauses.join(', '))),
      h('p', null, h('span', { class: `type-pill type-pill--${f.type}` }, TYPE_LABELS[f.type])),
    ),
    h(
      'td',
      null,
      h('span', { class: `result result--${r.result}` }, result),
      r.usedSectionHint ? h('p', { class: 'muted small' }, 'з підказкою розділу') : null,
      firstWrong,
    ),
    h('td', null, r.rationale ? r.rationale : h('span', { class: 'muted' }, '—')),
  );
  const comment = h('tr', { class: 'review__comment' }, h('td', { colspan: 4 }, h('p', { class: 'review__comment-label' }, 'Коментар аудитора'), commentCard(content, f.id)));
  return [main, comment];
}
