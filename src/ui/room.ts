import { TYPE_LABELS } from '../content';
import {
  addTime,
  collectedCode,
  docProgress,
  findingState,
  isCheckedClean,
  isRoomComplete,
  roomProgress,
  setCurrentDoc,
  totalTime,
  tryDoor,
  useWhereHint,
} from '../engine/game';
import { achievements, earnedIds, maxScore, rankFor, roomResult, starsText } from '../engine/gamification';
import { totalScore } from '../engine/scoring';
import type { Room } from '../types';
import type { App } from './app';
import { brandLockup, LOCK_ICON } from './brand';
import { renderDocument, type RenderedDocument } from './document';
import { balls, formatClock, formatDuration, h, prefersReducedMotion, svg } from './dom';
import { openCommentDialog, openFragmentDialog } from './finding-dialog';
import { bubble, confettiFrom, insignia, rankUpOverlay, replayClass, tweenNumber } from './fx';

const VAULT_DOOR = `<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
  <circle cx="50" cy="50" r="47" class="vault__plate"/>
  <circle cx="50" cy="50" r="39" class="vault__ring"/>
  <g class="vault__bolts">
    <circle cx="50" cy="7.5" r="2.2"/><circle cx="92.5" cy="50" r="2.2"/><circle cx="50" cy="92.5" r="2.2"/><circle cx="7.5" cy="50" r="2.2"/>
    <circle cx="80" cy="20" r="2.2"/><circle cx="80" cy="80" r="2.2"/><circle cx="20" cy="80" r="2.2"/><circle cx="20" cy="20" r="2.2"/>
  </g>
  <g class="vault__wheel">
    <line x1="50" y1="50" x2="50" y2="24"/><line x1="50" y1="50" x2="72.5" y2="63"/><line x1="50" y1="50" x2="27.5" y2="63"/>
    <circle cx="50" cy="24" r="3.4"/><circle cx="72.5" cy="63" r="3.4"/><circle cx="27.5" cy="63" r="3.4"/>
    <circle cx="50" cy="50" r="7.5" class="vault__hub"/>
  </g>
</svg>`;

export class RoomView {
  readonly el: HTMLElement;
  private readonly room: Room;
  private readonly roomIndex: number;
  private docId: string;
  private rendered: RenderedDocument | null = null;
  private timerId: number | undefined;
  private hintTimer: number | undefined;
  private ticks = 0;
  private finishing = false;

  private readonly statScore = h('span', { class: 'stat__value' });
  private readonly scoreStat = h('div', { class: 'stat stat--score' }, h('span', { class: 'stat__label' }, 'Бали'), this.statScore);
  private readonly rankTitle = h('span', { class: 'rank__title' });
  private readonly rankBadge = h('span', { class: 'rank__badge' });
  private readonly rankFill = h('span', { class: 'rank__fill' });
  private readonly rankStat = h(
    'div',
    { class: 'stat stat--rank' },
    h('span', { class: 'stat__label' }, 'Звання'),
    h('span', { class: 'rank__row' }, this.rankBadge, this.rankTitle),
    h('span', { class: 'rank__bar', 'aria-hidden': 'true' }, this.rankFill),
  );
  private readonly statStreak = h('span', { class: 'stat__value' });
  /** Що було до останньої дії — щоб показати «+10», нове звання чи досягнення */
  private snapshot = {
    score: 0,
    rank: 0,
    streak: 0,
    complete: false,
    earned: new Set<string>(),
    slots: new Set<number>(),
    closed: new Set<string>(),
  };
  private shownRank = -1;
  private readonly earnedAtStart: Set<string>;
  private readonly statFound = h('span', { class: 'stat__value' });
  private readonly statTime = h('span', { class: 'stat__value', 'aria-live': 'off' });
  private readonly docNav = h('ul', { class: 'docnav__list' });
  private readonly paperHost = h('div', { class: 'viewer__paper' });
  private readonly whereBox = h('div', { class: 'wherebox', hidden: true });
  private readonly whereStatus = h('p', { class: 'viewer__status', 'aria-live': 'polite' });
  private readonly whereBtn: HTMLButtonElement;
  private readonly inventory = h('section', { class: 'panel', 'aria-labelledby': 'inv-title' });
  private readonly log = h('section', { class: 'panel', 'aria-labelledby': 'log-title' });
  private readonly door = h('section', { class: 'panel door', 'aria-labelledby': 'door-title' });
  private readonly announcer = h('div', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
  private readonly workspace: HTMLElement;

  constructor(private readonly app: App) {
    const { rooms } = app.content;
    const state = app.state!;
    this.roomIndex = Math.min(state.roomIndex, rooms.length - 1);
    this.room = rooms[this.roomIndex];
    const savedDoc = state.currentDoc[this.room.id];
    this.docId = this.room.documents.some((d) => d.id === savedDoc) ? savedDoc : this.room.documents[0].id;

    const s = app.content.config.scoring;
    this.whereBtn = h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => this.askWhereHint() }, `Де шукати? · −${s.whereHintCost}`);

