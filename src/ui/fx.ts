// Візуальні ефекти: конфеті, лічильники, «нове звання», знаки розрізнення.
// Усе вимикається, якщо в системі ввімкнено «зменшити рух».
import { h, prefersReducedMotion, svg } from './dom';

const COLORS = ['#fee600', '#1e1e1e', '#ffffff', '#ffd200', '#4a4c52'];

export function confetti(x: number, y: number, count = 60, power = 1): void {
  if (prefersReducedMotion() || typeof document.body.animate !== 'function') return;
  const layer = h('div', { class: 'confetti', 'aria-hidden': 'true' });
  document.body.append(layer);
  let left = count;
  for (let i = 0; i < count; i++) {
    const size = 6 + Math.random() * 7;
    const piece = h('i', {
      style: `left:${x}px;top:${y}px;width:${size}px;height:${(size * (0.4 + Math.random() * 0.8)).toFixed(1)}px;background:${COLORS[i % COLORS.length]}`,
    });
    layer.append(piece);
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.3;
    const speed = (160 + Math.random() * 260) * power;
    const dx = Math.cos(angle) * speed;
    const dy = Math.sin(angle) * speed;
    const rot = (Math.random() - 0.5) * 1080;
    const anim = piece.animate(
      [
        { transform: 'translate(-50%, -50%) rotate(0deg)', opacity: 1 },
        { transform: `translate(calc(-50% + ${dx * 0.65}px), calc(-50% + ${dy * 0.65}px)) rotate(${rot * 0.5}deg)`, opacity: 1, offset: 0.35 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + 340}px)) rotate(${rot}deg)`, opacity: 0 },
      ],
      { duration: 1000 + Math.random() * 800, easing: 'cubic-bezier(.2,.6,.4,1)', fill: 'forwards' },
    );
    anim.onfinish = () => {
      piece.remove();
      if (--left === 0) layer.remove();
    };
  }
}

export function confettiFrom(el: Element | null | undefined, count = 60, power = 1): void {
  if (!el) return;
  const r = el.getBoundingClientRect();
  confetti(r.left + r.width / 2, r.top + r.height / 2, count, power);
}

/** Плавно «накручує» число в елементі. */
export function tweenNumber(el: HTMLElement, from: number, to: number, ms = 700, format = (n: number) => String(Math.round(n))): void {
  if (prefersReducedMotion() || from === to) {
    el.textContent = format(to);
    return;
  }
  const start = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - start) / ms);
    const eased = 1 - Math.pow(1 - k, 3);
    el.textContent = format(from + (to - from) * eased);
    if (k < 1) requestAnimationFrame(step);
  };
  el.textContent = format(from);
  requestAnimationFrame(step);
}

/** Перезапускає CSS-анімацію, навішану класом. */
export function replayClass(el: Element | null | undefined, cls: string, removeAfterMs?: number): void {
  if (!el) return;
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
  if (removeAfterMs) window.setTimeout(() => el.classList.remove(cls), removeAfterMs);
}

/** Знаки розрізнення: стільки шевронів, скільки рівень звання. */
export function insignia(level: number, max = 5): Element {
  const n = Math.max(1, Math.min(max, level));
  const rows = Array.from({ length: n }, (_, i) => {
    const y = 4 + (max - n + i) * 7;
    return `<polyline points="3,${y + 6} 14,${y} 25,${y + 6}" />`;
  }).join('');
  return svg(
    `<svg class="insignia" viewBox="0 0 28 ${max * 7 + 8}" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">${rows}</g></svg>`,
  );
}

/** Повноекранне «Нове звання» з медаллю й конфеті. Клік закриває. */
export function rankUpOverlay(title: string, level: number, note: string): void {
  const medal = h('div', { class: 'levelup__medal' }, insignia(level));
  const el = h(
    'div',
    { class: 'levelup', role: 'status', 'aria-live': 'polite' },
    h(
      'div',
      { class: 'levelup__card' },
      medal,
      h('p', { class: 'levelup__label' }, 'Нове звання'),
      h('p', { class: 'levelup__title' }, title),
      h('p', { class: 'levelup__note' }, note),
    ),
  );
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    el.classList.add('is-leaving');
    window.setTimeout(() => el.remove(), 350);
  };
  el.addEventListener('click', close);
  document.body.append(el);
  window.setTimeout(() => confettiFrom(medal, 90, 1.2), 250);
  window.setTimeout(close, prefersReducedMotion() ? 2200 : 3000);
}

/** Спливна бульбашка біля елемента («Серія ×3!»). */
export function bubble(anchor: HTMLElement, text: string, big = false): void {
  const b = h('span', { class: `bubble${big ? ' bubble--big' : ''}`, 'aria-hidden': 'true' }, text);
  anchor.append(b);
  window.setTimeout(() => b.remove(), 1600);
}
