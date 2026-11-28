import { loadBase } from '../content';
import { newGame } from '../engine/game';
import { createBestStore, createStore, type BestStore, type Store } from '../engine/storage';
import { gameContent, isValidActive, pickAllActive, seededRng } from '../engine/variants';
import type { BaseContent, Content, GameState } from '../types';
import { confirmDialog } from './confirm';
import { h } from './dom';
import { renderReport } from './report';
import { RoomView } from './room';
import { renderStart } from './start';

export class App {
  readonly base: BaseContent = loadBase();
  readonly store: Store = createStore(this.base.config.contentVersion);
  readonly best: BestStore = createBestStore(this.base.config.contentVersion);
  state: GameState | null = this.loadState();
  /** Контент для стартового екрана, поки гри ще немає */
  private readonly preview: Content = gameContent(this.base, pickAllActive(this.base, seededRng(1)));
  private variantCache: { key: string; content: Content } | null = null;
  private cleanup: (() => void) | null = null;
  private toastHost: HTMLElement | null = null;

  constructor(private readonly root: HTMLElement) {}

  /** Контент варіанта поточного гравця. */
  get content(): Content {
    if (!this.state) return this.preview;
    const key = JSON.stringify(this.state.active);
    if (this.variantCache?.key !== key) this.variantCache = { key, content: gameContent(this.base, this.state.active) };
    return this.variantCache.content;
  }

  private loadState(): GameState | null {
    const saved = this.store.load();
    return saved && isValidActive(this.base, saved.active) ? saved : null;
  }

  init(): void {
    window.addEventListener('pagehide', () => this.persist());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.persist();
    });
    this.showStart();
  }

  /** Новий стан після дії гравця — одразу зберігаємо (FR-09). */
  commit(next: GameState): void {
    this.state = next;
    this.persist();
  }

  /** Тихе оновлення без запису (тік таймера); записується пакетно. */
  setQuiet(next: GameState): void {
    this.state = next;
  }

  /** Виконує дію, коли закриється відкрите модальне вікно (інакше її не видно за ним). */
  afterDialog(fn: () => void): void {
    const open = document.querySelector<HTMLDialogElement>('dialog[open]');
    if (open) open.addEventListener('close', () => window.setTimeout(fn, 120), { once: true });
    else fn();
  }

  /** Спливне повідомлення: нове звання, досягнення. */
  toast(title: string, text: string, kind: 'rank' | 'achievement' | 'code'): void {
    if (!this.toastHost || !this.toastHost.isConnected) {
      this.toastHost = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
      document.body.append(this.toastHost);
    }
    const host = this.toastHost;
    this.afterDialog(() => {
      const el = h(
        'div',
        { class: `toast toast--${kind}` },
        h('span', { class: 'toast__icon', 'aria-hidden': 'true' }, kind === 'rank' ? '▲' : kind === 'code' ? '✓' : '★'),
        h('div', null, h('p', { class: 'toast__title' }, title), h('p', { class: 'toast__text' }, text)),
      );
      host.append(el);
      window.setTimeout(() => {
        el.classList.add('is-leaving');
        window.setTimeout(() => el.remove(), 300);
      }, 5000);
    });
  }

  persist(): void {
    if (this.state) this.store.save(this.state);
  }

  private mount(node: HTMLElement, cleanup?: () => void): void {
    this.cleanup?.();
    this.root.replaceChildren(node);
    this.cleanup = cleanup ?? null;
    window.scrollTo(0, 0);
    const focusTarget = node.querySelector<HTMLElement>('[data-autofocus]');
    focusTarget?.focus({ preventScroll: true });
  }

  showStart(): void {
    this.mount(renderStart(this));
  }

  begin(playerName: string): void {
    this.commit(newGame(this.base, playerName, Date.now()));
    this.showRoom();
  }

  resume(): void {
    if (!this.state) return this.showStart();
    if (this.state.finishedAt) this.showReport();
    else this.showRoom();
  }

  showRoom(): void {
    const view = new RoomView(this);
    this.mount(view.el, () => view.destroy());
  }

  showReport(): void {
    this.mount(renderReport(this));
  }

  async restart(): Promise<void> {
    const ok = await confirmDialog({
      title: 'Почати знову?',
      text: 'Увесь прогрес, бали й відповіді буде видалено. Скасувати це неможливо.',
      confirm: 'Видалити прогрес',
      danger: true,
    });
    if (!ok) return;
    this.store.clear();
    this.state = null;
    this.showStart();
  }
}
