import type { Clause, SectionInfo } from '../types';
import { h } from './dom';

const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’ʼ`]/g, "'")
    .replace(/^п\.?\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();

export function groupTitle(section: SectionInfo): string {
  return section.id.startsWith('A.') ? `Додаток ${section.id} — ${section.title}` : `Розділ ${section.id} — ${section.title}`;
}

const sectionShort = (id: string) => (id.startsWith('A.') ? id : `розд. ${id}`);

/**
 * Список пунктів стандарту з пошуком (combobox + listbox, патерн WAI-ARIA).
 * Стрілки — перехід по пунктах, Enter — вибір.
 * За замовчуванням показує лише розділи поточної кімнати; решту можна ввімкнути.
 */
export class ClausePicker {
  readonly el: HTMLElement;
  value: string | null = null;
  onChange: (id: string | null) => void = () => {};

  private readonly input: HTMLInputElement;
  private readonly list: HTMLElement;
  private readonly selected: HTMLElement;
  private readonly scopeNote: HTMLElement;
  private readonly roomRow: HTMLElement | null = null;
  private readonly preview: HTMLElement;
  private scope: string | null = null;
  private showAll = false;
  private active: string | null = null;
  private hovered: string | null = null;
  private visible: Clause[] = [];

  constructor(
    private readonly clauses: Clause[],
    private readonly sections: SectionInfo[],
    private readonly idPrefix: string,
    labelId: string,
    private readonly roomSections: string[] | null = null,
  ) {
    this.selected = h('p', { class: 'picker__selected', 'aria-live': 'polite' });
    this.scopeNote = h('p', { class: 'picker__scope', hidden: true });
    this.input = h('input', {
      type: 'text',
      class: 'input picker__search',
      role: 'combobox',
      'aria-autocomplete': 'list',
      'aria-expanded': 'true',
      'aria-controls': `${idPrefix}-list`,
      'aria-labelledby': labelId,
      placeholder: 'Пошук: номер або слово, напр. 9.2 чи «аудит»',
      autocomplete: 'off',
      spellcheck: 'false',
    });
    this.list = h('div', { id: `${idPrefix}-list`, role: 'listbox', class: 'picker__list', 'aria-labelledby': labelId, tabindex: -1 });
    this.preview = h('div', { class: 'picker__preview' });

    if (roomSections?.length) {
      const toggle = h('input', { type: 'checkbox', id: `${idPrefix}-all` });
      toggle.addEventListener('change', () => {
        this.showAll = toggle.checked;
        this.render();
      });
      this.roomRow = h(
        'div',
        { class: 'picker__room' },
        h('span', null, `Показано розділи цієї кімнати: ${roomSections.map(sectionShort).join(', ')}`),
        h('label', { class: 'check', for: `${idPrefix}-all` }, toggle, ' Показати всі пункти стандарту'),
      );
    }

    this.input.addEventListener('input', () => this.render());
    this.input.addEventListener('keydown', (e) => this.onKey(e));
    this.list.addEventListener('mousedown', (e) => e.preventDefault()); // фокус лишається в полі пошуку
    this.list.addEventListener('click', (e) => {
      const opt = (e.target as HTMLElement).closest<HTMLElement>('[role="option"]');
      if (opt?.dataset.id) this.select(opt.dataset.id);
    });
    this.list.addEventListener('mouseover', (e) => {
      const opt = (e.target as HTMLElement).closest<HTMLElement>('[role="option"]');
      if (opt?.dataset.id && opt.dataset.id !== this.hovered) {
        this.hovered = opt.dataset.id;
        this.renderPreview();
      }
    });
    this.list.addEventListener('mouseleave', () => {
      this.hovered = null;
      this.renderPreview();
    });

    this.el = h('div', { class: 'picker' }, this.selected, this.input, this.roomRow, this.scopeNote, this.list, this.preview);
    this.renderSelected();
    this.render();
  }

  focus(): void {
    this.input.focus();
  }

  /** Підказка «Який розділ стандарту»: звужує список до одного розділу. */
  setScope(sectionId: string | null, label?: string): void {
    this.scope = sectionId;
    this.scopeNote.hidden = !sectionId;
    this.scopeNote.textContent = sectionId ? `Показано лише ${label ?? sectionId}` : '';
    if (this.roomRow) this.roomRow.hidden = !!sectionId;
    this.render();
  }

  setDisabled(disabled: boolean): void {
    this.input.disabled = disabled;
    this.el.classList.toggle('is-disabled', disabled);
  }

  private optionId(clauseId: string) {
    return `${this.idPrefix}-opt-${clauseId.replace(/\./g, '_')}`;
  }

  private inScope(c: Clause): boolean {
    if (this.scope) return c.section === this.scope;
    if (this.roomSections?.length && !this.showAll) return this.roomSections.includes(c.section);
    return true;
  }

  private filter(): Clause[] {
    const q = normalize(this.input.value);
    return this.clauses.filter((c) => {
      if (!this.inScope(c)) return false;
      if (!q) return true;
      const id = c.id.toLowerCase();
      return id.startsWith(q) || id.replace(/^a\./, '').startsWith(q) || normalize(c.title).includes(q);
    });
  }

  private render(): void {
    this.visible = this.filter();
    if (this.active && !this.visible.some((c) => c.id === this.active)) this.active = null;
    const groups = this.sections
      .map((s) => ({ section: s, items: this.visible.filter((c) => c.section === s.id) }))
      .filter((g) => g.items.length);

    if (!groups.length) {
      const narrowed = !this.scope && this.roomSections?.length && !this.showAll;
      this.list.replaceChildren(
        h(
          'p',
          { class: 'picker__empty' },
          narrowed
            ? 'У розділах цієї кімнати нічого не знайдено. Увімкніть «Показати всі пункти стандарту».'
            : 'Нічого не знайдено. Спробуйте номер пункту, наприклад 7.5.3.',
        ),
      );
    } else {
      this.list.replaceChildren(
        ...groups.map((g) => {
          const gid = `${this.idPrefix}-g-${g.section.id.replace(/\./g, '_')}`;
          return h(
            'div',
            { role: 'group', 'aria-labelledby': gid, class: 'picker__group' },
            h('div', { id: gid, class: 'picker__group-title', role: 'presentation' }, groupTitle(g.section)),
            g.items.map((c) =>
              h(
                'div',
                {
                  id: this.optionId(c.id),
                  role: 'option',
                  class: 'picker__option',
                  'data-id': c.id,
                  'aria-selected': c.id === this.value ? 'true' : 'false',
                },
                h('span', { class: 'picker__num' }, c.id),
                h('span', { class: 'picker__name' }, c.title),
              ),
            ),
          );
        }),
      );
    }
    this.syncActive();
  }

  private syncActive(): void {
    for (const el of this.list.querySelectorAll('.is-active')) el.classList.remove('is-active');
    if (this.active) {
      const el = this.list.querySelector<HTMLElement>(`#${CSS.escape(this.optionId(this.active))}`);
      el?.classList.add('is-active');
      el?.scrollIntoView({ block: 'nearest' });
      this.input.setAttribute('aria-activedescendant', this.optionId(this.active));
    } else {
      this.input.removeAttribute('aria-activedescendant');
    }
    this.renderPreview();
  }

  /** «Що вимагає пункт»: короткий переказ для пункту під курсором, активного або обраного. */
  private renderPreview(): void {
    const id = this.hovered ?? this.active ?? this.value;
    const c = id ? this.clauses.find((x) => x.id === id) : null;
    this.preview.replaceChildren(
      c
        ? h('p', null, h('span', { class: 'picker__preview-label' }, `Що вимагає ${c.id}: `), c.requirement)
        : h('p', { class: 'muted' }, 'Наведіть курсор на пункт або виберіть його стрілками — тут з’явиться, що він вимагає.'),
    );
  }

  private move(delta: number): void {
    if (!this.visible.length) return;
    const i = this.active ? this.visible.findIndex((c) => c.id === this.active) : -1;
    const next = i === -1 ? (delta > 0 ? 0 : this.visible.length - 1) : Math.min(this.visible.length - 1, Math.max(0, i + delta));
    this.active = this.visible[next].id;
    this.hovered = null;
    this.syncActive();
  }

  private onKey(e: KeyboardEvent): void {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        this.move(1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        this.move(-1);
        break;
      case 'PageDown':
        e.preventDefault();
        this.move(8);
        break;
      case 'PageUp':
        e.preventDefault();
        this.move(-8);
        break;
      case 'Enter':
        e.preventDefault();
        if (this.active) this.select(this.active);
        else if (this.visible.length === 1) this.select(this.visible[0].id);
        break;
    }
  }

  select(id: string): void {
    this.value = id;
    this.active = id;
    for (const opt of this.list.querySelectorAll<HTMLElement>('[role="option"]')) {
      opt.setAttribute('aria-selected', opt.dataset.id === id ? 'true' : 'false');
    }
    this.syncActive();
    this.renderSelected();
    this.onChange(id);
  }

  private renderSelected(): void {
    const c = this.clauses.find((x) => x.id === this.value);
    this.selected.replaceChildren(
      c
        ? h('span', null, 'Обрано: ', h('strong', { class: 'mono' }, c.id), ' ', c.title)
        : h('span', { class: 'muted' }, 'Пункт не обрано'),
    );
  }
}
