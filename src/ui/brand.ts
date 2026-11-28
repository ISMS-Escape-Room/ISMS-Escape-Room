import { h, svg } from './dom';

// Знак вигаданого банку: сузір'я Стожари (Плеяди) на жовтому квадраті
const MARK = `<svg class="brand-mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
  <rect width="24" height="24" rx="2" fill="currentColor"/>
  <g fill="#1e1e1e">
    <circle cx="7" cy="9.2" r="1.55"/><circle cx="11.2" cy="6.4" r="1.15"/><circle cx="14.6" cy="9.6" r="1.75"/>
    <circle cx="10.1" cy="12.8" r="1.05"/><circle cx="16.6" cy="14.2" r="1.3"/><circle cx="12.6" cy="17.3" r="1.45"/>
    <circle cx="18.2" cy="7.4" r="0.9"/>
  </g>
</svg>`;

export function brandMark(): Element {
  return svg(MARK);
}

export function brandLockup(company: string, sub?: string): HTMLElement {
  return h(
    'div',
    { class: 'brand' },
    brandMark(),
    h('div', { class: 'brand__text' }, h('span', { class: 'brand__name' }, company), sub ? h('span', { class: 'brand__sub' }, sub) : null),
  );
}

export const LOCK_ICON = `<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><path fill="currentColor" d="M5 7V5a3 3 0 0 1 6 0v2h.5A1.5 1.5 0 0 1 13 8.5v5A1.5 1.5 0 0 1 11.5 15h-7A1.5 1.5 0 0 1 3 13.5v-5A1.5 1.5 0 0 1 4.5 7H5Zm1.5 0h3V5a1.5 1.5 0 0 0-3 0v2Z"/></svg>`;