    this.workspace = h(
      'main',
      { class: 'workspace', id: 'main' },
      h('nav', { class: 'docnav', 'aria-labelledby': 'docnav-title' }, h('h2', { id: 'docnav-title', class: 'panel__title' }, 'Документи кімнати'), this.docNav),
      h(
        'section',
        { class: 'viewer', 'aria-label': 'Перегляд документа' },
        this.renderHowTo(),
        h('div', { class: 'viewer__bar' }, h('p', { class: 'viewer__tip' }, 'Клацніть речення чи рядок таблиці (або Tab і Enter), щоб зафіксувати знахідку.'), this.whereBtn),
        this.whereBox,
        this.whereStatus,
        this.paperHost,
      ),
      h('aside', { class: 'side', 'aria-label': 'Інвентар, журнал і двері' }, this.inventory, this.log, this.door),
    );

    this.el = h('div', { class: 'page page--room' }, this.renderAppbar(), this.renderRoombar(), this.workspace, this.announcer);

    this.paperHost.addEventListener('click', (e) => this.onFragmentActivate(e));
    this.paperHost.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') this.onFragmentActivate(e);
    });

    this.renderAll();
    this.snapshot = this.takeSnapshot();
    this.earnedAtStart = this.snapshot.earned;
    this.playIntro();
    this.timerId = window.setInterval(() => this.tick(), 1000);
  }

  destroy(): void {
    window.clearInterval(this.timerId);
    window.clearTimeout(this.hintTimer);
    this.app.persist();
  }

  // ---------- каркас ----------

  private renderAppbar(): HTMLElement {
    const stat = (label: string, value: HTMLElement) => h('div', { class: 'stat' }, h('span', { class: 'stat__label' }, label), value);
    return h(
      'header',
      { class: 'appbar' },
      h(
        'div',
        { class: 'appbar__inner' },
        brandLockup(this.app.content.config.companyShort, 'Аудит ISMS'),
        h('div', { class: 'stats' }, this.rankStat, this.scoreStat, stat('Серія', this.statStreak), stat('Знайдено', this.statFound), stat('Час', this.statTime)),
        h('button', { type: 'button', class: 'btn btn--appbar', onclick: () => this.app.restart() }, 'Почати знову'),
      ),
    );
  }

  /** Коротка пам’ятка: розгорнута в першій кімнаті, далі згорнута. */
  private renderHowTo(): HTMLElement {
    const { scoring } = this.app.content.config;
    const step = (title: string, text: string) => h('li', null, h('strong', null, title), ' ', text);
    return h(
      'details',
      { class: 'howto', open: this.roomIndex === 0 },
      h('summary', null, 'Як грати'),
      h(
        'ol',
        { class: 'howto__steps' },
        step('Читайте документ.', 'Шукайте, чого бракує з того, що вимагає стандарт: документ не затверджено, розділ порожній, щось «не проводиться», у таблиці прочерк, людина перевіряє сама себе.'),
        step('Клацніть на це речення чи рядок.', 'Відкриється вікно знахідки.'),
        step('Оберіть пункт стандарту.', 'Список уже звужено до розділів цієї кімнати, а під ним видно, що вимагає кожен пункт.'),
        step('Оберіть тип.', 'Немає зовсім — значна; є, але з дірою — незначна; поки все гаразд, але ризиковано — спостереження.'),
        step('Зберіть код і відчиніть двері.', `Кожна знахідка дає символ коду. Застрягли — беріть підказку, вона коштує ${scoring.whereHintCost}–${scoring.sectionHintPenalty} бали.`),
      ),
    );
  }

  private renderRoombar(): HTMLElement {
    const { rooms } = this.app.content;
    const steps = rooms.map((r, i) => {
      const state = i < this.roomIndex ? 'done' : i === this.roomIndex ? 'current' : 'todo';
      const stars = state === 'done' ? roomResult(this.app.state!, this.app.content, r).stars : null;
      return h(
        'li',
        { class: `steps__item steps__item--${state}`, 'aria-current': state === 'current' ? 'step' : null },
        h('span', { class: 'steps__num', 'aria-hidden': 'true' }, state === 'done' ? '✓' : String(i + 1)),
        h('span', { class: 'steps__title' }, r.title),
        stars ? h('span', { class: 'steps__stars', 'aria-hidden': 'true' }, starsText(stars)) : null,
        h('span', { class: 'sr-only' }, state === 'done' ? ` (пройдено${stars ? `, зірок: ${stars} з 3` : ''})` : state === 'current' ? ' (поточна)' : ''),
      );
    });
    return h(
      'div',
      { class: 'roombar' },
      h(
        'div',
        { class: 'roombar__inner' },
        h(
          'div',
          { class: 'roombar__text' },
          h('p', { class: 'eyebrow' }, `Кімната ${this.roomIndex + 1} з ${rooms.length} · ${this.room.clauses}`),
          h('h1', { class: 'roombar__title', tabindex: -1, 'data-autofocus': true }, this.room.title),
          h('p', { class: 'roombar__intro' }, this.room.intro),
        ),
        h('ol', { class: 'steps', 'aria-label': 'Кімнати' }, steps),
      ),
    );
  }

  private renderAll(): void {
    this.renderStats();
    this.renderDocNav();
    this.renderDocument();
    this.renderSide();
  }

  private refresh(): void {
    const wasComplete = this.door.dataset.state === 'ready';
    this.renderStats();
    this.renderDocNav();
    this.refreshMarks();
    this.renderSide();
    if (!wasComplete && isRoomComplete(this.app.state!, this.room)) {
      this.announcer.textContent = 'Усі знахідки кімнати закрито. Двері можна відчинити кодом з інвентаря.';
    }
    this.celebrate();
  }

  // ---------- ігровий шар ----------

  private takeSnapshot() {
    const state = this.app.state!;
    const { content } = this.app;
    const score = totalScore(state, content.config.scoring);
    const slots = new Set<number>();
    collectedCode(state, this.room).forEach((ch, i) => ch && slots.add(i));
    return {
      score,
      rank: rankFor(score, maxScore(content), content.config.gamification.ranks).index,
      streak: state.streak ?? 0,
      complete: isRoomComplete(state, this.room),
      earned: earnedIds(state, content),
      slots,
      closed: new Set(this.room.findings.filter((f) => findingState(state, f.id).status !== 'open').map((f) => f.id)),
    };
  }

  /** Заставка рівня: жовта смуга з номером кімнати. Клік — пропустити. */
  private playIntro(): void {
    if (prefersReducedMotion()) return;
    const { rooms } = this.app.content;
    const p = roomProgress(this.app.state!, this.room);
    const meta = p.closed
      ? `Закрито ${p.closed} з ${p.total}. Продовжуємо`
      : `${p.total} невідповідностей у ${this.room.documents.length} документах`;
    const el = h(
      'div',
      { class: 'intro', 'aria-hidden': 'true' },
      h(
        'div',
        { class: 'intro__band' },
        h('span', { class: 'intro__num' }, String(this.roomIndex + 1).padStart(2, '0')),
        h(
          'span',
          { class: 'intro__text' },
          h('span', { class: 'intro__eyebrow' }, `Кімната ${this.roomIndex + 1} з ${rooms.length} · ${this.room.clauses}`),
          h('span', { class: 'intro__title' }, this.room.title),
          h('span', { class: 'intro__meta' }, meta),
        ),
      ),
    );
    el.addEventListener('animationend', (e) => {
      if (e.target === el) el.remove();
    });
    el.addEventListener('click', () => el.remove());
    this.el.append(el);
  }

  /** Порівнює стан до й після дії: «+10» біля балів, нове звання, досягнення, новий символ коду. */
  private celebrate(): void {
    const before = this.snapshot;
    const now = this.takeSnapshot();
    this.snapshot = now;
    const { content } = this.app;

    const delta = now.score - before.score;
    if (delta !== 0) {
      this.app.afterDialog(() => {
        this.popScore(delta);
        tweenNumber(this.statScore, before.score, now.score, 650);
        replayClass(this.scoreStat, 'is-bumped', 500);
      });
    }

    // Щойно закриті фрагменти «зафарбовуються маркером»
    const fresh = [...now.closed].filter((id) => !before.closed.has(id));
    if (fresh.length) {
      this.app.afterDialog(() => {
        for (const id of fresh) {
          const loc = content.findingLocation.get(id);
          replayClass(loc ? this.rendered?.fragments.get(loc.fragmentId) : null, 'is-fresh', 1600);
        }
      });
    }

    const newSlots = [...now.slots].filter((i) => !before.slots.has(i));
    if (newSlots.length) {
      this.app.afterDialog(() => {
        const items = this.inventory.querySelectorAll<HTMLElement>('.slot');
        for (const i of newSlots) replayClass(items[i], 'is-new');
      });
    }

    if (now.streak > before.streak && now.streak >= 2) {
      const anchor = this.statStreak.parentElement as HTMLElement;
      this.app.afterDialog(() => {
        bubble(anchor, now.streak >= 5 ? `Серія ×${now.streak}! Вогонь` : `Серія ×${now.streak}!`, now.streak >= 3);
        replayClass(anchor, 'is-bumped', 500);
        if (now.streak === 3 || now.streak === 5 || now.streak >= 8) confettiFrom(anchor, 24, 0.6);
      });
    }

    if (now.complete && !before.complete) {
      this.app.afterDialog(() => {
        this.inventory.querySelector('.slots')?.classList.add('is-complete');
        confettiFrom(this.door.querySelector('.vault'), 40, 0.8);
      });
      this.app.toast('Код зібрано', 'Введіть його в двері справа, щоб пройти далі', 'code');
    }

    if (now.rank > before.rank) {
      const r = rankFor(now.score, maxScore(content), content.config.gamification.ranks);
      const note = r.next ? `До звання «${r.next}» — ${balls(r.pointsToNext)}` : 'Це найвище звання в грі';
      this.app.afterDialog(() => rankUpOverlay(r.title, r.index + 1, note));
    }
    for (const a of achievements(this.app.state!, content)) {
      if (a.earned && !before.earned.has(a.id)) this.app.toast(`Досягнення: ${a.title}`, a.description, 'achievement');
    }
  }

  private popScore(delta: number): void {
    const pop = h('span', { class: `score-pop${delta < 0 ? ' score-pop--minus' : ''}`, 'aria-hidden': 'true' }, delta > 0 ? `+${delta}` : `−${-delta}`);
    this.scoreStat.append(pop);
    window.setTimeout(() => pop.remove(), 1400);
  }

  private renderStats(): void {
    const state = this.app.state!;
    const p = roomProgress(state, this.room);
    const { content } = this.app;
    const score = totalScore(state, content.config.scoring);
    this.statScore.textContent = String(score);
    const rank = rankFor(score, maxScore(content), content.config.gamification.ranks);
    this.rankTitle.textContent = rank.title;
    if (rank.index !== this.shownRank) {
      this.shownRank = rank.index;
      this.rankBadge.replaceChildren(insignia(rank.index + 1));
    }
    this.rankFill.style.width = `${Math.round(rank.progress * 100)}%`;
    this.rankStat.title = rank.next ? `До звання «${rank.next}» — ${balls(rank.pointsToNext)}` : 'Найвище звання';
    const streak = state.streak ?? 0;
    this.statStreak.textContent = streak > 0 ? `×${streak}` : '—';
    this.statStreak.parentElement?.classList.toggle('is-hot', streak >= 3);
    this.statFound.textContent = `${p.closed} з ${p.total}`;
    this.statFound.title = p.revealed ? `З них розкрито після 3 спроб: ${p.revealed}` : '';
    this.statTime.textContent = formatClock(totalTime(state));
  }

  private tick(): void {
    if (document.visibilityState !== 'visible' || this.finishing) return;
    this.app.setQuiet(addTime(this.app.state!, this.room.id, 1));
    this.statTime.textContent = formatClock(totalTime(this.app.state!));
    if (++this.ticks % 10 === 0) this.app.persist();
  }

  // ---------- документи ----------

  private renderDocNav(): void {
    const state = this.app.state!;
    this.docNav.replaceChildren(
      ...this.room.documents.map((doc) => {
        const p = docProgress(state, this.app.content, doc);
        const done = p.closed === p.total;
        const current = doc.id === this.docId;
        return h(
          'li',
          null,
          h(
            'button',
            {
              type: 'button',
              class: `docbtn${current ? ' is-current' : ''}${done ? ' is-done' : ''}`,
              'aria-current': current ? 'page' : null,
              onclick: () => this.openDoc(doc.id, true),
            },
            h('span', { class: 'docbtn__num mono' }, doc.meta.number),
            h('span', { class: 'docbtn__title' }, doc.title),
            h(
              'span',
              { class: 'docbtn__progress' },
              h('span', { class: 'meter', 'aria-hidden': 'true' }, h('span', { class: 'meter__fill', style: `width:${(p.closed / Math.max(1, p.total)) * 100}%` })),
              h('span', { class: 'docbtn__count' }, done ? `✓ ${p.closed} з ${p.total}` : `${p.closed} з ${p.total}`),
            ),
          ),
        );
      }),
    );
  }

  private openDoc(docId: string, focusTitle: boolean): void {
    if (docId !== this.docId) {
      this.docId = docId;
      this.app.commit(setCurrentDoc(this.app.state!, this.room.id, docId));
      this.renderDocument();
      this.renderDocNav();
    }
    if (focusTitle) {
      const title = this.paperHost.querySelector<HTMLElement>('.doc-head__title');
      title?.focus({ preventScroll: true });
      this.paperHost.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    }
  }

  private renderDocument(): void {
    const doc = this.room.documents.find((d) => d.id === this.docId)!;
    this.rendered = renderDocument(this.app.content.config, doc);
    this.paperHost.replaceChildren(this.rendered.el);
    this.refreshMarks();
  }

  /** Позначки знайдених / розкритих фрагментів (FR-03). */
  private refreshMarks(): void {
    if (!this.rendered) return;
    const state = this.app.state!;
    const { content } = this.app;
    for (const [fid, el] of this.rendered.fragments) {
      const frag = content.fragmentById.get(fid)!;
      let mark: 'found' | 'revealed' | 'clean' | null = null;
      let label = '';
      if (frag.findingId) {
        const st = findingState(state, frag.findingId).status;
        const type = TYPE_LABELS[content.findingById.get(frag.findingId)!.type].toLowerCase();
        if (st === 'found') {
          mark = 'found';
          label = `✓ Знахідка: ${type}`;
        } else if (st === 'revealed') {
          mark = 'revealed';
          label = `! Розкрито: ${type}`;
        }
      } else if (isCheckedClean(state, fid)) {
        mark = 'clean';
        label = 'Без зауважень';
      }
      el.classList.toggle('is-found', mark === 'found');
      el.classList.toggle('is-revealed', mark === 'revealed');
      el.classList.toggle('is-clean', mark === 'clean');
      const host = el.tagName === 'TR' ? (el.querySelector('th, td') as HTMLElement) : el;
      let tag = host.querySelector<HTMLElement>(':scope > .ftag');
      if (!mark) {
        tag?.remove();
        continue;
      }
      if (!tag) {
        tag = h('span', { class: 'ftag' });
        if (el.tagName === 'TR') host.prepend(tag);
        else host.append(tag);
      }
      tag.className = `ftag ftag--${mark}`;
      tag.textContent = label;
    }
  }

  private onFragmentActivate(e: Event): void {
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-frag]');
    if (!target) return;
    e.preventDefault();
    openFragmentDialog(this.app, target.dataset.frag!, () => this.refresh(), target);
  }

  // ---------- підказка «Де шукати» ----------

  private askWhereHint(): void {
    const cost = this.app.content.config.scoring.whereHintCost;
    const yes = h('button', { type: 'button', class: 'btn btn--small btn--primary' }, `Показати (−${cost})`);
    const no = h('button', { type: 'button', class: 'btn btn--small' }, 'Скасувати');
    this.whereBox.hidden = false;
    this.whereBox.replaceChildren(
      h('p', null, `Підказка підсвітить розділ документа, де лишилася невиявлена знахідка. Вона коштує ${balls(cost)}.`),
      h('div', { class: 'wherebox__actions' }, yes, no),
    );
    yes.focus();
    no.addEventListener('click', () => {
      this.whereBox.hidden = true;
      this.whereBtn.focus();
    });
    yes.addEventListener('click', () => {
      this.whereBox.hidden = true;
      this.useWhereHint();
    });
  }

  private useWhereHint(): void {
    const { state, target } = useWhereHint(this.app.state!, this.app.content, this.room.id, this.docId);
    if (!target) return;
    this.app.commit(state);
    if (target.docId !== this.docId) this.openDoc(target.docId, false);
    this.refresh();
    const section = this.rendered?.sections.get(target.sectionKey);
    const doc = this.room.documents.find((d) => d.id === target.docId)!;
    const msg = `Зверніть увагу: ${doc.meta.number}, ${target.where.charAt(0).toLowerCase()}${target.where.slice(1)}.`;
    this.whereStatus.textContent = msg;
    this.whereStatus.classList.add('is-visible');
    if (section) {
      section.classList.add('is-hinted');
      section.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      const first = section.querySelector<HTMLElement>('[data-frag]');
      first?.focus({ preventScroll: true });
    }
    window.clearTimeout(this.hintTimer);
    this.hintTimer = window.setTimeout(() => {
      section?.classList.remove('is-hinted');
      this.whereStatus.classList.remove('is-visible');
    }, this.app.content.config.whereHintSeconds * 1000);
  }

  // ---------- права панель ----------

  private renderSide(): void {
    this.renderInventory();
    this.renderLog();
    this.renderDoor();
    const open = roomProgress(this.app.state!, this.room);
    this.whereBtn.disabled = open.closed === open.total;
  }

  private renderInventory(): void {
    const slots = collectedCode(this.app.state!, this.room);
    const filled = slots.filter(Boolean).length;
    this.inventory.replaceChildren(
      h('h2', { id: 'inv-title', class: 'panel__title' }, 'Інвентар', h('span', { class: 'panel__count' }, `${filled} з ${slots.length}`)),
      h('p', { class: 'panel__note' }, 'Кожна закрита знахідка дає символ коду на своїй позиції.'),
      h(
        'ol',
        { class: 'slots', 'aria-label': 'Символи коду дверей' },
        slots.map((ch, i) =>
          h(
            'li',
            { class: `slot${ch ? ' is-filled' : ''}`, style: `--i:${i}`, 'aria-label': `Позиція ${i + 1}: ${ch ?? 'порожньо'}` },
            h('span', { class: 'slot__char mono', 'aria-hidden': 'true' }, ch ?? ''),
            h('span', { class: 'slot__pos', 'aria-hidden': 'true' }, String(i + 1)),
          ),
        ),
      ),
    );
  }

  private renderLog(): void {
    const state = this.app.state!;
    const { content } = this.app;
    const closed = [...this.room.findings]
      .filter((f) => findingState(state, f.id).status !== 'open')
      .sort((a, b) => a.code.position - b.code.position);
    const list = closed.length
      ? h(
          'ol',
          { class: 'log' },
          closed.map((f) => {
            const st = findingState(state, f.id).status;
            const loc = content.findingLocation.get(f.id)!;
            const doc = this.room.documents.find((d) => d.id === loc.docId)!;
            return h(
              'li',
              null,
              h(
                'button',
                { type: 'button', class: 'logitem', onclick: (e: Event) => openCommentDialog(this.app, f.id, e.currentTarget as HTMLElement) },
                h('span', { class: 'logitem__sym mono', 'aria-hidden': 'true' }, f.code.symbol),
                h(
                  'span',
                  { class: 'logitem__body' },
                  h('span', { class: 'logitem__doc mono' }, doc.meta.number),
                  h('span', { class: 'logitem__desc' }, `${TYPE_LABELS[f.type]} · п. ${f.acceptedClauses[0]}`),
                ),
                h('span', { class: `status-tag status-tag--${st}` }, st === 'found' ? 'Знайдено' : 'Розкрито'),
              ),
            );
          }),
        )
      : h('p', { class: 'panel__empty' }, 'Тут з’являться зафіксовані знахідки з коментарями аудитора.');
    this.log.replaceChildren(
      h('h2', { id: 'log-title', class: 'panel__title' }, 'Журнал знахідок', h('span', { class: 'panel__count' }, `${closed.length} з ${this.room.findings.length}`)),
      list,
    );
  }

  private renderDoor(): void {
    if (this.finishing) return;
    const state = this.app.state!;
    const complete = isRoomComplete(state, this.room);
    const p = roomProgress(state, this.room);
    const isLast = this.roomIndex === this.app.content.rooms.length - 1;
    const left = p.total - p.closed;

    const vault = h('div', { class: 'vault' }, h('div', { class: 'vault__opening', 'aria-hidden': 'true' }), h('div', { class: 'vault__door' }, svg(VAULT_DOOR)));
    const feedback = h('p', { class: 'door__feedback', role: 'status', 'aria-live': 'polite' });
    const input = h('input', {
      id: 'door-code',
      class: 'input code-input mono',
      type: 'text',
      inputmode: 'text',
      autocomplete: 'off',
      autocapitalize: 'characters',
      spellcheck: 'false',
      maxlength: this.room.doorCode.length,
      disabled: !complete,
      'aria-describedby': 'door-state',
    });
    input.addEventListener('input', () => {
      input.value = input.value.toUpperCase();
    });
    const submit = h('button', { type: 'submit', class: 'btn btn--primary', disabled: !complete }, 'Відчинити');

    const form = h(
      'form',
      { class: 'door__form', novalidate: true },
      h('label', { for: 'door-code', class: 'field__label' }, 'Код дверей'),
      h('div', { class: 'door__row' }, input, submit),
      feedback,
    );
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const { state: next, result } = tryDoor(this.app.state!, this.app.content, this.room.id, input.value, Date.now());
      if (result === 'locked') {
        feedback.className = 'door__feedback is-warn';
        feedback.textContent = 'Двері ще зачинено: закрийте всі знахідки кімнати.';
      } else if (result === 'wrong') {
        feedback.className = 'door__feedback is-error';
        feedback.textContent = 'Код не підходить. Перевірте порядок символів за номерами позицій. Штрафу немає.';
        input.select();
      } else {
        this.app.commit(next);
        this.openDoorAnimation(vault, result === 'finished');
      }
    });

    this.door.dataset.state = complete ? 'ready' : 'locked';
    this.door.replaceChildren(
      h('h2', { id: 'door-title', class: 'panel__title' }, isLast ? 'Вихід' : `Двері до кімнати ${this.roomIndex + 2}`),
      vault,
      h(
        'p',
        { id: 'door-state', class: 'door__state' },
        complete
          ? 'Усі знахідки закрито. Введіть код з інвентаря.'
          : [svg(LOCK_ICON), ` Зачинено. Залишилось закрити ${left} ${left === 1 ? 'знахідку' : left < 5 ? 'знахідки' : 'знахідок'}.`],
      ),
      form,
    );
  }

  private openDoorAnimation(vault: HTMLElement, finished: boolean): void {
    this.finishing = true;
    this.door.dataset.state = 'open';
    vault.classList.add('is-open');
    this.announcer.textContent = finished ? 'Код правильний. Аудит завершено.' : 'Код правильний. Двері відчинено.';
    this.renderStats();
    this.celebrate();
    window.setTimeout(() => confettiFrom(vault, 110, 1.3), 700);
    const delay = prefersReducedMotion() ? 0 : 1600;
    window.setTimeout(() => this.showInterlude(finished), delay);
  }

  private showInterlude(finished: boolean): void {
    const state = this.app.state!;
    const p = roomProgress(state, this.room);
    const { rooms } = this.app.content;
    const next = rooms[this.roomIndex + 1];
    const btn = h(
      'button',
      { type: 'button', class: 'btn btn--primary btn--large', onclick: () => (finished ? this.app.showReport() : this.app.showRoom()) },
      finished ? 'Сформувати звіт' : `Увійти до кімнати ${this.roomIndex + 2}: ${next.title}`,
    );
    const result = roomResult(state, this.app.content, this.room);
    const pointsEl = h('strong', { class: 'mono' }, String(result.points));
    const fresh = achievements(state, this.app.content).filter((a) => a.earned && !this.earnedAtStart.has(a.id));
    const roomBadges = h(
      'div',
      { class: 'interlude__game' },
      h(
        'p',
        { class: 'interlude__stars', 'aria-label': `Зірок за кімнату: ${result.stars ?? 0} з 3` },
        h(
          'span',
          { class: 'stars stars--big', 'aria-hidden': 'true' },
          [0, 1, 2].map((i) => h('span', { class: `star${i < (result.stars ?? 0) ? ' is-on' : ''}`, style: `--i:${i}` }, i < (result.stars ?? 0) ? '★' : '☆')),
        ),
        h('span', { class: 'interlude__points' }, pointsEl, ` з ${result.max} балів за кімнату`),
      ),
      fresh.length
        ? h(
            'ul',
            { class: 'badges badges--compact', 'aria-label': 'Нові досягнення' },
            fresh.map((a, i) => h('li', { class: 'badge is-earned badge--pop', style: `--i:${i}` }, h('span', { class: 'badge__title' }, a.title), h('span', { class: 'badge__text' }, a.description))),
          )
        : null,
    );
    const card = h(
      'section',
      { class: 'interlude', 'aria-labelledby': 'interlude-title' },
      h('p', { class: 'eyebrow' }, finished ? 'Аудит завершено' : `Кімнату ${this.roomIndex + 1} пройдено`),
      h('h2', { id: 'interlude-title', class: 'interlude__title', tabindex: -1 }, finished ? 'Усі кімнати перевірено' : this.room.title),
      h(
        'dl',
        { class: 'interlude__stats' },
        h('div', null, h('dt', null, 'Знайдено самостійно'), h('dd', null, `${p.found} з ${p.total}`)),
        h('div', null, h('dt', null, 'Розкрито'), h('dd', null, String(p.revealed))),
        h('div', null, h('dt', null, 'Час у кімнаті'), h('dd', null, formatDuration(state.roomTime[this.room.id] ?? 0))),
        h('div', null, h('dt', null, 'Бали загалом'), h('dd', null, String(totalScore(state, this.app.content.config.scoring)))),
      ),
      roomBadges,
      finished
        ? h('p', null, 'Звіт покаже рівень навичок, теплову карту за темами стандарту та розбір кожної знахідки.')
        : h('p', null, next.intro),
      btn,
    );
    this.workspace.replaceChildren(card);
    card.querySelector<HTMLElement>('.interlude__title')?.focus();
    tweenNumber(pointsEl, 0, result.points, 1100);
    if ((result.stars ?? 0) === 3) window.setTimeout(() => confettiFrom(card.querySelector('.stars'), 70, 1), 1200);
    window.clearInterval(this.timerId);
  }
}
